import {matchRequests} from '../public/matching.js';
// The hosted backend uses the same campus rules as the single-server edition.
// A request buffers writes, then commits them in one revision-checked database batch.
export function marketplace(ctx, QRCode) {
 const {one,all,run,str,num,token,hash,check,issue,cleanEmail,randomInt,sidForCode,legacy}=ctx;
const day=86400000, hour=3600000;
const categories=['Electronics','Books','Lab & tools','Cameras','Hostel','Sports','Clothing','Other'];
const live="('approved','active','disputed')";
const role=async (uid)=>await one('SELECT id,name,email,admin,joined,about,alerts,match_alerts,match_seen,verification,review_note,flagged,flag_note,branch,grad,college,campus_key,phone,(totp IS NOT NULL) AS mfa FROM users WHERE id=? AND suspended=0',uid);
function signal(uid,text,link){
 run('INSERT INTO notices(user,text,link,created) VALUES(?,?,?,?)',uid,text,link,Date.now());
}
function log(uid,text){
 run('INSERT INTO audit(actor,action,created) VALUES(?,?,?)',uid,text,Date.now());
}
const trusted=m=>m&&!m.flagged&&(m.admin||m.verification==='verified');
// The marketplace instance is request-scoped. Only admin moderation may cross campuses.
let viewer;
const campusOf=m=>m?.campus_key||legacy.key;
const sameCampus=m=>m&&campusOf(m)===campusOf(viewer);
async function itemOf(id){
 const row=await one('SELECT * FROM items WHERE id=?',num(id));
 check(row,'Listing unavailable',404);
 if(viewer&&!viewer.moderating){
  const owner=await one('SELECT campus_key FROM users WHERE id=?',row.owner);
  check(sameCampus(owner),'Listing unavailable',404);
 }
 return {...row,photos:JSON.parse(row.photos)};
}
async function uploaded(uid,p,purpose='listing'){
 check(typeof p==='string' && p.startsWith('/photo/') &&
 await one('SELECT id FROM photos WHERE id=? AND owner=? AND purpose=?',p.slice(7),uid,purpose),'Upload your own photo.');
 return p;
}
async function orderOf(id,uid){
 const o=await one('SELECT * FROM orders WHERE id=?',num(id));
 check(o && (o.guest===uid||o.owner===uid),'Booking unavailable.',404);
 return o;
}
async function saveItem(uid,b){
 const old=b.id?await itemOf(b.id):null;
 check(!old||old.owner===uid,'Only the owner can edit this item.',403);
 if(old)check(['live','paused'].includes(old.status)&&!await one(`SELECT 1 FROM orders WHERE item=? AND status IN ('pending','counter','approved','active','disputed')`,old.id),'Finish or decline open requests before editing.',409);
 const {mode,category,condition,photos}=b;
 check(['sell','rent','free'].includes(mode));
 check(categories.includes(category));
 check(['Like new','Good','Fair'].includes(condition));
 check(Array.isArray(photos)&&photos.length>=1&&photos.length<=5,'Include 1–5 photos.');
 for(const p of photos)if(!old?.photos.includes(p))await uploaded(uid,p);
 const extras=[...new Set(str(b.accessories,0,240).split(',').map(v=>v.trim()).filter(Boolean))];
 check(extras.length<=8&&extras.every(v=>v.length<=40),'Include up to eight accessories, each under 41 characters.');
 const values=[str(b.title,3,65),category,str(b.description,5,700),JSON.stringify(photos),str(b.spot,2,55),condition,mode,
 mode==='free'?0:num(b.price,1,100000),mode==='rent'?num(b.deposit,0,100000):0,mode==='rent'?num(b.buy||0,0,100000):0,
 +(!!b.relay&&mode==='rent'),mode==='sell'?1:num(b.maxdays,1,90),extras.join(','),num(b.reference_price||0,0,1000000)];
 if(old){
   run('UPDATE items SET title=?,category=?,description=?,photos=?,spot=?,condition=?,mode=?,price=?,deposit=?,buy=?,relay=?,maxdays=?,accessories=?,reference_price=? WHERE id=?',...values,old.id);
   return {id:old.id};
 }
 const id=run('INSERT INTO items(title,category,description,photos,spot,condition,mode,price,deposit,buy,relay,maxdays,accessories,reference_price,owner,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',...values,uid,Date.now()).lastInsertRowid;
 return {id};
}
async function conflict(item,mode,start,end,except=0){
 return await one(`SELECT id FROM orders WHERE item=? AND id<>? AND status IN ${live}
 AND (mode='sell' OR ?='sell' OR (start<? AND end>?) OR status='disputed' OR (status='active' AND end<=?)) LIMIT 1`,
 item,except,mode,end,start,Date.now());
}
async function request(uid,b,kit=''){
 const i=await itemOf(b.item);
 check(i.status==='live'&&i.owner!==uid&&trusted(await role(i.owner)),'That item is unavailable.');
 const mode=b.mode;
 check(mode===i.mode||(mode==='sell'&&i.buy>0),'That listing type is unavailable.');
 const now=Date.now(), start=num(b.start),end=mode==='sell'?start+hour:num(b.end);
 check(start>=now-5*60000 && start<now+day*180,'Choose a future pickup within six months.');
 check(end>start && end-start<=day*i.maxdays && end>now,'Check the return time and maximum loan period.');
 check(!await conflict(i.id,mode,start,end),'These dates are no longer available.',409);
 check(!await one("SELECT 1 FROM orders WHERE guest=? AND item=? AND status IN ('pending','counter')",uid,i.id),'You already have an open request for this item.',409);
 const fee=mode==='sell'?num(b.offer,1,i.mode==='sell'?i.price:i.buy):Math.ceil((end-start)/day)*i.price;
 const deposit=mode==='rent'?i.deposit:0;
 if(b.total!=null)check(b.total===fee+deposit,'Price changed. Refresh the listing.',409);
 const id=run('INSERT INTO orders(item,guest,owner,mode,start,end,spot,fee,deposit,comment,created,updated,kit,accessories,reference_price) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
 i.id,uid,i.owner,mode,start,end,i.spot,fee,deposit,str(b.comment,0,400),now,now,kit,i.accessories,i.reference_price||i.buy||0).lastInsertRowid;
 signal(i.owner,'New request for '+i.title,'order/'+id);
 return {id};
}
function checkedParts(o,b){
 const list=o.accessories.split(',').filter(Boolean);
 if(!list.length)return null;
 check(Array.isArray(b.parts)&&b.parts.length<=list.length&&b.parts.every(t=>list.includes(t)),'Review the accessories with the other student.');
 return JSON.stringify(list.filter(t=>b.parts.includes(t)));
}
async function change(uid,b){
 const o=await orderOf(b.id,uid),owner=uid===o.owner,i=await itemOf(o.item);
 const other=owner?o.guest:o.owner,now=Date.now(),op=b.op;
 let state;
 if(o.status==='approved'&&op!=='cancel')check(trusted(await role(o.guest))&&trusted(await role(o.owner)),'Pickup paused. Contact support.',403);
 if(['code','confirm'].includes(op))check(!await one('SELECT 1 FROM relays WHERE (outgoing=? OR incoming=?) AND completed IS NULL',o.id,o.id),'Cancel the direct handoff before using an owner code.',409);
 if(op==='cancel'){
   clearRelay(o.id);
   check(['pending','counter','approved'].includes(o.status),'Booking cannot be cancelled now.');
   state=owner?'declined':'cancelled';
   run("UPDATE needs SET booking=NULL,status='open' WHERE booking=? AND deadline>?",o.id,now);
 }else if(op==='counter'){
   check(o.mode==='sell'&&owner&&o.status==='pending','Counteroffer unavailable.');
   run('UPDATE orders SET counter=? WHERE id=?',num(b.offer,1,i.mode==='sell'?i.price:i.buy),o.id);
   state='counter';
 }else if(op==='approve'){
   check((o.status==='pending'&&owner)||(o.status==='counter'&&!owner),'Waiting for the other student.',403);
   check(i.status==='live'&&o.end>now&&trusted(await role(other)),'Request or listing expired.');
   check(!await conflict(o.item,o.mode,o.start,o.end,o.id),'Someone already booked this slot.',409);
   if(o.status==='counter')run('UPDATE orders SET fee=counter WHERE id=?',o.id);
   state='approved';
 }else if(op==='code'){
   check(!owner&&['approved','active'].includes(o.status),'Only the borrower can show a handover code.');
   if(o.status==='approved')check(o.end>now&&now>=o.start-hour,'Pickup opens one hour before your slot.');
   const code=String(randomInt(100000,1000000)),until=now+180000;
   const qr=new QRCode(1,1);qr.addData(code);qr.make();
   run('UPDATE orders SET issued=?,until=?,tries=0 WHERE id=?',await hash(sidForCode(o,code)),until,o.id);
   return {code,until,qr:qr.modules};
 }else if(op==='confirm'){
   check(owner&&['approved','active'].includes(o.status),'This handover is unavailable.');
   check(o.issued&&o.until>now&&o.tries<5,'Ask for a fresh code.');
   if(o.issued!==await hash(sidForCode(o,str(b.code,6,6)))){
     run('UPDATE orders SET tries=tries+1 WHERE id=?',o.id);
     return {error:'Incorrect handover code.'};
   }
   check(b.inspect===true,'Confirm the item condition and money exchanged.');
   const photo=b.photo?await uploaded(uid,b.photo,'evidence'):'';
   if(o.status==='approved'){
     check(o.end>now&&i.status!=='blocked'&&!await one("SELECT 1 FROM orders WHERE item=? AND status IN ('active','disputed')",i.id),'Item is still out or unavailable.');
     run('UPDATE orders SET picked=?,before=?,pickup_parts=? WHERE id=?',now,photo,checkedParts(o,b),o.id);
     state=o.mode==='sell'?'completed':'active';
     if(o.mode==='sell'){
       run("UPDATE items SET status='sold' WHERE id=?",i.id);
       run("INSERT INTO notices(user,text,link,created) SELECT guest,?,'order/' || id,? FROM orders WHERE item=? AND status IN ('pending','counter')",i.title+' has been sold.',now,i.id);
       run("UPDATE orders SET status='declined',updated=? WHERE item=? AND status IN ('pending','counter')",now,i.id);
     }
   }else{
     run('UPDATE orders SET returned=?,after=?,return_parts=? WHERE id=?',now,photo,checkedParts(o,b),o.id);
     state='completed';
   }
 }else check(false,'Unknown action.');
 run('UPDATE orders SET status=?,updated=?,issued=NULL,until=NULL WHERE id=?',state,now,o.id);
 signal(other,i.title+' · '+(state==='counter'?'New counteroffer':state),'order/'+o.id);
 log(uid,`Booking #${o.id} · ${state}`);
 return {id:o.id};
}
function clearRelay(id){
 run('DELETE FROM relays WHERE (outgoing=? OR incoming=?) AND completed IS NULL',id,id);
}
async function handoff(uid,b){
 const now=Date.now(),a=await one('SELECT * FROM orders WHERE id=?',num(b.outgoing));
 const r=await one('SELECT * FROM relays WHERE outgoing=? AND completed IS NULL',b.outgoing);
 const z=await one('SELECT * FROM orders WHERE id=?',num(b.incoming));
 check(a&&z&&a.owner===z.owner&&a.item===z.item&&a.guest!==z.guest&&[a.owner,a.guest,z.guest].includes(uid),'Handoff unavailable.',404);
 check(a.status==='active'&&z.status==='approved'&&a.mode==='rent'&&z.mode==='rent'&&z.start>=a.end&&z.start<=a.end+hour,'Choose adjacent confirmed loans.',409);
 const i=await itemOf(a.item);
 const tell=text=>{
  for(const x of [a.owner,a.guest,z.guest])if(x!==uid)signal(x,i.title+' · '+text,'order/'+(x===z.guest?z.id:a.id));
 };
 if(b.op!=='approve')check(r&&r.incoming===z.id&&r.approved===b.approved,'This handoff has changed.',409);
 if(b.op==='cancel'){
  clearRelay(a.id);
  tell('Direct handoff cancelled. Meet the owner instead.');
  log(uid,'Cancelled handoff #'+a.id);
  return {};
 }
 const members=await Promise.all([a.owner,a.guest,z.guest].map(role));
 check(members.every(m=>trusted(m)&&sameCampus(m))&&i.status==='live'&&i.relay,'This item cannot be passed directly.',403);
 check(now<z.end&&now<=z.start+hour/2,'Handoff window closed. Cancel and meet the owner.');
 if(b.op==='approve'){
  check(a.owner===uid,'Only the owner can approve a handoff.',403);
  check(!r&&!await one("SELECT 1 FROM orders WHERE item=? AND id NOT IN (?,?) AND status IN ('approved','active','disputed') AND start<? AND end>?",a.item,a.id,z.id,z.start,a.end),'Check the next booking.',409);
  run('INSERT INTO relays(outgoing,incoming,approved) VALUES(?,?,?)',a.id,z.id,now);
  run('UPDATE orders SET issued=NULL,until=NULL WHERE id IN (?,?)',a.id,z.id);
  tell('Owner approved a direct handoff at '+a.spot);
 }else{
  check(now>=z.start-hour/2,'Meet within 30 minutes of the next slot.');
  check(b.inspect===true,'Confirm the item, fees and deposit first.');
  if(b.op==='pass'){
   check(uid===a.guest,'Only the current borrower can start.',403);
   check(!r.offered||now>=r.offered+600000,'Waiting for the next borrower.',409);
   const photo=b.photo?await uploaded(uid,b.photo,'evidence'):'';
   run('UPDATE relays SET offered=?,photo=?,parts=? WHERE outgoing=?',now,photo,checkedParts(a,b),a.id);
   signal(z.guest,i.title+' · Inspect and confirm receipt in person.','order/'+z.id);
  }else{
   check(uid===z.guest&&b.op==='receive','Only the next borrower can accept.',403);
   check(r.offered&&r.offered===b.offered&&now<r.offered+600000,'Ask the current borrower to confirm again.',409);
   check(!await one("SELECT 1 FROM orders WHERE item=? AND id<>? AND status IN ('active','disputed')",a.item,a.id),'Resolve other active loans first.',409);
   run("UPDATE orders SET status='completed',returned=?,after=?,return_parts=?,updated=?,issued=NULL,until=NULL WHERE id=?",now,r.photo,r.parts,now,a.id);
   run("UPDATE orders SET status='active',picked=?,before=?,pickup_parts=?,updated=?,issued=NULL,until=NULL WHERE id=?",now,r.photo,r.parts,now,z.id);
   run('UPDATE relays SET completed=? WHERE outgoing=?',now,a.id);
   tell('Direct handoff confirmed by both borrowers.');
  }
 }
 log(uid,'Handoff #'+a.id+' to #'+z.id+' · '+b.op);
 return {};
}
async function sendMessage(uid,b){
 const i=await itemOf(b.item),to=num(b.to);
 const recipient=await role(to);
 check(to!==uid && sameCampus(recipient)&&trusted(recipient) && (i.owner===uid||i.owner===to),'Invalid recipient.');
 if(uid===i.owner)check(await one('SELECT id FROM messages WHERE item=? AND sender=? AND recipient=?',i.id,to,uid)||await one('SELECT id FROM orders WHERE item=? AND guest=?',i.id,to),'This conversation has not started.');
 run('INSERT INTO messages(sender,recipient,item,body,created) VALUES(?,?,?,?,?)',uid,to,i.id,str(b.body,1,1000),Date.now());
 return {};
}
async function support(uid,b){
 const now=Date.now();
 const o=b.booking?await orderOf(b.booking,uid):null;
 const item=o?o.item:b.item?(await itemOf(b.item)).id:null;
 const photo=b.photo?await uploaded(uid,b.photo,'evidence'):'';
 if(o){
   check(['active','completed'].includes(o.status),'Report active or completed exchanges here.');
   check(!await one("SELECT id FROM cases WHERE booking=? AND status='open'",o.id),'A case is already open.');
   clearRelay(o.id);
   if(o.status==='active')run("UPDATE orders SET status='disputed',issued=NULL WHERE id=?",o.id);
   signal(o.guest===uid?o.owner:o.guest,'An issue was reported.','order/'+o.id);
 }
 const id=run('INSERT INTO cases(user,item,booking,body,photo,created,updated) VALUES(?,?,?,?,?,?,?)',uid,item,o?.id||null,str(b.body,8,1000),photo,now,now).lastInsertRowid;
 for(const a of await all('SELECT id FROM users WHERE admin=1'))signal(a.id,'New support case #'+id,'admin');
 return {id};
}
async function moderate(uid,b){
 check((await role(uid))?.admin,'Admin access required.',403);
 const id=num(b.id);
 if(['card','approve','reject','flag','clear'].includes(b.op)){
   const u=await one('SELECT id,admin,email,phone,verification,identity_hash FROM users WHERE id=?',id);
   check(u&&!u.admin&&u.email.includes('@'),'Student unavailable.');
   if(['card','approve','reject'].includes(b.op)){
    const doc=await one('SELECT * FROM student_cards WHERE user=?',id);
    check(doc&&u.verification==='pending','No pending card.');
    if(b.op==='card'){
     log(uid,'Viewed student card #'+id);
     return {card:doc.card,number:doc.number,email:u.email,phone:u.phone,submitted:doc.submitted};
    }
    check(b.submitted===doc.submitted,'This card has changed. Review it again.',409);
    const ok=b.op==='approve',note=ok?'':str(b.note,5,300);
    if(ok)check(!await one("SELECT id FROM users WHERE verification='verified' AND identity_hash=?",u.identity_hash),'Another student already uses this ID.',409);
    run('UPDATE users SET verification=?,review_note=? WHERE id=?',ok?'verified':'rejected',note,id);
    run('DELETE FROM student_cards WHERE user=?',id);
    signal(id,ok?'Student ID approved. You can now trade.':'ID needs an update. '+note,'account');
   }else{
    const on=b.op==='flag',note=str(b.note,5,300);
    run("UPDATE users SET flagged=?,flag_note=? WHERE id=?",+on,on?note:'',id);
    if(on)run("UPDATE items SET status='paused' WHERE owner=? AND status='live'",id);
    run("UPDATE reports SET status=?,decision=? WHERE target=? AND status='open'",on?'confirmed':'dismissed',note,id);
    signal(id,(on?'Trading restricted. ':'Account reviewed. ')+note,'account');
    log(uid,'Decision for #'+id+' · '+note);
   }
 }else if(b.op==='resolve'){
   const c=await one("SELECT * FROM cases WHERE id=? AND status='open'",id);
   check(c,'Case is not open.');
   const reply=str(b.reply,5,700);
   run("UPDATE cases SET status='closed',reply=?,updated=? WHERE id=?",reply,Date.now(),id);
   if(c.booking){
     const o=await orderOf(c.booking,c.user);
     run(`UPDATE orders SET resolution=?,status=CASE WHEN status='disputed' THEN 'active' ELSE status END WHERE id=?`,reply,o.id);
     signal(o.guest===c.user?o.owner:o.guest,'Support replied to booking #'+o.id,'order/'+o.id);
   }
   signal(c.user,'Case #'+id+' resolved','help');
 }else if(b.op==='restrict'){
   const u=await one('SELECT * FROM users WHERE id=?',id);
   check(u&&!u.admin&&u.email.includes('@'),'Cannot restrict a admin or a deleted account.');
   check(!await one(`SELECT id FROM orders WHERE (guest=? OR owner=?) AND status IN ${live}`,id,id),'Resolve outstanding bookings first.');
   run('UPDATE users SET suspended=1-suspended WHERE id=?',id);
   run('DELETE FROM sessions WHERE user=?',id);
   run('DELETE FROM recovery WHERE user=?',id);
 }else if(b.op==='block'){
   const item=await itemOf(id);
   check(['live','blocked','paused'].includes(item.status));
   run("UPDATE items SET status=? WHERE id=?",item.status==='blocked'?'paused':'blocked',id);
   signal(item.owner,'Listing moderation update · '+item.title,'activity');
 }else check(false);
 log(uid,b.op+' #'+id);return {};
}


async function action(uid,method,b,sid){

  const me=await role(uid);
  check(me,'Sign in to continue.',401);
  viewer={...me,moderating:me.admin&&method==='admin'};
  const now=Date.now();
  if(!trusted(me)){
   const existing=method==='relay'&&b.op==='cancel'||method==='change'&&(b.op==='cancel'||((await orderOf(b.id,uid)).status==='active'&&['code','confirm'].includes(b.op)));
   check(existing||['save','read','case','profile','revoke','delete'].includes(method),'Trading requires an approved student ID and an unrestricted account.',403);
  }
  switch(method){
   case 'report':{
    const person=await role(num(b.id));
    check(sameCampus(person)&&!person.admin&&person.id!==uid,'Select another student.');
    check(!await one("SELECT id FROM reports WHERE reporter=? AND target=? AND status='open'",uid,person.id),'Your report is already under review.',409);
    const photo=b.photo?await uploaded(uid,b.photo,'evidence'):'';
    run('INSERT INTO reports(reporter,target,reason,details,evidence,created) VALUES(?,?,?,?,?,?)',uid,person.id,str(b.reason,3,55),str(b.details,8,800),photo,now);
    for(const a of await all('SELECT id FROM users WHERE admin=1'))signal(a.id,'New member report #'+person.id,'admin/reports');
    return {};
   }
   case 'item':return await saveItem(uid,b);
   case 'status':{
    const i=await itemOf(b.id);
    check(i.owner===uid&&['live','paused'].includes(i.status)&&['live','paused','archived'].includes(b.status));
    if(b.status==='archived')check(!await one("SELECT id FROM orders WHERE item=? AND status IN ('approved','pending','active','counter','disputed')",i.id),'Resolve open bookings first.');
    run('UPDATE items SET status=? WHERE id=?',b.status,i.id);break;
   }
   case 'save':{
    const i=await itemOf(b.id);
    run(b.on?'INSERT OR IGNORE INTO saves VALUES(?,?)':'DELETE FROM saves WHERE user=? AND item=?',uid,i.id);break;
   }
   case 'request':return await request(uid,b);
   case 'kit':{
    check(Array.isArray(b.items)&&b.items.length>=1&&b.items.length<=10&&b.items.every(i=>i&&['rent','free'].includes(i.mode)&&Number.isSafeInteger(i.total)));
    const kit=token().slice(0,10);
    check(new Set(b.items.map(i=>i.id)).size===b.items.length,'Please request distinct parts.');
    const requested=await Promise.all(b.items.map(i=>request(uid,{item:i.id,mode:i.mode,total:i.total,start:b.start,end:b.end,comment:'Project kit · '+str(b.title,2,65)},kit)));
    const ids=requested.map(r=>r.id);
    return {ids};
   }
   case 'replace':{
    const old=await orderOf(b.id,uid);
    check(old.guest===uid&&old.kit&&['declined','cancelled'].includes(old.status),'Only a cancelled kit part can be replaced.',403);
    check(!await one('SELECT 1 FROM replacements WHERE previous=?',old.id),'A replacement request exists.',409);
    const i=await itemOf(b.item);
    check(i.mode!=='sell'&&i.id!==old.item&&Number.isSafeInteger(b.total),'Choose a different loan and confirm its total.');
    check(!await one("SELECT 1 FROM orders WHERE kit=? AND item=? AND status NOT IN ('cancelled','declined')",old.kit,i.id),'Item already in kit.',409);
    const {id}=await request(uid,{item:i.id,mode:i.mode,total:b.total,start:old.start,end:old.end,comment:old.comment},old.kit);
    run('INSERT INTO replacements VALUES (?,?)',old.id,id);
    return {id};
   }
   case 'relay':return await handoff(uid,b);
   case 'change':return await change(uid,b);
   case 'chat':return await sendMessage(uid,b);
   case 'matches':{
    check(typeof b.on==='boolean');
    run('UPDATE users SET match_alerts=? WHERE id=?',+b.on,uid);
    break;
   }
   case 'read':{
    if(b.item)run('UPDATE messages SET seen=1 WHERE recipient=? AND sender=? AND item=?',uid,num(b.from),num(b.item));
    else {
     run('UPDATE notices SET seen=1 WHERE user=?',uid);
     if(Array.isArray(b.matches))run('UPDATE users SET match_seen=? WHERE id=?',JSON.stringify(b.matches.filter(Number.isSafeInteger).slice(0,500)),uid);
    }
    break;
   }
   case 'need':{
    check(num(b.deadline)>now&&b.deadline<now+day*14,'Select a deadline in the next 14 days.');
    const category=b.category||'Other';
    check(categories.includes(category),'Choose a category.');
    const id=run('INSERT INTO needs(user,title,budget,spot,deadline,created,category) VALUES(?,?,?,?,?,?,?)',uid,str(b.title,2,65),num(b.budget,0,100000),str(b.spot,2,55),b.deadline,now,category).lastInsertRowid;
    return {id};
   }
   case 'offer':{
    const i=await itemOf(b.item), n=await one('SELECT * FROM needs WHERE id=?',num(b.need));
    check(n&&sameCampus(await role(n.user))&&n.user!==uid&&i.owner===uid&&i.status==='live'&&n.status==='open'&&n.deadline>now&&i.mode!=='sell'&&n.budget>=i.price,'Offer does not match this request.');
    const start=Math.min(n.deadline,now+hour);
    check(trusted(await role(n.user))&&(n.category==='Other'||i.category===n.category)&&!await conflict(i.id,i.mode,start,start+day),'No matching one-day slot available.',409);
    check(!await one('SELECT 1 FROM offers WHERE need=? AND item=?',n.id,i.id),'Already offered.');
    run('INSERT INTO offers(need,owner,item) VALUES(?,?,?)',n.id,uid,i.id);
    signal(n.user,'New offer · '+n.title,'urgent');break;
   }
   case 'close':{
    const n=await one("SELECT * FROM needs WHERE user=? AND id=? AND status='open'",uid,num(b.id));
    check(n,'Request has closed.');
    let booking=null;
    if(b.offer){
     const f=await one('SELECT * FROM offers WHERE id=? AND need=?',num(b.offer),n.id);
     check(n.deadline>now&&f,'Offer expired.');
     const i=await itemOf(f.item);
     check(i.price<=n.budget&&i.mode!=='sell','Listing details have changed.');
     const start=Math.min(n.deadline,now+hour);
     booking=(await request(uid,{item:i.id,start,end:start+day,mode:i.mode,comment:'Urgent · '+n.title,total:b.total})).id;
    }
    run("UPDATE needs SET status='closed',booking=? WHERE id=?",booking,n.id);break;
   }
   case 'review':{
    const o=await orderOf(b.id,uid);
    check(o.status==='completed','Complete the exchange to review it.');
    const to=o.owner===uid?o.guest:o.owner;
    check(!await one('SELECT 1 FROM reviews WHERE author=? AND booking=?',uid,o.id),'Already reviewed.');
    run('INSERT INTO reviews VALUES(?,?,?,?,?,?)',uid,to,o.id,num(b.rating,1,5),str(b.body,0,300),now);
    signal(to,'You received a new rating.','profile/'+to);break;
   }
   case 'case':return await support(uid,b);
   case 'recover':{
    check(me.admin,'Admin access required.',403);
    const result=await issue(b.email,'reset');
    log(uid,'Issued a password reset code');return result;
   }
   case 'admin':return await moderate(uid,b);
   case 'profile':
    run('UPDATE users SET name=?,about=?,alerts=? WHERE id=?',me.admin?str(b.name,2,45):me.name,str(b.about,0,200),+!!b.alerts,uid);break;
   case 'revoke':run('DELETE FROM sessions WHERE user=? AND token<>?',uid,sid);break;
   case 'delete':{
    check(!me.admin&&b.confirm==='DELETE','Admin accounts must be managed locally.');
    check(!await one("SELECT 1 FROM orders WHERE (owner=? OR guest=?) AND status IN ('active','approved','disputed')",uid,uid)&&!await one("SELECT 1 FROM cases WHERE user=? AND status='open'",uid),'Close active exchanges and cases first.');
    run("UPDATE orders SET status='cancelled' WHERE (guest=? OR owner=?) AND status IN ('pending','counter')",uid,uid);
    run("UPDATE users SET name='Former member',email=?,about='',password='',phone='',grad=NULL,branch='',verification='closed',backup=NULL,identity_hash=NULL,suspended=1 WHERE id=?",token(),uid);
    run('DELETE FROM student_cards WHERE user=?',uid);
    run('DELETE FROM recovery WHERE user=?',uid);
    run("UPDATE items SET status='archived' WHERE owner=?",uid);
    run("UPDATE needs SET status='closed' WHERE user=?",uid);
    for(const t of ['saves','notices','sessions'])run('DELETE FROM '+t+' WHERE user=?',uid);
    break;
   }
   default:check(false,'Action not found.',404);
  }
  return {};
}
async function state(uid){
 const me=uid?await role(uid):null,admin=!!me?.admin;
 const now=Date.now();
 const scope=campusOf(me);
 const campus=admin?'All campuses':me?(me.college||legacy.label):'Campus marketplace';
 const out={hosted:true,demo:false,campus,domain:'',me:me||null,items:[],members:[],orders:[],messages:[],notices:[],saved:[],reviews:[],needs:[],offers:[],cases:[],slots:[],audit:[],sessions:[],reports:[],pending:[]};
 if(!me)return out;
 const fields=[],statements=[];
 function select(name,sql,...args){
  fields.push(name);
  statements.push(ctx.prepare(sql,...args));
 }
 select('items',`SELECT i.* FROM items i JOIN users u ON i.owner=u.id WHERE
 ? OR (COALESCE(u.campus_key,?)=? AND ((i.status='live' AND u.suspended=0) OR i.owner=? OR i.id IN (
 SELECT item FROM orders WHERE owner=? OR guest=? UNION SELECT item FROM messages WHERE sender=? OR recipient=?)))
 ORDER BY i.created DESC`,+admin,legacy.key,scope,uid||0,uid||0,uid||0,uid||0,uid||0);
 select('members',`SELECT id,name,joined,about,admin,suspended,branch,grad,flagged,verification,COALESCE(college,?) AS college,
 (SELECT count(*) FROM orders o WHERE o.status='completed' AND (o.guest=u.id OR o.owner=u.id)) AS completed,
 (SELECT count(*) FROM orders o WHERE o.guest=u.id AND returned<=o.end) AS ontime,
 (SELECT count(*) FROM orders o WHERE o.guest=u.id AND returned IS NOT NULL) AS returns
 FROM users u WHERE ? OR COALESCE(u.campus_key,?)=?`,legacy.label,+admin,legacy.key,scope);
 select('reviews','SELECT author,target,rating,text,created,CASE WHEN author=? THEN booking END AS booking FROM reviews WHERE ? OR target IN (SELECT id FROM users WHERE COALESCE(campus_key,?)=?) ORDER BY created DESC',uid,+admin,legacy.key,scope);
 select('slots',`SELECT item,start,end,status,mode FROM orders WHERE status IN ${live} AND (? OR owner IN (SELECT id FROM users WHERE COALESCE(campus_key,?)=?)) ORDER BY start`,+admin,legacy.key,scope);

 select('saved','SELECT s.item FROM saves s JOIN items i ON s.item=i.id JOIN users u ON u.id=i.owner WHERE s.user=? AND COALESCE(u.campus_key,?)=?',uid,legacy.key,scope);
 select('orders',`SELECT id,item,owner,guest,start,end,mode,spot,fee,deposit,status,comment,created,updated,kit,picked,returned,before,after,counter,resolution,accessories,reference_price,pickup_parts,return_parts,
 CASE WHEN guest=? THEN (SELECT replacement FROM replacements WHERE previous=orders.id) END AS replacement
 FROM orders WHERE owner=? OR guest=? ORDER BY updated DESC`,uid,uid,uid);
 select('relays',`SELECT r.*,a.guest AS sender,z.guest AS receiver,z.start AS meet,z.end AS finish
 FROM relays r JOIN orders a ON a.id=r.outgoing JOIN orders z ON z.id=r.incoming
 WHERE r.completed IS NULL AND (a.owner=? OR a.guest=? OR z.guest=?)`,uid,uid,uid);
 select('messages','SELECT * FROM messages WHERE sender=? OR recipient=? ORDER BY id DESC LIMIT 1000',uid,uid);
 select('notices','SELECT * FROM notices WHERE user=? ORDER BY id DESC LIMIT 80',uid);
 select('needs',"SELECT * FROM needs WHERE ((status='open' AND deadline>?) OR user=?) AND (? OR user IN (SELECT id FROM users WHERE COALESCE(campus_key,?)=?)) ORDER BY id DESC",now,uid,+admin,legacy.key,scope);
 select('demand',`SELECT n.category,
 SUM(CASE WHEN n.status='open' AND n.deadline>? THEN 1 ELSE 0 END) AS active,
 SUM(CASE WHEN (n.deadline<=? OR n.status='closed') AND (o.id IS NULL OR o.status IN ('declined','cancelled')) THEN 1 ELSE 0 END) AS missed,
 SUM(CASE WHEN o.status='pending' THEN 1 ELSE 0 END) AS waiting,
 SUM(CASE WHEN o.status IN ('approved','active','completed','disputed') THEN 1 ELSE 0 END) AS filled
 FROM needs n JOIN users u ON u.id=n.user LEFT JOIN orders o ON o.id=n.booking
 WHERE n.created>=? AND (? OR COALESCE(u.campus_key,?)=?) GROUP BY n.category`,now,now,now-day*30,+admin,legacy.key,scope);
 select('offers','SELECT * FROM offers WHERE owner=? OR need IN (SELECT id FROM needs WHERE user=?)',uid,uid);
 if(admin)select('cases',`SELECT c.*,o.before,o.after,o.accessories,o.pickup_parts,o.return_parts
   FROM cases c LEFT JOIN orders o ON c.booking=o.id ORDER BY c.updated DESC`);
 else select('cases','SELECT * FROM cases WHERE user=? ORDER BY updated DESC',uid);
 select('sessions','SELECT device,expires FROM sessions WHERE user=? AND expires>?',uid,now);
 if(admin)select('audit','SELECT * FROM audit ORDER BY id DESC LIMIT 100');

 if(admin){
  select('pending','SELECT user,submitted FROM student_cards ORDER BY submitted');
  select('reports',"SELECT * FROM reports WHERE status='open' ORDER BY created DESC");
  select('overview',"SELECT count(*) AS total,sum(CASE WHEN status IN ('active','approved') THEN 1 ELSE 0 END) AS active FROM orders");
  select('transactions','SELECT id,item,owner,guest,start,end,mode,status FROM orders ORDER BY updated DESC LIMIT 100');
 }
 const rows=await ctx.batch(statements);
 fields.forEach((key,i)=>out[key]=rows[i].results);
 const blocked=new Set(out.members.filter(m=>m.suspended).map(m=>m.id));
 out.items.forEach(i=>{
  i.photos=JSON.parse(i.photos);
  if(blocked.has(i.owner)&&i.status==='live')i.status='paused';
 });
 matchRequests(out,now);
 if(admin)out.members.forEach(m=>{if(m.admin)m.college='All campuses'});
 if(!admin)out.members.forEach(m=>delete m.suspended);
 out.saved=out.saved.map(r=>r.item);
 out.messages.reverse();
 return out;
}
return {state,action};
}
