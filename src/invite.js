const {tx,check}=require('./db');
const {issue}=require('./tickets');
try{
 const [, ,email,flag]=process.argv;
 check(process.argv.length<=4&&[undefined,'--admin','--reset'].includes(flag),'Use an email with --admin or --reset, or leave off the flag for a student invitation.');
 const purpose=flag?.slice(2)||'invite';
 const {code}=tx(()=>issue(email,purpose));
 const duration=purpose==='reset'?'15 minutes':'24 hours';
 console.log('Send this single-use code privately to the verified campus address. Expires in '+duration+'.\n'+code);
}catch(e){console.error(e.message);process.exitCode=1}
