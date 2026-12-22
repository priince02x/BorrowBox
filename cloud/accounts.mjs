import {utf8,hex,hash,token,str,check,cleanEmail} from './store.mjs';

// Keep the existing campus invitation and password flow. Only the verified
// hosting account can open a coordinator session. Never grant it on signup.
async function passwordTag(password,salt,env,expected){
 check(typeof password==='string'&&password.length>=10&&password.length<=128,'Use 10–128 characters for the password.');
 const key=await crypto.subtle.importKey('raw',utf8.encode(password),'PBKDF2',false,['deriveKey']);
 const signing=await crypto.subtle.deriveKey(
  {name:'PBKDF2',salt:utf8.encode(salt),iterations:100000,hash:'SHA-256'},key,
  {name:'HMAC',hash:'SHA-256',length:256},false,['sign','verify']);
 const pepper=utf8.encode(env.CREDENTIAL_PEPPER);
 if(expected){
  const signature=Uint8Array.from(expected.match(/../g),h=>parseInt(h,16));
  return crypto.subtle.verify('HMAC',signing,signature,pepper);
 }
 return salt+':'+hex(new Uint8Array(await crypto.subtle.sign('HMAC',signing,pepper)));
}
function ownerIdentity(req,env){
 const id=req.headers.get('oai-authenticated-user-id');
 const email=req.headers.get('oai-authenticated-user-email')?.toLowerCase();
 return id&&email&&email===env.COORDINATOR_EMAIL.toLowerCase()?{email,id}:null;
}
async function accountAction(ctx,req,env,op,b,old){
 const {one,run}=ctx;
 const now=Date.now();
 let uid;
 if(op==='owner'){
  const identity=ownerIdentity(req,env);
  check(identity,'Only the account that owns this campus can use coordinator access.',403);
  const existing=await one('SELECT id,suspended,admin FROM users WHERE email=?',identity.email);
  const subject=await hash(identity.id);
  const bound=await one("SELECT value FROM settings WHERE key='owner'");
  if(existing){
   check(existing.admin&&!existing.suspended&&bound?.value===subject,'Coordinator identity mismatch.',403);
   uid=existing.id;
  }else{
   check(!bound,'An owner already exists.',403);
   uid=run("INSERT INTO users(name,email,password,admin,joined) VALUES(?,?,'',1,?)",'Campus coordinator',identity.email,now).lastInsertRowid;
   run("INSERT INTO settings(key,value) VALUES ('owner',?)",subject);
  }
 }else{
  const email=cleanEmail(b.email);
  const user=await one('SELECT * FROM users WHERE email=?',email);
  const isOwner=email===env.COORDINATOR_EMAIL.toLowerCase();
  if(op==='apply'){
   if(!user&&!isOwner)run('INSERT OR IGNORE INTO applications(email,created) VALUES (?,?)',email,now);
   return null;
  }
  if(op==='login'){
   const [salt,tag]=(user?.password||token()+':'+token()).split(':');
   const correct=await passwordTag(b.password,salt,env,tag);
   check(correct===true&&user&&!user.admin&&!isOwner,'Email or password is incorrect.',401);
   check(!user.suspended,'Account restricted. Contact your campus coordinator.',403);
   uid=user.id;
  }else if(op==='register'){
   const ticket=await one('SELECT hash FROM invites WHERE hash=? AND email=? AND admin=0 AND expires>?',await hash(str(b.code)),email,now);
   check(!isOwner&&!user&&ticket,'Use the invite sent to your college email or request one below.',403);
   const pw=await passwordTag(b.password,token(),env);
   run('DELETE FROM invites WHERE email=?',email);
   run('DELETE FROM applications WHERE email=?',email);
   uid=run('INSERT INTO users(name,email,password,admin,joined) VALUES(?,?,?,0,?)',str(b.name,2,45),email,pw,now).lastInsertRowid;
  }else if(op==='reset'){
   check(user&&!user.admin&&!isOwner&&!user.suspended&&await one('SELECT user FROM recovery WHERE hash=? AND user=? AND expires>?',await hash(str(b.code)),user.id,now),'Invalid or expired recovery code.',403);
   const pw=await passwordTag(b.password,token(),env);
   uid=user.id;
   run('DELETE FROM recovery WHERE user=?',uid);
   run('DELETE FROM sessions WHERE user=?',uid);
   run('UPDATE users SET password=? WHERE id=?',pw,uid);
  }else check(false,'Unknown action.',404);
 }
 const secret=token();
 run('DELETE FROM sessions WHERE expires<=? OR token=?',now,old);
 run('INSERT INTO sessions VALUES (?,?,?,?)',await hash(secret),uid,now+(op==='owner'?28800000:1209600000),(req.headers.get('user-agent')||'Browser').slice(0,140));
 return secret;
}
export {accountAction,ownerIdentity};
