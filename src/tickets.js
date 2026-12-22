const {one,run,token,hash,cleanEmail,domain,check,demo}=require('./db');
// Caller supplies the database transaction. Only the local operator can issue privileged codes.
function issue(address,purpose='invite'){
 const email=cleanEmail(address);
 check(!domain||email.endsWith('@'+domain),'Use a campus email.');
 check(!demo,'Use private campus mode to issue codes.');
 const code=token().slice(0,20),now=Date.now();
 const user=one('SELECT id,suspended FROM users WHERE email=?',email);
 if(purpose==='reset'){
  check(user&&!user.suspended,'No active member found.');
  run('DELETE FROM recovery WHERE user=? OR expires<=?',user.id,now);
  run('INSERT INTO recovery VALUES(?,?,?)',hash(code),user.id,now+900000);
 }else{
  check(!user,'This member already has an account.');
  run('DELETE FROM invites WHERE email=? OR expires<=?',email,now);
  run('INSERT INTO invites VALUES(?,?,?,?)',hash(code),email,+(purpose==='admin'),now+86400000);
 }
 return {code};
}
module.exports={issue};
