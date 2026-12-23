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
const temporary='setup-only-test';
const adminPwd='Owner private 91!';
const ownerHeaders={'oai-authenticated-user-id':'test-coordinator','oai-authenticated-user-email':coordinator};
const photo=Buffer.from(readFileSync('tests/fixture.jpg.b64','utf8'),'base64');
function fixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 for(const migration of ['0000_campus','0001_identity','0002_campuses','0003_exchange'])for(const sql of readFileSync('cloud/drizzle/'+migration+'.sql','utf8').split('--> statement-breakpoint'))db.exec(sql);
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
 const env={DB,ADMIN_SETUP_UNTIL:Date.now()+60000,ADMIN_SETUP_HASH:require('node:crypto').createHash('sha256').update(temporary).digest('hex'),BUCKET:{put:(id,body)=>files.set(id,{body}),get:key=>files.get(key),delete:key=>files.delete(key)},COORDINATOR_EMAIL:coordinator,CREDENTIAL_PEPPER:randomBytes(32).toString('hex')};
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
 const admin=client();
 async function init(){await admin('setup',{temporary,email:coordinator,password:adminPwd});return (await admin('state')).me}
 async function join(name){
  const email=name+'@school.test',s=client();
  await s('register',registration(name));
  s.id=(await s('state')).me.id;
  const {submitted}=await admin('admin',{op:'card',id:s.id});
  await admin('admin',{op:'approve',id:s.id,submitted});
  return s;
 }
 return {init,join,client,admin,db};
}
function registration(name){
 return {name,campus:'First College',number:'U-'+name,grad:new Date().getUTCFullYear()+3,phone:'9876543210',consent:true,branch:'Computer Science',card:'data:image/jpeg;base64,'+photo.toString('base64'),email:name+'@school.test',password:'A unique test 8!'};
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
test('Direct student signup, private ID review, required phone, resubmission and recovery',async t=>{
 const {init,admin,client,db}=fixture(t),guest=client();
 await guest('owner',{},401);await guest('sample',{role:'owner'},401);
 await client(ownerHeaders)('adminLogin',{email:coordinator,password:'fake password'},401);
 assert.equal((await init()).admin,1);
 await guest('setup',{temporary,email:coordinator,password:adminPwd},409);
 const member=registration('visitor'),{email}=member;
 await guest('register',{...member,phone:''},400);
 await guest('register',{...member,card:''},400);
 const {backup}=await guest('register',{...member,admin:true});
 const checked=await guest('state'),id=checked.me.id;
 assert.equal(checked.me.admin,0);assert.equal(checked.me.verification,'pending');
 assert.equal(checked.pending.length,0);
 await guest('admin',{op:'card',id},403);
 await guest('need',{title:'books'},403);
 const doc=await admin('admin',{op:'card',id});
 assert.equal(doc.card,member.card);
 await admin('admin',{op:'reject',id,submitted:doc.submitted,note:'Image too dark'});
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM student_cards').get().n,0);
 await guest('resubmit',member);
 const {submitted}=await admin('admin',{op:'card',id});
 await admin('admin',{op:'approve',id,submitted});
 assert.equal((await guest('state')).me.verification,'verified');
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM student_cards').get().n,0);
 const {code:reset}=await admin('recover',{email});
 const second=client();await second('reset',{email,code:reset,password:'Changed campus 7!'});
 await client()('reset',{email,code:backup,password:'cannot reuse it'},403);
 assert.equal((await guest('state')).me,null);
 await guest('login',member,401);
 await guest('login',{email,password:'Changed campus 7!'});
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

test('Admin setup is single-use, contacts and password rotate, second factor and backup restrict access',async t=>{
 const {admin,client}=fixture(t);
 const first={email:coordinator,temporary,password:adminPwd};
 await client()('setup',{...first,temporary:'not the key'},403);
 const {backup}=await admin('setup',first);
 const me=(await admin('state')).me;
 assert.equal(me.admin,1);
 const next=client(),current='Different private 3!';
 await next('login',first,401);
 await next('adminLogin',first);await next('state');
 await admin('contact',{current:adminPwd,email:'changed@example.test'});
 assert.equal((await next('state')).me,null);
 const {backup:second}=await admin('security',{current:adminPwd,password:current});
 const {key}=await admin('factorStart',{current});
 const {factor}=require('../cloud/accounts.mjs');
 assert.equal(await factor('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',1),'287082');
 const step=Math.floor(Date.now()/30000);
 await admin('factorFinish',{current,key,otp:await factor(key,step)});
 assert.equal((await admin('state')).me.mfa,1);
 const details={email:'changed@example.test',password:current};
 await next('adminLogin',details,403);
 await next('adminLogin',{...details,otp:await factor(key,step+1)});
 await client()('reset',{...details,code:backup},403);
 await client()('reset',{...details,code:second});
 assert.equal((await admin('state')).me,null);
 await client()('reset',{...details,code:second},403);
});
test('Review flags are admin decisions and distinct reports do not automatically penalize students',async t=>{
 const {init,join,admin,client}=fixture(t);await init();
 const a=await join('Review'),b=await join('Second'),owner=await join('Campus');
 const i=await listing(owner);
 const r={id:owner.id,reason:'Misleading condition',details:'Part was missing'};
 await a('report',r);await a('report',r,409);await b('report',r);
 assert.equal((await admin('state')).reports.length,2);
 const state=await a('state');
 assert.equal(state.reports.length,0);
 const person=state.members.find(m=>m.id===owner.id);
 assert.equal(person.flagged,0);assert.equal(person.phone,undefined);
 await a('admin',{op:'flag',id:owner.id,note:'Cannot moderate'},403);
 const pending=client();await pending('register',registration('Other'));
 await pending('state');await pending('save',{id:i.id,on:true});
 await pending('request',slot(i.id),403);
 await admin('admin',{op:'flag',id:owner.id,note:'Violation confirmed'});
 assert.equal((await owner('state')).me.flagged,1);
 await owner('need',{title:'example'},403);
 await admin('admin',{op:'clear',id:owner.id,note:'Appeal approved'});
 assert.equal((await owner('state')).me.flagged,0);
});
test('Pages origin is exact, rejects other origins, excludes cookies and binds the correct account',async t=>{
 const {client}=fixture(t);
 const pages='https://priince02x.github.io';
 const a=client({origin:pages});
 const r=await a.raw('/api/register',registration('Member'));
 assert.equal(r.status,200);assert.equal(r.headers.get('access-control-allow-origin'),pages);
 assert.equal(r.headers.has('set-cookie'),false);
 const {session}=await r.json();assert.ok(session);
 const active=client({origin:pages,'x-campus-session':session});
 assert.equal((await active('state')).me.name,'Member');
 assert.equal((await client({origin:'https://other.test','x-campus-session':session})('state')).me,null);
 await active('logout',{});
 assert.equal((await active('state')).me,null);
});

test('A college is required, matching is case and space independent, and different campuses stay separate',async t=>{
 const {client,init,admin,join}=fixture(t);
 await init();
 assert.equal((await client()('state')).campus,'Campus marketplace');
 await client()('register',{...registration('Visitor'),campus:' '},400);
 const a=await join('Books'),b=client(),c=client();
 const setup=async (student,name,campus,number)=>{
  await student('register',{...registration(name),campus,number,campus_key:'first college'});
  const id=(await student('state')).me.id;
  const {submitted}=await admin('admin',{op:'card',id});
  await admin('admin',{op:'approve',id,submitted});
  return id;
 };
 const item=await listing(a);
 const {id:need}=await a('need',{deadline:Date.now()+3600000,title:'USB drive',budget:400,spot:'Library'});
 await setup(b,'Lab',' First   COLLEGE ','U-123');
 assert.equal((await b('state')).items.length,1);
 await b('save',{id:item.id,on:true});
 assert.equal((await b.raw(item.url)).status,200);
 const other=await setup(c,'Other','Second College','U-123');
 const y=await c('state');
 assert.equal(y.campus,'Second College');
 assert.deepEqual(y.items,[]);
 assert.deepEqual(y.needs,[]);assert.deepEqual(y.demand,[]);
 assert.deepEqual(y.members.map(x=>x.id),[other]);
 assert.equal((await c.raw(item.url)).status,404);
 await c('save',{id:item.id,on:true},404);
 await c('request',slot(item.id),404);
 await c('chat',{item:item.id,to:a.id,body:'Request'},404);
 await c('report',{id:a.id,reason:'Other',details:'Example reason'},400);
 const own=await listing(c);
 await c('offer',{item:own.id,need},400);
 await c('resubmit',{...registration('Other'),campus:'First College'},403);
 assert.deepEqual((await a('state')).items.map(i=>i.id),[item.id]);
 assert.equal((await admin('state')).items.length,2);
});
test('Password composition applies when setting or replacing credentials, not demo or legacy logins',async t=>{
 const {init,client}=fixture(t);
 await init();
 const guest=client(),member=registration('Minimum');
 for(const password of ['onlylowercase3!','ONLYUPPERCASE3!','NoDigitHere!','NoSymbols123','NoSymbols123 ','Sho1!']){
  await guest('register',{...member,password},400);
 }
 const {backup}=await guest('register',member);
 await guest('state');
 await guest('security',{current:member.password,password:'onlylowercase3!'},400);
 await client()('reset',{email:member.email,code:backup,password:'NoSpecialCharacter5'},400);
 await guest('security',{current:member.password,password:'Solid-New-Pass42'});
 await guest('logout',{});
 await client()('login',{email:member.email,password:'Solid-New-Pass42'});
});

test('Direct handoff requires owner approval and two different students at adjacent bookings',async t=>{
 const {init,join,db,admin}=fixture(t);await init();
 const owner=await join('lender'),from=await join('outgoing'),to=await join('incoming'),other=await join('outsider');
 const {url}=await owner('photo',photo);
 const {id:item}=await owner('item',{title:'Camera kit',category:'Cameras',description:'Lens and strap',condition:'Good',mode:'rent',price:40,deposit:150,maxdays:7,spot:'Library',photos:[url],relay:true,accessories:'Lens, Strap',reference_price:7500});
 const start=Date.now()-30000,end=start+240000;
 const {id:outgoing}=await from('request',{...slot(item),start,end});
 const {id:incoming}=await to('request',{...slot(item),start:end,end:end+3600000});
 for(const id of [outgoing,incoming])await owner('change',{id,op:'approve'});
 const {code}=await from('change',{op:'code',id:outgoing});
 const payload={op:'confirm',code,id:outgoing,inspect:true};
 await owner('change',{...payload,parts:['invalid']},400);
 await owner('change',{...payload,parts:['Lens','Strap']});
 const plan={op:'approve',outgoing,incoming};
 await from('relay',plan,403);
 await other('relay',plan,404);
 await owner('relay',plan);
 await to('change',{id:incoming,op:'code'},409);
 assert.equal((await other('state')).relays.length,0);
 const pending=(await from('state')).relays[0];
 await from('relay',{...pending,op:'cancel'});
 assert.deepEqual((await owner('state')).relays,[]);
 await owner('relay',plan);
 const current=(await from('state')).relays[0];
 await to('relay',{...current,op:'receive',inspect:true},409);
 const shot=(await from('photo?evidence',photo)).url;
 await from('relay',{...current,op:'pass',inspect:true,parts:['Lens'],photo:shot});
 assert.equal((await other.raw(shot)).status,404);
 assert.equal((await to.raw(shot)).status,200);
 const hand=(await to('state')).relays[0];
 assert.equal((await from('state')).orders[0].status,'active');
 const accept={...hand,op:'receive',inspect:true};
 await from('relay',accept,403);
 await to('relay',{...accept,offered:1},409);
 db.prepare('UPDATE relays SET offered=?').run(Date.now()-601000);
 await to('relay',{...accept,offered:(await to('state')).relays[0].offered},409);
 await from('relay',{...current,op:'pass',inspect:true,parts:['Lens'],photo:shot});
 await to('relay',{...accept,offered:(await to('state')).relays[0].offered});
 await to('relay',accept,409);
 const previous=(await from('state')).orders[0],next=(await to('state')).orders[0];
 assert.equal(previous.status,'completed');assert.equal(next.status,'active');
 assert.equal(previous.returned,next.picked);
 assert.equal(previous.after,shot);assert.equal(next.before,shot);
 assert.deepEqual(JSON.parse(previous.pickup_parts),['Lens','Strap']);
 assert.deepEqual(JSON.parse(next.pickup_parts),['Lens']);
 assert.equal(previous.return_parts,next.pickup_parts);
 assert.equal(previous.reference_price,7500);
 assert.equal((await owner('state')).relays.length,0);
 const ret=await to('change',{op:'code',id:incoming});
 await owner('change',{op:'confirm',id:incoming,code:ret.code,inspect:true,parts:['Lens']});
 assert.equal((await to('state')).orders[0].status,'completed');
 await owner('case',{booking:outgoing,body:'Missing strap upon return'});
 assert.equal((await admin('state')).cases[0].after,shot);
 assert.deepEqual((await other('state')).cases,[]);
});
test('Urgent matches respect opt-in, price, title, availability and expiry. Demand tracks outcomes',async t=>{
 const {init,join,db}=fixture(t);await init();
 const owner=await join('owner'),student=await join('requester'),another=await join('borrower');
 const {id:item}=await listing(owner);
 const payload={deadline:Date.now()+3600000,title:'Calculator',budget:40,spot:'School gate',category:'Lab & tools'};
 const {id:need}=await student('need',payload);
 await student('need',{...payload,title:'Breadboard'});
 await student('need',{...payload,budget:20});
 await student('need',{...payload,category:'Sports'});
 assert.deepEqual((await owner('state')).matches,[]);
 await owner('matches',{on:true});
 const state=await owner('state');
 assert.deepEqual(state.matches,[{need,item}]);
 assert.equal(state.notices.filter(n=>n.deadline&&!n.seen).length,1);
 await owner('read',{matches:[need]});
 assert.equal((await owner('state')).notices.filter(n=>n.deadline&&!n.seen).length,0);
 const clash=await another('request',slot(item));
 await owner('change',{op:'approve',id:clash.id});
 assert.deepEqual((await owner('state')).matches,[]);
 await owner('offer',{item,need},409);
 await another('change',{op:'cancel',id:clash.id});
 assert.equal((await owner('state')).matches.length,1);
 await owner('offer',{item,need});
 assert.equal((await owner('state')).matches.length,0);
 const {offers}=await student('state');
 await student('close',{id:need,offer:offers[0].id,total:190});
 const a=await owner('state');
 assert.deepEqual(a.demand.find(r=>r.category===payload.category),{category:payload.category,active:2,missed:0,waiting:1,filled:0});
 await owner('change',{id:a.orders.find(o=>o.status==='pending').id,op:'approve'});
 const {id:expired}=await student('need',payload);
 assert.equal((await owner('state')).matches.length,0);
 db.prepare('UPDATE needs SET deadline=? WHERE id=?').run(Date.now()-1,expired);
 const after=await owner('state');
 assert.equal(after.notices.filter(n=>n.deadline).length,0);
 assert.deepEqual(after.demand.find(r=>r.category===payload.category),{category:payload.category,active:2,missed:1,waiting:0,filled:1});
 await owner('matches',{on:false});
 assert.equal((await owner('state')).me.match_alerts,0);
});
