// Private, pair-specific image anomaly detection. No remote model or uploads.
// Compare local colour and texture after exposure and small translation correction.
// A k-nearest-neighbours model scores each tile against the other tiles in this pair.
const side=192,cell=12;
function preprocess(img){
 const data=new Float32Array(side*side*3);
 let sum=0,sq=0;
 for(let j=0,i=0;j<img.length;j+=4,i+=3){
  const l=.299*img[j]+.587*img[j+1]+.114*img[j+2];
  data[i]=l;data[i+1]=img[j]-l;data[i+2]=img[j+2]-l;
  sum+=l;sq+=l*l;
 }
 const avg=sum/(side*side),dev=Math.sqrt(Math.max(0,sq/(side*side)-avg*avg));
 for(let i=0;i<data.length;i+=3)data[i]=(data[i]-avg)*40/Math.max(dev,18);
 return {data,dev,avg};
}
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
export function comparePair(before,after){
 const a=preprocess(before),b=preprocess(after);
 const retry=reason=>({reason,flags:[]});
 if([a,b].some(f=>f.dev<9||f.avg<18||f.avg>240))return retry('Too little detail. Try brighter, evenly lit photos.');
 let best=Infinity,offset=0;
 for(let dy=-6;dy<=6;dy++)for(let dx=-6;dx<=6;dx++){
  let err=0;
  const shift=(dy*side+dx)*3;
  for(let y=8;y<side-8;y+=3)for(let x=8;x<side-8;x+=3){
   const j=(y*side+x)*3;
   err+=Math.min(65,Math.abs(a.data[j+shift]-b.data[j]));
  }
  if(err<best){best=err;offset=shift}
 }
 const tiles=[];
 for(let y=0;y<side;y+=cell)for(let x=0;x<side;x+=cell){
  let tone=0,colour=0,edge=0,high=0,n=0;
  for(let v=Math.max(y,7);v<Math.min(y+cell,side-7);v++)
   for(let u=Math.max(x,7);u<Math.min(x+cell,side-7);u++){
    const i=(v*side+u)*3,j=i+offset,d=a.data[j]-b.data[i];
    tone+=Math.abs(d);
    colour+=(Math.abs(a.data[j+1]-b.data[i+1])+Math.abs(a.data[j+2]-b.data[i+2]))/2;
    edge+=(Math.abs(d-a.data[j+3]+b.data[i+3])+Math.abs(d-a.data[j+side*3]+b.data[i+side*3]))/2;
    high+=Math.abs(d)>38?45:0;
    n++;
   }
  const vector=[tone/n,colour/n,edge/n,high/n];
  tiles.push({x,y,vector,delta:Math.hypot(...vector)});
 }
 const baseline=median(tiles.map(t=>t.delta));
 if(baseline>19||tiles.filter(t=>t.delta>32).length>tiles.length*.32)return retry('The angle, lighting or scene changed too much. Match the pickup photo and try again.');
 const spread=median(tiles.map(t=>Math.abs(t.delta-baseline)));
 // Score each pair once. Only the 25 nearest distances (including self)
 // affect the result. Keep squared values until the final threshold.
 const k=25,nearest=tiles.map(()=>new Float64Array(k).fill(Infinity));
 function insert(row,value){
  if(value>=row[k-1])return;
  let j=k-1;
  while(j>0&&row[j-1]>value){row[j]=row[j-1];j--}
  row[j]=value;
 }
 for(let i=0;i<tiles.length;i++){
  const a=tiles[i].vector;
  insert(nearest[i],0);
  for(let j=i+1;j<tiles.length;j++){
   const b=tiles[j].vector;
   const r=(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2+(a[3]-b[3])**2;
   insert(nearest[i],r);insert(nearest[j],r);
  }
  tiles[i].score=Math.sqrt(nearest[i][k-1]);
 }
 const typical=median(tiles.map(t=>t.score));
 const flags=tiles.filter(t=>t.delta>Math.max(16,baseline+5*spread)&&t.score>Math.max(10,typical*3)).map(t=>({x:t.x/side,y:t.y/side,size:cell/side}));
 if(flags.length>45)return retry('Too many areas changed to isolate a reliable difference. Check both photos manually.');
 return {flags};
}
export function inspectImages(first,last){
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=side;
 const context=canvas.getContext('2d',{willReadFrequently:true});
 const snapshot=image=>{
  context.fillStyle='#fff';context.fillRect(0,0,side,side);
  context.drawImage(image,0,0,side,side);
  return context.getImageData(0,0,side,side).data;
 };
 const ratio=i=>(i.naturalWidth||i.width)/(i.naturalHeight||i.height);
 if(Math.abs(Math.log(ratio(first)/ratio(last)))>.12)return {flags:[],reason:'Use matching orientation and framing for both photos.'};
 return analysePair(snapshot(first),snapshot(last));
}

// Keep the scoring loop off the animation thread where workers are available.
// Use a single bounded job and release its memory on every exit path.
export async function analysePair(before,after){
 if(typeof Worker==='undefined')return comparePair(before,after);
 let worker,limit;
 try{
  worker=new Worker(new URL('./condition-worker.js',import.meta.url),{type:'module'});
  return await new Promise((resolve,reject)=>{
   worker.onmessage=e=>resolve(e.data);
   worker.onerror=e=>{e.preventDefault();reject()};
   worker.onmessageerror=()=>reject();
   limit=setTimeout(reject,10000);
   worker.postMessage({before,after});
  });
 }catch{return comparePair(before,after)}
 finally{clearTimeout(limit);worker?.terminate()}
}
