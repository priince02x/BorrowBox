import {matchRequests} from './matching.js';
// Browser-only fictional inventory. No campus sessions or network writes.
const inventory=[
 [16,'Studio headphones','Electronics','rent',90,300,'Library steps',2,'Wireless over-ear headphones in ivory. Hard case and USB-C cable included. Please check both ear cups before pickup.',2400],
 [2,'Arduino Uno R3','Lab & tools','rent',50,150,'Innovation lab',3,'USB cable included. Tested with a basic LED circuit.'],
 [4,'Engineering textbooks','Books','sell',450,0,'South gate',2,'Three reference books with light pencil marks in the first volume.'],
 [6,'Badminton set','Sports','free',0,0,'Sports hall',2,'Two rackets and a shuttlecock. Please bring back the full set.'],
 [7,'City bicycle','Sports','rent',75,500,'East gate',3,'Single speed campus bicycle with bell and lock.'],
 [1,'35mm film camera','Cameras','rent',180,800,'Arts block',2,'Manual focus body with a 50mm lens. Bring your own roll of film.'],
 [0,'Scientific calculator','Lab & tools','rent',40,250,'Library steps',2,'Scientific functions, statistics and a slide cover. Supports shared study slots.'],
 [5,'Anglepoise desk lamp','Hostel','sell',360,0,'Student centre',3,'Adjustable metal reading light in sunshine yellow.'],
 [8,'Ultrasonic sensor','Lab & tools','rent',20,50,'Lab entrance',2,'HC-SR04 module with four pins.'],
 [9,'Breadboard & wires','Lab & tools','rent',25,50,'Student centre',3,'400 tie points and ten jumper wires.'],
 [10,'Camera tripod','Cameras','rent',50,150,'Arts block',2,'Lightweight tripod with quick release plate.'],
 [11,'Navy blazer','Clothing','sell',950,0,'East gate',3,'Size M, worn twice. Try before buying.'],
 [8,'HC-SR04 ultrasonic sensor','Lab & tools','rent',35,50,'Student centre',3,'Ultrasonic sensor available with the wired breadboard.']
];

export function createSample(){
 const now=Date.now(),objectURLs=new Set();
 const members=['User','Riya','Kabir'].map((name,i)=>({name,id:i+1,admin:0,joined:now,verification:'verified',completed:i*5,returns:i*2,ontime:i*2,about:'Student · Practice campus',branch:'Computer Science',grad:2029}));
 const data={campus:'Practice campus',demo:true,sample:true,hosted:true,me:{...members[0],email:'user@example.test',alerts:true},members,
  items:inventory.map(([pic,title,category,mode,price,deposit,spot,owner,description,buy=0],i)=>({
   id:i+1,title,category,mode,price,deposit,spot,owner,description,buy,status:'live',condition:'Good',maxdays:mode==='free'?2:14,created:now-i*1000,relay:pic===0,
   photos:(pic===16?[16,17,18]:[pic]).map(p=>'/media/'+p+'.webp')
  })),reviews:[],notices:[],messages:[],slots:[],saved:[],sessions:[{}],needs:[],offers:[],orders:[],cases:[],audit:[]};
 // Fictional examples use the same alert filter and views as campus accounts.
 const day=86400000;
 data.items.push({...data.items[1],id:14,title:'Arduino starter board',owner:1,reference_price:680,accessories:'USB cable'});
 data.me.match_alerts=0;
 const book={mode:'rent',owner:2,guest:1,spot:'Library steps',fee:40,deposit:250,created:now-day,updated:now-day,kit:'',status:'completed',start:now-day,end:now-3600000};
 data.orders=[
  {...book,id:1,item:1,fee:90,deposit:300,reference_price:2400},
  {...book,id:2,item:14,guest:3,owner:1,fee:50,deposit:150,spot:'Innovation lab'},
  {...book,id:3,item:7,status:'approved',accessories:'Slide cover',reference_price:850,start:now,end:now+3600000,updated:now}
 ];
 data.slots=[{item:7,start:now,end:now+3600000,status:'approved',mode:'rent'}];
 data.relays=[{outgoing:80,incoming:3,meet:now,finish:now+3600000,sender:3,receiver:1,offered:now,approved:now-60000,parts:'["Slide cover"]'}];
 data.needs=['Arduino board','Soldering iron','Arduino starter board','Tripod'].map((title,j)=>({id:j+1,user:j%2+2,category:j===3?'Cameras':'Lab & tools',title,budget:80,spot:'Library steps',created:now-j*60000,deadline:now+3600000,status:'open'}));
 data.needs.push(...['Arduino Uno','Multimeter','Camera','Camera tripod','Microscope','USB microscope','Jumper wires','Hot glue gun'].map((title,j)=>({id:j+5,user:2,category:title.startsWith('Camera')?'Cameras':'Lab & tools',title,created:now-day*2,deadline:now-day,status:'open'})));
 const read=()=>{
  const out=structuredClone(data),clock=Date.now();
  out.demand=[...new Set(out.needs.map(n=>n.category))].map(category=>{
   const rows=out.needs.filter(n=>n.category===category),active=rows.filter(n=>n.status==='open'&&n.deadline>clock).length;
   return {category,active,missed:rows.length-active};
  });
  out.needs=out.needs.filter(n=>n.user===1||n.status==='open'&&n.deadline>clock);
  matchRequests(out,clock);
  return out;
 };
 const request=(b,kit='')=>{
  const i=data.items.find(i=>i.id===b.item),id=data.orders.length+1;
  if(!i)throw Error('Listing unavailable.');
  const fee=b.mode==='sell'?b.offer:i.price*Math.ceil((b.end-b.start)/86400000);
  if(!Number.isFinite(fee)||b.start<Date.now()-300000||fee<0)throw Error('Check pickup time and price.');
  data.orders.unshift({...b,owner:i.owner,id,kit,guest:1,spot:i.spot,status:'pending',created:Date.now(),updated:Date.now(),fee,deposit:b.mode==='sell'?0:i.deposit,end:b.end||b.start+3600000});
  return {id};
 };
 return (op,b)=>{
  switch(op.split('?')[0]){
   case 'state':return read();
   case 'matches':data.me.match_alerts=+b.on;break;
   case 'offer':data.offers.push({...b,id:data.offers.length+1,owner:1});break;
   case 'relay':{
    const relay=data.relays[0];
    if(!relay)throw Error('This handoff is over.');
    if(b.op==='receive'&&b.inspect){
     const o=data.orders.find(r=>r.id===relay.incoming);
     Object.assign(o,{status:'active',picked:Date.now(),pickup_parts:relay.parts});
     data.slots[0].status='active';
    }
    data.relays=[];break;
   }
   case 'save':data.saved=b.on?[...new Set([...data.saved,b.id])]:data.saved.filter(x=>x!==b.id);break;
   case 'request':return request(b);
   case 'kit':return {ids:b.items.map(i=>request({...b,item:i.id,mode:i.mode},'sample').id)};
   case 'change':if(b.op==='cancel'){data.orders.find(o=>o.id===b.id).status='cancelled';break}throw Error('Practice requests cannot be collected.');
   case 'read':if(b.matches)data.me.match_seen=JSON.stringify(b.matches);break;
   case 'chat':data.messages.push({id:data.messages.length+1,item:b.item,sender:1,recipient:b.to,body:b.body,created:Date.now(),seen:1});break;
   case 'need':data.needs.unshift({...b,id:data.needs.length+1,user:1,status:'open',created:Date.now()});break;
   case 'close':data.needs.find(n=>n.id===b.id).status='closed';break;
   case 'logout':
    for(const url of objectURLs)URL.revokeObjectURL(url);
    objectURLs.clear();break;
   case 'photo':{
    const url=URL.createObjectURL(b);objectURLs.add(url);return {url};
   }
   case 'item':{
    const id=b.id||data.items.length+1;
    const old=data.items.find(i=>i.id===id);
    for(const url of old?.photos||[])if(!b.photos.includes(url)&&objectURLs.delete(url))URL.revokeObjectURL(url);
    data.items=data.items.filter(i=>i.id!==id);
    data.items.unshift({...b,id,owner:1,created:Date.now(),status:'live'});
    return {id};
   }
   case 'status':data.items.find(i=>i.id===b.id).status=b.status;break;
   case 'profile':data.me.about=b.about;data.members[0].about=b.about;data.me.alerts=b.alerts;break;
   default:throw Error('This action needs a real campus account.');
  }
  return {};
 };
}
