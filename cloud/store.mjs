// A single request gets one write set. The guard rejects stale reads before
// their writes can commit, including competing approvals for the same slot.
const utf8=new TextEncoder();
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const token=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const hash=async text=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(text))));
function randomInt(low,high){
 const range=high-low,limit=2**32-(2**32%range);
 let n;
 do{n=crypto.getRandomValues(new Uint32Array(1))[0]}while(n>=limit);
 return low+n%range;
}
function check(ok,message='Invalid input',status=400){
 if(!ok)throw Object.assign(new Error(message),{status});
}
function str(value,min=1,max=100){
 const t=typeof value==='string'?value.trim():'';
 check(t.length>=min&&t.length<=max,'Use '+min+'–'+max+' characters.');
 return t;
}
function num(value,min=1,max=Number.MAX_SAFE_INTEGER){
 check(Number.isSafeInteger(value)&&value>=min&&value<=max,'Check the number or amount.');
 return value;
}
function cleanEmail(value){
 const email=str(value,5,180).toLowerCase();
 check(/^[^\s@]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email),'Enter a valid email.');
 return email;
}
// A campus key is derived on the server. Never take a tenant key from a client.
function campusName(value){
 const name=str(value,3,120).normalize('NFKC').replace(/\s+/g,' ').trim();
 check(/^[\p{L}\p{M}\p{N} &.,'’()/-]+$/u.test(name)&&/\p{L}/u.test(name),'Enter the full college name shown on your ID.');
 const key=name.toLowerCase().replace(/[.,’']/g,'').replace(/[\s/-]+/g,' ').trim();
 check(key.length>=3&&key.length<=120,'Enter your full college name.');
 return key==='tmsl'||key==='techno main salt lake'?{label:'Techno Main Salt Lake',key:'techno main salt lake'}:{label:name,key};
}
function campusContext(env){
 const db=env.DB;
 const prepare=(sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql);
 const one=(...args)=>prepare(...args).first();
 const all=async (...args)=>(await prepare(...args).all()).results;
 const batch=q=>db.batch(q);
 const changes=[];
 let rev=0,counter=0;
 const readRevision=async()=>{
  rev=(await one('SELECT rev FROM revisions WHERE id=1'))?.rev||0;
  return rev;
 };
 function run(sql,...args){
  let id;
  // Allocate IDs inside this revision so related inserts can reference them.
  if(/^INSERT INTO (orders|items|users|cases|needs)\(/i.test(sql)){
   id=rev*32+(++counter);
   check(counter<32);
   sql=sql.replace('(','(id,').replace(/VALUES\(/i,'VALUES(?,');
   args.unshift(id);
  }
  changes.push(prepare(sql,...args));
  return {lastInsertRowid:id};
 }
 async function commit(){
  if(!changes.length)return;
  try{
   await batch([
    prepare('INSERT OR IGNORE INTO revisions(id,rev) VALUES (1,0)'),
    prepare('UPDATE revisions SET rev=CASE WHEN rev=? THEN rev+1 ELSE -1 END WHERE id=1',rev),
    ...changes
   ]);
  }catch(e){
   if(/CHECK constraint|UNIQUE constraint/i.test(e.message))check(false,'Another update arrived. Please refresh and retry.',409);
   throw e;
  }
 }
 async function issue(address){
  const email=cleanEmail(address);
  const code=token().slice(0,20),now=Date.now();
  const user=await one('SELECT id,suspended,admin FROM users WHERE email=?',email);
  check(user&&!user.suspended&&!user.admin,'No eligible student found.');
  run('DELETE FROM recovery WHERE user=? OR expires<=?',user.id,now);
  run('INSERT INTO recovery VALUES (?,?,?)',await hash(code),user.id,now+900000);
  return {code};
 }
 async function rate(identity,max){
  const now=Date.now(),bucket=await hash(env.CREDENTIAL_PEPPER+'|'+identity+'|'+Math.floor(now/60000));
  const v=await one('INSERT INTO limits(bucket,expires,hits) VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits',bucket,now+120000);
  check(v.hits<=max,'Too many requests. Please try again shortly.',429);
  if(v.hits===1&&randomInt(0,12)===0)await prepare('DELETE FROM limits WHERE expires<?',now).run();
 }
 return {prepare,one,all,batch,run,readRevision,commit,issue,rate,str,num,cleanEmail,check,hash,token,randomInt,
  sidForCode:(o,code)=>[env.CREDENTIAL_PEPPER,o.id,o.status,code].join('|'),
  campusName,legacy:campusName(env.CAMPUS_NAME||'Techno Main Salt Lake')};
}
export {campusContext,check,str,cleanEmail,token,hash,utf8,hex};
