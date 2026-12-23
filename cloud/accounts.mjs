import {utf8,hex,hash,token,str,check,cleanEmail} from './store.mjs';

async function passwordTag(password,salt,env,expected){
 check(typeof password==='string'&&password.length>=10&&password.length<=128,'Use 10–128 characters for the password.');
 // Existing login credentials still work. Validate composition only when setting a password.
 if(!expected)check(/\p{Lu}/u.test(password)&&/\p{Ll}/u.test(password)&&/\p{Nd}/u.test(password)&&/[\p{P}\p{S}]/u.test(password),'Include uppercase and lowercase letters, a digit and a special character.');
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

function mobileNumber(v){
 const n=str(v,10,20).replace(/[- ()]/g,'').replace(/^(\+91|91(?=\d{10}$))/,'');
 check(/^[6-9]\d{9}$/.test(n),'Enter a valid 10-digit Indian mobile number.');
 return n;
}
async function studentInfo(ctx,env,b){
 check(b.consent===true,'Confirm that this is your own college ID.');
 const number=str(b.number,3,48).toUpperCase();
 check(/^[A-Z0-9][ A-Z0-9./-]+$/.test(number),'Check your student ID number.');
 const grad=ctx.num(Number(b.grad),new Date().getUTCFullYear(),new Date().getUTCFullYear()+8);
 const card=str(b.card,100,850000);
 check(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(card),'Select a valid college ID photo.');
 let jpeg;
 try{jpeg=atob(card.slice(23))}catch{}
 check(jpeg?.endsWith('\xff\xd9'),'Invalid photo. Try again.');
 const college=ctx.campusName(b.campus);
 const scope=college.key===ctx.legacy.key?'':college.key+'|';
 const fingerprint=await hash(env.CREDENTIAL_PEPPER+'|student|'+scope+number.replace(/[^A-Z0-9]/g,''));
 return {college,number,grad,card,fingerprint,name:str(b.name,2,65),branch:str(b.branch,2,55)};
}
function recordCard(ctx,id,info){
 ctx.run('INSERT OR REPLACE INTO student_cards(user,card,number,submitted) VALUES(?,?,?,?)',id,info.card,info.number,Date.now());
}
async function matches(user,password,env){
 const [salt,tag]=(user?.password||token()+':'+token()).split(':');
 return (await passwordTag(password,salt,env,tag))===true&&!!user?.password;
}
// Standard 30-second, six-digit authenticator codes.
const alpha='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
async function factor(secret,step){
 const bits=Array.from(secret,x=>alpha.indexOf(x).toString(2).padStart(5,'0')).join('');
 const key=await crypto.subtle.importKey('raw',Uint8Array.from(bits.match(/.{8}/g),v=>parseInt(v,2)),{name:'HMAC',hash:'SHA-1'},false,['sign']);
 const msg=new DataView(new ArrayBuffer(8));msg.setUint32(4,step);
 const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,msg));
 const n=new DataView(bytes.buffer).getUint32(bytes[19]&15)&0x7fffffff;
 return String(n%1000000).padStart(6,'0');
}
async function validateFactor(ctx,user,otp){
 if(!user.totp)return;
 const step=Math.floor(Date.now()/30000);
 for(const n of [step,step-1,step+1]){
  if(n>user.last_step&&otp===await factor(user.totp,n)){
   ctx.run('UPDATE users SET last_step=? WHERE id=?',n,user.id);
   return;
  }
 }
 check(false,'Enter a fresh six-digit authenticator code.',403);
}
async function accountAction(ctx,req,env,op,b,old,uid){
 const {one,run}=ctx,now=Date.now(),out={};
 const owner=env.COORDINATOR_EMAIL.toLowerCase();
 if(['security','contact','factorStart','factorFinish','factorOff','resubmit'].includes(op)){
  const self=uid&&await one('SELECT * FROM users WHERE id=? AND suspended=0',uid);
  check(self,'Sign in first.',401);
  if(op==='resubmit'){
   check(!self.admin&&self.verification!=='verified','Already verified.',403);
   const info=await studentInfo(ctx,env,b);
   run("UPDATE users SET name=?,branch=?,grad=?,college=?,campus_key=?,identity_hash=?,verification='pending',review_note='' WHERE id=?",info.name,info.branch,info.grad,info.college.label,info.college.key,info.fingerprint,uid);
   if((self.campus_key||ctx.legacy.key)!==info.college.key)run('DELETE FROM saves WHERE user=?',uid);
   recordCard(ctx,uid,info);
   return out;
  }
  check(await matches(self,b.current,env),'Current password is incorrect.',403);
  if(op.startsWith('factor')){
   check(self.admin,'Administrator access required.',403);
   if(op==='factorOff'){
    check(self.totp,'Authenticator already off.');
    await validateFactor(ctx,self,b.otp);
    run('UPDATE users SET totp=NULL,last_step=0 WHERE id=?',uid);
   }else{
    check(!self.totp,'Authenticator already enabled.');
    if(op==='factorStart'){
     out.key=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>alpha[n%32]).join('');
     run("INSERT OR REPLACE INTO settings VALUES('pending-factor',?)",JSON.stringify([await hash(out.key),now+600000]));
     return out;
    }
    const [tag,expires]=JSON.parse((await one("SELECT value FROM settings WHERE key='pending-factor'"))?.value||'[]');
    check(expires>now&&tag===await hash(b.key),'Start setup again.');
    await validateFactor(ctx,{id:uid,totp:b.key,last_step:0},b.otp);
    run('UPDATE users SET totp=? WHERE id=?',b.key,uid);
    run("DELETE FROM settings WHERE key='pending-factor'");
   }
  }else{
   await validateFactor(ctx,self,b.otp);
   if(op==='contact'){
    const email=cleanEmail(b.email);
    check((self.admin||email!==owner)&&!await one('SELECT id FROM users WHERE email=? AND id<>?',email,uid),'Use another email.');
    run('UPDATE users SET email=?,phone=? WHERE id=?',email,self.admin?'':mobileNumber(b.phone),uid);
   }else{
    if(b.password){
     if(self.admin)check(b.password.length>=12,'Use at least 12 characters.');
     check(b.current!==b.password,'Choose a different password.');
     run('UPDATE users SET password=? WHERE id=?',await passwordTag(b.password,token(),env),uid);
    }
    out.backup=token().slice(0,32);
    run('UPDATE users SET backup=? WHERE id=?',await hash(out.backup),uid);
   }
  }
  run('DELETE FROM recovery WHERE user=?',uid);
  run('DELETE FROM sessions WHERE user=? AND token<>?',uid,old);
  return out;
 }
 check(!uid,'Please sign out before switching accounts.',409);
 const email=cleanEmail(b.email),user=await one('SELECT * FROM users WHERE email=?',email);
 let id,admin=false;
 if(op==='setup'){
  check(email===owner&&env.ADMIN_SETUP_HASH&&Number(env.ADMIN_SETUP_UNTIL)>now&&await hash(b.temporary)===env.ADMIN_SETUP_HASH,'Incorrect or expired setup details.',403);
  check(!await one("SELECT 1 FROM settings WHERE key='activated'")&&(!user||(user.admin&&!user.password)),'Already set up. Use admin sign-in.',409);
  check(b.password!==b.temporary&&b.password?.length>=12,'Choose a new password with 12 or more characters.');
  const pw=await passwordTag(b.password,token(),env);
  if(user){
   id=user.id;
   run("UPDATE users SET password=?,verification='verified',name='Campus admin' WHERE id=?",pw,id);
  }else{
   id=run("INSERT INTO users(name,email,password,admin,joined,verification) VALUES(?,?,?,1,?,'verified')",'Campus admin',email,pw,now).lastInsertRowid;
  }
  admin=true;
  run("INSERT INTO settings VALUES('activated','yes')");
  run('INSERT INTO audit(actor,action,created) VALUES(?,?,?)',id,'Admin account activated',now);
 }else if(op==='register'){
  check(!user&&email!==owner,'Use another email or sign in.',409);
  const phone=mobileNumber(b.phone),info=await studentInfo(ctx,env,b);
  const pw=await passwordTag(b.password,token(),env);
  id=run('INSERT INTO users(name,email,password,joined,phone,branch,grad,college,campus_key,identity_hash) VALUES(?,?,?,?,?,?,?,?,?,?)',info.name,email,pw,now,phone,info.branch,info.grad,info.college.label,info.college.key,info.fingerprint).lastInsertRowid;
  recordCard(ctx,id,info);
 }else if(op==='reset'){
  const key=await hash(str(b.code));
  check(user&&!user.suspended&&(key===user.backup||(!user.admin&&await one('SELECT user FROM recovery WHERE hash=? AND user=? AND expires>?',key,user.id,now))),'Invalid or expired recovery key.',403);
  id=user.id;admin=!!user.admin;
  if(admin)check(b.password?.length>=12,'Use at least 12 characters.');
  run('UPDATE users SET password=?,totp=NULL,last_step=0 WHERE id=?',await passwordTag(b.password,token(),env),id);
  if(admin)run("DELETE FROM settings WHERE key='pending-factor'");
 }else{
  check(await matches(user,b.password,env)&&!!user.admin===(op==='adminLogin'),'Email or password is incorrect.',401);
  check(!user.suspended,'Account restricted. Contact the campus admin.',403);
  await validateFactor(ctx,user,b.otp);
  id=user.id;admin=!!user.admin;
 }
 if(['setup','register','reset'].includes(op)){
  out.backup=token().slice(0,32);
  run('UPDATE users SET backup=? WHERE id=?',await hash(out.backup),id);
  run('DELETE FROM sessions WHERE user=?',id);
  run('DELETE FROM recovery WHERE user=?',id);
 }
 const secret=token();
 run('DELETE FROM sessions WHERE expires<=? OR token=?',now,old);
 run('INSERT INTO sessions VALUES (?,?,?,?)',await hash('v3:'+secret),id,now+(admin?28800000:1209600000),(req.headers.get('user-agent')||'Browser').slice(0,140));
 return {...out,secret};
}
export {accountAction,factor};
