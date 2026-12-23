const {scrypt, timingSafeEqual}=require('node:crypto');
const {promisify}=require('node:util');
const {one,run,tx,hash,check,demo,token,cleanEmail,domain,str}=require('./db');
const derive=promisify(scrypt);
const lifetime=1000*3600*24*14;
const passwordKey=(v,salt)=>derive(v,salt,64,{N:32768,r:8,p:2,maxmem:67108864});
async function authenticate(action,b,device,old){
 let uid;
 if(action==='sample'){
   check(demo && ['student','owner','moderator'].includes(b.role),'Sample access disabled.',403);
   uid=one('SELECT id FROM users WHERE email=?',b.role+'@example.test')?.id;
 }else{
   const email=cleanEmail(b.email);
   check(typeof b.password==='string'&&b.password.length>=10&&b.password.length<=128,'Use 10–128 characters for the password.');
   if(action==='register'||action==='reset')check(/\p{Lu}/u.test(b.password)&&/\p{Ll}/u.test(b.password)&&/\p{Nd}/u.test(b.password)&&/[\p{P}\p{S}]/u.test(b.password),'Include uppercase and lowercase letters, a digit and a special character.');
   if(action==='reset'){
     check(!demo,'Use your private campus account.',403);
     const salt=token();
     const pw=salt+':'+(await passwordKey(b.password,salt)).toString('hex');
     uid=tx(()=>{
       const ticket=one(`SELECT u.id FROM users u JOIN recovery r ON u.id=r.user
        WHERE u.email=? AND u.suspended=0 AND r.hash=? AND r.expires>?`,email,hash(str(b.code,1)),Date.now());
       check(ticket,'Invalid or expired recovery code.',403);
       run('DELETE FROM recovery WHERE user=?',ticket.id);
       run('DELETE FROM sessions WHERE user=?',ticket.id);
       run('UPDATE users SET password=? WHERE id=?',pw,ticket.id);
       return ticket.id;
     });
   }else if(action==='register'){
     const name=str(b.name,2,45);
     check(!domain||email.endsWith('@'+domain),'This address is outside the campus domain.');
     const salt=token();
     const pw=salt+':'+(await passwordKey(b.password,salt)).toString('hex');
     uid=tx(()=>{
       const ticket=one('SELECT * FROM invites WHERE hash=? AND email=? AND expires>?',hash(str(b.code,0)),email,Date.now());
       check(demo||ticket,'Ask a campus coordinator for a valid invite linked to this email.',403);
       check(!one('SELECT 1 FROM users WHERE email=?',email),'Account already exists. Please sign in.',409);
       run('DELETE FROM invites WHERE email=?',email);
       return run('INSERT INTO users (name,email,password,admin,joined) VALUES (?,?,?,?,?)',name,email,pw,ticket?.admin||0,Date.now()).lastInsertRowid;
     });
   }else{
     const user=one('SELECT * FROM users WHERE email=?',email);
     const [salt,key]=(user?.password||token()+':'+token()+token()).split(':');
     const actual=await passwordKey(b.password,salt);
     check(user && key?.length===128 && timingSafeEqual(actual,Buffer.from(key,'hex')),'Email or password is incorrect.',401);
     uid=user.id;
   }
 }
 const secret=token(),now=Date.now();
 tx(()=>{
   check(uid && !one('SELECT suspended FROM users WHERE id=?',uid).suspended,'Account unavailable. Contact campus support.',403);
   run('DELETE FROM sessions WHERE expires<=? OR token=?',now,old);
   run('INSERT INTO sessions VALUES(?,?,?,?)',hash(secret),uid,now+lifetime,device.slice(0,140));
 });
 return secret;
}
function seed(){
 if(!demo||one('SELECT id FROM users LIMIT 1'))return;
 const items=[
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
 tx(()=>{
   for(const [i,n] of ['student','owner','moderator'].entries())
     run('INSERT INTO users(name,email,password,admin,joined) VALUES(?,?,?,?,?)',['Campus member','Lens Club','Lab Circle'][i],n+'@example.test','',+(i===2),Date.now());
   items.forEach(([pic,title,category,mode,price,deposit,spot,owner,description,buy=0],idx)=>{
     const photos=JSON.stringify((pic===16?[16,17,18]:[pic]).map(x=>'/media/'+x+'.webp'));
     run(`INSERT INTO items(owner,title,category,mode,price,deposit,spot,description,photos,condition,buy,created,relay,maxdays)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,owner,title,category,mode,price,deposit,spot,description,photos,'Good',buy,Date.now()-idx*1000,+(pic===0),mode==='free'?2:14)
   });
 });
}
module.exports={authenticate,seed};

