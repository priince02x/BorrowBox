const {test}=require('node:test');
const assert=require('node:assert/strict');
const {comparePair}=require('../public/condition.js');
function frame(fn){
 const data=new Uint8ClampedArray(192*192*4);
 for(let y=0;y<192;y++)for(let x=0;x<192;x++){
  const j=(y*192+x)*4;
  data.fill(fn(x,y),j,j+3);data[j+3]=255;
 }
 return data;
}
const sample=(x,y)=>60+Math.round(130*(Math.sin(x*.12)*Math.cos(y*.11)+1)*.5);
test('Photo comparison tolerates exposure, small shifts and identical frames',()=>{
 const pic=frame(sample);
 for(const fn of [sample,(x,y)=>sample(x,y)+30,(x,y)=>sample(x+3,y-2)]){
  assert.deepEqual(comparePair(pic,frame(fn)),{flags:[]});
 }
});
test('A local change is highlighted without determining liability',()=>{
 const {flags,reason}=comparePair(frame(sample),frame((x,y)=>x>74&&x<96&&y>50&&y<76?250:sample(x,y)));
 assert.ok(!reason&&flags.length>0&&flags.length<18);
 assert.ok(flags.some(t=>Math.abs(t.x-.42)<.1&&Math.abs(t.y-.32)<.1));
});
test('Unrelated photos or flat frames need human inspection',()=>{
 assert.ok(comparePair(frame(sample),frame(()=>130)).reason);
 assert.ok(comparePair(frame(sample),frame((x,y)=>(x*y)%240)).reason);
});

test('Photo analysis uses a short-lived worker and recovers if worker creation fails',async t=>{
 const {analysePair}=require('../public/condition.js');
 const original=globalThis.Worker;
 t.after(()=>{if(original)globalThis.Worker=original;else delete globalThis.Worker});
 let ended=0;
 globalThis.Worker=class{
  postMessage({before,after}){this.onmessage({data:comparePair(before,after)})}
  terminate(){ended++}
 };
 const a=frame(sample),b=frame((x,y)=>x>20&&x<42&&y>30&&y<56?230:sample(x,y));
 const expected=comparePair(a,b);
 assert.deepEqual(await analysePair(a,b),expected);assert.equal(ended,1);
 globalThis.Worker=class{constructor(){throw Error('Worker unavailable')}};
 assert.deepEqual(await analysePair(a,b),expected);
});
