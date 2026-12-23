// Execute the browser module with disposable DOM, media and network doubles.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {createSample}=require('../public/sample.js');
const icons=fs.readFileSync('public/sprites.js','utf8').replace('export default','const sprites=');
const source=fs.readFileSync('public/app.js','utf8').replace(/^import[^\n]+/,icons).replace(/\nstart\(\);\s*$/,'');
function runtime(){
 const intervals=new Map(),objects=new Set(),listeners={},streams=[],queries={},groups={};
 let id=0,fetches=0;
 const bind=(type,fn)=>(listeners[type]??=[]).push(fn);
 const element=()=>({addEventListener:bind,classList:{toggle(){}},isConnected:true,dataset:{},querySelector:()=>null,querySelectorAll:()=>[]});
 const modal=queries['#modal']={...element(),close(){this.open=false},showModal(){this.open=true}};
 const video=queries['#scan']={...element(),async play(){},pause(){}};
 const root=queries['#root']=element();
 queries['#toast']=element();
 queries['meta[name=campus-api]']={content:'https://campus.example'};
 const document={body:element(),addEventListener:bind,querySelector:q=>queries[q]||null,querySelectorAll:q=>groups[q]||[],createElement:element};
 const mediaDevices={async getUserMedia(){
  const videoTrack={stopped:false,stop(){this.stopped=true}};
  streams.push(videoTrack);
  return {getTracks:()=>[videoTrack]};
 }};
 const window={addEventListener:bind,BarcodeDetector:class{async detect(){return []}}};
 const ctx=vm.createContext({document,window,BarcodeDetector:window.BarcodeDetector,navigator:{mediaDevices,onLine:true},
  scrollTo(){},scrollY:0,location:{hash:'#home'},console,MutationObserver:class{observe(){}},
  URL:{createObjectURL(){const key='blob:'+(++id);objects.add(key);return key},revokeObjectURL(k){objects.delete(k)}},
  setInterval(fn,delay){intervals.set(++id,{fn,delay});return id},clearInterval(n){intervals.delete(n)},
  setTimeout(){},clearTimeout(){},fetch:async()=>{fetches++;return {ok:true,blob:async()=>new Blob(['test'])}}
 });
 vm.runInContext(source,ctx);
 const run=snippet=>vm.runInContext(snippet,ctx);
 ctx.data=createSample()('state');
 run("me=data.me;d=data;route='home';args=[];session='test'");
 return {intervals,objects,streams,queries,groups,video,root,modal,ctx,run,fetches:()=>fetches,listeners};
}
test('Starting the scanner twice and closing releases every camera and scan timer',async()=>{
 const {run,streams,intervals}=runtime();
 const baseline=intervals.size;
 for(let i=0;i<5;i++)await run('scan()');
 run('close()');
 assert.equal(streams.filter(t=>!t.stopped).length,0);
 assert.equal(intervals.size,baseline);
});
test('Scanner releases a stream on playback failure and ignores late permission results',async()=>{
 const {run,video,streams}=runtime();
 video.play=async()=>{throw Error('Playback unavailable')};
 await assert.rejects(run('scan()'));
 assert.equal(streams[0].stopped,true);
 video.play=async()=>{};
 const late=run('scan()');
 run('close()');await late;
 assert.equal(streams[1].stopped,true);
});
test('Image fetches coalesce and session cleanup releases private URLs',async()=>{
 const {ctx,run,objects,fetches}=runtime();
 ctx.images=Array.from({length:8},()=>({dataset:{photo:'/photo/'+'a'.repeat(64)},isConnected:true}));
 await run('Promise.all(images.map(loadPhoto))');
 assert.equal(fetches(),1);assert.equal(objects.size,1);
 assert.ok(ctx.images.every(el=>el.src===ctx.images[0].src));
 run('forgetPhotos()');assert.equal(objects.size,0);
});
test('A photo that finishes after navigation is not retained by the cache',async()=>{
 const {run,objects}=runtime();
 await run("const gone={dataset:{photo:'/photo/'+'a'.repeat(64)},isConnected:true};const result=loadPhoto(gone);gone.isConnected=false;result");
 assert.equal(objects.size,0);
});
test('Upload releases its bitmap if a canvas context fails',async()=>{
 const {ctx,run}=runtime();
 let closed=0;
 ctx.createImageBitmap=async()=>({width:20,height:20,close(){closed++}});
 ctx.document.createElement=()=>({getContext(){return null}});
 await assert.rejects(run("upload({size:80,type:'image/jpeg'})"));
 assert.equal(closed,1);
});
test('Closed or expired handover code has no recurring work',async()=>{
 const {run,queries,intervals}=runtime(),baseline=intervals.size;
 queries['#expiry']={isConnected:true};
 await run("call=async()=>({qr:[[true]],code:'123456',until:Date.now()-1000});showCode(3)");
 assert.match(queries['#expiry'].textContent,/Expired/);
 assert.equal(intervals.size,baseline);
});
test('Missing items and incomplete kit records render a fallback instead of crashing',()=>{
 const {ctx,run}=runtime();
 ctx.data.orders[0].kit='car';
 ctx.data.orders[1].kit='car';
 ctx.data.items=ctx.data.items.filter(i=>i.id!==14);
 assert.doesNotThrow(()=>run("args=['1'];booking()"));
 assert.match(run("args=['2'];booking()"),/Page unavailable/);
});
test('Navigation, dialogs and select options have distinct IDs and values',()=>{
 const {run,ctx,modal}=runtime();
 const verify=(label,html)=>{
  const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size,label+' IDs');
  for(const m of html.matchAll(/<select\b[^>]*>([\s\S]*?)<\/select>/g)){
   const values=[...m[1].matchAll(/<option value="([^"]*)"/g)].map(o=>o[1]);
   assert.equal(values.length,new Set(values).size,label+' options');
  }
  for(const f of html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g)){
   const names=[...f[1].matchAll(/\sname="([^"]+)"/g)].map(m=>m[1]);
   assert.equal(names.length,new Set(names).size,label+' field names');
  }
 };
 ctx.data.cases=[1,2].map(id=>({id,booking:id,status:'open',before:'/photo/x',after:'/photo/y',created:Date.now()}));
 const groups=[
  [null,'welcome signin join recovery admin setup compare safety faq how'],
  [ctx.data.me,'home explore saved list list/14 item/1 item/1/sell item/4 item/6 kit compare urgent insights photos relay activity activity/listings order/1 order/2 order/3 chat/1/2 inbox notifications profile/2 account help'],
  [{...ctx.data.me,admin:1},'admin admin/verification admin/reports admin/cases admin/students admin/transactions admin/listings admin/audit admin/security']
 ];
 for(const [viewer,pages] of groups){
  ctx.viewer=viewer;
  for(const page of pages.split(' ')){
   ctx.page=page;
   const html=run("me=viewer;[route,...args]=page.split('/');nav()+views[route]()+dock()");
   verify(page,html);
   run("more()");verify(page+' menu',html+modal.innerHTML);
   if(page==='account')for(const op of ['editPassword','backup','editContact']){
    run("credentialDialog('"+op+"')");verify(op,html+modal.innerHTML);
   }
   if(page==='order/3'){run("orderDialog(3,'confirm')");verify(page+' confirmation',html+modal.innerHTML)}
  }
 }
});

test('Save changes only the heart, retains the search, and ignores repeated clicks',async()=>{
 const {run,root,groups,ctx}=runtime();
 let writes=0,requests=0;
 Object.defineProperty(root,'innerHTML',{set(){writes++}});
 ctx.send=async()=>{requests++;return {}};
 const btn={classList:{toggle(_,v){btn.on=v}},setAttribute(k,v){btn[k]=v}};
 groups['[data-do="save:1"]']=[btn];
 run('call=send');
 await run("Promise.all([click('save:1'),click('save:1')])");
 assert.equal(writes,0);assert.equal(requests,1);
 assert.deepEqual([...run('d.saved')],[1]);
 assert.equal(btn.on,true);assert.equal(btn['aria-label'],'Remove from saved');
 await run("click('save:1')");
 assert.equal(run('d.saved.length'),0);assert.equal(btn.on,false);
 assert.equal(writes,0);
});
test('No home re-render for messages, notices and unrelated data. Polls never overlap',async()=>{
 const {run,root,ctx}=runtime();
 let writes=0,requests=0;
 Object.defineProperty(root,'innerHTML',{set(){writes++}});
 ctx.data.sample=false;
 const next=structuredClone(ctx.data);
 next.messages.push({sender:2,recipient:1,body:'Hi',item:1});
 next.notices.push({id:44,text:'Update',seen:0});
 next.needs.push({id:43,title:'Book'});
 ctx.fetchNext=async()=>{requests++;return next};
 run("call=fetchNext;render()");
 await run("Promise.all([poll(),poll(),poll()])");
 assert.equal(requests,1);assert.equal(writes,1);
 ctx.updated=structuredClone(next);ctx.updated.items[0].title='Changed item';
 run("const old=d;d=updated;refreshPage(old,false)");
 assert.equal(writes,2);
 run("refreshPage(old,false)");
 assert.equal(writes,2);
});
test('Countdown only runs while there is a visible active timer',()=>{
 const {run,intervals,groups}=runtime();
 const baseline=intervals.size;
 const el={dataset:{timer:Date.now()+180000},isConnected:true};
 groups['[data-timer]']=[el];
 for(let i=0;i<100;i++)run('startCountdown()');
 assert.equal(intervals.size,baseline+1);
 el.dataset.timer=Date.now()-5000;
 [...intervals.values()].find(t=>t.delay===1000).fn();
 assert.equal(el.textContent,'Expired');assert.equal(intervals.size,baseline);
});
test('Changing another conversation does not repaint the current chat or mark it read',()=>{
 const {run,ctx,queries}=runtime();
 let writes=0;
 const box=queries['#messages']={set innerHTML(v){writes++}};
 ctx.data.messages=[{body:'hello',item:1,sender:2,recipient:1,created:Date.now(),seen:1}];
 run("route='chat';args=['1','2'];updateThread()");
 assert.equal(writes,1);
 ctx.data.messages.push({item:2,sender:3,recipient:1,body:'bye',created:Date.now()});
 run('updateThread()');
 assert.equal(writes,1);
 ctx.data.messages.push({item:1,sender:1,recipient:2,body:'ok',created:Date.now()});
 run('updateThread()');assert.equal(writes,2);
 delete queries['#messages'];assert.doesNotThrow(()=>run('updateThread()'));
});
test('Photo cache releases old pages without keeping detached images',async()=>{
 const {run,groups,objects}=runtime();
 for(let i=0;i<40;i++){
  const img={dataset:{photo:'/photo/'+i.toString(16).padStart(64,'0')},isConnected:true};
  groups['img[data-photo]']=[img];
  await run("prunePhotos();loadPhoto($$('img[data-photo]')[0])");
  assert.equal(objects.size,1);
 }
 groups['img[data-photo]']=[];
 run('prunePhotos()');
 assert.equal(objects.size,0);
});
test('Practice listing images are released on replacement and logout',()=>{
 const sample=createSample();
 const a=sample('photo',new Blob(['a'])).url,b=sample('photo',new Blob(['b'])).url;
 const {resolveObjectURL}=require('node:buffer');
 const {id}=sample('item',{photos:[a]});
 assert.ok(resolveObjectURL(a));
 sample('item',{id,photos:[b]});assert.equal(resolveObjectURL(a),undefined);
 assert.ok(resolveObjectURL(b));sample('logout');assert.equal(resolveObjectURL(b),undefined);
});
test('A stale detector cannot fill a different dialog or stop a newer scan',async()=>{
 const {run,ctx,intervals,streams,modal}=runtime();
 let release;
 const input={value:''};
 modal.querySelector=()=>input;
 ctx.BarcodeDetector=class{detect(){return new Promise(resolve=>{release=resolve})}};
 await run('scan()');
 const check=[...intervals.values()].find(t=>t.delay===400).fn();
 run('close()');await run('scan()');
 release([{rawValue:'112233'}]);await check;
 assert.equal(input.value,'');assert.equal(streams[1].stopped,false);
 run('close()');assert.ok(streams.every(t=>t.stopped));
});

test('Booking date edits survive a listing being withdrawn on a background refresh',()=>{
 const {queries,run}=runtime();
 queries['[data-form=request]']={start:{value:'2027-01-01'},end:{value:'2027-01-02'}};
 const summary=queries['#summary']={};
 run("args=['1'];d.items=[];breakdown()");
 assert.match(summary.innerHTML,/unavailable/i);
});
test('A slow poll cannot undo a newer save',async()=>{
 const {run,ctx}=runtime();
 let release;
 const old=structuredClone(ctx.data);
 ctx.data.sample=false;old.sample=false;
 ctx.fetchNext=(op)=>op==='save'?{}:new Promise(resolve=>{release=resolve});
 const waiting=run("call=fetchNext;poll()");
 await run("click('save:1')");
 release(old);await waiting;
 assert.deepEqual([...run("d.saved")],[1]);
});
