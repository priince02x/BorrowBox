import sprites from './sprites.js';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const root=$('#root'), modal=$('#modal');
const hour=3600000,day=24*hour;
let d,me,route,args,redirect='',timer,codeTimer,track,seq=0,lastPoll=0;
const fmt=new Intl.NumberFormat('en-IN');
const rupee=n=>'₹'+fmt.format(n);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=t=>new Date(t).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
const local=t=>new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16);
const soon=()=>Math.ceil((Date.now()+5*60000)/900000)*900000;
const I=(name,size=20)=>name?`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${sprites[name]||''}</svg>`:'';
const A=(to,label,icon='',cl='button')=>`<a ${['account','inbox','notifications'].includes(to)?'aria-label="'+({account:'My account',inbox:'Messages',notifications:'Notifications'})[to]+'" ':''}class="${cl}" href="#${esc(to)}">${I(icon)}${label}</a>`;
const B=(act,label,icon='',cl='button',extra='')=>`<button type="button" data-do="${esc(act)}" class="${cl}" ${extra}>${I(icon)}${label}</button>`;
const ico=(act,label,icon,cl='icon')=>B(act,'',icon,cl,`aria-label="${esc(label)}" title="${esc(label)}"`);
const submit=(text,icon='ArrowRight')=>`<button class="button primary" type="submit">${text}${I(icon)}</button>`;
const badge=(t,cl='')=>`<span class="tag ${cl}">${t}</span>`;
const field=(name,label,type='text',v='',extra='required')=>`<label>${label}<input type="${type}" name="${name}" value="${esc(v)}" ${extra}></label>`;
const area=(name,label,v='',extra='')=>`<label>${label}<textarea name="${name}" rows="3" ${extra}>${esc(v)}</textarea></label>`;
const select=(name,label,opts,v)=>`<label>${label}<select name="${name}">${Object.entries(opts).map(([k,t])=>`<option value="${esc(k)}" ${k===v?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
const check=(name,text,on=false,other='')=>`<label class="check"><input type="checkbox" name="${name}" ${on?'checked':''} ${other}>${text}</label>`;
const form=(op,body,cl='stack')=>`<form class="${cl}" data-form="${op}">${body}</form>`;
const money=(n,v,cl='')=>`<div class="money ${cl}"><span>${n}</span><strong>${v}</strong></div>`;
const hint=(msg,icon='Info')=>`<div class="hint">${I(icon)}<span>${msg}</span></div>`;
const header=(h,sub='',cta='')=>`<div class="heading"><div><h1>${h}</h1>${sub?`<p>${sub}</p>`:''}</div>${cta}</div>`;
const section=(h,content,link='')=>`<section class="block"><div class="heading"><h2>${h}</h2>${link}</div>${content}</section>`;
const panel=(s,c='')=>`<div class="panel stack ${c}">${s}</div>`;
const split=(a,b)=>`<div class="split"><div class="stack">${a}</div><aside class="stack">${b}</aside></div>`;
const empty=(h,sub,act='',icon='PackageOpen')=>`<div class="empty">${I(icon,36)}<h2>${h}</h2><p>${sub}</p>${act}</div>`;
const label={sell:'Buy used',rent:'Rent',free:'Borrow free'};
const cats=['Electronics','Books','Lab & tools','Cameras','Hostel','Sports','Clothing','Other'];
const dict=arr=>Object.fromEntries(arr.map(t=>[t,t]));
const user=id=>d.members.find(m=>m.id===+id)||{name:'Campus member',id:0};
const item=id=>d.items.find(i=>i.id===+id);
const order=id=>d.orders.find(o=>o.id===+id);
const live=()=>d.items.filter(i=>i.status==='live');
const avatar=(u=me)=>`<span class="avatar av${u.id%4}">${esc(u.name[0].toUpperCase())}</span>`;
const thumb=(i)=>`<img class="thumb" alt="" src="${esc(i.photos[0])}">`;
const price=i=>i.mode==='free'?'Free':rupee(i.price)+(i.mode==='rent'?'<small> / day</small>':'');
const row=(lead,title,sub,right='',to='')=>`<${to?'a href="#'+esc(to)+'"':'div'} class="row">${lead}<div class="grow"><strong>${title}</strong><small>${sub}</small></div>${right}</${to?'a':'div'}>`;
function toast(t){
 $('#toast').textContent=t;$('#toast').className='show';clearTimeout(timer);timer=setTimeout(()=>$('#toast').className='',3500);
}
function close(){
 clearInterval(codeTimer);track?.getTracks().forEach(t=>t.stop());track=null;
 modal.close();modal.innerHTML='';
}
function openModal(title,content){
 close();modal.innerHTML=`<div class="heading"><h2>${title}</h2>${ico('close','Close dialog','X')}</div>${content}`;
 modal.showModal();
}
modal.addEventListener('cancel',close);
modal.addEventListener('click',e=>{if(e.target===modal&&e.clientX<modal.getBoundingClientRect().left)close()});
async function call(method,data,blob=false){
 const opts=data===undefined?{}:{method:'POST',headers:{'X-BorrowBox':'1','X-Campus-User':String(me?.id||0),'Content-Type':blob?'image/jpeg':'application/json'},body:blob?data:JSON.stringify(data)};
 const res=await fetch('/api/'+method,opts);
 const result=await res.json();
 if(!res.ok){
  if((res.status===401&&me)||result.error?.startsWith('Account changed'))location.reload();
  throw new Error(result.error||'Please retry.');
 }
 return result;
}
async function sync(){
 const id=++seq,next=await call('state');if(id!==seq)return false;
 d=next;me=d.me;lastPoll=Date.now();return true;
}
function go(to){
 close();if(location.hash==='#'+to)render();else location.hash=to;
}
async function change(method,payload,to,msg){
 const result=await call(method,payload);
 await sync();close();
 if(typeof to==='function')to=to(result);
 if(to)go(to);else render(false);
 if(msg)toast(msg);
 return result;
}
function ensure(dest){
 if(me)return true;
 redirect=dest||location.hash.slice(1)||'home';go('signin');return false;
}
function brand(){
 return `<a class="brand" href="#${me?'home':'welcome'}"><svg viewBox="0 0 40 40" width="36" height="36" aria-hidden="true"><path fill="#244dfa" fill-rule="evenodd" d="M5 5Q5 2 8 2H15V17C20 11 32 11 36 20C42 34 29 43 16 38C8 36 5 30 5 23Z M15 26C16 33 27 33 27 26C27 18 17 19 15 26Z"/><rect x="19" y="2" width="10" height="8" rx="3" fill="#84acff" transform="rotate(-20 24 6)"/></svg>BorrowBox</a>`;
}
const navLinks=(list,cl='')=>list.map(([r,t,icon])=>A(r,t,icon,cl+(route===r?' selected':''))).join('');
function nav(){
 let unread=d.notices.filter(n=>!n.seen).length;
 let chats=d.messages.filter(m=>m.recipient===me?.id&&!m.seen).length;
 const links=me?[['home','Home'],['explore','Explore'],['kit','Smart Kit'],['activity','Activity']]:[['explore','Marketplace'],['how','How it works'],['kit','Smart Kit'],['compare','Rent or buy?'],['safety','Safety']];
 return `<header><div class="bar">${brand()}<nav>${navLinks(links)}${me?B('more','More '+I('ChevronDown',14),'','navmore'):''}</nav>
 <div class="inline account">${me?`${A('list','List an item','Plus','button primary desktop')}${A('inbox',chats?'<i></i>':'','MessageCircle','icon msg')}${A('notifications',unread?'<i></i>':'','Bell','icon bell')}${A('account',avatar(),'','userlink')}`:
 `${A('signin','Log in','','button plain')}${A('join','Join campus '+I('ArrowUpRight',18),'','button primary desktop')}${ico('more','Open menu','Menu','icon mobile')}`}</div></div></header>`;
}
function dock(){
 return me?`<div class="dock">${navLinks([['home','Home','House'],['explore','Explore','Compass'],['list','List','Plus'],['kit','Smart Kit','Boxes'],['activity','Activity','Clock3']],'docklink')}</div>`:'';
}
function more(){
 const entries=me?[['urgent','Urgent requests','Zap'],['relay','Campus Relay','Repeat2'],['saved','Saved items','Heart'],['compare','Rent or buy?','Scale'],['insights','Campus demand & impact','ChartNoAxesCombined'],['account','Account & settings','Settings'],['help','Help & disputes','LifeBuoy'],...(me.admin?[['admin','Admin dashboard','Shield']]:[])]:
 [['explore','Marketplace','Compass'],['join','Join campus','UserPlus'],['compare','Rent or buy?','Scale'],['how','How it works','Package'],['safety','Safety','ShieldCheck'],['faq','Common questions','CircleHelp']];
 openModal('Campus tools',navLinks(entries,'menu-link'));
}
const search=(value='',hero=false)=>form('search',`${I('Search',22)}<input aria-label="Search campus listings" name="q" type="search" maxlength="80" placeholder="${hero?'Try “camera” or “lab kit”':'Search campus listings'}" value="${esc(value)}"><button aria-label="Search" class="button primary">${hero?'<span>Explore</span>':''}${I('ArrowRight')}</button>`,'search');
function card(i){
 return `<article class="card"><a href="#item/${i.id}"><div class="product-image"><img loading="lazy" src="${esc(i.photos[0])}" alt="${esc(i.title)}">${badge(label[i.mode])}</div><h3>${esc(i.title)}</h3><small>${esc(i.spot)}</small><div class="card-price"><strong>${price(i)}</strong>${i.deposit?`<small>${rupee(i.deposit)} deposit</small>`:''}</div></a>${ico('save:'+i.id,d.saved.includes(i.id)?'Remove from saved':'Save item','Heart','icon heart '+(d.saved.includes(i.id)?'saved':''))}</article>`;
}
const grid=(items,cl='')=>items.length?`<div class="grid ${cl}">${items.map(card).join('')}</div>`:empty('No matches yet','Change the filters or ask students directly.',A('urgent','Post a request','Zap'));
const seeAll=()=>A('explore','Explore all '+I('ArrowRight',16),'','link');
function publicCategories(){
 const tiles=[['Electronics',16],['Lab & tools',2],['Books',4],['Sports',6],['Cameras',1]];
 const cards=tiles.map(([name,pic])=>`<article class="card"><a href="#explore/all//${encodeURIComponent(name)}"><div class="product-image"><img src="/media/${pic}.webp" alt=""></div><h3>${esc(name)}</h3></a></article>`).join('');
 return section('Browse by category','<div class="grid five">'+cards+'</div>',A('explore','All categories','Compass','link'))+
 section('Campus tools','<div class="twocol">'+panel(row(I('Scale',30),'Rent or buy?','Compare rental fees and what you could get back from resale.',I('ChevronRight'),'compare'))+
 panel(row(I('Boxes',30),'Smart Kit','Find your project parts by date, budget and pickup location.',I('ChevronRight'),'kit'))+'</div>');
}
function welcome(){
 const camera=live().find(i=>i.photos[0]==='/media/1.webp');
 return `<section class="hero"><div><span class="verified">${I('ShieldCheck')} Campus marketplace</span><h1>Why buy it<br><em>for one day?</em></h1><p>Rent, borrow or buy second-hand from students on your campus.</p>${search('',true)}</div>
 ${camera?`<a href="#item/${camera.id}" class="glass-feature">${thumb(camera)}<div><strong>${esc(camera.title)}</strong><small>${rupee(camera.price)} / day</small></div>${I('ArrowUpRight',23)}</a>`:''}</section>
 ${d.hosted?publicCategories():live().length?section('Around campus',grid(live().slice(0,5),'five'),seeAll()):
 section('Join your campus',`<div class="twocol">${panel('<h2>'+esc(d.campus)+'</h2><p>Use your personal campus invite to see listings and meet other members.</p>'+A('join','Get started','ArrowRight','button primary'))}${panel('<h2>Already a member?</h2><p>Sign in to see your requests, saved items and handovers.</p>'+A('signin','Sign in','UserRound'))}</div>`)}
 ${d.demo?hint('Sample campus · Try different student accounts from the sign-in screen. No real payments.','Info'):''}`;
}
function home(){
 const pending=d.orders.filter(o=>['approved','active','pending','counter'].includes(o.status)).slice(0,2);
 return `<div class="home-top"><div><span class="muted">${I('MapPin',17)} ${esc(d.campus)}</span><h1>What do you need?</h1>${search()}<div class="quick">${navLinks([['explore/rent','Rent','CalendarDays'],['explore/sell','Buy used','ShoppingBag'],['explore/free','Borrow free','HandHeart'],['urgent','Urgent','Zap']],'button')}</div></div>
 <a class="kit-banner" href="#kit">${I('Boxes',30)}<h2>Build a kit</h2><p>Match the parts to your budget and lab date.</p><b>Open Smart Kit ${I('ArrowUpRight',17)}</b></a></div>
 ${pending.length?`<div class="twocol">${pending.map(o=>panel(orderRow(o),'compact')).join('')}</div>`:''}
 ${section('Near you',live().length?grid(live().slice(0,8)):empty('Be the first to list an item','Share a book, calculator or other spare item with your campus.',A('list','List an item','Plus','button primary')),seeAll())}
 ${section('Campus tools',`<div class="twocol">${panel(row(I('Repeat2',30),'Campus Relay','Book shared time slots.',I('ArrowRight'),'relay'))}${panel(row(I('Scale',30),'Rent or buy?','Compare costs after resale.',I('ArrowRight'),'compare'))}</div>`)}`;
}


function recovery(){
 return '<div class="narrow">'+panel('<h1>Reset password</h1>'+hint('Ask your campus coordinator to send a recovery code to your college email. It expires in 15 minutes.')+
 form('reset',field('email','College email','email')+field('code','Recovery code')+field('password','New password','password','','required minlength="10" maxlength="128" autocomplete="new-password"')+submit('Reset and sign in'))+A('signin','Back to sign in','ArrowLeft','link'))+'</div>';
}
function apply(){
 return '<div class="narrow">'+panel('<h1>Request an invite</h1><p>Enter your college email. Your campus coordinator reviews requests and sends an invitation directly to that address.</p>'+
 form('apply',field('email','College email','email','','required autocomplete="email" maxlength="180"')+submit('Request invite','Send'))+A('join','I already have a code','','link'))+'</div>';
}
function owner(){
 return '<div class="narrow">'+panel('<h1>Coordinator access</h1><p>Review membership requests, manage listings and respond to support cases.</p>'+B('owner','Open dashboard','ShieldCheck','button primary')+A('signin','Back to student login','','link'))+'</div>';
}
function unauthorized(){
 return '<div class="narrow">'+panel('<h1>Owner access required</h1><p>Use the account that owns this campus, or sign in as a student.</p><a class="button" href="/coordinator-exit">Switch account</a>'+A('signin','Student login','','link'))+'</div>';
}
function auth(join){
 const heading=join?'Join BorrowBox':'Welcome back';
 return `<div class="auth"><div class="auth-art"><h2>One campus,<br><em>more to share.</em></h2></div><div class="auth-form">
 <h1>${heading}</h1><p>${esc(d.campus)} · ${d.demo?'Private practice space':'Invite-only exchange'}</p>
 ${d.hosted&&join?A('apply','Need a code? Request an invite','Mail','link request-invite'):''}
 ${d.hosted&&!join&&redirect?hint('Sign in to view campus listings and continue.','LockKeyhole'):''}
 ${form(join?'register':'login',
 (join?field('name','Display name','text','','required minlength="2" maxlength="45"'):'')+
 field('email','College email','email','','required autocomplete="email"')+
 field('password','Password','password','',`required minlength="10" maxlength="128" placeholder="At least 10 characters" autocomplete="${join?'new-password':'current-password'}"`)+
 (join&&!d.demo?field('code','Campus invite code','text','','required placeholder="From your coordinator"'):'')+
 submit(join?'Create account':'Sign in'))}
 ${A(join?'signin':'join',join?'Already a member? Sign in':'New to BorrowBox? Create account','','link')}
 ${!join&&!d.demo?A('recovery','Forgot password?','','link'):''}
 ${d.hosted&&!join?'<a href="/coordinator" class="link coordinator">Coordinator sign-in</a>':''}
 ${d.demo?`<div class="samples"><strong>Try the sample campus</strong><p>Use a second browser profile to test both sides.</p><div class="inline">${B('sample:student','Student')+B('sample:owner','Owner')+B('sample:moderator','Admin')}</div></div>`:''}
 </div></div>`;
}
function explore(saved){
 const mode=args[0]||'all',q=args[1]||'',cat=args[2]||'',condition=args[3]||'',sort=args[4]||'recent';
 let items=live().filter(i=>(!saved||d.saved.includes(i.id))&&(!cat||cat===i.category)&&(!condition||condition===i.condition)&&
 (mode==='all'||i.mode===mode||(mode==='sell'&&i.buy))&&[i.title,i.category,i.description,i.spot].join(' ').toLowerCase().includes(q.toLowerCase()));
 if(sort==='price')items.sort((a,b)=>a.price-b.price);
 const path=(m,c)=>[route,m,encodeURIComponent(q),encodeURIComponent(c),encodeURIComponent(condition),sort].join('/');
 return `<div class="heading explore-head"><h1>${saved?'Saved items':'Explore'}</h1>${search(q)}</div>
 <div class="scroll-tabs">${['',...cats].map(k=>A(path(mode,k),esc(k||'All items'),'','button '+(k===cat?'dark':''))).join('')}</div>
 <div class="market"><div class="filters">${form('filters',
 '<div class="heading"><h3>Filters</h3>'+A(route,'Reset','','link')+'</div>'+select('mode','Listing type',{all:'All listings',...label},mode)+
 select('condition','Condition',{'':'Any condition',...dict(['Like new','Good','Fair'])},condition)+
 select('sort','Sort by',{recent:'Recently added',price:'Price · low to high'},sort)+submit('Apply','SlidersHorizontal'))}</div>
 <div><div class="heading"><strong>${items.length} ${saved?'saved':'campus'} listing${items.length===1?'':'s'}</strong>${B('filters','Filters','SlidersHorizontal','button mobile')}${A(saved?'explore':'saved',saved?'Explore':'Saved','Heart','link desktop')}</div>
 ${saved&&!items.length?empty('Nothing here yet','Tap the heart on a listing to save it.',A('explore','Explore items')):grid(items,'three')}</div></div>`;
}
function filterResults(p){
 const isSearch=p.q!==undefined;
 go([isSearch?'explore':route,isSearch?'all':p.mode,encodeURIComponent(isSearch?p.q:args[1]||''),isSearch?'':encodeURIComponent(args[2]||''),encodeURIComponent(p.condition||''),p.sort||'recent'].join('/'));
}
const dateFields=(n=day)=>`<div class="twocol">${field('start','Pick up','datetime-local',local(soon()))}${field('end','Return','datetime-local',local(soon()+n))}</div>`;
function itemInfo(i){
 const owner=user(i.owner);
 return `<div class="gallery"><img id="large" alt="${esc(i.title)}" src="${esc(i.photos[0])}"><div class="inline">
 ${i.photos.length>1?i.photos.map((p,n)=>B('view:'+n,`<img src="${esc(p)}" alt="Photo ${n+1}">`,'','miniature')).join(''):''}</div>
 <h2>Condition & accessories</h2><p class="pre">${esc(i.description)}</p>
 ${row(avatar(owner),esc(owner.name),owner.completed+' completed exchanges',I('ChevronRight'),'profile/'+i.owner)}
 </div>`;
}
function detail(){
 const i=item(args[0]);if(!i)return missing();
 const own=me?.id===i.owner, sale=i.mode==='sell'||!!i.buy&&args[1]==='sell',p=i.mode==='sell'?i.price:i.buy;
 const slots=d.slots.filter(s=>s.item===i.id);
 const info=`<div class="inline">${badge(esc(i.condition)+' condition')}${badge(esc(i.category),'muted-tag')}${i.relay?badge('Relay enabled','green'):''}</div>
 <h1>${esc(i.title)}</h1><p class="muted">${I('MapPin',17)} ${esc(i.spot)} · ${esc(d.campus)}</p>
 ${i.buy?`<div class="segments">${A('item/'+i.id,'Rent','','tab '+(!sale?'on':''))}${A('item/'+i.id+'/sell','Buy for '+rupee(i.buy),'','tab '+(sale?'on':''))}</div>`:''}
 <div class="heading"><h2 class="rate">${sale?rupee(p):price(i)}</h2>${!sale&&i.mode==='rent'?A('compare/'+i.id,'Compare costs','Scale','link'):''}</div>`;
 let controls;
 if(own)controls=manage(i);
 else if(i.status!=='live')controls=hint('This listing is currently '+esc(i.status)+'.');
 else controls=form('request',
 (sale?field('offer','Your offer (₹)','number',p,`required min="1" max="${p}"`)+field('start','Meet the seller','datetime-local',local(soon())):
 dateFields(i.relay?2*hour:day)+`<small>Up to ${i.maxdays} days. ${i.mode==='rent'?'Each started 24-hour period costs one daily rate.':''}</small><div id="summary"></div>`)+
 field('comment','Message to owner (optional)','text','','maxlength="400" placeholder="Can we meet at the entrance?"')+
 `<div class="inline actions">${submit(sale?'Send offer':i.mode==='rent'?'Request rental':'Request to borrow')}${A('chat/'+i.id+'/'+i.owner,'Chat','MessageCircle')}</div>`+
 '<small>Inspect the item and settle directly at pickup. BorrowBox does not collect payments.</small>');
 return `<div class="heading">${A('explore','Explore','ArrowLeft','link')}<div class="inline">${ico('share','Share listing','Share2')+ico('save:'+i.id,'Save item','Heart','icon '+(d.saved.includes(i.id)?'saved':''))+(!own?ico('report:'+i.id,'Report listing','Flag'):'')}</div></div>
 <div class="detail">${itemInfo(i)}<div class="stack detail-info">${info}${slots.length?hint('Reserved · '+slots.map(s=>date(s.start)+' – '+date(s.end)).join('<br>'),'CalendarDays'):''}${controls}</div></div>`;
}
function breakdown(){
 const f=$('[data-form=request]');if(!f||!$('#summary'))return;
 const i=item(args[0]),days=Math.ceil((Date.parse(f.end.value)-Date.parse(f.start.value))/day);
 $('#summary').innerHTML=days>0&&days<=i.maxdays?money('Rental · '+days+' day'+(days===1?'':'s'),rupee(i.price*days))+money('Refundable deposit to owner',rupee(i.deposit))+money('Due at pickup',rupee(i.deposit+i.price*days),'total'):hint('Check pickup and return times.');
}
function manage(i){
 return `<div class="inline">${badge(esc(i.status))}${['live','paused'].includes(i.status)?A('list/'+i.id,'Edit','Pencil')+B('status:'+i.id+':'+(i.status==='live'?'paused':'live'),i.status==='live'?'Pause':'Resume')+B('archive:'+i.id,'Archive','Trash2','button danger'):''}</div>`;
}
const uploader=(label,multi=false)=>`<label class="upload">${I('ImagePlus',27)}${label}<input type="file" name="photos" accept="image/jpeg,image/png,image/webp" ${multi?'multiple':''}></label><div id="previews" class="inline wrap"></div>`;
function listing(){
 const i=item(args[0])||{};
 if(i.owner&&i.owner!==me.id)return missing();
 return header(i.id?'Edit listing':'List an item',esc(d.campus)+' · Only share what you own.')+
 form('listing',split(panel(
 field('title','Item name','text',i.title,'required minlength="3" maxlength="65" placeholder="e.g. Scientific calculator"')+
 `<div class="twocol">${select('category','Category',dict(cats),i.category)}${select('condition','Condition',dict(['Like new','Good','Fair']),i.condition||'Good')}</div>`+
 area('description','Description',i.description,'required minlength="5" maxlength="700" placeholder="What’s included? Mention existing scratches or missing parts."')+
 uploader(i.id?'Choose replacement photos (optional)':'Add 1–5 item photos',true)+
 (i.photos?'<div class="inline wrap">'+i.photos.map(p=>`<img class="thumb" src="${esc(p)}" alt="">`).join('')+'</div>':'')+
 '<small>The first photo becomes your cover. Keep IDs and private information out of frame.</small>'),
 panel(select('mode','Listing type',{rent:'For rent',sell:'For sale',free:'Lend for free'},i.mode)+
 '<div class="paid-only">'+field('price','Price in ₹ (per day for rentals)','number',i.price||'','min="1" max="100000" required')+'</div>'+
 '<div class="rent-only stack">'+field('deposit','Refundable deposit (₹)','number',i.deposit||0,'required min="0" max="100000"')+
 field('buy','Also sell for (₹, optional)','number',i.buy||'','min="1" max="100000"')+
 check('relay','Offer shared time slots via Campus Relay',i.relay)+'</div>'+
 '<div class="loan-only">'+field('maxdays','Maximum days','number',i.maxdays||7,'required min="1" max="90"')+'</div>'+
 field('spot','Public meetup point','text',i.spot,'required minlength="2" maxlength="55" placeholder="Library steps"')+
 check('consent','I own this item and agree to meet on campus.',false,'required')+
 submit(i.id?'Save changes':'Publish listing','Check'))));
}
function listingMode(){
 const f=$('[data-form=listing]');if(!f)return;
 const m=f.elements.mode.value;
 for(const [sel,hidden] of [['.paid-only',m==='free'],['.rent-only',m!=='rent'],['.loan-only',m==='sell']]){
  $(sel).hidden=hidden;$(sel).querySelectorAll('input').forEach(n=>n.disabled=hidden);
 }
}
async function upload(file,evidence=false){
 if(!file?.size)return '';
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Select a JPEG, PNG or WebP image.');
 if(file.size>12000000)throw Error('Choose an image smaller than 12 MB.');
 const bitmap=await createImageBitmap(file);
 const canvas=document.createElement('canvas'),scale=Math.min(1,1350/Math.max(bitmap.width,bitmap.height));
 canvas.width=bitmap.width*scale;canvas.height=bitmap.height*scale;
 canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 const blob=await new Promise(res=>canvas.toBlob(res,'image/jpeg',.82));
 if(!blob)throw Error('Image could not be processed.');
 return (await call('photo'+(evidence?'?evidence=1':''),blob,true)).url;
}


function orderRow(o){
 const i=item(o.item);if(!i)return '';
 return row(thumb(i),esc(i.title),esc((o.owner===me.id?'To ':'From ')+user(o.owner===me.id?o.guest:o.owner).name)+' · '+date(o.start),badge(o.status,['active','approved','completed'].includes(o.status)?'green':''),'order/'+o.id);
}
function activity(){
 const tab=args[0]||'all',owner=o=>o.owner===me.id;
 const rows=d.orders.filter(o=>tab==='all'||(tab==='out'?owner(o):!owner(o)));
 const earnings=d.orders.filter(o=>owner(o)&&o.status==='completed').reduce((s,o)=>s+o.fee,0);
 const deposit=d.orders.filter(o=>!owner(o)&&['active','disputed'].includes(o.status)).reduce((s,o)=>s+o.deposit,0);
 const listings=d.items.filter(i=>i.owner===me.id&&i.status!=='archived');
 return header('My activity','Manage exchanges and requests.',A('list','List an item','Plus','button primary'))+
 split(panel(`<div class="segments">${[['all','All'],['in','Borrowing'],['out','Lending'],['listings','Listings']].map(([k,t])=>A('activity/'+k,t,'','tab '+(tab===k?'on':''))).join('')}</div>`+
 (tab==='listings'?(listings.map(i=>`<div>${row(thumb(i),esc(i.title),esc(i.spot),price(i),'item/'+i.id)}${manage(i)}</div>`).join('')||empty('Nothing listed','Add a spare item.',A('list','List an item','Plus'))):
 rows.map(orderRow).join('')||empty('No exchanges here','New requests will appear here.',A('explore','Explore','Compass')))),
 panel('<h2>This account</h2>'+money('Completed earnings',rupee(earnings))+money('Deposits with owners',rupee(deposit))+hint('These totals reflect your handovers. Settle money and refunds directly with the other student.','Wallet'))+
 panel(A('saved','Saved items','Heart','link')+A('inbox','Messages','MessageCircle','link')+A('help','Help & disputes','LifeBuoy','link')));
}
function kitProgress(o){
 if(!o.kit||o.guest!==me.id)return '';
 if(o.replacement)return panel(A('order/'+o.replacement,'View replacement request','ArrowRight','link'));
 const group=d.orders.filter(x=>x.kit===o.kit&&!x.replacement);
 const approved=group.filter(x=>['approved','active','completed'].includes(x.status));
 const complete=approved.length===group.length;
 const closed=x=>['declined','cancelled'].includes(x.status);
 const missing=group.filter(closed);
 const title=complete?'All requested parts approved':missing.length?'Part unavailable':'Waiting for kit approvals';
 return panel('<h2>'+title+'</h2>'+money('Approved',approved.length+' / '+group.length)+
 group.map(x=>row(thumb(item(x.item)),esc(item(x.item).title),esc(x.spot),badge(x.status),'order/'+x.id)).join('')+
 money('Current rent and deposits',rupee(group.filter(x=>!closed(x)).reduce((v,x)=>v+x.fee+x.deposit,0)),'total')+
 missing.map(x=>x.start>Date.now()-300000?B('replacement:'+x.id,'Replace '+esc(item(x.item).title),'Repeat2','button wrap-label'):A('urgent/'+encodeURIComponent(item(x.item).title),'Post a new request','Zap')).join(''));
}
function replacements(id){
 const old=order(id),original=item(old.item);
 const days=Math.ceil((old.end-old.start)/day);
 const words=original.title.toLowerCase().split(/\s+/).filter(w=>w.length>=3);
 const rows=live().filter(i=>i.mode!=='sell'&&i.owner!==me.id&&i.id!==original.id&&i.category===original.category&&days<=i.maxdays&&
  !d.orders.some(x=>x.kit===old.kit&&x.item===i.id&&!['declined','cancelled'].includes(x.status))&&
  !d.slots.some(s=>blocks(s,i,old.start,old.end)));
 const score=i=>words.filter(w=>(i.title+' '+i.description).toLowerCase().includes(w)).length;
 rows.sort((a,b)=>score(b)-score(a)||a.price-b.price);
 openModal('Replace '+esc(original.title),'<div class="stack">'+hint('Same dates. Review alternatives in '+esc(original.category)+' and check compatibility before requesting. Your other bookings stay in place.')+
  rows.slice(0,10).map(i=>{
   const total=i.price*days+i.deposit;
   return '<div class="stack">'+row(thumb(i),esc(i.title),esc(i.spot)+' · '+rupee(i.price*days)+' rent + '+rupee(i.deposit)+' deposit',I('ChevronRight'),'item/'+i.id)+B('replace:'+id+':'+i.id+':'+total,'Request for '+rupee(total),'Repeat2','button primary')+'</div>';
  }).join('')+(rows.length?'':'<p>No other listing in this category is free for your dates.</p>')+
  A('urgent/'+encodeURIComponent(original.title),'Ask on campus','Zap')+'</div>');
}
function blocks(s,i,start,end){
 return s.item===i.id&&(s.mode==='sell'||s.status==='disputed'||s.status==='active'&&s.end<Date.now()||s.start<end&&s.end>start);
}

function booking(){
 const o=order(args[0]);if(!o)return missing();
 const i=item(o.item),own=me.id===o.owner,other=user(own?o.guest:o.owner),pending=o.status==='pending',active=o.status==='active',ready=o.status==='approved',done=o.status==='completed',counter=o.status==='counter';
 const action=(op,t,icon='Check',cl='button primary')=>B('order:'+o.id+':'+op,t,icon,cl);
 let controls='';
 if((pending&&own)||(counter&&!own)){
  controls=action('approve',counter?'Accept '+rupee(o.counter):'Approve request');
  if(own&&pending&&o.mode==='sell')controls+=B('counter:'+o.id,'Counteroffer');
 }else if(pending||counter)controls=hint('Waiting for '+esc(other.name)+' to respond.','Clock3');
 if(pending||counter||ready)controls+=action('cancel',own?'Decline':'Cancel request','X','button danger');
 if(ready||active){
  controls=hint(ready?'Meet in person and inspect the item. Settle '+rupee(o.fee+o.deposit)+' directly before confirming.':'Check the return together. Settle the '+rupee(o.deposit)+' deposit directly before confirming.','ShieldCheck')+
   B((own?'confirm:':'code:')+o.id,own?'Enter or scan code':active?'Show return code':'Show pickup code','QrCode','button primary')+controls;
 }
 if(active||done)controls+=B('case:'+o.id,'Report an issue','Flag');
 if(o.status==='disputed')controls=hint('A support case is open. Handovers are paused until a coordinator responds.','Flag');
 if(o.resolution)controls+=hint('Coordinator · '+esc(o.resolution));
 if(done){
  controls+=B('print','Print receipt','Printer');
  if(!d.reviews.some(r=>r.author===me.id&&r.booking===o.id))controls+=B('review:'+o.id,'Rate exchange','Star','button primary');
 }
 return header('Booking #'+o.id,(o.kit?'Project kit · '+esc(o.kit)+' · ':'')+esc(o.spot),A('activity','All activity','ArrowLeft'))+
 split(panel(row(thumb(i),esc(i.title),label[o.mode],badge(o.status,'green'),'item/'+i.id)+
 money('Pick up',date(o.start))+(o.mode==='sell'?'':money('Return',date(o.end)))+
 money(o.mode==='sell'?'Agreed or proposed price':'Rental',rupee(o.fee))+money('Refundable deposit',rupee(o.deposit))+
 (counter?money('Counteroffer',rupee(o.counter)):'')+money(counter?'If accepted':'Total at pickup',rupee((counter?o.counter:o.fee)+o.deposit),'total')+
 (o.comment?`<p class="pre">${esc(o.comment)}</p>`:'')+
 (o.picked?money('Handover confirmed',date(o.picked)):'')+(o.returned?money('Return confirmed',date(o.returned)):'')+
 '<div class="inline wrap actions">'+controls+'</div>')+
 (o.before||o.after?panel('<h2>Condition record</h2><div class="twocol">'+['before','after'].map((k,j)=>o[k]?`<a href="${esc(o[k])}" target="_blank" rel="noopener"><img class="wide" src="${esc(o[k])}" alt="Condition">${j?'Return':'Pickup'} photo</a>`:'').join('')+'</div>'):''),
 kitProgress(o)+panel(row(avatar(other),esc(other.name),own?'Requester':'Owner',I('ChevronRight'),'profile/'+other.id)+
 A('chat/'+i.id+'/'+other.id,'Message','MessageCircle')+hint('Never share a handover code in chat. It confirms the exchange.','LockKeyhole')+
 '<small>This receipt records handovers. Check payments directly with the other student.</small>'));
}
async function showCode(id){
 const r=await call('change',{id,op:'code'}),o=order(id);
 const qr=r.qr.flatMap((row,y)=>row.map((on,x)=>on?`<rect x="${x+4}" y="${y+4}" width="1" height="1"/>`:'')).join('');
 openModal(o.status==='approved'?'Pickup code':'Return code',`<div class="stack center"><svg class="qr" viewBox="0 0 29 29" shape-rendering="crispEdges">${qr}</svg><h1 class="digits">${esc(r.code)}</h1><strong id="expiry"></strong>${hint('Show only after checking the item and settling payment or refund in person.')}${B('code:'+id,'Refresh code','RefreshCw')}</div>`);
 function tick(){const left=Math.max(0,Math.ceil((r.until-Date.now())/1000));$('#expiry').textContent=left?'Expires in '+left+'s':'Expired · request a new code';}
 tick();codeTimer=setInterval(tick,1000);
}
async function scan(){
 if(!('BarcodeDetector' in window)||!navigator.mediaDevices)throw Error('Use the six digits on the other screen.');
 const detector=new BarcodeDetector({formats:['qr_code']});
 track=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}});
 const view=$('#scan');
 if(!view){track.getTracks().forEach(t=>t.stop());return}
 view.hidden=false;view.srcObject=track;await view.play();
 codeTimer=setInterval(async()=>{
  try{const [hit]=await detector.detect(view);if(hit&&/^\d{6}$/.test(hit.rawValue)){
   $('input[name=code]').value=hit.rawValue;view.hidden=true;clearInterval(codeTimer);track.getTracks().forEach(t=>t.stop());
  }}catch{clearInterval(codeTimer);track?.getTracks().forEach(t=>t.stop());toast('Enter the six digits manually.')}
 },400);
}
function inbox(){
 const threads=new Map();
 for(const m of [...d.messages].reverse()){
  const id=m.recipient===me.id?m.sender:m.recipient,k=m.item+'/'+id;
  if(!threads.has(k)&&item(m.item))threads.set(k,row(thumb(item(m.item)),esc(item(m.item).title),esc(user(id).name)+' · '+esc(m.body.slice(0,44)),m.recipient===me.id&&!m.seen?badge('New'):I('ChevronRight'),'chat/'+k));
 }
 return header('Messages','Private conversations about your exchanges.')+panel([...threads.values()].join('')||empty('No messages yet','Start a chat from an item page.',A('explore','Explore items')));
}
function messageList(){
 return d.messages.filter(m=>m.item===+args[0]&&[m.recipient,m.sender].includes(+args[1])).map(m=>`<div class="bubble ${m.sender===me.id?'mine':''}">${esc(m.body)}<small>${date(m.created)}</small></div>`).join('')||hint('Keep your conversation here. Meet at a public campus location.','ShieldCheck');
}
function chat(){
 const i=item(args[0]),u=user(args[1]);
 if(!i||!u.id||me.id===u.id||![me.id,u.id].includes(i.owner))return missing();
 return `<div class="narrow">${header(esc(u.name),'',A('inbox','Inbox','ArrowLeft'))}${panel(row(thumb(i),esc(i.title),esc(i.spot),price(i),'item/'+i.id)+`<div id="messages">${messageList()}</div>`+form('chat','<input name="body" aria-label="Your message" placeholder="Write a message…" maxlength="1000" required autocomplete="off">'+submit('Send','Send'),'inline'))}</div>`;
}
function notifications(){
 return header('Notifications','Requests, bookings and support updates.',B('read','Mark all read','CheckCheck'))+
 panel(d.notices.map(n=>row(I('Bell',24),esc(n.text),date(n.created),n.seen?I('ChevronRight'):badge('New'),n.link)).join('')||empty('All caught up','New notifications will appear here.','','Bell'));
}
function profile(){
 const u=user(args[0]);if(!u.id)return missing();
 const reviews=d.reviews.filter(r=>r.target===u.id);
 return header('Member profile',esc(d.campus))+
 split(panel(row(avatar(u),esc(u.name),u.admin?'Campus coordinator':d.demo?'Sample campus':'Invited member',u.id===me.id?A('account','Edit','Pencil'):'')+
 '<p>'+esc(u.about)+'</p>'+money('Completed exchanges',u.completed)+money('On-time returns',u.returns?u.ontime+' / '+u.returns:'No returns yet')+
 money('Rating',reviews.length?(reviews.reduce((n,r)=>n+r.rating,0)/reviews.length).toFixed(1)+' / 5':'No ratings yet')+
 hint('Only participants can rate an exchange after handover.','BadgeCheck'))+
 section('Active listings',grid(live().filter(i=>i.owner===u.id),'two')),
 panel('<h2>Recent reviews</h2>'+(reviews.slice(0,8).map(r=>row(I('Star'),esc(r.text||'Rating'),date(r.created),r.rating+'/5')).join('')||'<p>No reviews yet.</p>')));
}
function account(){
 return header('Your account',esc(d.campus),A('profile/'+me.id,'Public profile','UserRound'))+
 split(panel(form('profile',row(avatar(me),esc(me.name),esc(me.email))+field('name','Display name','text',me.name,'required minlength="2" maxlength="45"')+area('about','About me',me.about,'maxlength="200"')+check('alerts','Show in-app alerts',me.alerts)+submit('Save changes','Check')))+
 panel('<h2>Privacy & access</h2>'+hint('Your email is private. Do not share your address or ID in listings.','ShieldCheck')+
 money('Signed-in devices',me.sessions||d.sessions.length)+B('revoke','Sign out other devices','Monitor')+(!me.admin?B('delete','Delete account','Trash2','button danger'):'')),
 panel(navLinks([['saved','Saved items','Heart'],['activity/listings','My listings','Package'],['urgent','Urgent requests','Zap'],['relay','Campus Relay','Repeat2'],['insights','Demand & impact','ChartNoAxesCombined'],['help','Help & disputes','LifeBuoy'],...(me.admin?[['admin','Admin dashboard','Shield']]:[])],'menu-link')+B('logout','Sign out','LogOut')));
}


const recipes={'Parking sensor':['Arduino','Ultrasonic sensor','Breadboard'], 'Photography kit':['camera','tripod'],'Study session':['calculator','headphones'],'Custom kit':[]};
function kit(){
 const example=Object.keys(recipes)[0];
 return header('Build a project kit','Match listing titles by date and budget. Check compatibility before requesting.')+
 split(panel(form('kit',select('recipe','Project',dict(Object.keys(recipes)),example)+
 area('parts','Parts needed · one per line',recipes[example].join('\n'),'maxlength="450" required')+
 field('owned','Already have (comma separated)','text','','placeholder="e.g. Arduino"')+
 field('budget','Rental budget (₹, excludes deposits)','number',150,'required min="0"')+dateFields()+submit('Find matching kits','Search'))),
 `<div id="kit-results">${panel('<img src="/media/12.webp" alt="Electronics starter kit" class="wide"><h2>Build around your budget</h2><p>Remove parts you own and compare matching campus listings for the same dates. Include one item per line.</p>')}</div>`);
}
let options=[];
function matchKits(p){
 const start=Date.parse(p.start),end=Date.parse(p.end),days=Math.ceil((end-start)/day);
 if(!(days>0&&start>Date.now()-300000))throw Error('Choose a valid start and return.');
 const owned=p.owned.toLowerCase().split(',').map(t=>t.trim()).filter(Boolean);
 const parts=[...new Set(p.parts.split('\n').map(s=>s.trim().toLowerCase()).filter(t=>t&&!owned.some(v=>t.includes(v))))];
 if(!parts.length||parts.length>8)throw Error('Choose 1–8 parts.');
 const available=live().filter(i=>i.owner!==me.id&&i.mode!=='sell'&&i.maxdays>=days&&!d.slots.some(s=>blocks(s,i,start,end)));
 let matches=[[]],missingParts=[];
 for(const part of parts){
  const words=part.split(/\s+/);
  const choices=available.filter(i=>words.every(t=>i.title.toLowerCase().includes(t))).sort((a,b)=>a.price-b.price);
  if(!choices.length){missingParts.push(part);continue}
  // One physical listing can fulfil only one requested part.
  const combinations=matches.flatMap(a=>choices.slice(0,10).filter(i=>!a.includes(i)).map(i=>[...a,i]));
  if(!combinations.length){missingParts.push(part);continue}
  matches=combinations.sort((a,b)=>sum(a)-sum(b)).slice(0,200);
 }
 function sum(items){return items.reduce((s,i)=>s+i.price*days,0)}
 const stops=a=>new Set(a.map(i=>i.spot)).size;
 const cheap=matches[0],near=[...matches].filter(a=>sum(a)<=+p.budget).sort((a,b)=>stops(a)-stops(b)||sum(a)-sum(b))[0];
 options=[];
 const choices=[cheap,...(near&&stops(near)<stops(cheap)?[near]:[])];
 $('#kit-results').innerHTML=`<div class="stack">${missingParts.length?panel(hint('Missing · '+esc(missingParts.join(', ')),'SearchX')+A('urgent/'+encodeURIComponent(missingParts[0]),'Request missing part','Zap')):''}${choices.map((items,n)=>{
  if(!items.length)return '';
  options.push({items:items.map(i=>({id:i.id,mode:i.mode,total:i.price*days+i.deposit})),title:p.recipe,start,end});
  const fee=sum(items),deposit=items.reduce((s,i)=>s+i.deposit,0);
  return panel('<h2>'+(n?'Fewer pickups':'Lowest cost')+'</h2>'+money('Pickup locations',stops(items))+items.map(i=>row(thumb(i),esc(i.title),esc(i.spot),rupee(i.price*days))).join('')+money('Rental',rupee(fee))+money('Deposits',rupee(deposit))+money('Total at pickups',rupee(fee+deposit),'total')+
  (fee>+p.budget?hint('Over budget by '+rupee(fee-p.budget)):B('kit:'+n,missingParts.length?'Request available parts':'Request kit','Boxes','button primary'))+
  '<small>Each owner approves their part separately.</small>');
 }).join('')}</div>`;
 $('#kit-results').scrollIntoView({behavior:'smooth',block:'nearest'});
}
function compare(){
 const i=item(args[0]);
 return header('Rent or buy?','Compare upfront and estimated net costs.')+
 split(panel((i?row(thumb(i),esc(i.title),esc(i.spot)):'')+
 form('comparison',field('days','Days needed','number',5,'min="1" max="365"')+
 field('daily','Daily rental (₹)','number',i?.price||40,'min="0"')+
 field('deposit','Refundable deposit (₹)','number',i?.deposit??250,'min="0"')+
 field('buy','Purchase price (₹)','number',i?.buy||700,'min="0"')+
 field('resell','Expected resale (₹)','number',i?.buy?Math.floor(i.buy*.7):500,'min="0"'))),
 panel('<h2>Estimated net cost</h2><div id="costs" class="stack"></div>'+(i?A('item/'+i.id,'Return to item','ArrowRight','button primary'):A('explore','Browse listings','Compass'))));
}
function costs(){
 const p=Object.fromEntries(new FormData($('[data-form=comparison]')));
 const rent=p.days*p.daily,sale=p.buy-p.resell,max=Math.max(rent,+p.buy,1);
 $('#costs').innerHTML=[['Rent',rent],['Buy and keep',+p.buy],['Buy and resell',sale]].map(([k,v])=>money(k,rupee(v))+`<progress max="${max}" value="${Math.max(0,v)}"></progress>`).join('')+
 money('Upfront rental',rupee(rent+Number(p.deposit)),'total')+
 hint((sale===rent?'Estimated costs tie.':sale>rent?'Renting saves '+rupee(sale-rent)+'.':'Reselling could save '+rupee(rent-sale)+'.')+' Assumes full deposit return and your estimated resale price.','Scale');
}
function relay(){
 const items=live().filter(i=>i.relay);
 return header('Campus Relay','Book back-to-back time slots on a shared item.',A('list','List an item','Plus'))+
 hint('The owner approves each slot. Return to the owner before the next pickup so the handover stays accountable.','Repeat2')+
 (items.length?`<div class="twocol block">${items.map(i=>panel(row(thumb(i),esc(i.title),esc(i.spot),price(i))+
 (d.slots.filter(s=>s.item===i.id).map(s=>row(I('Clock3'),date(s.start),date(s.end),badge(s.status))).join('')||'<p>Open for requests</p>')+
 A('item/'+i.id,i.owner===me.id?'View listing':'Choose a time','CalendarDays','button primary'))).join('')}</div>`:empty('No relay items yet','Enable shared time slots when listing a rental.'));
}
function urgent(){
 const mine=live().filter(i=>i.owner===me.id&&i.mode!=='sell');
 return header('Urgent requests','Ask for a one-day loan on campus.')+split(panel(form('need',
 field('title','What do you need?','text',args[0]||'','required minlength="2" maxlength="65" placeholder="e.g. HC-SR04 sensor"')+
 field('budget','Maximum daily rent (₹)','number',50,'required min="0"')+
 field('spot','Preferred pickup point','text','','required maxlength="55"')+
 field('deadline','Needed by','datetime-local',local(soon()+hour))+submit('Post request','Zap'))),
 d.needs.filter(n=>n.status==='open'&&n.deadline>Date.now()).map(n=>{
  const own=n.user===me.id;
  const offers=d.offers.filter(o=>o.need===n.id);
  const available=mine.filter(i=>i.price<=n.budget&&!offers.some(f=>f.item===i.id));
  return panel(`<div class="heading"><h3>${esc(n.title)}</h3><span class="tag" data-timer="${n.deadline}"></span></div><p>${esc(n.spot)} · ${date(n.deadline)} · Up to ${rupee(n.budget)}</p>`+
    offers.map(f=>{const i=item(f.item);return i?row(thumb(i),esc(i.title),esc(i.spot)+' · '+rupee(i.price)+' + '+rupee(i.deposit)+' deposit',own?B('accept:'+n.id+':'+f.id+':'+i.id,'Request'):badge('Offered')):''}).join('')+
    (own?B('endneed:'+n.id,'Close request'):available.length?form('offer:'+n.id,select('item','Your listing',Object.fromEntries(available.map(i=>[i.id,i.title])))+submit('Offer this item','Send')):!offers.length?A('list','List a matching item','Plus'):''));
 }).join('')||panel(empty('No active requests','New requests will appear here.','','Zap')));
}
function insights(){
 const a=d.orders.filter(o=>o.status==='completed'),borrowed=a.filter(o=>o.guest===me.id&&o.mode!=='sell');
 const stats=cats.map(c=>[c,live().filter(i=>i.category===c).length]).filter(v=>v[1]).sort((a,b)=>b[1]-a[1]);
 const needs=d.needs.filter(n=>n.status==='open'&&n.deadline>Date.now());
 return header('Campus demand & impact','Live inventory and open requests.')+split(
 panel('<h2>Available on campus</h2>'+stats.map(([k,v])=>money(esc(k),v)+`<progress value="${v}" max="${stats[0][1]}"></progress>`).join('')+
 '<h2>Students need</h2>'+ (needs.map(n=>row(I('Zap'),esc(n.title),date(n.deadline),rupee(n.budget),'urgent')).join('')||'<p>No open requests.</p>')),
 panel('<img class="wide" src="/media/13.webp" alt="Campus courtyard"><h2>Your impact</h2>'+money('Completed exchanges',a.length)+money('Distinct items borrowed',new Set(borrowed.map(o=>o.item)).size)+money('Completed loans',borrowed.length)+money('Rental fees paid',rupee(borrowed.reduce((s,o)=>s+o.fee,0)))+A('list','Share an item','Plus','button primary')));
}
function help(){
 return header('Help & disputes','Keep case details factual. Never upload personal IDs.')+
 split(panel('<h2>Contact support</h2>'+form('case:0:0',area('body','Describe the issue','','required minlength="8" maxlength="1000"')+uploader('Attach one photo (optional)')+submit('Submit case','Send'))+
 hint('For a booking dispute, use Report an issue on your booking.')),d.cases.filter(c=>c.user===me.id).map(c=>caseCard(c,false)).join('')||panel(empty('No cases yet','Your requests and replies will appear here.')));
}
function caseCard(c,admin){
 return panel(`<div class="heading"><h3>Case #${c.id}</h3>${badge(c.status)}</div><small>${date(c.created)} ${c.booking?'· Booking #'+c.booking:''} ${c.item?'· Listing #'+c.item:''}</small><p class="pre">${esc(c.body)}</p>`+
 (c.photo?`<img class="wide" src="${esc(c.photo)}" alt="Evidence">`:'')+
 (c.reply?hint('Response · '+esc(c.reply)):admin?form('resolve:'+c.id,area('reply','Decision & reason','','required minlength="5" maxlength="700"')+submit('Resolve case','Check')):''));
}
function pendingStudents(){
 if(!d.hosted)return '';
 return panel('<h2>Invite requests</h2><p>Confirm membership before sending a code to a college address.</p>'+
  (d.applications.map((r,n)=>row(I('UserRound'),esc(r.email),date(r.created),'<div class="inline wrap">'+B('prepareInvite:'+n,'Review')+B('dismiss:'+n,'Dismiss','','button danger')+'</div>')).join('')||'<small>No pending requests</small>'))+
  panel('<h2>Student recovery</h2><p>Verify the student first. Send the code only to their registered address.</p>'+form('recover',field('email','College email','email')+submit('Issue recovery code','LockKeyhole')));
}
function admin(){
 if(!me.admin)return missing();
 const tab=args[0]||'cases';
 const views={
 cases:()=>d.cases.map(c=>caseCard(c,true)).join('')||empty('No cases','All caught up.'),
 students:()=>pendingStudents()+(d.demo?hint('Student invites are available in private campus mode.'):panel('<h2>Invite a student</h2>'+form('invite',field('email','Verified college address','email')+submit('Create invite code','UserPlus'))))+
 panel(d.members.map(m=>row(avatar(m),esc(m.name),'Member #'+m.id+' · '+m.completed+' exchanges',m.admin?badge('Admin'):B('mod:restrict:'+m.id,m.suspended?'Restore':'Restrict'))).join('')),
 listings:()=>panel(d.items.map(i=>row(thumb(i),A('item/'+i.id,esc(i.title),'','link'),esc(i.status),['live','paused','blocked'].includes(i.status)?B('mod:block:'+i.id,i.status==='blocked'?'Release':'Block'):'')).join('')||'<p>No listings</p>'),
 audit:()=>panel(d.audit.map(a=>row(I('History'),esc(a.action),'By '+esc(user(a.actor).name)+' · '+date(a.created))).join('')||'<p>No recent actions</p>')
 };
 return header('Campus administration',esc(d.campus))+
 `<div class="scroll-tabs">${Object.keys(views).map(k=>A('admin/'+k,k[0].toUpperCase()+k.slice(1),'','button '+(k===tab?'dark':''))).join('')}</div><div class="stack">${Object.hasOwn(views,tab)?views[tab]():''}</div>`;
}


function info(){
 const data=[
 ['Join your campus','Use an invitation sent by the coordinator to your college email. Only members can view listings and messages.'],
 ['Find what you need','Browse listings, compare prices or request a project kit. An owner must approve each booking.'],
 ['Meet in a public place','Check the condition, price and accessories together. Keep your home address and identification documents private.'],
 ['Confirm pickup','Settle directly with the owner. The borrower shows the short-lived code and the owner enters or scans it while both are present.'],
 ['Return and settle','Review pickup photos, agree on any deductions and return the deposit directly. Complete a fresh handover code. BorrowBox does not hold money.'],
 ['What if something goes wrong?','Open your booking and report the issue with a photo. A coordinator can review the case and respond.']
 ];
 return header(({how:'How it works',faq:'Common questions',safety:'Safer exchanges'})[route],esc(d.campus))+
 split(panel(data.map(([t,s],j)=>`<details ${route!=='faq'||!j?'open':''}><summary>${t}</summary><p>${s}</p></details>`).join('')),
 panel('<img src="/media/13.webp" alt="Campus" class="wide">'+A(me?'explore':'join',me?'Explore listings':'Join campus','ArrowRight','button primary')));
}
const missing=()=>empty('Page unavailable','This link may have expired.',A(me?'home':'welcome','Back home','House'));
const views={welcome,recovery,apply,owner,unauthorized,signin:()=>auth(false),join:()=>auth(true),home,explore:()=>explore(false),saved:()=>explore(true),item:detail,list:listing,order:booking,activity,profile,account,notifications,inbox,chat,kit,compare,relay,urgent,insights,help,admin,how:info,safety:info,faq:info};
function render(reset=true){
 let path;try{path=location.hash.slice(1).split('/').map(decodeURIComponent)}catch{path=['404']}
 route=path.shift()||(me?'home':'welcome');args=path;
 if(!me&&!['welcome','signin','join','recovery','how','faq','safety','compare',...(d.hosted?['owner','apply','unauthorized']:[]),...(d.demo?['explore','item']:[])].includes(route)){
  redirect=location.hash.slice(1);route='signin';
 }
 if(me&&['signin','join','recovery','welcome','apply','owner'].includes(route))route=route==='owner'&&me.admin?'admin':'home';
 if(!d.hosted&&['owner','apply','unauthorized'].includes(route))route='404';
 document.body.className=route+(me?' logged':'');
 const y=scrollY;
 root.innerHTML=nav()+`<main class="${route==='welcome'?'landing':''}">${Object.hasOwn(views,route)?views[route]():missing()}</main>`+dock()+
 `<footer><span>BorrowBox · ${esc(d.campus)}${d.demo?' · Sample data':''}</span>${A('safety','Safety','','link')}${A('faq','FAQ','','link')}${me?B('more','More tools','','link'):''}</footer>`;
 listingMode();breakdown();if(route==='compare')costs();
 if($('#messages')){
   $('#messages').scrollTop=$('#messages').scrollHeight;
   if(d.messages.some(m=>m.item===+args[0]&&m.sender===+args[1]&&!m.seen))call('read',{item:+args[0],from:+args[1]}).catch(()=>{});
 }
 countdown();scrollTo(0,reset?0:y);
}
function countdown(){
 $$('[data-timer]').forEach(el=>{
  const seconds=Math.floor((Number(el.dataset.timer)-Date.now())/1000);
  el.textContent=seconds<=0?'Expired':[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
 });
}
function orderDialog(id,method){
 const o=order(id);
 if(method==='confirm')openModal(o.status==='approved'?'Confirm pickup':'Confirm return',
 form('confirm:'+id,field('code','Handover code','text','','required inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="Six digits"')+
 ('BarcodeDetector' in window?B('scan','Scan QR','ScanLine')+'<video id="scan" muted playsinline hidden></video>':'<small>Enter the six digits displayed beside the QR code.</small>')+
 uploader('Attach a condition photo (optional)')+check('inspect','We checked the item together and settled payment or deposit directly.',false,'required')+submit('Confirm exchange','Check')));
 else if(method==='counter')openModal('Counteroffer',form('counter:'+id,field('offer','New price (₹)','number',o.fee,'required min="1"')+submit('Send counteroffer')));
 else if(method==='review')openModal('Rate this exchange',form('review:'+id,select('rating','Rating',{'5':'5 · Excellent','4':'4 · Good','3':'3 · Okay','2':'2 · Poor','1':'1 · Bad'},'5')+area('body','Public feedback','','maxlength="300"')+submit('Post review','Star')));
}
function confirmDialog(t,msg,act,cta){
 openModal(t,'<div class="stack"><p>'+msg+'</p>'+B(act,cta,'Check','button primary')+B('close','Back')+'</div>');
}
async function click(action){
 const [op,a,b,c]=action.split(':'),id=Number(a);
 switch(op){
  case 'close':close();break;
  case 'more':more();break;
  case 'filters':openModal('Filters',$('.filters').innerHTML);break;
  case 'save':if(ensure())await change('save',{id,on:!d.saved.includes(id)},null,d.saved.includes(id)?'Removed from saved':'Saved');break;
  case 'owner':await change('owner',{},'admin/students');break;
  case 'prepareInvite':{
   const addr=d.applications[id].email;
   openModal('Review membership',form('invite',hint('Confirm this student belongs to your campus.')+field('email','College address','email',addr,'required readonly')+submit('Create invite code','UserPlus')));
   break;
  }
  case 'dismiss':await change('dismiss',{email:d.applications[id].email},null,'Request dismissed.');break;
  case 'sample':case 'logout':{
   if(op==='logout'&&d.hosted&&me.admin){await call('logout',{});location.replace('/coordinator-exit');break}
   const to=op==='logout'?'welcome':redirect||'home';redirect='';
   await change(op,{role:a},to);break;
  }
  case 'view':$('#large').src=item(args[0]).photos[id];break;
  case 'share':{
   if(navigator.share)await navigator.share({title:item(args[0]).title,url:location.href});
   else{await navigator.clipboard.writeText(location.href);toast('Listing link copied.')}break;
  }
  case 'archive':confirmDialog('Archive this item?','This will remove the item from campus listings.','status:'+id+':archived','Archive');break;
  case 'status':await change('status',{id,status:b},'activity/listings','Listing updated.');break;
  case 'order':confirmDialog(b==='approve'?'Approve exchange?':'Close this request?',b==='approve'?'This will reserve the selected dates.':'Both students will see the updated booking status.','apply:'+id+':'+b,'Confirm');break;
  case 'apply':await change('change',{id,op:b},null,'Booking updated.');break;
  case 'code':await showCode(id);break;
  case 'scan':await scan();break;
  case 'confirm':case 'counter':case 'review':orderDialog(id,op);break;
  case 'print':window.print();break;
  case 'case':case 'report':if(ensure())openModal('Report a problem',form('case:'+(op==='case'?id:0)+':'+(op==='report'?id:0),area('body','Describe the problem','','required minlength="8" maxlength="1000"')+uploader('Add evidence (optional)')+submit('Send to support')));break;
  case 'kit':await change('kit',options[id],r=>'order/'+r.ids[0],'Requests sent to owners.');break;
  case 'replacement':replacements(id);break;
  case 'replace':await change('replace',{id,item:+b,total:+c},r=>'order/'+r.id,'Replacement requested.');break;
  case 'read':await change('read',{},null,'Notifications read.');break;
  case 'revoke':await change('revoke',{},null,'Other devices signed out.');break;
  case 'delete':openModal('Delete your account?',form('delete',hint('This removes your login, hides your listings and anonymises your profile. Exchange records, messages and photos may remain for case review.')+field('confirm','Type DELETE to confirm','text','','required pattern="DELETE"')+submit('Delete my account','Trash2')));break;
  case 'endneed':await change('close',{id},null,'Request closed.');break;
  case 'accept':{
   const i=item(c);
   confirmDialog('Request this item?',esc(i.title)+' · One day, '+rupee(i.price+i.deposit)+' including deposit. The owner will confirm the booking. This closes your urgent post.','take:'+id+':'+b+':'+c,'Send request');break;
  }
  case 'take':{const i=item(c);await change('close',{id,offer:+b,total:i.price+i.deposit},'activity','Request sent.');break}
  case 'mod':confirmDialog('Confirm moderation','This updates access and records the change in the audit log.','moderate:'+a+':'+b,'Confirm');break;
  case 'moderate':await change('admin',{id:+b,op:a},null,'Updated.');break;
 }
}
async function submitForm(f){
 const [op,a,b]=f.dataset.form.split(':'),id=+a,p=Object.fromEntries(new FormData(f));
 switch(op){
  case 'search':case 'filters':filterResults(p);break;
  case 'apply':{
   await call('apply',p);
   f.reset();
   openModal('Request received',hint('If this address is eligible, your coordinator can send an invite after review.')+A('join','Enter an invite code','Mail','button primary'));break;
  }
  case 'recover':case 'invite':{
   const {code}=await call(op,p);
   f.reset();close();
   const reset=op==='recover';
   openModal(reset?'Recovery code':'Campus invite',hint('Send this code privately to '+esc(p.email)+'. It expires in '+(reset?'15 minutes':'24 hours')+'. No automatic email is sent.')+'<p class="invite-code">'+esc(code)+'</p>');
   if(!reset){await sync();render(false)}
   break;
  }
  case 'reset':case 'register':case 'login':{
   const to=redirect||'home';await change(op,p,to);redirect='';break;
  }
  case 'listing':{
   const files=Array.from(f.elements.photos.files);
   if(files.length>5)throw Error('Choose up to five photos.');
   const photos=files.length?[]:item(args[0])?.photos;
   for(const file of files)photos.push(await upload(file));
   if(!photos?.length)throw Error('Add at least one image.');
   await change('item',{...p,id:+args[0]||undefined,photos,price:+p.price||0,deposit:+p.deposit||0,buy:+p.buy||0,maxdays:+p.maxdays||1,relay:!!p.relay},r=>'item/'+r.id,'Listing saved.');break;
  }
  case 'request':{
   if(!ensure())return;
   const i=item(args[0]),start=Date.parse(p.start),end=Date.parse(p.end),sale=!!p.offer;
   await change('request',{item:i.id,mode:sale?'sell':i.mode,start,end,offer:+p.offer,comment:p.comment,total:sale?+p.offer:i.price*Math.ceil((end-start)/day)+i.deposit},r=>'order/'+r.id,'Request sent.');break;
  }
  case 'confirm':await change('change',{id,op,code:p.code,inspect:!!p.inspect,photo:await upload(p.photos,true)},null,'Exchange confirmed.');break;
  case 'counter':await change('change',{id,op,offer:+p.offer},null,'Counteroffer sent.');break;
  case 'review':await change('review',{id,body:p.body,rating:+p.rating},null,'Review posted.');break;
  case 'chat':await change('chat',{item:+args[0],to:+args[1],body:p.body});$('input[name=body]')?.focus();break;
  case 'profile':await change('profile',{...p,alerts:!!p.alerts},null,'Changes saved.');break;
  case 'delete':await change('delete',p,'welcome','Account removed.');break;
  case 'comparison':costs();break;
  case 'kit':matchKits(p);break;
  case 'need':await change('need',{...p,budget:+p.budget,deadline:Date.parse(p.deadline)},'urgent','Posted.');break;
  case 'offer':await change('offer',{item:+p.item,need:id},null,'Offer sent.');break;
  case 'case':await change('case',{booking:id,item:+b,body:p.body,photo:await upload(p.photos,true)},'help','Support case opened.');break;
  case 'resolve':await change('admin',{op:'resolve',id,reply:p.reply},null,'Case closed.');break;
 }
}
function problem(e){
 if(e.name==='AbortError')return;
 const msg=e.message==='Failed to fetch'?'Offline. Reconnect and check Activity before trying again.':e.message;
 if(modal.open){modal.querySelector('.error')?.remove();modal.insertAdjacentHTML('afterbegin','<p class="error" role="alert">'+esc(msg)+'</p>')}
 else toast(msg);
}
document.addEventListener('click',async e=>{
 if(e.target.closest('a')&&modal.open)close();
 const btn=e.target.closest('[data-do]');if(!btn||btn.disabled)return;
 btn.disabled=true;try{await click(btn.dataset.do)}catch(err){problem(err)}finally{btn.disabled=false}
});
document.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target;if(f.dataset.busy)return;f.dataset.busy='1';
 const btn=f.querySelector('button[type=submit]');if(btn)btn.disabled=true;
 try{await submitForm(f)}catch(err){problem(err)}finally{if(btn)btn.disabled=false;delete f.dataset.busy}
});
document.addEventListener('input',e=>{
 if(route==='compare')costs();if(route==='item')breakdown();
 if(route==='kit'&&e.target.closest('form'))$('#kit-results').innerHTML=hint('Find kits to update your matches.');
});
document.addEventListener('change',e=>{
 if(e.target.name==='mode')listingMode();
 if(e.target.name==='recipe')$('textarea[name=parts]').value=recipes[e.target.value].join('\n');
 if(e.target.name==='photos'){
  const target=e.target.closest('form').querySelector('#previews');target.replaceChildren();
  for(const file of [...e.target.files].slice(0,5)){
   const el=new Image();el.className='thumb';el.src=URL.createObjectURL(file);el.onload=()=>URL.revokeObjectURL(el.src);target.append(el);
  }
 }
});
window.addEventListener('hashchange',()=>{close();if(d)render()});
window.addEventListener('online',()=>{if(!d)location.reload();else poll()});
window.addEventListener('offline',()=>toast('Offline · changes require a connection.'));
async function poll(){
 if(!me||document.hidden||modal.open||Date.now()-lastPoll<3000||!navigator.onLine||$('[data-busy]'))return;
 const old=d;
 try{
  const next=await call(d.hosted?'state?revision='+d.revision+'&viewer='+me.id:'state');
  if(next.unchanged){lastPoll=Date.now();return}
  if(old!==d||modal.open||$('[data-busy]'))return;
  d=next;me=d.me;lastPoll=Date.now();
  if(!me||me.id!==old.me?.id){redirect='';go(me?'home':'signin');return}
  if(d.me.alerts&&d.notices[0]?.id> (old.notices[0]?.id||0))toast(d.notices[0].text);
  const changed=k=>JSON.stringify(old[k])!==JSON.stringify(d[k]);
  if(route==='chat'&&changed('messages')){
    const box=$('#messages');box.innerHTML=messageList();box.scrollTop=box.scrollHeight;
    await call('read',{item:+args[0],from:+args[1]});
  }
  if(!document.activeElement?.matches('input,textarea,select')&&['activity','order','home','inbox','notifications','admin','relay','explore'].includes(route)&&['orders','items','notices','messages','cases','slots','applications','needs','offers'].some(changed))render(false);
  else if($('.account')&&(changed('notices')||changed('messages')))$('header').outerHTML=nav();
 }catch{}
}
setInterval(poll,7000);setInterval(countdown,1000);
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
async function start(){
 try{await sync()}catch{root.innerHTML=empty('Unable to connect','Check your network and reopen BorrowBox.',B('retry','Try again','RefreshCw'),'WifiOff');$('[data-do=retry]').onclick=()=>location.reload();return}
 render();
}
start();

