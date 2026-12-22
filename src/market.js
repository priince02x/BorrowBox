const {randomInt}=require('node:crypto');
const {db,one,all,run,tx,str,num,token,hash,check,demo,campus,domain}=require('./db');
const {issue}=require('./tickets');
const QRCode=require('../vendor/QRCode');
const day=86400000, hour=3600000;
const live="('approved','active','disputed')";
const role=(uid)=>one('SELECT id,name,email,admin,joined,about,alerts FROM users WHERE id=? AND suspended=0',uid);
function signal(uid,text,link){
 run('INSERT INTO notices(user,text,link,created) VALUES(?,?,?,?)',uid,text,link,Date.now());
}
function log(uid,text){
 run('INSERT INTO audit(actor,action,created) VALUES(?,?,?)',uid,text,Date.now());
}
function itemOf(id){
 const row=one('SELECT * FROM items WHERE id=?',num(id));
 check(row,'Listing unavailable',404);
 return {...row,photos:JSON.parse(row.photos)};
}
function uploaded(uid,p,purpose='listing'){
 check(typeof p==='string' && p.startsWith('/photo/') &&
 one('SELECT id FROM photos WHERE id=? AND owner=? AND purpose=?',p.slice(7),uid,purpose),'Upload your own photo.');
 return p;
}
function orderOf(id,uid){
 const o=one('SELECT * FROM orders WHERE id=?',num(id));
 check(o && (o.guest===uid||o.owner===uid),'Booking unavailable.',404);
 return o;
}
function saveItem(uid,b){
 const old=b.id?itemOf(b.id):null;
 check(!old||old.owner===uid,'Only the owner can edit this item.',403);
 if(old)check(['live','paused'].includes(old.status)&&!one(`SELECT 1 FROM orders WHERE item=? AND status IN ('pending','counter','approved','active','disputed')`,old.id),'Finish or decline open requests before editing.',409);
 const {mode,category,condition,photos}=b;
 check(['sell','rent','free'].includes(mode));
 check(['Electronics','Books','Lab & tools','Cameras','Hostel','Sports','Clothing','Other'].includes(category));
 check(['Like new','Good','Fair'].includes(condition));
 check(Array.isArray(photos)&&photos.length>=1&&photos.length<=5,'Include 1–5 photos.');
 for(const p of photos)if(!old?.photos.includes(p))uploaded(uid,p);
 const values=[str(b.title,3,65),category,str(b.description,5,700),JSON.stringify(photos),str(b.spot,2,55),condition,mode,
 mode==='free'?0:num(b.price,1,100000),mode==='rent'?num(b.deposit,0,100000):0,mode==='rent'?num(b.buy||0,0,100000):0,
 +(!!b.relay&&mode==='rent'),mode==='sell'?1:num(b.maxdays,1,90)];
 if(old){
   run('UPDATE items SET title=?,category=?,description=?,photos=?,spot=?,condition=?,mode=?,price=?,deposit=?,buy=?,relay=?,maxdays=? WHERE id=?',...values,old.id);
   return {id:old.id};
 }
 const id=run('INSERT INTO items(title,category,description,photos,spot,condition,mode,price,deposit,buy,relay,maxdays,owner,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',...values,uid,Date.now()).lastInsertRowid;
 return {id};
}
function conflict(item,mode,start,end,except=0){
 return one(`SELECT id FROM orders WHERE item=? AND id<>? AND status IN ${live}
 AND (mode='sell' OR ?='sell' OR (start<? AND end>?) OR status='disputed' OR (status='active' AND end<=?)) LIMIT 1`,
 item,except,mode,end,start,Date.now());
}
function request(uid,b,kit=''){
 const i=itemOf(b.item);
 check(i.status==='live'&&i.owner!==uid&&role(i.owner),'That item is unavailable.');
 const mode=b.mode;
 check(mode===i.mode||(mode==='sell'&&i.buy>0),'That listing type is unavailable.');
 const now=Date.now(), start=num(b.start),end=mode==='sell'?start+hour:num(b.end);
 check(start>=now-5*60000 && start<now+day*180,'Choose a future pickup within six months.');
 check(end>start && end-start<=day*i.maxdays && end>now,'Check the return time and maximum loan period.');
 check(!conflict(i.id,mode,start,end),'These dates are no longer available.',409);
 check(!one("SELECT 1 FROM orders WHERE guest=? AND item=? AND status IN ('pending','counter')",uid,i.id),'You already have an open request for this item.',409);
 const fee=mode==='sell'?num(b.offer,1,i.mode==='sell'?i.price:i.buy):Math.ceil((end-start)/day)*i.price;
 const deposit=mode==='rent'?i.deposit:0;
 if(b.total!=null)check(b.total===fee+deposit,'Price changed. Refresh the listing.',409);
 const id=run('INSERT INTO orders(item,guest,owner,mode,start,end,spot,fee,deposit,comment,created,updated,kit) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
 i.id,uid,i.owner,mode,start,end,i.spot,fee,deposit,str(b.comment,0,400),now,now,kit).lastInsertRowid;
 signal(i.owner,'New request for '+i.title,'order/'+id);
 return {id};
}
function change(uid,b){
 const o=orderOf(b.id,uid),owner=uid===o.owner,i=itemOf(o.item);
 const other=owner?o.guest:o.owner,now=Date.now(),op=b.op;
 let state;
 if(op==='cancel'){
   check(['pending','counter','approved'].includes(o.status),'Booking cannot be cancelled now.');
   state=owner?'declined':'cancelled';
 }else if(op==='counter'){
   check(o.mode==='sell'&&owner&&o.status==='pending','Counteroffer unavailable.');
   run('UPDATE orders SET counter=? WHERE id=?',num(b.offer,1,i.mode==='sell'?i.price:i.buy),o.id);
   state='counter';
 }else if(op==='approve'){
   check((o.status==='pending'&&owner)||(o.status==='counter'&&!owner),'Waiting for the other student.',403);
   check(i.status==='live'&&o.end>now&&role(other),'Request or listing expired.');
   check(!conflict(o.item,o.mode,o.start,o.end,o.id),'Someone already booked this slot.',409);
   if(o.status==='counter')run('UPDATE orders SET fee=counter WHERE id=?',o.id);
   state='approved';
 }else if(op==='code'){
   check(!owner&&['approved','active'].includes(o.status),'Only the borrower can show a handover code.');
   if(o.status==='approved')check(o.end>now&&now>=o.start-hour,'Pickup opens one hour before your slot.');
   const code=String(randomInt(100000,1000000)),until=now+180000;
   const qr=new QRCode(1,1);qr.addData(code);qr.make();
   run('UPDATE orders SET issued=?,until=?,tries=0 WHERE id=?',hash(code),until,o.id);
   return {code,until,qr:qr.modules};
 }else if(op==='confirm'){
   check(owner&&['approved','active'].includes(o.status),'This handover is unavailable.');
   check(o.issued&&o.until>now&&o.tries<5,'Ask for a fresh code.');
   if(o.issued!==hash(str(b.code,6,6))){
     run('UPDATE orders SET tries=tries+1 WHERE id=?',o.id);
     return {error:'Incorrect handover code.'};
   }
   check(b.inspect===true,'Confirm the item condition and money exchanged.');
   const photo=b.photo?uploaded(uid,b.photo,'evidence'):'';
   if(o.status==='approved'){
     check(o.end>now&&i.status!=='blocked'&&!one("SELECT 1 FROM orders WHERE item=? AND status IN ('active','disputed')",i.id),'Item is still out or unavailable.');
     run('UPDATE orders SET picked=?,before=? WHERE id=?',now,photo,o.id);
     state=o.mode==='sell'?'completed':'active';
     if(o.mode==='sell'){
       run("UPDATE items SET status='sold' WHERE id=?",i.id);
       for(const z of all("SELECT * FROM orders WHERE item=? AND status IN ('pending','counter')",i.id)){
        run("UPDATE orders SET status='declined',updated=? WHERE id=?",now,z.id);
        signal(z.guest,i.title+' has been sold.','order/'+z.id);
       }
     }
   }else{
     run('UPDATE orders SET returned=?,after=? WHERE id=?',now,photo,o.id);
     state='completed';
   }
 }else check(false,'Unknown action.');
 run('UPDATE orders SET status=?,updated=?,issued=NULL,until=NULL WHERE id=?',state,now,o.id);
 signal(other,i.title+' · '+(state==='counter'?'New counteroffer':state),'order/'+o.id);
 log(uid,`Booking #${o.id} · ${state}`);
 return {id:o.id};
}
function sendMessage(uid,b){
 const i=itemOf(b.item),to=num(b.to);
 check(to!==uid && role(to) && (i.owner===uid||i.owner===to),'Invalid recipient.');
 if(uid===i.owner)check(one('SELECT id FROM messages WHERE item=? AND sender=? AND recipient=?',i.id,to,uid)||one('SELECT id FROM orders WHERE item=? AND guest=?',i.id,to),'This conversation has not started.');
 run('INSERT INTO messages(sender,recipient,item,body,created) VALUES(?,?,?,?,?)',uid,to,i.id,str(b.body,1,1000),Date.now());
 return {};
}
function support(uid,b){
 const now=Date.now();
 const o=b.booking?orderOf(b.booking,uid):null;
 const item=o?o.item:b.item?itemOf(b.item).id:null;
 const photo=b.photo?uploaded(uid,b.photo,'evidence'):'';
 if(o){
   check(['active','completed'].includes(o.status),'Report active or completed exchanges here.');
   check(!one("SELECT id FROM cases WHERE booking=? AND status='open'",o.id),'A case is already open.');
   if(o.status==='active')run("UPDATE orders SET status='disputed',issued=NULL WHERE id=?",o.id);
   signal(o.guest===uid?o.owner:o.guest,'An issue was reported.','order/'+o.id);
 }
 const id=run('INSERT INTO cases(user,item,booking,body,photo,created,updated) VALUES(?,?,?,?,?,?,?)',uid,item,o?.id||null,str(b.body,8,1000),photo,now,now).lastInsertRowid;
 for(const a of all('SELECT id FROM users WHERE admin=1'))signal(a.id,'New support case #'+id,'admin');
 return {id};
}
function moderate(uid,b){
 check(role(uid)?.admin,'Coordinator access required.',403);
 const id=num(b.id);
 if(b.op==='resolve'){
   const c=one("SELECT * FROM cases WHERE id=? AND status='open'",id);
   check(c,'Case is not open.');
   const reply=str(b.reply,5,700);
   run("UPDATE cases SET status='closed',reply=?,updated=? WHERE id=?",reply,Date.now(),id);
   if(c.booking){
     const o=orderOf(c.booking,c.user);
     run(`UPDATE orders SET resolution=?,status=CASE WHEN status='disputed' THEN 'active' ELSE status END WHERE id=?`,reply,o.id);
     signal(o.guest===c.user?o.owner:o.guest,'Support replied to booking #'+o.id,'order/'+o.id);
   }
   signal(c.user,'Case #'+id+' resolved','help');
 }else if(b.op==='restrict'){
   const u=one('SELECT * FROM users WHERE id=?',id);
   check(u&&!u.admin&&u.email.includes('@'),'Cannot restrict a coordinator or a deleted account.');
   check(!one(`SELECT id FROM orders WHERE (guest=? OR owner=?) AND status IN ${live}`,id,id),'Resolve outstanding bookings first.');
   run('UPDATE users SET suspended=1-suspended WHERE id=?',id);
   run('DELETE FROM sessions WHERE user=?',id);
   run('DELETE FROM recovery WHERE user=?',id);
 }else if(b.op==='block'){
   const item=itemOf(id);
   check(['live','blocked','paused'].includes(item.status));
   run("UPDATE items SET status=? WHERE id=?",item.status==='blocked'?'paused':'blocked',id);
   signal(item.owner,'Listing moderation update · '+item.title,'activity');
 }else check(false);
 log(uid,b.op+' #'+id);return {};
}


function action(uid,method,b,sid){
 return tx(()=>{
  const me=role(uid);
  check(me,'Sign in to continue.',401);
  const now=Date.now();
  switch(method){
   case 'item':return saveItem(uid,b);
   case 'status':{
    const i=itemOf(b.id);
    check(i.owner===uid&&['live','paused'].includes(i.status)&&['live','paused','archived'].includes(b.status));
    if(b.status==='archived')check(!one("SELECT id FROM orders WHERE item=? AND status IN ('approved','pending','active','counter','disputed')",i.id),'Resolve open bookings first.');
    run('UPDATE items SET status=? WHERE id=?',b.status,i.id);break;
   }
   case 'save':{
    const i=itemOf(b.id);
    run(b.on?'INSERT OR IGNORE INTO saves VALUES(?,?)':'DELETE FROM saves WHERE user=? AND item=?',uid,i.id);break;
   }
   case 'request':return request(uid,b);
   case 'kit':{
    check(Array.isArray(b.items)&&b.items.length>=1&&b.items.length<=10&&b.items.every(i=>i&&['rent','free'].includes(i.mode)&&Number.isSafeInteger(i.total)));
    const kit=token().slice(0,10);
    const ids=b.items.map(i=>request(uid,{item:i.id,mode:i.mode,total:i.total,start:b.start,end:b.end,comment:'Project kit · '+str(b.title,2,65)},kit).id);
    return {ids};
   }
   case 'replace':{
    const old=orderOf(b.id,uid);
    check(old.guest===uid&&old.kit&&['declined','cancelled'].includes(old.status),'Only a cancelled kit part can be replaced.',403);
    check(!one('SELECT 1 FROM replacements WHERE previous=?',old.id),'A replacement request exists.',409);
    const i=itemOf(b.item);
    check(i.mode!=='sell'&&i.id!==old.item&&Number.isSafeInteger(b.total),'Choose a different loan and confirm its total.');
    check(!one("SELECT 1 FROM orders WHERE kit=? AND item=? AND status NOT IN ('cancelled','declined')",old.kit,i.id),'Item already in kit.',409);
    const {id}=request(uid,{item:i.id,mode:i.mode,total:b.total,start:old.start,end:old.end,comment:old.comment},old.kit);
    run('INSERT INTO replacements VALUES (?,?)',old.id,id);
    return {id};
   }
   case 'change':return change(uid,b);
   case 'chat':return sendMessage(uid,b);
   case 'read':{
    if(b.item)run('UPDATE messages SET seen=1 WHERE recipient=? AND sender=? AND item=?',uid,num(b.from),num(b.item));
    else run('UPDATE notices SET seen=1 WHERE user=?',uid);
    break;
   }
   case 'need':{
    check(num(b.deadline)>now&&b.deadline<now+day*14,'Select a deadline in the next 14 days.');
    const id=run('INSERT INTO needs(user,title,budget,spot,deadline,created) VALUES(?,?,?,?,?,?)',uid,str(b.title,2,65),num(b.budget,0,100000),str(b.spot,2,55),b.deadline,now).lastInsertRowid;
    return {id};
   }
   case 'offer':{
    const i=itemOf(b.item), n=one('SELECT * FROM needs WHERE id=?',num(b.need));
    check(n&&n.user!==uid&&i.owner===uid&&i.status==='live'&&n.status==='open'&&n.deadline>now&&i.mode!=='sell'&&n.budget>=i.price,'Offer does not match this request.');
    check(run('INSERT OR IGNORE INTO offers(need,owner,item) VALUES(?,?,?)',n.id,uid,i.id).changes,'Already offered.');
    signal(n.user,'New offer · '+n.title,'urgent');break;
   }
   case 'close':{
    const n=one("SELECT * FROM needs WHERE user=? AND id=? AND status='open'",uid,num(b.id));
    check(n,'Request has closed.');
    if(b.offer){
     const f=one('SELECT * FROM offers WHERE id=? AND need=?',num(b.offer),n.id);
     check(n.deadline>now&&f,'Offer expired.');
     const i=itemOf(f.item);
     check(i.price<=n.budget&&i.mode!=='sell','Listing details have changed.');
     const start=Math.min(n.deadline,now+hour);
     request(uid,{item:i.id,start,end:start+day,mode:i.mode,comment:'Urgent · '+n.title,total:b.total});
    }
    run("UPDATE needs SET status='closed' WHERE id=?",n.id);break;
   }
   case 'review':{
    const o=orderOf(b.id,uid);
    check(o.status==='completed','Complete the exchange to review it.');
    const to=o.owner===uid?o.guest:o.owner;
    check(run('INSERT OR IGNORE INTO reviews VALUES(?,?,?,?,?,?)',uid,to,o.id,num(b.rating,1,5),str(b.body,0,300),now).changes,'Already reviewed.');
    signal(to,'You received a new rating.','profile/'+to);break;
   }
   case 'case':return support(uid,b);
   case 'invite':{
    check(me.admin,'Coordinator access required.',403);
    const result=issue(b.email);
    log(uid,'Issued a student invite');
    return result;
   }
   case 'admin':return moderate(uid,b);
   case 'profile':
    run('UPDATE users SET name=?,about=?,alerts=? WHERE id=?',str(b.name,2,45),str(b.about,0,200),+!!b.alerts,uid);break;
   case 'revoke':run('DELETE FROM sessions WHERE user=? AND token<>?',uid,sid);break;
   case 'delete':{
    check(!me.admin&&b.confirm==='DELETE','Coordinator accounts must be managed locally.');
    check(!one("SELECT 1 FROM orders WHERE (owner=? OR guest=?) AND status IN ('active','approved','disputed')",uid,uid)&&!one("SELECT 1 FROM cases WHERE user=? AND status='open'",uid),'Close active exchanges and cases first.');
    run("UPDATE orders SET status='cancelled' WHERE (guest=? OR owner=?) AND status IN ('pending','counter')",uid,uid);
    run("UPDATE users SET name='Former member',email=?,about='',password='',suspended=1 WHERE id=?",token(),uid);
    run("UPDATE items SET status='archived' WHERE owner=?",uid);
    run("UPDATE needs SET status='closed' WHERE user=?",uid);
    for(const t of ['saves','notices','sessions'])run('DELETE FROM '+t+' WHERE user=?',uid);
    break;
   }
   default:check(false,'Action not found.',404);
  }
  return {};
 });
}
function state(uid){
 const me=uid?role(uid):null,admin=!!me?.admin;
 const now=Date.now();
 const out={demo,campus,domain,me:me||null,items:[],members:[],orders:[],messages:[],notices:[],saved:[],reviews:[],needs:[],offers:[],cases:[],slots:[],audit:[],sessions:[]};
 if(!me){
  if(demo){
   out.items=all(`SELECT i.* FROM items i JOIN users u ON u.id=i.owner
     WHERE i.status='live' AND u.suspended=0 AND i.id<=13 AND u.id IN (2,3)
     AND NOT EXISTS(SELECT 1 FROM json_each(i.photos) WHERE value NOT LIKE '/media/%')
     ORDER BY i.created DESC`).map(i=>({...i,photos:JSON.parse(i.photos)}));
   out.members=all('SELECT id,name,0 AS completed FROM users WHERE id IN (2,3)');
  }
  return out;
 }
 out.items=all(`SELECT i.* FROM items i JOIN users u ON i.owner=u.id WHERE
 (i.status='live' AND u.suspended=0) OR ? OR i.owner=? OR i.id IN (
 SELECT item FROM orders WHERE owner=? OR guest=? UNION SELECT item FROM messages WHERE sender=? OR recipient=?)
 ORDER BY i.created DESC`,+admin,uid||0,uid||0,uid||0,uid||0,uid||0).map(i=>({...i,photos:JSON.parse(i.photos)}));
 out.members=all(`SELECT id,name,joined,about,admin,suspended,
 (SELECT count(*) FROM orders o WHERE o.status='completed' AND (o.guest=u.id OR o.owner=u.id)) AS completed,
 (SELECT count(*) FROM orders o WHERE o.guest=u.id AND returned<=o.end) AS ontime,
 (SELECT count(*) FROM orders o WHERE o.guest=u.id AND returned IS NOT NULL) AS returns
 FROM users u`);
 out.items.forEach(i=>{if(out.members.some(m=>m.id===i.owner&&m.suspended)&&i.status==='live')i.status='paused'});
 out.reviews=all('SELECT author,target,rating,text,created,CASE WHEN author=? THEN booking END AS booking FROM reviews ORDER BY created DESC',uid);
 out.slots=all(`SELECT item,start,end,status,mode FROM orders WHERE status IN ${live} ORDER BY start`);
 if(!admin)out.members.forEach(m=>delete m.suspended);
 out.saved=all('SELECT item FROM saves WHERE user=?',uid).map(e=>e.item);
 out.orders=all(`SELECT id,item,owner,guest,start,end,mode,spot,fee,deposit,status,comment,created,updated,kit,picked,returned,before,after,counter,resolution,
 CASE WHEN guest=? THEN (SELECT replacement FROM replacements WHERE previous=orders.id) END AS replacement
 FROM orders WHERE owner=? OR guest=? ORDER BY updated DESC`,uid,uid,uid);
 out.messages=all('SELECT * FROM messages WHERE sender=? OR recipient=? ORDER BY id DESC LIMIT 1000',uid,uid).reverse();
 out.notices=all('SELECT * FROM notices WHERE user=? ORDER BY id DESC LIMIT 80',uid);
 out.needs=all("SELECT * FROM needs WHERE (status='open' AND deadline>?) OR user=? ORDER BY id DESC",now,uid);
 out.offers=all('SELECT * FROM offers WHERE owner=? OR need IN (SELECT id FROM needs WHERE user=?)',uid,uid);
 out.cases=all('SELECT * FROM cases WHERE user=? OR ? ORDER BY updated DESC',uid,+admin);
 out.sessions=all('SELECT device,expires FROM sessions WHERE user=? AND expires>?',uid,now);
 if(admin)out.audit=all('SELECT * FROM audit ORDER BY id DESC LIMIT 100');
 return out;
}
module.exports={action,state};

