// Run the hosted API locally with disposable SQLite and in-memory object storage.
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {DatabaseSync}=require('node:sqlite');
const {randomBytes}=require('node:crypto');
const QRCode=require('../vendor/QRCode');
const {wrap}=require('../cloud/worker.mjs');
const origin='https://campus.example';
const coordinator='coordinator@school.test';
const ownerHeaders={'oai-authenticated-user-id':'test-coordinator','oai-authenticated-user-email':coordinator};
const photo=Buffer.from(readFileSync('tests/fixture.jpg.b64','utf8'),'base64');
function fixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 for(const sql of readFileSync('cloud/drizzle/0000_campus.sql','utf8').split('--> statement-breakpoint'))db.exec(sql);
 const files=new Map();
 const DB={
  prepare(sql,args=[]){
   const q=db.prepare(sql);
   return {bind:(...values)=>DB.prepare(sql,values),first:async()=>q.get(...args)||null,all:async()=>({results:q.all(...args)}),run:async()=>q.run(...args),query:()=>({results:q.all(...args)})};
  },
  async batch(stmts){
   db.exec('BEGIN');
   try{const result=stmts.map(s=>s.query());db.exec('COMMIT');return result}
   catch(err){db.exec('ROLLBACK');throw err}
  }
 };
 const env={DB,BUCKET:{put:(id,body)=>files.set(id,{body}),get:key=>files.get(key),delete:key=>files.delete(key)},COORDINATOR_EMAIL:coordinator,CREDENTIAL_PEPPER:randomBytes(32).toString('hex')};
 const worker=process.env.TEST_WORKER?require(process.env.TEST_WORKER).default:wrap({},QRCode,{signIn:'/login',signOut:'/leave'});
 const client=(extra={})=>{
  let viewer=0,cookie='';
  const raw=(path,payload,custom={})=>worker.fetch(new Request(origin+path,{method:payload?'POST':'GET',headers:{origin,cookie,'X-BorrowBox':'1','X-Campus-User':String(viewer),...extra,...custom},body:Buffer.isBuffer(payload)?payload:JSON.stringify(payload)}),env);
  const send=async(op,body,status=200)=>{
   const r=await raw('/api/'+op,body);
   if(r.headers.has('set-cookie')){
    const header=r.headers.get('set-cookie');
    assert.match(header,/HttpOnly; SameSite=Lax; Secure/);
    cookie=header.split(';')[0];
   }
   const data=await r.json();
   assert.equal(r.status,status,op+' '+JSON.stringify(data).slice(0,140));
   if(op==='state')viewer=data.me?.id||0;
   return data;
  };
  send.raw=raw;return send;
 };
 const admin=client(ownerHeaders);
 async function init(){await admin('owner',{});return (await admin('state')).me}
 async function join(name){
  const email=name+'@school.test',s=client();
  const {code}=await admin('invite',{email});
  await s('register',{name,email,code,password:'a unique test password'});
  s.id=(await s('state')).me.id;return s;
 }
 return {init,join,client,admin};
}
async function listing(s,mode='rent'){
 const {url}=await s('photo',photo);
 const {id}=await s('item',{title:'Scientific calculator',category:'Lab & tools',description:'With case and battery',condition:'Good',mode,price:40,deposit:150,maxdays:7,spot:'Main library',photos:[url]});
 return {id,url};
}
const slot=(item,mode='rent')=>{
 const start=Date.now()+120000;
 return {item,mode,start,end:start+86400000,total:mode==='rent'?190:40,offer:40};
};
test('Hosted guest, coordinator, moderated invites, password recovery and login',async t=>{
 const {init,admin,client}=fixture(t),guest=client();
 await guest('owner',{},403);await guest('sample',{role:'owner'},401);
 await client({...ownerHeaders,'oai-authenticated-user-email':'someone@school.test'})('owner',{},403);
 assert.equal((await init()).admin,1);
 const email='visitor@school.test',member={email,password:'student test password',name:'Member'};
 await guest('apply',{email});
 assert.equal((await admin('state')).applications[0].email,email);
 await guest('register',{...member,code:'bad'},403);
 const {code}=await admin('invite',{email});
 await guest('register',{...member,code,admin:true});
 const checked=await guest('state');
 assert.equal(checked.me.admin,0);assert.equal(checked.applications.length,0);
 assert.equal((await admin('state')).applications.length,0);
 await guest('invite',{email},403);
 const {code:reset}=await admin('recover',{email});
 const second=client();await second('reset',{...member,code:reset,password:'changed campus password'});
 assert.equal((await guest('state')).me,null);
 await guest('login',member,401);
 await guest('login',{email,password:'changed campus password'});
 const state=await guest('state');
 assert.equal(state.me.email,email);
 assert.equal((await guest('state?revision='+state.revision+'&viewer='+state.me.id)).unchanged,true);
 assert.equal((await guest.raw('/api/logout',{}, {origin:'https://another.test'})).status,403);
 await guest('logout',{});assert.equal((await guest('state')).me,null);
});
test('Hosted photo privacy, competing approvals, QR pickup, return and review',async t=>{
 const {init,join,client}=fixture(t);await init();
 const owner=await join('owner'),s=await join('student'),third=await join('third');
 const item=await listing(owner),guest=client();
 assert.equal((await guest.raw(item.url)).status,401);
 assert.deepEqual((await guest('state')).items,[]);
 assert.equal((await s.raw(item.url)).status,200);
 const {id:a}=await s('request',slot(item.id)),{id:b}=await third('request',slot(item.id));
 const approvals=await Promise.all([a,b].map(id=>owner.raw('/api/change',{op:'approve',id})));
 assert.deepEqual(approvals.map(r=>r.status).sort(),[200,409]);
 const [student,id,other]=approvals[0].status===200?[s,a,third]:[third,b,s];
 const {url}=await owner('photo?evidence=1',photo);
 const pickup=await student('change',{op:'code',id});
 assert.equal(pickup.qr.length,21);
 await owner('change',{op:'confirm',id,code:pickup.code,inspect:true,photo:url});
 assert.equal((await student.raw(url)).status,200);
 assert.equal((await other.raw(url)).status,404);
 await owner('change',{op:'confirm',id,code:pickup.code,inspect:true},400);
 const {code}=await student('change',{op:'code',id});
 await owner('change',{op:'confirm',id,code,inspect:true});
 await student('review',{id,rating:5,body:'Received and returned'});
 assert.equal((await owner('state')).reviews.length,1);
});
test('Hosted chat, kit rollback, replacement, resale and support',async t=>{
 const {init,join,admin}=fixture(t);await init();
 const owner=await join('seller'),s=await join('borrower'),x=await listing(owner),y=await listing(owner),z=await listing(owner);
 await s('chat',{to:owner.id,item:x.id,body:'Are you available?'});
 assert.equal((await admin('state')).messages.length,0);
 assert.equal((await owner('state')).messages.length,1);
 const kit={...slot(x.id),title:'Project',items:[{id:x.id,mode:'rent',total:190},{id:y.id,mode:'rent',total:1}]};
 await s('kit',kit,409);assert.equal((await s('state')).orders.length,0);
 kit.items[1].total=190;
 const {ids}=await s('kit',kit);await owner('change',{op:'cancel',id:ids[1]});
 await s('replace',{id:ids[1],item:z.id,total:190});
 const sale=await listing(owner,'sell'),{id}=await s('request',slot(sale.id,'sell'));
 await owner('change',{op:'approve',id});
 const {code}=await s('change',{op:'code',id});await owner('change',{op:'confirm',id,code,inspect:true});
 assert.equal((await s('state')).items.find(i=>i.id===sale.id).status,'sold');
 const issue=await s('case',{booking:id,body:'Case to review'});
 await admin('admin',{op:'resolve',id:issue.id,reply:'Issue checked.'});
 assert.equal((await s('state')).cases[0].status,'closed');
});
