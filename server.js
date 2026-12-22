const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {one,run,check,hash,token,demo}=require('./src/db');
const {authenticate,seed}=require('./src/accounts');
const {state,action}=require('./src/market');
const portArg=process.argv.indexOf('--port');
const host=process.env.HOST||'127.0.0.1',port=Number(portArg>0?process.argv[portArg+1]:(process.env.PORT||3000));
const local=['localhost','127.0.0.1','::1'];
const origin=process.env.APP_ORIGIN;
if(demo)check(local.includes(host)&&!origin,'Sample mode only runs on localhost.');
if(origin||!local.includes(host))check(origin && new URL(origin).protocol==='https:' && new URL(origin).origin===origin,'Set APP_ORIGIN to your exact HTTPS origin without a trailing slash.');
seed();
const root=path.resolve('public');
const mime={'.css':'text/css','.html':'text/html','.js':'text/javascript','.ttf':'font/ttf','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.webmanifest':'application/manifest+json'};
const limits=new Map();
function rate(key,limit){
 let s=limits.get(key);
 if(!s||s.until<Date.now())limits.set(key,s={until:Date.now()+60000,count:0});
 check(++s.count<=limit,'Too many attempts. Try again in a minute.',429);
}
setInterval(()=>{for(const [k,s] of limits)if(s.until<Date.now())limits.delete(k)},60000).unref();
async function body(req,limit){
 let chunks=[],size=0;
 for await(const buf of req){size+=buf.length;check(size<=limit,'File too large.',413);chunks.push(buf)}
 return Buffer.concat(chunks);
}
function sessionCookie(value){
 return 'bb_session='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+(value?1209600:0)+(origin?.startsWith('https:')?'; Secure':'');
}
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
 res.setHeader('Permissions-Policy','camera=(self), microphone=(), geolocation=()');
 res.setHeader('Cache-Control','private, no-store');
 const json=(obj,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj))};
 try{
  const url=new URL(req.url,'http://localhost'),p=url.pathname;
  const requestHost=req.headers.host;
  const allowed=origin||'http://'+requestHost;
  if(!origin)check(['localhost','127.0.0.1','[::1]'].some(h=>requestHost===h+':'+server.address().port || (server.address().port===80&&h===requestHost)),'Invalid host.',403);
  if(p.startsWith('/api/')||p.startsWith('/photo/')){
   const sid=hash((req.headers.cookie||'').match(/(?:^|;\s*)bb_session=([0-9a-f]{64})\b/)?.[1]||'');
   const uid=one('SELECT s.user FROM sessions s JOIN users u ON u.id=s.user WHERE token=? AND expires>? AND u.suspended=0',sid,Date.now())?.user;
   if(req.method==='GET'&&p==='/api/state')return json(state(uid));
   if(req.method==='GET'&&p.startsWith('/photo/')){
    check(uid,'Sign in first.',401);
    const photo=one(`SELECT body FROM photos WHERE id=? AND
     (owner=? OR EXISTS(SELECT 1 FROM users WHERE admin=1 AND id=?)
      OR (purpose='listing' AND EXISTS (
        SELECT 1 FROM items i JOIN users u ON u.id=i.owner JOIN json_each(i.photos) j
        WHERE j.value=? AND ((i.status='live' AND u.suspended=0)
          OR i.id IN (SELECT item FROM orders WHERE guest=? UNION SELECT item FROM messages WHERE recipient=? OR sender=?))))
      OR EXISTS(SELECT 1 FROM orders WHERE (owner=? OR guest=?) AND (before=? OR after=?)))`,
      p.slice(7),uid,uid,p,uid,uid,uid,uid,uid,p,p);
    check(photo,'Photo not found.',404);
    res.writeHead(200,{'Content-Type':'image/jpeg'});return res.end(photo.body);
   }
   check(req.method==='POST' && req.headers.origin===allowed && req.headers['x-borrowbox']==='1','Invalid request origin.',403);
   const method=p.slice(5);
   const expectedUser=req.headers['x-campus-user'];
   if(expectedUser!==undefined)check(expectedUser===String(uid||0),'Account changed in another tab. Refresh this page.',409);
   rate('write'+(uid||req.socket.remoteAddress),160);
   if(method==='photo'){
    check(uid,'Sign in to upload.',401);
    const raw=await body(req,1200000);
    check(raw.length>=20&&raw[0]===255&&raw[1]===216&&raw[2]===255&&raw.at(-2)===255&&raw.at(-1)===217,'Use a JPEG photo.');
    check(one('SELECT user FROM sessions WHERE token=? AND user=? AND expires>?',sid,uid,Date.now()),'Sign in again.',401);
    check(one('SELECT coalesce(sum(length(body)),0) AS n FROM photos WHERE owner=?',uid).n+raw.length<=50000000,'Your 50 MB campus storage allowance is full.');
    const id=token();
    run('INSERT INTO photos VALUES(?,?,?,?,?)',id,uid,url.searchParams.has('evidence')?'evidence':'listing',raw,Date.now());
    return json({url:'/photo/'+id});
   }
   let b;
   try{b=JSON.parse((await body(req,16384)).toString())}catch{check(false,'Invalid request.')}
   check(b&&typeof b==='object'&&!Array.isArray(b));
   if(['login','register','sample','reset'].includes(method)){
    rate('login'+req.socket.remoteAddress,30);
    const secret=await authenticate(method,b,req.headers['user-agent']||'Browser',sid);
    res.setHeader('Set-Cookie',sessionCookie(secret));return json({ok:true});
   }
   if(method==='logout'){
    run('DELETE FROM sessions WHERE token=?',sid);
    res.setHeader('Set-Cookie',sessionCookie(''));return json({});
   }
   check(uid && one('SELECT user FROM sessions WHERE token=? AND user=? AND expires>?',sid,uid,Date.now()),'Please sign in again.',401);
   const result=action(uid,method,b,sid);
   return json(result,result.error?400:200);
  }
  check(req.method==='GET'||req.method==='HEAD','Not found.',404);
  const file=path.resolve(root,'.'+(p==='/'?'/index.html':p)),type=mime[path.extname(file)];
  check(file.startsWith(root+path.sep)&&type&&fs.existsSync(file)&&fs.statSync(file).isFile(),'Not found.',404);
  res.writeHead(200,{'Content-Type':type,'Cache-Control':p.startsWith('/media/')||p.startsWith('/fonts/')?'public, max-age=86400':'no-cache'});
  fs.createReadStream(file).pipe(res);
 }catch(e){
  if(!e.status)console.error(e.message);
  if(!res.headersSent)json({error:e.status?e.message:'Could not process the request.'},e.status||500);
  else res.end();
 }
});
server.on('error',err=>{
 console.error(err.code==='EADDRINUSE'?'Port '+port+' is in use. Close the other server or set PORT.':err.message);
 process.exitCode=1;
});
server.listen(port,host,()=>{
 const link=origin||'http://'+(host==='::1'?'[::1]':host)+':'+server.address().port;
 console.log('BorrowBox '+(demo?'sample':'private')+' · '+link);
 if(process.platform==='win32'&&process.argv.includes('--open')&&demo){
  const open=require('node:child_process').spawn('explorer.exe',[link],{stdio:'ignore',detached:true});
  open.on('error',()=>console.log('Open '+link+' in your browser.'));
  open.unref();
 }
});
