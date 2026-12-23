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
 for(const t of tiles){
  const distances=tiles.map(other=>Math.hypot(...other.vector.map((v,i)=>v-t.vector[i]))).sort((u,v)=>u-v);
  t.score=distances[24];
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
 return comparePair(snapshot(first),snapshot(last));
}
