// Exercise the actual HTML template functions against an isolated campus database.
// Browser layout and interaction checks are separate in ui.cjs.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bb-views-'));
process.env.DATA_DIR=tmp;
process.env.CAMPUS_DOMAIN='';
process.argv.push('--demo');
const {db,run}=require('../src/db');
const {seed}=require('../src/accounts');
const {action,state}=require('../src/market');
seed();
test.after(()=>{db.close();fs.rmSync(tmp,{recursive:true,force:true})});
const spriteSource=fs.readFileSync('public/sprites.js','utf8').replace('export default','const sprites=');
const source=fs.readFileSync('public/app.js','utf8').replace(/^import[^\n]+/,spriteSource).split("document.addEventListener('click'")[0];
const views=()=>{
 const results={innerHTML:'',scrollIntoView(){}};
 const document={querySelector:key=>key==='#kit-results'?results:{addEventListener(){}}};
 const ctx=vm.createContext({document});
 const render=vm.runInContext(source+`
  (data,page,input)=>{
    d=data;me=d.me;[route,...args]=page.split('/');
    if(input){matchKits(input);return options}
    return nav()+views[route]()+dock();
  }`,ctx);
 return {render,results};
};
test('HTML templates render for guests, students, owners and coordinators',()=>{
 const {render}=views();
 const pages=['home','explore','explore/rent','saved','list','item/1','item/1/sell','item/3','item/4','kit','activity','activity/listings','compare','inbox','notifications','urgent','relay','insights','account','profile/1','help','how','safety','faq'];
 for(const [id,routes] of [[null,['welcome','signin','join','recovery','how','faq','safety','explore','item/1']],[1,[...pages,'chat/1/2']],[2,[...pages,'list/1']],[3,[...pages,'admin','admin/students','admin/listings','admin/audit']]]){
  const data=state(id);
  for(const page of routes){
   const html=render(data,page);
   assert.doesNotMatch(html,/undefined|\[object Object\]|NaN|Page unavailable|<svg [^>]+><\/svg>/,page);
   for(const match of html.matchAll(/src="(\/media\/[^"]+)"/g))assert.ok(fs.existsSync('public'+match[1]),match[1]);
  }
 }
});
test('kit comparison separates rent from deposits and offers one fewer stop',()=>{
 const {render,results}=views(),start=Date.now()+3600000;
 const request={recipe:'Parking sensor',parts:'Arduino\nUltrasonic sensor\nBreadboard',owned:'',start:new Date(start).toISOString(),end:new Date(start+86400000).toISOString(),budget:'120'};
 const options=render(state(1),'kit',request);
 assert.equal(options.length,2);
 assert.match(results.innerHTML,/Lowest cost/);assert.match(results.innerHTML,/Fewer pickups/);
 assert.match(results.innerHTML,/₹95/);assert.match(results.innerHTML,/₹110/);
 assert.equal(options[0].items.reduce((s,i)=>s+i.total,0),345);
 const {ids}=action(1,'kit',options[0]);
 action(2,'change',{id:ids[1],op:'cancel'});
 assert.match(render(state(1),'order/'+ids[0]),/Replace Ultrasonic sensor/);
});
test('student content is escaped in listings, profiles and chat',()=>{
 const {render}=views(),text='<img src=x onerror="bad()">';
 run('UPDATE users SET name=? WHERE id=2',text);
 run('UPDATE items SET title=? WHERE id=1',text);
 action(2,'profile',{name:text,about:text});
 action(1,'chat',{item:1,to:2,body:text});
 for(const page of ['home','item/1','profile/2','inbox','chat/1/2']){
  const html=render(state(1),page);
  assert.ok(!html.includes(text));assert.ok(html.includes('&lt;img'),page);
 }
});

test('One estimated purchase per item, every fee, no deposits or missing prices',()=>{
 const calc=vm.runInNewContext(source+'\nsavings',{document:{querySelector:()=>({addEventListener(){}})}});
 const stats=calc([{item:1,fee:20,reference_price:100,deposit:200,created:2},{item:1,fee:10,reference_price:150,created:3},{item:2,fee:70,created:4}]);
 assert.equal(stats.total,70);assert.equal(stats.rows.length,2);assert.equal(stats.covered,1);
 assert.equal(calc([{item:1,fee:120,reference_price:100}]).total,-20);
});
test('Practice login supports alerts, transfer and demand views without writes to campus',async()=>{
 const {render}=views(),{createSample}=await import('../public/sample.js');
 const demo=createSample();
 const view=page=>render(demo('state'),page);
 for(const page of ['home','relay','urgent','insights','photos','order/3','activity','notifications']){
  assert.doesNotMatch(view(page),/undefined|\[object Object\]|NaN|Page unavailable|<svg [^>]+><\/svg>/,page);
 }
 assert.match(view('order/3'),/Confirm receipt/);
 demo('relay',{op:'receive',inspect:true});
 assert.doesNotMatch(view('order/3'),/Confirm receipt/);
 assert.match(view('insights'),/₹2,310/);
 demo('matches',{on:true});
 assert.match(view('notifications'),/Urgent match/);
 assert.match(view('urgent'),/Matches your listing/);
});
