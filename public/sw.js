const cacheName='bb-shell-v5';
const shell=['/','/style.css','/app.js','/appearance.js','/sprites.js','/icon.svg','/icon-192.png','/icon-512.png','/app.webmanifest','/media/20.webp'];
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('bb-shell-')&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==location.origin||(!shell.includes(u.pathname)&&!/^\/(media|fonts)\//.test(u.pathname)))return;
 e.respondWith((async()=>{
  const c=await caches.open(cacheName);
  try{const r=await fetch(e.request);if(r.ok)await c.put(e.request,r.clone());return r}
  catch{return (await c.match(e.request,{ignoreSearch:true}))||Response.error()}
 })());
});
