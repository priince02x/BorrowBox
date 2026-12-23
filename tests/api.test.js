const test=require('node:test');
const assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
async function server(t,demo=true){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bb-'));
 const env={...process.env,PORT:'0',DATA_DIR:dir,HOST:'127.0.0.1',APP_ORIGIN:'',CAMPUS_DOMAIN:''};
 const child=spawn(process.execPath,['server.js',...(demo?['--demo']:[])],{env});
 child.stderr.on('data',s=>console.error(String(s)));
 t.after(async()=>{
  if(child.exitCode===null&&child.signalCode===null){
   const stopped=new Promise(ok=>child.once('exit',ok));child.kill();await stopped;
  }
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});
 });
 const base=await new Promise((ok,fail)=>{
  child.stdout.once('data',s=>ok(String(s).trim().split(' ').pop()));
  child.once('exit',()=>fail(new Error('Server startup failed')));
 });
 const account=async role=>{
  let cookie='';
  const send=async (op,b,expected=200,origin=base)=>{
   const file=Buffer.isBuffer(b);
   const r=await fetch(base+'/api/'+op,{method:b?'POST':'GET',headers:{cookie,origin,'X-BorrowBox':'1','Content-Type':file?'image/jpeg':'application/json'},body:file?b:JSON.stringify(b)});
   const data=await r.json();assert.equal(r.status,expected,op+' '+(data.error||''));
   if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];
   return data;
  };
  send.get=async url=>fetch(base+url,{headers:{cookie}});
  send.as=async (viewer,op,b)=>fetch(base+'/api/'+op,{method:'POST',headers:{cookie,origin:base,'X-BorrowBox':'1','X-Campus-User':String(viewer),'Content-Type':'application/json'},body:JSON.stringify(b)});
  if(role)await send('sample',{role});
  return send;
 };
 return {account,env,base};
}
function booking(item=1,mode='rent'){
 const start=Date.now()+180000;return {item,mode,start,end:start+3*86400000};
}
test('private campus requires single-use email invite and credentials',async t=>{
 const {account,env}=await server(t,false),a=await account();
 assert.equal((await a('state')).items.length,0);
 await a('sample',{role:'moderator'},403);
 const email='test@campus.example',p={name:'Test user',email,password:'A test password-5!'};
 await a('register',p,403);
 const code=execFileSync(process.execPath,['src/invite.js',email,'--admin'],{env}).toString().trim().split('\n').pop();
 await a('register',{...p,code,email:'x@campus.example'},403);
 await a('register',{...p,code});assert.equal((await a('state')).me.admin,1);
 await a('logout',{});await a('register',{...p,code},403);
 await a('login',{...p,password:'wrong password'},401);
 await a('login',p);assert.equal((await a('state')).me.email,email);
 await a('profile',{name:'Profile test',about:'Hello'},403,'https://different.example');
});
test('rental, double-booking prevention, two handovers, replay and rating',async t=>{
 const {account}=await server(t),s=await account('student'),o=await account('owner'),m=await account('moderator');
 const {id}=await s('request',booking());
 assert.equal((await o('state')).orders[0].fee,270);
 assert.equal((await s('state')).orders[0].deposit,300);
 await s('change',{op:'approve',id},403);
 await o('change',{op:'approve',id});
 await m('request',booking(),409);
 const first=await s('change',{op:'code',id});
 assert.equal(first.qr.length,21);
 await o('change',{op:'confirm',id,inspect:true,code:'000000'},400);
 await o('change',{op:'confirm',id,inspect:true,code:first.code});
 await o('change',{op:'confirm',id,inspect:true,code:first.code},400);
 assert.equal((await s('state')).orders[0].status,'active');
 const back=await s('change',{op:'code',id});
 await o('change',{op:'confirm',id,inspect:true,code:back.code});
 await s('review',{id,rating:5,body:'Quick pickup'});
 await s('review',{id,rating:5},400);
 assert.equal((await o('state')).reviews.length,1);
});
test('negotiated sale closes listing and competing offers',async t=>{
 const {account}=await server(t),s=await account('student'),o=await account('owner'),m=await account('moderator');
 const {id}=await s('request',{...booking(3,'sell'),offer:400});
 await m('request',{...booking(3,'sell'),offer:390});
 await o('change',{id,op:'counter',offer:420});
 await s('change',{id,op:'approve'});
 const {code}=await s('change',{id,op:'code'});
 await o('change',{id,op:'confirm',code,inspect:true});
 const state=await s('state');assert.equal(state.orders[0].fee,420);
 assert.equal(state.items.find(i=>i.id===3).status,'sold');
 assert.equal((await m('state')).orders[0].status,'declined');
});
test('chat privacy, saved list, moderation and case reply',async t=>{
 const {account}=await server(t),s=await account('student'),o=await account('owner'),m=await account('moderator');
 await s('chat',{to:2,item:1,body:'Available?'});
 assert.equal((await o('state')).messages[0].body,'Available?');
 assert.equal((await m('state')).messages.length,0);
 await s('save',{id:1,on:true});assert.deepEqual((await s('state')).saved,[1]);
 const {id}=await s('case',{item:1,body:'Check this listing.'});
 await o('admin',{op:'resolve',id,reply:'Looks good'},403);
 await m('admin',{op:'resolve',id,reply:'Checked this item'});
 assert.equal((await s('state')).cases[0].status,'closed');
 await m('admin',{op:'block',id:1});await s('request',booking(),400);
});
test('group requests roll back as a unit and urgent offers create bookings',async t=>{
 const {account}=await server(t),s=await account('student'),o=await account('owner');
 const p={...booking(),title:'Lab kit',items:[{id:2,mode:'rent',total:300},{id:9,mode:'rent',total:999}]};
 await s('kit',p,409);assert.equal((await s('state')).orders.length,0);
 p.items[1].total=110;await s('kit',p);
 assert.equal((await s('state')).orders.length,2);
 const {id}=await s('need',{title:'Camera',spot:'Arts',deadline:Date.now()+3600000,budget:200});
 await o('offer',{need:id,item:6});const offer=(await s('state')).offers[0].id;
 await s('close',{id,offer,total:980});
 assert.equal((await s('state')).orders.length,3);
});


const jpeg=Buffer.from(fs.readFileSync(path.join(__dirname,'fixture.jpg.b64'),'utf8'),'base64');
test('private photos, edit permissions, publication and archiving',async t=>{
 const {account}=await server(t),s=await account('student'),o=await account('owner'),guest=await account();
 await guest('photo',jpeg,401);await s('photo',Buffer.from('not an image'),400);
 const {url}=await s('photo',jpeg);
 assert.equal((await o.get(url)).status,404);
 const listing={title:'Reading light',category:'Hostel',description:'Compact light with USB cable.',photos:[url],spot:'Library',condition:'Good',mode:'rent',price:35,deposit:100,maxdays:5};
 await o('item',listing,400);const {id}=await s('item',listing);
 assert.equal((await o.get(url)).status,200);
 assert.equal((await guest.get(url)).status,401);
 assert.ok(!(await guest('state')).items.some(i=>i.id===id));
 await o('item',{...listing,id},403);
 await s('item',{...listing,id,price:45});
 assert.equal((await o('state')).items.find(i=>i.id===id).price,45);
 const {id:order}=await o('request',booking(id));
 await s('item',{...listing,id},409);await s('status',{id,status:'archived'},400);
 await o('change',{op:'cancel',id:order});await s('status',{id,status:'archived'});
 await o('request',booking(id),400);
 assert.equal((await (await account('student')).get(url)).status,200);
});
test('free loan, disputed return, resolution and evidence access',async t=>{
 const {account}=await server(t),s=await account('student'),o=await account('owner'),m=await account('moderator'),newcomer=await account();
 await newcomer('register',{name:'Another member',email:'third@campus.example',password:'A long password-5!'});
 const ask=booking(4,'free');ask.end=ask.start+86400000;
 const {id}=await s('request',ask);
 assert.equal((await o('state')).orders[0].fee,0);
 await o('change',{op:'approve',id});
 const {code}=await s('change',{op:'code',id}),{url}=await o('photo?evidence=1',jpeg);
 await o('change',{op:'confirm',id,code,inspect:true,photo:url});
 assert.equal((await s.get(url)).status,200);
 assert.equal((await newcomer.get(url)).status,404);
 const issue=await s('case',{booking:id,body:'Damage to handle'});
 await s('change',{op:'code',id},400);
 await m('admin',{op:'restrict',id:2},400);
 assert.equal((await newcomer('state')).cases.length,0);
 await m('admin',{op:'resolve',id:issue.id,reply:'Checked condition with the owner.'});
 const fresh=await s('change',{op:'code',id});
 await o('change',{op:'confirm',id,code:fresh.code,inspect:true});
 assert.equal((await s('state')).orders[0].status,'completed');
});
test('revocation, stale tabs, suspension and deleted account sessions',async t=>{
 const {account}=await server(t),s=await account('student'),other=await account('student'),admin=await account('moderator');
 assert.equal((await s.as(2,'save',{id:3,on:true})).status,409);
 assert.deepEqual((await s('state')).saved,[]);
 assert.equal((await s.as(1,'save',{id:3,on:true})).status,200);
 await s('revoke',{});assert.equal((await other('state')).me,null);
 await admin('admin',{op:'restrict',id:1});assert.equal((await s('state')).me,null);
 await s('sample',{role:'student'},403);await admin('admin',{op:'restrict',id:1});
 await s('sample',{role:'student'});await s('delete',{confirm:'DELETE'});
 assert.equal((await s('state')).me,null);await admin('admin',{op:'restrict',id:1},400);
});
test('handover code attempt limit, regeneration and cancellation',async t=>{
 const {account}=await server(t),s=await account('student'),o=await account('owner');
 const {id}=await s('request',booking());await o('change',{id,op:'approve'});
 const {code}=await s('change',{id,op:'code'});
 for(let n=0;n<5;n++)await o('change',{id,op:'confirm',code:'000000',inspect:true},400);
 await o('change',{id,op:'confirm',code,inspect:true},400);
 const fresh=await s('change',{id,op:'code'});await s('change',{id,op:'cancel'});
 await o('change',{id,op:'confirm',code:fresh.code,inspect:true},400);
 assert.equal((await o('state')).orders[0].status,'cancelled');
});
test('private database persists through restart and cannot open in sample mode',async t=>{
 const {account,env}=await server(t,false),s=await account();
 const email='invite@campus.example',args={name:'Member',email,password:'Secure campus password-5!'};
 const code=execFileSync(process.execPath,['src/invite.js',email],{env}).toString().trim().split('\n').pop();
 await s('register',{...args,code});
 const {url}=await s('photo',jpeg);
 await s('item',{title:'Lab toolbox',category:'Lab & tools',mode:'sell',condition:'Good',description:'Metal tool case',price:125,photos:[url],spot:'Gate'});
 const count=execFileSync(process.execPath,['-e',"console.log(require('./src/db').one('SELECT COUNT(*) n FROM items').n)"],{env});
 assert.equal(Number(count),1);
 const {spawnSync}=require('node:child_process');
 const other=spawnSync(process.execPath,['server.js','--demo'],{env,timeout:5000});
 assert.equal(other.status,1);assert.match(other.stderr.toString(),/separate DATA_DIR/);
});

test('replacing a cancelled kit part keeps other approvals and checks the new total',async t=>{
 const {account}=await server(t),s=await account('student'),o=await account('owner'),m=await account('moderator');
 const kit={...booking(),title:'Lab kit',items:[{id:2,mode:'rent',total:300},{id:9,mode:'rent',total:110}]};
 const {ids:[first,second]}=await s('kit',kit);
 await m('change',{id:first,op:'approve'});
 await o('change',{id:second,op:'cancel'});
 const swap={id:second,item:13,total:155};
 await o('replace',swap,403);
 await s('replace',{...swap,total:110},409);
 const {id}=await s('replace',swap);await s('replace',swap,409);
 const {orders}=await s('state'),get=x=>orders.find(v=>v.id===x);
 assert.equal(get(first).status,'approved');assert.equal(get(second).replacement,id);
 assert.equal(get(id).kit,get(first).kit);assert.equal(get(id).start,get(second).start);
 assert.equal(get(id).fee+get(id).deposit,155);assert.equal(get(id).status,'pending');
});

test('student invites, no privilege escalation, single-use recovery and session invalidation',async t=>{
 const {account,env}=await server(t,false),admin=await account(),s=await account(),browser=await account();
 const cli=(email,flag)=>execFileSync(process.execPath,['src/invite.js',email,flag],{env}).toString().trim().split('\n').pop();
 const creator='coordinator@school.test',email='student@school.test',password='Original password-5!';
 await admin('register',{name:'Coordinator',email:creator,password,code:cli(creator,'--admin')});
 const invitation=await admin('invite',{email,admin:true});
 await s('register',{name:'Student',email,password,code:invitation.code});
 assert.equal((await s('state')).me.admin,0);
 await s('invite',{email:'wrong@school.test'},403);
 const reset={email,password:'Changed long password-5!',code:cli(email,'--reset')};
 await browser('reset',reset);assert.equal((await s('state')).me,null);
 await s('reset',reset,403);await s('login',{email,password},401);
 await s('login',reset);assert.equal((await s('state')).me.email,email);
});
