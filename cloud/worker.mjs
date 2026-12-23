import {campusContext,check,hash,token} from './store.mjs';
import {accountAction} from './accounts.mjs';
import {marketplace} from './market.mjs';

const webOrigin='https://priince02x.github.io';
export function wrap(assets,QRCode){
 const protect={
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'private, no-store',
  'Content-Security-Policy':"default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
  'Permissions-Policy':'camera=(self), microphone=(), geolocation=()'
 };
 const sessionCookie=secret=>'__Host-bb_session='+secret+'; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age='+(secret?1209600:0);
 const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{...protect,...headers}});
 function page(req,path){
  if(!Object.hasOwn(assets,path))return json({error:'Page unavailable.'},404);
  const [type,body]=assets[path];
  const headers={...protect,'Content-Type':type,'Cache-Control':/^\/(media|fonts)\//.test(path)?'public, max-age=86400':'no-cache'};
  return new Response(req.method==='HEAD'?null:Uint8Array.from(atob(body),c=>c.charCodeAt(0)),{headers});
 }
 async function body(req,max){
  check(req.body&&Number(req.headers.get('content-length')||0)<=max,'Missing or oversized upload.',413);
  const reader=req.body.getReader(),chunks=[];
  let size=0;
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   if((size+=value.length)>max){await reader.cancel();check(false,'File too large.',413)}
   chunks.push(value);
  }
  const out=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.length}
  return out;
 }
 async function handle(req,env,remote){
  const url=new URL(req.url),path=url.pathname;
  const get=req.method==='GET';
  if(get&&['/coordinator','/admin','/admin/'].includes(path))return Response.redirect(new URL('/#admin',url),302);
  if(!path.startsWith('/api/')&&!path.startsWith('/photo/')){
   check(get||req.method==='HEAD','Method not allowed.',405);
   return page(req,path==='/'?'/index.html':path);
  }
  const ctx=campusContext(env);
  const {one,run,prepare}=ctx;
  const market=marketplace(ctx,QRCode);
  const raw=remote?req.headers.get('x-campus-session')||'':(req.headers.get('cookie')||'').match(/(?:^|;\s*)__Host-bb_session=([a-f0-9]{64})\b/)?.[1]||'';
  if(get&&path==='/api/state'&&!raw)return json(await market.state(null));
  const sid=await hash('v3:'+raw);
  const rev=await ctx.readRevision();
  const member=raw?await one('SELECT u.id,u.admin,u.campus_key FROM sessions s JOIN users u ON s.user=u.id WHERE s.token=? AND s.expires>? AND u.suspended=0',sid,Date.now()):null;
  const uid=member?.id;
  if(get&&path==='/api/state'){
   if(uid&&url.searchParams.get('revision')===String(rev)&&url.searchParams.get('viewer')===String(uid))return json({unchanged:true});
   return json({...await market.state(uid),revision:rev});
  }
  if(get&&path.startsWith('/photo/')){
   check(uid,'Sign in first.',401);
   const key=path.slice(7);
   check(/^[a-f0-9]{64}$/.test(key),'Photo unavailable.',404);
   const photo=await one(`SELECT id FROM photos WHERE id=? AND
     (owner=? OR ?=1 OR (purpose='listing' AND EXISTS (
       SELECT 1 FROM items i JOIN users u ON u.id=i.owner JOIN json_each(i.photos) j
       WHERE j.value=? AND COALESCE(u.campus_key,?)=? AND ((i.status='live' AND u.suspended=0)
        OR i.id IN (SELECT item FROM orders WHERE guest=? UNION SELECT item FROM messages WHERE recipient=? OR sender=?))))
      OR EXISTS(SELECT 1 FROM orders WHERE (owner=? OR guest=?) AND (before=? OR after=?))
      OR EXISTS(SELECT 1 FROM relays r JOIN orders a ON a.id=r.outgoing JOIN orders z ON z.id=r.incoming
       WHERE r.completed IS NULL AND r.photo=? AND (a.owner=? OR z.guest=?)))`,
    key,uid,member.admin,path,ctx.legacy.key,member.campus_key||ctx.legacy.key,uid,uid,uid,uid,uid,path,path,path,uid,uid);
   check(photo,'Photo unavailable.',404);
   const file=await env.BUCKET.get(key);
   check(file,'Photo unavailable.',404);
   return new Response(file.body,{headers:{...protect,'Content-Type':'image/jpeg'}});
  }
  check(req.method==='POST'&&(remote||req.headers.get('origin')===url.origin)&&req.headers.get('x-borrowbox')==='1','Invalid request origin.',403);
  const op=path.slice(5),actor=req.headers.get('x-campus-user');
  check(actor===String(uid||0),'Account changed in another tab. Refresh this page.',409);
  const ip=req.headers.get('CF-Connecting-IP')||'local';
  const auth=['login','adminLogin','register','setup','reset','security','contact','factorStart','factorFinish','factorOff','resubmit'].includes(op);
  if(auth){
   await ctx.rate((op==='register'?'join:':'auth:')+ip,op==='register'?8:30);
   if(['setup','adminLogin'].includes(op))await ctx.rate('admin:'+ip,8);
  }
  else if(uid)await ctx.rate('write:'+uid,120);
  if(op==='photo'){
   check(uid,'Sign in to upload.',401);
   if(!url.searchParams.has('evidence'))check(await one("SELECT id FROM users WHERE id=? AND flagged=0 AND (verification='verified' OR admin=1)",uid),'Verify your college ID first.',403);
   const bytes=await body(req,1200000);
   check(bytes.length>=20&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217,'Upload a JPEG photo.');
   const usage=await one('SELECT COALESCE(SUM(bytes),0) AS n FROM photos WHERE owner=?',uid);
   check(usage.n+bytes.length<=50000000,'Your 50 MB campus storage allowance is full.');
   const key=token();
   await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:'image/jpeg'}});
   run('INSERT INTO photos VALUES (?,?,?,?,?)',key,uid,url.searchParams.has('evidence')?'evidence':'listing',bytes.length,Date.now());
   try{await ctx.commit()}catch(e){await env.BUCKET.delete(key);throw e}
   return json({url:'/photo/'+key});
  }
  let b;
  const input=await body(req,[`register`,`resubmit`].includes(op)?885000:16384);
  try{b=JSON.parse(new TextDecoder().decode(input))}catch{check(false,'Invalid request.')}
  check(b&&typeof b==='object'&&!Array.isArray(b));
  if(auth){
   const {secret,...publicData}=await accountAction(ctx,req,env,op,b,sid,uid);
   await ctx.commit();
   if(remote&&secret)publicData.session=secret;
   return json({ok:true,...publicData},200,secret&&!remote?{'Set-Cookie':sessionCookie(secret)}:{});
  }
  if(op==='logout'){
   if(uid){run('DELETE FROM sessions WHERE token=?',sid);await ctx.commit()}
   return json({},200,{'Set-Cookie':sessionCookie('')});
  }
  check(uid,'Please sign in again.',401);
  const result=await market.action(uid,op,b,sid);
  await ctx.commit();
  return json(result,result.error?400:200);
 }
 async function respond(req,env,remote){
  try{return await handle(req,env,remote)}
  catch(err){
   if(!err.status)console.error('Request failed',new URL(req.url).pathname.split('/')[1],err.name);
   return json({error:err.status?err.message:'Something went wrong. Please try again.'},err.status||500);
  }
 }
 return {async fetch(req,env){
  const remote=req.headers.get('origin')===webOrigin;
  const path=new URL(req.url).pathname;
  if(!remote||!(path.startsWith('/api/')||path.startsWith('/photo/')))return respond(req,env,false);
  const headers={'Access-Control-Allow-Origin':webOrigin,'Vary':'Origin',
    'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Max-Age':'600',
    'Access-Control-Allow-Headers':'Content-Type, X-BorrowBox, X-Campus-User, X-Campus-Session'};
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  const r=await respond(req,env,true);
  return new Response(r.body,{status:r.status,headers:{...Object.fromEntries(r.headers),...headers}});
 }};
}
