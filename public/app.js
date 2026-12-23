import sprites from './sprites.js';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const root=$('#root'), modal=$('#modal');
const hour=3600000,day=24*hour;
let timedRefresh=0,mediaGeneration=0,scanTimer,countdownTimer,lastThread='',polling=false;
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
 clearInterval(codeTimer);stopScanner();
 modal.close();modal.innerHTML='';
}
function openModal(title,content){
 close();modal.innerHTML=markup(`<div class="heading"><h2>${title}</h2>${ico('close','Close dialog','X')}</div>${content}`);
 modal.showModal();
}
modal.addEventListener('cancel',close);
modal.addEventListener('click',e=>{if(e.target===modal&&e.clientX<modal.getBoundingClientRect().left)close()});
const remote=$('meta[name=campus-api]')?.content||'';
let session='',sample=null;
const photoCache=new Map(),photoRequests=new Map();
function forgetPhotos(){
 for(const v of photoCache.values())URL.revokeObjectURL(v);
 photoCache.clear();
 photoRequests.clear();
}
function prunePhotos(){
 if(!photoCache.size)return;
 const visible=new Set($$('img[data-photo]').map(img=>img.dataset.photo));
 for(const [key,url] of photoCache)if(!visible.has(key)){
  URL.revokeObjectURL(url);photoCache.delete(key);
 }
}
function markup(html){
 if(!remote)return html;
 return html.replaceAll('src="/media/','src="./public/media/').replaceAll('src="/photo/','data-photo="/photo/');
}
async function loadPhoto(el){
 const key=el.dataset.photo,auth=session;
 if(!key||!/^\/photo\/[a-f0-9]{64}$/.test(key)||!auth||!el.isConnected)return;
 const current=()=>auth===session&&el.isConnected&&el.dataset.photo===key;
 let request;
 try{
  if(!photoCache.has(key)){
   request=photoRequests.get(key);
   if(!request){
    request=fetch(remote+key,{headers:{'X-Campus-Session':auth},credentials:'omit'}).then(res=>{
     if(!res.ok)throw Error('Photo unavailable');
     return res.blob();
    });
    photoRequests.set(key,request);
   }
   const file=await request;
   if(!current())return;
   if(!photoCache.has(key))photoCache.set(key,URL.createObjectURL(file));
  }
  if(current())el.src=photoCache.get(key);
 }catch{if(current())el.alt='Image unavailable'}
 finally{
  if(request&&photoRequests.get(key)===request)photoRequests.delete(key);
 }
}
async function call(method,data,blob=false){
 if(method==='login'&&data.email.trim()==='User'&&data.password==='admin'){
  const sandbox=await import('./sample.js?v=5');
  sample=sandbox.createSample();
  return {};
 }
 if(sample){
  if(method==='logout'){sample('logout');sample=null;return {}}
  return sample(method,data);
 }
 const opts=data===undefined?{}:{method:'POST',headers:{'X-BorrowBox':'1','X-Campus-User':String(me?.id||0),'Content-Type':blob?'image/jpeg':'application/json'},body:blob?data:JSON.stringify(data)};
 if(remote){
  opts.credentials='omit';
  if(session)opts.headers={...opts.headers,'X-Campus-Session':session};
 }
 if(remote&&!session&&method==='state')return {hosted:true,me:null,items:[],members:[],orders:[],notices:[],messages:[],saved:[],campus:'Campus marketplace'};
 const res=await fetch(remote+'/api/'+method,opts);
 const result=await res.json();
 if(!res.ok){
  if((res.status===401&&me)||result.error?.startsWith('Account changed'))location.reload();
  throw new Error(result.error||'Please retry.');
 }
 if(remote&&result.session){session=result.session;delete result.session}
 if(method==='logout'||method==='delete'||method.startsWith('state')&&!result.unchanged&&!result.me){
  session='';forgetPhotos();
 }
 return result;
}
async function sync(){
 const id=++seq,next=await call('state');if(id!==seq)return false;
 timedRefresh=Date.now();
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
 <div class="inline account">${themeButton()}${me?`${A('list','List an item','Plus','button primary desktop')}${A('inbox',chats?'<i></i>':'','MessageCircle','icon msg')}${A('notifications',unread?'<i></i>':'','Bell','icon bell')}${A('account',avatar(),'','userlink')}`:
 `${A('signin','Log in','','button plain')}${A('join','Join campus '+I('ArrowUpRight',18),'','button primary desktop')}${ico('more','Open menu','Menu','icon mobile')}`}</div></div></header>`;
}
function dock(){
 return me?`<div class="dock">${navLinks([['home','Home','House'],['explore','Explore','Compass'],['list','List','Plus'],['kit','Smart Kit','Boxes'],['activity','Activity','Clock3']],'docklink')}</div>`:'';
}
function more(){
 const entries=me?[['urgent','Urgent requests','Zap'],['relay','Campus Relay','Repeat2'],['saved','Saved items','Heart'],['compare','Rent or buy?','Scale'],['photos','Photo check','ScanSearch'],['insights','Campus demand & impact','ChartNoAxesCombined'],['account','Account & settings','Settings'],['help','Help & disputes','LifeBuoy'],...(me.admin?[['admin','Admin dashboard','Shield']]:[])]:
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
 section('Join your campus',`<div class="twocol">${panel('<h2>'+esc(d.campus)+'</h2><p>Join with your student ID to see listings and meet other members.</p>'+A('join','Get started','ArrowRight','button primary'))}${panel('<h2>Already a member?</h2><p>Sign in to see your requests, saved items and handovers.</p>'+A('signin','Sign in','UserRound'))}</div>`)}
 ${d.demo?hint('Local practice campus.','Info'):''}`;
}
function home(){
 const pending=d.orders.filter(o=>['approved','active','pending','counter'].includes(o.status)).slice(0,2);
 return `<div class="home-top"><div><span class="muted">${I('MapPin',17)} ${esc(d.campus)}</span><h1>What do you need?</h1>${search()}<div class="quick">${navLinks([['explore/rent','Rent','CalendarDays'],['explore/sell','Buy used','ShoppingBag'],['explore/free','Borrow free','HandHeart'],['urgent','Urgent','Zap']],'button')}</div></div>
 <a class="kit-banner" href="#kit">${I('Boxes',30)}<h2>Build a kit</h2><p>Match the parts to your budget and lab date.</p><b>Open Smart Kit ${I('ArrowUpRight',17)}</b></a></div>
 ${pending.length?`<div class="twocol">${pending.map(o=>panel(orderRow(o),'compact')).join('')}</div>`:''}
 ${section('Near you',live().length?grid(live().slice(0,8)):empty('Be the first to list an item','Share a book, calculator or other spare item with your campus.',A('list','List an item','Plus','button primary')),seeAll())}
 ${section('Campus tools',`<div class="twocol">${panel(row(I('Repeat2',30),'Campus Relay','Pass an item between borrowers.',I('ArrowRight'),'relay'))}${panel(row(I('Scale',30),'Rent or buy?','Compare costs after resale.',I('ArrowRight'),'compare'))}
 ${panel(row(I('ChartNoAxesCombined',30),'Demand & impact','Find shortages and see your savings.',I('ArrowRight'),'insights'))}
 ${panel(row(I('ScanSearch',30),'Photo check','Compare pickup and return photos.',I('ArrowRight'),'photos'))}</div>`)}`;
}




function themeButton(){
 const text=document.documentElement?.dataset.theme==='dark'?'Switch to light mode':'Switch to dark mode';
 return `<button type="button" class="icon theme-switch" aria-label="${text}" title="${text}">
 <svg class="night" aria-hidden="true" viewBox="0 0 24 24"><path d="M21 14A9.4 9.4 0 0 1 10 3a9.3 9.3 0 1 0 11 11Z"/><path d="M17 3v5m-2.5-2.5h5"/></svg>
 <svg class="day" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg></button>`;
}
const passwordRules=min=>[
 [min+'+ characters',s=>s.length>=min&&s.length<=128],
 ['Uppercase (A–Z)',s=>/\p{Lu}/u.test(s)],
 ['Lowercase (a–z)',s=>/\p{Ll}/u.test(s)],
 ['Number (0–9)',s=>/\p{Nd}/u.test(s)],
 ['Special character (! @ #)',s=>/[\p{P}\p{S}]/u.test(s)]
];
const peeker=`<svg class="peek-art" viewBox="0 0 36 26" aria-hidden="true">
 <g class="eyes-open"><ellipse cx="10" cy="13" rx="7" ry="10"/><ellipse cx="25" cy="13" rx="7" ry="10"/>
 <g class="pupils"><ellipse cx="8" cy="14" rx="3.7" ry="5.2"/><ellipse cx="23" cy="14" rx="3.7" ry="5.2"/>
 <circle cx="9" cy="12" r="1.3"/><circle cx="24" cy="12" r="1.3"/></g></g>
 <g class="eyes-shut"><path d="M3 11q6.5 8 13 0m4 0q6.5 8 13 0M5 13l-2 3m7-1v3m5-5 2 3m5-3-2 3m7-1v3m4-5 2 3"/></g></svg>`;
function passField(name='password',title='Password',newPass=false,min=10){
 const policy=newPass&&name==='password',id='bb-'+name;
 const hint=policy?`<ul id="pw-rules" class="pw-rules" aria-label="Password requirements">${passwordRules(min).map(([text])=>'<li><span aria-hidden="true">○</span>'+text+'</li>').join('')}</ul><span class="sr-only" role="status" data-progress></span>`:'';
 const label='Show '+title.toLowerCase();
 return `<div class="password-field"><label for="${id}">${title}</label>
 <div class="pass-wrap"><input id="${id}" name="${name}" type="password" required maxlength="128" ${min?'minlength="'+min+'"':''} autocomplete="${newPass?'new-password':'current-password'}" ${policy?'aria-describedby="pw-rules" data-policy':''} placeholder="${policy?'At least '+min+' characters':'Enter '+title.toLowerCase()}">
 <button type="button" class="peek" aria-label="${label}" title="${label}" data-title="${title.toLowerCase()}" aria-controls="${id}" aria-pressed="false">${peeker}</button></div>
 ${hint}${name==='confirm'?'<small class="pw-match" aria-live="polite" hidden></small>':''}</div>`;
}
function refreshRules(form){
 const input=form?.querySelector('[data-policy]');
 if(!input)return true;
 const pass=input.value,confirm=form.elements.confirm;
 const rules=passwordRules(input.minLength),items=form.querySelectorAll('.pw-rules li');
 let count=0;
 rules.forEach(([,test],index)=>{
  const yes=test(pass),item=items[index];
  if(yes)count++;
  item.classList.toggle('met',yes);
  const symbol=yes?'✓':'○';
  if(item.firstElementChild.textContent!==symbol)item.firstElementChild.textContent=symbol;
 });
 const valid=count===rules.length,match=pass===confirm.value;
 const progress=form.querySelector('[data-progress]');
 const text=count+' of '+rules.length+' password requirements met';
 if(progress.textContent!==text)progress.textContent=text;
 input.setCustomValidity(valid?'':'Complete the password checklist.');
 confirm.setCustomValidity(match?'':'Passwords do not match.');
 const matchLabel=form.querySelector('.pw-match');
 matchLabel.hidden=!confirm.value;
 matchLabel.classList.toggle('met',match);
 const matchText=match?'✓ Passwords match':'Passwords do not match';
 if(matchLabel.textContent!==matchText)matchLabel.textContent=matchText;
 return valid&&match;
}
function revealPassword(button,visible){
 const input=button.previousElementSibling;
 const start=input.selectionStart,end=input.selectionEnd;
 input.type=visible?'text':'password';
 const label=(visible?'Hide ':'Show ')+button.dataset.title;
 button.title=label;
 button.setAttribute('aria-label',label);
 button.setAttribute('aria-pressed',String(visible));
 if(start!==null)input.setSelectionRange(start,end);
}
function concealAll(){
 $$('.peek[aria-pressed=true]').forEach(b=>revealPassword(b,false));
}

const mail=(value='')=>field('email','Email address','email',value,'required autocomplete="email" maxlength="180" placeholder="Personal or college email"');
const phone=(value='')=>field('phone','Mobile number (+91)','tel',value,'required autocomplete="tel" inputmode="tel" maxlength="20" placeholder="10-digit mobile number"');
const otp=(optional=false)=>field('otp','Authenticator code'+(optional?' (if enabled)':''),'text','',(optional?'':'required ')+'inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" placeholder="6 digits"');
const newPass=(min=10)=>passField('password','New password',true,min)+passField('confirm','Confirm password',true,min);
const badgeFor=m=>{
 if(!m||m.admin)return m?.admin?badge('Admin'):'';
 const [tone,label]=m.flagged?['red','Trading restricted']:m.verification==='verified'?['green','ID verified']:['yellow',m.verification==='rejected'?'Update ID':'ID pending'];
 return '<span class="trust '+tone+'">'+I('BadgeCheck',17)+label+'</span>';
};
const trading=()=>me&&(me.admin||!d.hosted||(!me.flagged&&me.verification==='verified'));
function tradingNote(){
 if(trading())return '';
 const msg=me.flagged?'Trading paused. '+esc(me.flag_note):me.verification==='rejected'?'Upload a clearer ID. '+esc(me.review_note):'You can browse and save items while the admin reviews your ID.';
 return '<div class="notice">'+badgeFor(me)+'<span class="grow">'+msg+'</span>'+A(me.flagged?'help':'account',me.flagged?'Appeal':'View status','','link')+'</div>';
}
function recovery(){
 return '<div class="narrow">'+panel('<h1>Recover your account</h1><p>Use the recovery key you saved when you joined. Students can also ask the campus admin for a 15-minute reset code after an identity check.</p>'+
 form('reset',mail()+field('code','Recovery key or reset code','password','','required maxlength="64" autocomplete="off"')+newPass(12)+hint('This signs out every device, resets two-step login and replaces your old recovery key.')+submit('Reset password','LockKeyhole'))+A('signin','Back to login','','link'))+'</div>';
}
function schoolFields(m={}){
 const year=new Date().getFullYear();
 return field('name','Full name on ID','text',m.name,'required minlength="2" maxlength="65" autocomplete="name"')+
 field('campus','College name','text',m.college||'','required minlength="3" maxlength="120" autocomplete="off" placeholder="Full college name as shown on your ID"')+'<small class="college-help">Include your campus or branch location for colleges with multiple campuses.</small>'+
 field('branch','Department or branch','text',m.branch,'required minlength="2" maxlength="55" placeholder="e.g. Computer Science"')+
 '<div class="twocol">'+field('grad','Graduation year','number',m.grad,`required min="${year}" max="${year+8}" placeholder="2029"`)+field('number','Student ID number','text','','required minlength="3" maxlength="48"')+'</div>';
}
function cardFields(){
 return uploader('Upload the front of your college ID').replace('type="file"','type="file" required')+
 '<p class="fine">Keep your name, college, student number and validity clear. Cover any home address or unrelated details. Only the admin can view the photo. It is removed from the review database after a decision.</p>'+
 check('consent','This is my own college ID. I agree to the admin reviewing it for campus access.',false,'required');
}
function joinForm(){
 return form('register',
 '<div class="stages"><span>Account</span><span>College</span><span>Student ID</span></div>'+
 '<section class="stage stack">'+mail()+phone()+passField('password','Password',true)+passField('confirm','Confirm password',true)+B('step:1','Continue','','button primary')+'</section>'+
 '<section class="stage stack" hidden>'+schoolFields()+B('step:2','Continue','','button primary')+B('step:0','Back')+'</section>'+
 '<section class="stage stack" hidden>'+cardFields()+submit('Create account','Check')+B('step:1','Back')+'</section>','stack onboarding');
}
function step(to){
 const stages=$$('.stage');
 if(to===2&&!stages[1].hidden){
  const field=stages[1].querySelector('[name=campus]');
  field.value=field.value.trim().replace(/\s+/g,' ');
 }
 if(to===1&&!stages[0].hidden)refreshRules($('[data-form=register]'));
 if(to>0&&!stages[to-1].hidden&&!Array.from(stages[to-1].querySelectorAll('input')).every(el=>el.reportValidity()))return;
 if(to===1&&!stages[0].hidden){
  const f=$('[data-form=register]').elements;
  const number=f.phone.value.trim().replace(/[- ()]/g,'').replace(/^(\+91|91(?=\d{10}$))/,'');
  if(!/^[6-9]\d{9}$/.test(number)){f.phone.focus();throw Error('Enter a valid 10-digit Indian mobile number.')}
  if(f.password.value!==f.confirm.value)throw Error('Passwords do not match.');
 }
 concealAll();
 stages.forEach((el,i)=>el.hidden=i!==to);
 $('.onboarding').dataset.step=String(to);
 $('.auth-form h1').scrollIntoView({block:'nearest'});
}
function auth(join=false,admin=false,setup=false){
 const title=setup?'Set up admin access':admin?'Admin login':join?'Join BorrowBox':'Welcome back';
 const formBody=join?joinForm():setup?form('setup',mail()+passField('temporary','Temporary password')+newPass(12)+submit('Activate admin account','ShieldCheck')):
 form(admin?'adminLogin':'login',(admin?mail():field('email','Email or username','text','','required autocomplete="username" maxlength="180" placeholder="Your email or username"'))+
 (admin?passField()+otp(true):passField('password','Password',false,0))+submit(admin?'Open dashboard':'Sign in','LockKeyhole'));
 return `<div class="auth"><div class="auth-art"><h2>${admin?'Campus admin<br><em>BorrowBox</em>':'One campus,<br><em>more to share.</em>'}</h2></div><div class="auth-form">
 <h1>${title}</h1><p>${admin?'Manage your campus communities.':join?'Create your account to join your college.':'Sign in to your campus marketplace.'}</p>
 ${!admin&&!join&&redirect?hint('Sign in to view your campus marketplace.','LockKeyhole'):''}
 ${formBody}
 ${join?A('signin','Already a member? Sign in','','link'):setup?A('admin','Back to admin login','','link'):A('recovery','Forgot password?','','link')+
 (admin?A('setup','First time? Set up admin access','','link')+A('signin','Student login','','link'):A('join','New to BorrowBox? Create account','','link')+A('admin','Admin login','','link subtle'))}
 </div></div>`;
}
function securityPanel(){
 if(d.sample||!d.hosted)return '';
 return panel('<h2>Sign-in & recovery</h2>'+
 B('editContact','Update contact details','Mail')+B('editPassword','Change password','LockKeyhole')+B('backup','Replace recovery key','ShieldCheck')+
 (me.admin?B(me.mfa?'factorOff':'factorStart',me.mfa?'Turn off two-step login':'Set up two-step login','Shield'):''));
}
function credentialDialog(op){
 const current=passField('current','Current password');
 const proof=current+(me.mfa?otp():'');
 const forms={
 editContact:['Update contact details','contact',mail(me.email)+(me.admin?'':phone(me.phone))+proof],
 editPassword:['Change password','security',proof+newPass(me.admin?12:10)],
 backup:['Replace recovery key','security',hint('The old key will stop working. Keep the new key somewhere private.')+proof],
 factorStart:['Set up two-step login','factorStart',hint('Use a time-based authenticator app. Keep your recovery key safe before you continue.')+current],
 factorOff:['Turn off two-step login','factorOff',proof]
 };
 const [title,method,body]=forms[op];
 openModal(title,form(method,body+submit(op==='factorStart'?'Get setup key':'Confirm','Check')));
}
function showBackup(key){
 openModal('Save your recovery key','<div class="stack"><p>Save this one-time key in a password manager. You can use it to recover your account if you lose your password or authenticator. It will only be shown once.</p><code class="private-key">'+esc(key)+'</code>'+B('close','I saved my key','Check','button primary')+'</div>');
}
function identityPanel(){
 if(!d.hosted||me.admin||d.sample)return '';
 return panel('<h2>College verification</h2>'+badgeFor(me)+money('College',esc(d.campus))+money('Department',esc(me.branch))+money('Graduation',esc(me.grad))+
 (me.flagged?hint(esc(me.flag_note))+A('help','Appeal restriction','LifeBuoy'):me.verification!=='verified'?(me.review_note?hint(esc(me.review_note)):'')+B('resubmit','Update ID details','ImagePlus'):''));
}

function filteredItems(saved){
 const mode=args[0]||'all',q=args[1]||'',cat=args[2]||'',condition=args[3]||'',sort=args[4]||'recent';
 let items=live().filter(i=>(!saved||d.saved.includes(i.id))&&(!cat||cat===i.category)&&(!condition||condition===i.condition)&&
 (mode==='all'||i.mode===mode||(mode==='sell'&&i.buy))&&[i.title,i.category,i.description,i.spot].join(' ').toLowerCase().includes(q.toLowerCase()));
 if(sort==='price')items.sort((a,b)=>a.price-b.price);
 return items;
}
const listingCount=(items,saved)=>items.length+' '+(saved?'saved':'campus')+' listing'+(items.length===1?'':'s');
const listingResults=(items,saved)=>saved&&!items.length?empty('Nothing here yet','Tap the heart on a listing to save it.',A('explore','Explore items')):grid(items,'three');
function explore(saved){
 const mode=args[0]||'all',q=args[1]||'',cat=args[2]||'',condition=args[3]||'',sort=args[4]||'recent';
 const items=filteredItems(saved);
 const path=(m,c)=>[route,m,encodeURIComponent(q),encodeURIComponent(c),encodeURIComponent(condition),sort].join('/');
 return `<div class="heading explore-head"><h1>${saved?'Saved items':'Explore'}</h1>${search(q)}</div>
 <div class="scroll-tabs">${['',...cats].map(k=>A(path(mode,k),esc(k||'All items'),'','button '+(k===cat?'dark':''))).join('')}</div>
 <div class="market"><div class="filters">${form('filters',
 '<div class="heading"><h3>Filters</h3>'+A(route,'Reset','','link')+'</div>'+select('mode','Listing type',{all:'All listings',...label},mode)+
 select('condition','Condition',{'':'Any condition',...dict(['Like new','Good','Fair'])},condition)+
 select('sort','Sort by',{recent:'Recently added',price:'Price · low to high'},sort)+submit('Apply','SlidersHorizontal'))}</div>
 <div><div class="heading"><strong data-listing-count>${listingCount(items,saved)}</strong>${B('filters','Filters','SlidersHorizontal','button mobile')}${A(saved?'explore':'saved',saved?'Explore':'Saved','Heart','link desktop')}</div>
 <div data-listings>${listingResults(items,saved)}</div></div></div>`;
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
 ${i.accessories?money('Included',esc(i.accessories.split(',').join(', '))):''}${i.reference_price?money('Estimated purchase price',rupee(i.reference_price)):''}
 ${row(avatar(owner),esc(owner.name)+' '+badgeFor(owner),owner.completed+' completed exchanges',I('ChevronRight'),'profile/'+i.owner)}
 </div>`;
}
function detail(){
 const i=item(args[0]);if(!i)return missing();
 const own=me?.id===i.owner, sale=i.mode==='sell'||!!i.buy&&args[1]==='sell',p=i.mode==='sell'?i.price:i.buy;
 const slots=d.slots.filter(s=>s.item===i.id);
 const info=`<div class="inline">${badge(esc(i.condition)+' condition')}${badge(esc(i.category),'muted-tag')}${i.relay?badge('Relay enabled','green'):''}</div>
 <h1>${esc(i.title)}</h1><p class="muted">${I('MapPin',17)} ${esc(i.spot)} · ${esc(user(i.owner).college||d.campus)}</p>
 ${i.buy?`<div class="segments">${A('item/'+i.id,'Rent','','tab '+(!sale?'on':''))}${A('item/'+i.id+'/sell','Buy for '+rupee(i.buy),'','tab '+(sale?'on':''))}</div>`:''}
 <div class="heading"><h2 class="rate">${sale?rupee(p):price(i)}</h2>${!sale&&i.mode==='rent'?A('compare/'+i.id,'Compare costs','Scale','link'):''}</div>`;
 let controls;
 if(me&&!trading())controls=tradingNote();else if(own)controls=manage(i);
 else if(i.status!=='live')controls=hint('This listing is currently '+esc(i.status)+'.');
 else controls=form('request',
 (sale?field('offer','Your offer (₹)','number',p,`required min="1" max="${p}"`)+field('start','Meet the seller','datetime-local',local(soon())):
 dateFields(i.relay?2*hour:day)+`<small>Up to ${i.maxdays} days. ${i.mode==='rent'?'Each started 24-hour period costs one daily rate.':''}</small><div id="summary"></div>`)+
 field('comment','Message to owner (optional)','text','','maxlength="400" placeholder="Can we meet at the entrance?"')+
 `<div class="inline actions">${submit(sale?'Send offer':i.mode==='rent'?'Request rental':'Request to borrow')}${A('chat/'+i.id+'/'+i.owner,'Chat','MessageCircle')}</div>`+
 '<small>Inspect the item and settle directly at pickup. BorrowBox does not collect payments.</small>');
 return `<div class="heading">${A('explore','Explore','ArrowLeft','link')}<div class="inline">${ico('share','Share listing','Share2')+ico('save:'+i.id,d.saved.includes(i.id)?'Remove from saved':'Save item','Heart','icon '+(d.saved.includes(i.id)?'saved':''))+(!own?ico('report:'+i.id,'Report listing','Flag'):'')}</div></div>
 <div class="detail">${itemInfo(i)}<div class="stack detail-info">${info}${slots.length?hint('Reserved · '+slots.map(s=>date(s.start)+' – '+date(s.end)).join('<br>'),'CalendarDays'):''}${controls}</div></div>`;
}
function breakdown(){
 const f=$('[data-form=request]');if(!f||!$('#summary'))return;
 const i=item(args[0]);
 if(!i||i.status!=='live'){$('#summary').innerHTML=hint('Listing unavailable.');return}
 const days=Math.ceil((Date.parse(f.end.value)-Date.parse(f.start.value))/day);
 $('#summary').innerHTML=days>0&&days<=i.maxdays?money('Rental · '+days+' day'+(days===1?'':'s'),rupee(i.price*days))+money('Refundable deposit to owner',rupee(i.deposit))+money('Due at pickup',rupee(i.deposit+i.price*days),'total'):hint('Check pickup and return times.');
}
function manage(i){
 return `<div class="inline">${badge(esc(i.status))}${['live','paused'].includes(i.status)?A('list/'+i.id,'Edit','Pencil')+B('status:'+i.id+':'+(i.status==='live'?'paused':'live'),i.status==='live'?'Pause':'Resume')+B('archive:'+i.id,'Archive','Trash2','button danger'):''}</div>`;
}
const uploader=(label,multi=false)=>`<label class="upload">${I('ImagePlus',27)}${label}<input type="file" name="photos" accept="image/jpeg,image/png,image/webp" ${multi?'multiple':''}></label><div data-previews class="inline wrap"></div>`;
function listing(){
 const i=item(args[0])||{};
 if(i.owner&&i.owner!==me.id)return missing();
 return header(i.id?'Edit listing':'List an item',esc(d.campus)+' · Only share what you own.')+
 form('listing',split(panel(
 field('title','Item name','text',i.title,'required minlength="3" maxlength="65" placeholder="e.g. Scientific calculator"')+
 `<div class="twocol">${select('category','Category',dict(cats),i.category)}${select('condition','Condition',dict(['Like new','Good','Fair']),i.condition||'Good')}</div>`+
 area('description','Description',i.description,'required minlength="5" maxlength="700" placeholder="What’s included? Mention existing scratches or missing parts."')+
 (d.hosted?field('accessories','Accessories (optional, comma separated)','text',i.accessories,'maxlength="240" placeholder="Case, cable, charger"'):'')+
 uploader(i.id?'Choose replacement photos (optional)':'Add 1–5 item photos',true)+
 (i.photos?'<div class="inline wrap">'+i.photos.map(p=>`<img class="thumb" src="${esc(p)}" alt="">`).join('')+'</div>':'')+
 '<small>The first photo becomes your cover. Keep IDs and private information out of frame.</small>'),
 panel(select('mode','Listing type',{rent:'For rent',sell:'For sale',free:'Lend for free'},i.mode)+
 '<div class="paid-only">'+field('price','Price in ₹ (per day for rentals)','number',i.price||'','min="1" max="100000" required')+'</div>'+
 '<div class="rent-only stack">'+field('deposit','Refundable deposit (₹)','number',i.deposit||0,'required min="0" max="100000"')+
 field('buy','Also sell for (₹, optional)','number',i.buy||'','min="1" max="100000"')+
 check('relay','Offer shared time slots via Campus Relay',i.relay)+'</div>'+
 '<div class="loan-only stack">'+(d.hosted?field('reference_price','Comparable purchase price (₹, optional)','number',i.reference_price||'','min="1" max="1000000" placeholder="Used to estimate savings"'):'')+field('maxdays','Maximum days','number',i.maxdays||7,'required min="1" max="90"')+'</div>'+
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
async function upload(file,evidence=false,identity=false){
 if(!file?.size)return '';
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Select a JPEG, PNG or WebP image.');
 if(file.size>12000000)throw Error('Choose an image smaller than 12 MB.');
 const bitmap=await createImageBitmap(file);
 const canvas=document.createElement('canvas'),scale=Math.min(1,1350/Math.max(bitmap.width,bitmap.height));
 canvas.width=bitmap.width*scale;canvas.height=bitmap.height*scale;
 try{
  const context=canvas.getContext('2d');
  if(!context)throw Error('Image could not be processed.');
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
 }finally{bitmap.close()}
 if(identity){
  for(const q of [.84,.72,.6,.5]){
   const jpeg=canvas.toDataURL('image/jpeg',q);
   if(jpeg.length<=850000)return jpeg;
  }
  throw Error('Try a closer crop of your card.');
 }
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
 group.map(x=>{const i=item(x.item);return i?row(thumb(i),esc(i.title),esc(x.spot),badge(x.status),'order/'+x.id):hint('Listing unavailable.')}).join('')+
 money('Current rent and deposits',rupee(group.filter(x=>!closed(x)).reduce((v,x)=>v+x.fee+x.deposit,0)),'total')+
 missing.filter(x=>item(x.item)).map(x=>x.start>Date.now()-300000?B('replacement:'+x.id,'Replace '+esc(item(x.item).title),'Repeat2','button wrap-label'):A('urgent/'+encodeURIComponent(item(x.item).title),'Post a new request','Zap')).join(''));
}
function replacements(id){
 const old=order(id),original=old&&item(old.item);
 if(!original)throw Error('Listing unavailable.');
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
 const i=item(o.item);if(!i)return missing();
 const own=me.id===o.owner,other=user(own?o.guest:o.owner),pending=o.status==='pending',active=o.status==='active',ready=o.status==='approved',done=o.status==='completed',counter=o.status==='counter';
 const action=(op,t,icon='Check',cl='button primary')=>B('order:'+o.id+':'+op,t,icon,cl);
 let controls='';
 if((pending&&own)||(counter&&!own)){
  controls=action('approve',counter?'Accept '+rupee(o.counter):'Approve request');
  if(own&&pending&&o.mode==='sell')controls+=B('counter:'+o.id,'Counteroffer');
 }else if(pending||counter)controls=hint('Waiting for '+esc(other.name)+' to respond.','Clock3');
 if(pending||counter||ready)controls+=action('cancel',own?'Decline':'Cancel request','X','button danger');
 if((ready||active)&&!activeRelay(o)){
  controls=hint(ready?'Meet in person and inspect the item. Settle '+rupee(o.fee+o.deposit)+' directly before confirming.':'Check the return together. Settle the '+rupee(o.deposit)+' deposit directly before confirming.','ShieldCheck')+
   B((own?'confirm:':'code:')+o.id,own?'Enter or scan code':active?'Show return code':'Show pickup code','QrCode','button primary')+controls;
 }
 if(activeRelay(o)&&ready)controls='';
 if(active||done)controls+=B('case:'+o.id,'Report an issue','Flag');
 if(o.status==='disputed')controls=hint('A support case is open. Handovers are paused until an admin responds.','Flag');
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
 relayAction(o)+conditionRecord(o),
 kitProgress(o)+panel(row(avatar(other),esc(other.name),own?'Requester':'Owner',I('ChevronRight'),'profile/'+other.id)+
 A('chat/'+i.id+'/'+other.id,'Message','MessageCircle')+hint('Never share a handover code in chat. It confirms the exchange.','LockKeyhole')+
 '<small>This receipt records handovers. Check payments directly with the other student.</small>'));
}
async function showCode(id){
 const generation=mediaGeneration;
 const r=await call('change',{id,op:'code'}),o=order(id);
 if(!o||generation!==mediaGeneration)return;
 const qr=r.qr.flatMap((row,y)=>row.map((on,x)=>on?`<rect x="${x+4}" y="${y+4}" width="1" height="1"/>`:'')).join('');
 openModal(o.status==='approved'?'Pickup code':'Return code',`<div class="stack center"><svg class="qr" viewBox="0 0 29 29" shape-rendering="crispEdges">${qr}</svg><h1 class="digits">${esc(r.code)}</h1><strong id="expiry"></strong>${hint('Show only after checking the item and settling payment or refund in person.')}${B('code:'+id,'Refresh code','RefreshCw')}</div>`);
 const label=$('#expiry');
 function tick(){
  const left=Math.max(0,Math.ceil((r.until-Date.now())/1000));
  if(!left||!label?.isConnected)clearInterval(codeTimer);
  if(label?.isConnected)label.textContent=left?'Expires in '+left+'s':'Expired · request a new code';
 }
 codeTimer=setInterval(tick,1000);tick();
}
function stopScanner(){
 mediaGeneration++;
 clearInterval(scanTimer);
 const view=$('#scan');
 if(view){view.hidden=true;view.srcObject=null}
 track?.getTracks().forEach(t=>t.stop());track=null;
}
async function scan(){
 if(!('BarcodeDetector' in window)||!navigator.mediaDevices)throw Error('Use the six digits on the other screen.');
 const view=$('#scan');
 if(!view)return;
 stopScanner();
 const generation=mediaGeneration;
 const detector=new BarcodeDetector({formats:['qr_code']});
 const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}});
 const current=()=>generation===mediaGeneration&&view.isConnected;
 if(!current()){stream.getTracks().forEach(t=>t.stop());return}
 track=stream;
 try{
  view.hidden=false;view.srcObject=stream;await view.play();
 }catch(e){if(current()){stopScanner();throw e}return}
 if(!current())return;
 let busy=false;
 scanTimer=setInterval(async()=>{
  if(busy||!current())return;
  busy=true;
  try{
   const [hit]=await detector.detect(view);
   if(!current())return;
   if(hit&&/^\d{6}$/.test(hit.rawValue)){
    const field=modal.querySelector('input[name="code"]');
    if(field)field.value=hit.rawValue;
    stopScanner();
   }
  }catch{if(current()){stopScanner();toast('Enter the six digits manually.')}}
  finally{busy=false}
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
 return header('Member profile',esc(u.college||d.campus))+
 split(panel(row(avatar(u),esc(u.name),u.admin?'Campus admin':esc(u.branch||d.campus)+(u.grad?' · '+esc(u.grad):''),u.id===me.id?A('account','Edit','Pencil'):(!u.admin&&trading()&&!d.sample?B('reportMember:'+u.id,'Report','Flag'):''))+
 badgeFor(u)+'<p>'+esc(u.about)+'</p>'+money('Completed exchanges',u.completed)+money('On-time returns',u.returns?u.ontime+' / '+u.returns:'No returns yet')+
 money('Rating',reviews.length?(reviews.reduce((n,r)=>n+r.rating,0)/reviews.length).toFixed(1)+' / 5':'No ratings yet')+
 hint('Only participants can rate an exchange after handover.','BadgeCheck'))+
 section('Active listings',grid(live().filter(i=>i.owner===u.id),'two')),
 panel('<h2>Recent reviews</h2>'+(reviews.slice(0,8).map(r=>row(I('Star'),esc(r.text||'Rating'),date(r.created),r.rating+'/5')).join('')||'<p>No reviews yet.</p>')));
}
function account(){
 return header('Your account',esc(d.campus),A('profile/'+me.id,'Public profile','UserRound'))+
 split(identityPanel()+panel(form('profile',row(avatar(me),esc(me.name),esc(me.email))+(me.admin?field('name','Display name','text',me.name,'required minlength="2" maxlength="45"'):'')+area('about','About me',me.about,'maxlength="200"')+check('alerts','Show in-app alerts',me.alerts)+submit('Save changes','Check')))+
 securityPanel()+panel('<h2>Privacy & access</h2>'+hint('Your email is private. Do not share your address or ID in listings.','ShieldCheck')+
 money('Signed-in devices',me.sessions||d.sessions.length)+(d.sample?'':B('revoke','Sign out other devices','Monitor'))+(!me.admin&&!d.sample?B('delete','Delete account','Trash2','button danger'):'')),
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
 if($('#kit-results').dataset)delete $('#kit-results').dataset.dirty;
 $('#kit-results').innerHTML=markup(`<div class="stack">${missingParts.length?panel(hint('Missing · '+esc(missingParts.join(', ')),'SearchX')+A('urgent/'+encodeURIComponent(missingParts[0]),'Request missing part','Zap')):''}${choices.map((items,n)=>{
  if(!items.length)return '';
  options.push({items:items.map(i=>({id:i.id,mode:i.mode,total:i.price*days+i.deposit})),title:p.recipe,start,end});
  const fee=sum(items),deposit=items.reduce((s,i)=>s+i.deposit,0);
  return panel('<h2>'+(n?'Fewer pickups':'Lowest cost')+'</h2>'+money('Pickup locations',stops(items))+items.map(i=>row(thumb(i),esc(i.title),esc(i.spot),rupee(i.price*days))).join('')+money('Rental',rupee(fee))+money('Deposits',rupee(deposit))+money('Total at pickups',rupee(fee+deposit),'total')+
  (fee>+p.budget?hint('Over budget by '+rupee(fee-p.budget)):B('kit:'+n,missingParts.length?'Request available parts':'Request kit','Boxes','button primary'))+
  '<small>Each owner approves their part separately.</small>');
 }).join('')}</div>`);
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
const activeRelay=o=>d.relays?.find(r=>r.outgoing===o.id||r.incoming===o.id);
function nextSlot(o){
 if(!d.hosted||o.owner!==me.id||o.status!=='active'||!item(o.item)?.relay)return;
 const next=d.orders.filter(z=>z.item===o.item&&z.status==='approved'&&z.start>=o.end&&z.start<=o.end+hour).sort((a,b)=>a.start-b.start)[0];
 if(next&&next.guest!==o.guest&&next.end>Date.now()&&next.start+hour/2>Date.now())return next;
}
function accessories(o){
 return (o.accessories||'').split(',').filter(Boolean);
}
function inspection(o,direct=false){
 const parts=accessories(o);
 return (o.before?'<div><small>Match the pickup angle</small><img class="compare-ref" alt="At pickup" src="'+esc(o.before)+'"></div>':'')+
 '<small>Use the same background, distance and light. Keep faces and ID cards outside the frame.'+(direct?' This photo is shared with both borrowers and the owner.':'')+'</small>'+
 uploader('Attach a condition photo (optional)')+
 (parts.length?'<div class="parts"><strong>Check each accessory present</strong>'+parts.map((t,n)=>check('part'+n,esc(t))).join('')+'</div>':'');
}
function present(o,p){return accessories(o).filter((t,n)=>p['part'+n])}
function partsRecord(o){
 const before=JSON.parse(o.pickup_parts||'[]'),after=JSON.parse(o.return_parts||'[]');
 return accessories(o).map(t=>money(esc(t),!o.pickup_parts?'Unchecked':!before.includes(t)?'Absent at pickup':!o.return_parts?'At pickup':after.includes(t)?'Returned':badge('Check missing part','muted-tag'))).join('');
}
function relayAction(o){
 const r=activeRelay(o),next=nextSlot(o);
 if(!r)return next?panel('<h2>Direct handoff</h2>'+row(I('Repeat2'),esc(user(o.guest).name)+' → '+esc(user(next.guest).name),date(next.start)+' · '+esc(o.spot))+
 '<p>Approve this pair only. Both students confirm the condition and settle deposits with you directly.</p>'+B('allow:'+o.id+':'+next.id,'Approve direct handoff','Check','button primary')):'';
 const now=Date.now(),sending=me.id===r.sender,receiving=me.id===r.receiver;
 const start=r.meet-hour/2,end=Math.min(r.meet+hour/2,r.finish);
 const pending=r.offered&&now<r.offered+600000;
 const notice=now<start?'Opens '+date(start):now>=end?'Window closed. Cancel this handoff to use owner codes.':pending?'Waiting for receipt by '+date(Math.min(end,r.offered+600000)): 'Waiting for the current borrower to confirm.';
 const text='<h2>Direct handoff</h2>'+row(I('Repeat2'),esc(user(r.sender).name)+' → '+esc(user(r.receiver).name),date(r.meet)+' · '+esc(o.spot))+
 hint(notice,'Clock3')+'<small>Meet in person. Keep the item together until both confirm. Settle money directly with the owner. No code is needed.</small>';
 let control='';
 if(now>=start&&now<end){
  if(sending&&!pending)control=form('pass:'+o.id,inspection(o,true)+check('inspect','We inspected the item together and arranged the deposit refund with the owner.',false,'required')+submit('Confirm handoff','Repeat2'));
  if(receiving&&pending)control=form('receive:'+o.id,(r.photo?'<img class="compare-ref" alt="Condition at handoff" src="'+esc(r.photo)+'">':'')+
   (r.parts?money('Included',esc(JSON.parse(r.parts).join(', ')||'No accessories')):'')+
   check('inspect','I received the item as shown and settled '+rupee(o.fee+o.deposit)+' with the owner.',false,'required')+submit('Confirm receipt','Check'));
 }
 control=control.replace('<form ',`<form data-approved="${r.approved}" data-offered="${r.offered||0}" `);
 return panel(text+control+B('stoprelay:'+o.id,'Cancel direct handoff','X','button danger'));
}
function relay(){
 const items=live().filter(i=>i.relay);
 const pending=d.orders.filter(o=>item(o.item)&&(activeRelay(o)?.incoming===o.id?o.guest===me.id:activeRelay(o)||nextSlot(o)));
 return header('Campus Relay','Share an item across consecutive time slots.',A('list','List an item','Plus'))+
 (pending.length?panel('<h2>Your handoffs</h2>'+pending.map(o=>row(thumb(item(o.item)),esc(item(o.item).title),activeRelay(o)?'View handoff · '+date(activeRelay(o).meet):'Owner approval available',I('ArrowRight'),'order/'+o.id)).join('')):'')+
 hint('When slots are at most an hour apart, the owner can approve a direct handoff. Both borrowers confirm in person. Otherwise, return to the owner.','Repeat2')+
 (items.length?`<div class="twocol block">${items.map(i=>panel(row(thumb(i),esc(i.title),esc(i.spot),price(i))+
 (d.slots.filter(s=>s.item===i.id).map(s=>row(I('Clock3'),date(s.start),date(s.end),badge(s.status))).join('')||'<p>Open for requests</p>')+
 A('item/'+i.id,i.owner===me.id?'View listing':'Choose a time','CalendarDays','button primary'))).join('')}</div>`:empty('No relay items yet','Enable shared time slots when listing a rental.'));
}
function urgent(){
 const mine=live().filter(i=>i.owner===me.id&&i.mode!=='sell');
 const matches=new Map(d.matches?.map(m=>[m.need,m.item]));
 const toggle=d.hosted?panel(row(I('BellRing',25),'Smart match alerts',me.match_alerts?'On · In-app alerts':'Off · Opt in anytime')+
 '<p>Get notified when someone needs an available item you listed. We check title, category, price and the one-day slot.</p>'+
 B('matches',me.match_alerts?'Turn alerts off':'Turn alerts on',me.match_alerts?'BellOff':'BellRing')):'';
 const active=d.needs.filter(n=>n.status==='open'&&n.deadline>Date.now()).sort((a,b)=>Number(matches.has(b.id))-Number(matches.has(a.id))||a.deadline-b.deadline);
 return header('Urgent requests','Ask for a one-day loan on campus.',A('insights','See campus demand','TrendingUp'))+split(panel(form('need',
 field('title','What do you need?','text',args[0]||'','required minlength="2" maxlength="65" placeholder="e.g. HC-SR04 sensor"')+
 select('category','Item category',dict(cats),item(args[1])?.category||'Lab & tools')+
 field('budget','Maximum daily rent (₹)','number',50,'required min="0" max="100000"')+
 field('spot','Preferred pickup point','text','','required maxlength="55"')+
 field('deadline','Needed by','datetime-local',local(soon()+hour))+submit('Post request','Zap')))+toggle,
 active.map(n=>{
  const own=n.user===me.id,preferred=matches.get(n.id),start=Math.min(n.deadline,Date.now()+hour);
  const offers=d.offers.filter(o=>o.need===n.id);
  const eligible=i=>i.status==='live'&&i.mode!=='sell'&&i.price<=n.budget&&(!n.category||n.category==='Other'||i.category===n.category)&&!d.slots.some(s=>blocks(s,i,start,start+day));
  const available=mine.filter(i=>eligible(i)&&!offers.some(f=>f.item===i.id));
  return panel((preferred?'<div>'+badge('Matches your listing','green')+'</div>':'')+`<div class="heading"><h3>${esc(n.title)}</h3><span class="tag" data-timer="${n.deadline}"></span></div><p>${esc(n.category||'Other')} · ${esc(n.spot)}<br>${date(n.deadline)} · Up to ${rupee(n.budget)}</p>`+
    offers.map(f=>{const i=item(f.item);return i?row(thumb(i),esc(i.title),esc(i.spot)+' · '+rupee(i.price)+' + '+rupee(i.deposit)+' deposit',!eligible(i)?badge('Unavailable'):own?B('accept:'+n.id+':'+f.id+':'+i.id,'Request'):badge('Offered')):''}).join('')+
    (own?B('endneed:'+n.id,'Close request'):available.length?form('offer:'+n.id,select('item','Your listing',Object.fromEntries(available.map(i=>[i.id,i.title])),String(preferred))+submit('Offer this item','Send')):!offers.length?A('list','List a matching item','Plus'):''));
 }).join('')||panel(empty('No active requests','New requests will appear here.','','Zap')));
}
function savings(loans){
 const grouped=new Map();
 for(const o of [...loans].sort((a,b)=>a.created-b.created)){
  const line=grouped.get(o.item)||{id:o.item,price:0,fees:0,count:0};
  line.price ||= o.reference_price||0;
  line.fees+=o.fee;line.count++;
  grouped.set(o.item,line);
 }
 const rows=[...grouped.values()],known=rows.filter(g=>g.price);
 return {rows,covered:known.length,total:known.reduce((s,g)=>s+g.price-g.fees,0)};
}
function insights(){
 const all=d.orders.filter(o=>o.status==='completed'),loans=all.filter(o=>o.guest===me.id&&o.mode!=='sell');
 const sum=rows=>rows.reduce((s,o)=>s+o.fee,0),now=Date.now();
 const {rows,total,covered}=savings(loans);
 const grid=cats.map(category=>{
  const supply=live().filter(i=>i.mode!=='sell'&&i.category===category&&!d.slots.some(s=>blocks(s,i,now,now+day))).length;
  const stats=d.demand?.find(r=>r.category===category);
  const active=stats?.active??d.needs.filter(n=>n.category===category&&n.status==='open'&&n.deadline>now).length;
  return {category,supply,active,missed:stats?.missed||0,gap:Math.max(0,active-supply)};
 }).sort((a,b)=>b.gap-a.gap||b.missed-a.missed||b.active-a.active||b.supply-a.supply);
 const cells=grid.map(g=>`<tr><th scope="row">${esc(g.category)}</th><td>${g.active}</td><td>${g.supply}</td><td><b class="heat level${Math.min(3,g.gap)}">${g.gap}</b></td><td>${g.missed}</td></tr>`).join('');
 return header('Campus demand & impact',esc(d.campus)+' · Last 30 days of urgent requests',A('list','List an item','Plus','button primary'))+split(
 panel('<h2>Demand heatmap</h2><p>'+(grid[0].gap?esc(grid[0].category)+' has the largest gap. Consider sharing a spare item.':'No category has more open requests than available items.')+'</p>'+
 '<table class="heatmap"><thead><tr><th>Category</th><th>Open</th><th>Ready</th><th>Gap</th><th>Missed</th></tr></thead><tbody>'+cells+'</tbody></table>'+
 '<small>Ready means available for the next 24 hours, including paid rentals. Gap counts open requests above available supply. Individual prices and models may differ.</small>'+
 '<small>Missed counts expired or closed requests without a booking. Pending approvals are excluded.</small>'+A('urgent','See urgent requests','Zap')),
 panel('<h2>Your reuse</h2><small>All time · Completed exchanges only</small>'+
 money('Distinct items borrowed',rows.length)+money('Completed loans',loans.length)+money('Rental fees paid',rupee(sum(loans)))+
 money('Rental earnings',rupee(sum(all.filter(o=>o.owner===me.id&&o.mode==='rent'))))+
 money('Resale revenue',rupee(sum(all.filter(o=>o.owner===me.id&&o.mode==='sell')))))+
 panel('<h2>Estimated savings</h2><strong class="saving">'+(covered?rupee(total):'—')+'</strong><small>'+covered+' of '+rows.length+' items with a comparison price</small>'+
 '<p>One purchase per item minus all its rental fees. Uses the first available owner estimate or sale price saved at booking. Deposits and unpriced items are excluded.</p>'+
 rows.map(g=>row(I('Recycle'),esc(item(g.id)?.title||'Item'),(g.price?rupee(g.price)+' purchase':'Price unknown')+' · '+rupee(g.fees)+' paid over '+g.count+(g.count===1?' loan':' loans'),g.price?rupee(g.price-g.fees):'—')).join('')+A('compare','Compare renting and buying','Scale')));
}
function photoTool(){
 const choose=(n,label)=>'<label>'+label+'<input required name="'+n+'" type="file" accept="image/jpeg,image/png,image/webp"></label>';
 return header('Photo check','Compare the same item before and after a loan.')+split(
 panel(form('photos',choose('first','Pickup photo')+choose('last','Return photo')+submit('Check for changes','ScanSearch'))+
 '<div id="result" aria-live="polite"></div>'),
 panel('<h2>Match your photos</h2><p>Use a plain surface, even light and the same camera angle. Fill the frame with the item, keeping all edges visible.</p>'+
 hint('Photos selected here stay on this device. Use the handover form to save evidence with a booking.','Lock')+
 '<p>On-device analysis highlights unusual visual changes. Reflections or shadows can trigger a highlight, and small scratches can be missed. Check accessories and function in person.</p>'+A('activity','Open a booking','ArrowRight')));
}
function conditionRecord(o,key='booking'){
 if(!o.before&&!o.after&&!o.accessories)return '';
 return panel('<h2>Condition record</h2>'+partsRecord(o)+
 '<div class="photo-pair">'+['before','after'].map((k,j)=>o[k]?`<div><img class="record-image" id="record-${key}-${k}" src="${esc(o[k])}" alt="${j?'Return':'Pickup'} condition"><small>${j?'Return':'Pickup'}</small></div>`:'').join('')+'</div>'+
 (o.before&&o.after?B('analyse:'+key,'Check for changes','ScanSearch')+'<div id="review-'+key+'" aria-live="polite"></div>':o.status==='active'&&o.before?'<small>At return, take a photo from the same angle to compare changes.</small>':''));
}
async function showComparison(first,last,target){
 const output=$(target);
 if(!output)return;
 output.innerHTML='<small>Comparing photos on this device…</small>';
 const opened=[];
 async function read(input){
  if(input instanceof HTMLImageElement){
   if(!input.src&&input.dataset.photo)await loadPhoto(input);
   await input.decode();
   return input;
  }
  if(!input?.size||input.size>12000000||!['image/jpeg','image/png','image/webp'].includes(input.type))throw Error('Choose two JPEG, PNG or WebP photos, each under 12 MB.');
  const img=await createImageBitmap(input);
  opened.push(img);return img;
 }
 try{
  const {inspectImages}=await import('./condition.js?v=5');
  const a=await read(first),b=await read(last);
  if(!output.isConnected)return;
  const {flags,reason}=await inspectImages(a,b);
  if(!output.isConnected)return;
  const message=reason||(flags.length?'Review the highlighted areas on the return photo.':'No clear visual change detected. Inspect the item in person.');
  output.innerHTML='<div class="stack">'+hint(esc(message),flags.length||reason?'TriangleAlert':'ScanSearch')+
   '<div class="photo-pair"><div><canvas role="img" aria-label="Pickup photo"></canvas><small>Pickup</small></div><div><canvas role="img" aria-label="Return photo with potential changes"></canvas><small>Return</small></div></div>'+
   '<small>This is a visual aid. Both students should check for damage and missing accessories. Any disputed charge needs human review.</small></div>';
  output.querySelectorAll('canvas').forEach((c,n)=>{
   const img=n?b:a,w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
   const scale=Math.min(1,840/Math.max(w,h));c.width=w*scale;c.height=h*scale;
   const ctx=c.getContext('2d');ctx.drawImage(img,0,0,c.width,c.height);
   if(n)for(const {x,y,size} of flags){
    ctx.fillStyle='#ff9d0040';ctx.strokeStyle='#ffb000';ctx.lineWidth=2;
    ctx.fillRect(x*c.width,y*c.height,size*c.width,size*c.height);
    ctx.strokeRect(x*c.width,y*c.height,size*c.width,size*c.height);
   }
  });
 }catch(e){output.innerHTML=hint(e.name==='Error'?esc(e.message):'Could not read a photo. Check both images and try again.','TriangleAlert')}
 finally{opened.forEach(i=>i.close())}
}

function help(){
 return header('Help & disputes','Keep case details factual. Never upload personal IDs.')+
 split(panel('<h2>Contact support</h2>'+form('case:0:0',area('body','Describe the issue','','required minlength="8" maxlength="1000"')+uploader('Attach one photo (optional)')+submit('Submit case','Send'))+
 hint('For a booking dispute, use Report an issue on your booking.')),d.cases.filter(c=>c.user===me.id).map(c=>caseCard(c,false)).join('')||panel(empty('No cases yet','Your requests and replies will appear here.')));
}
function caseCard(c,admin){
 return panel(`<div class="heading"><h3>Case #${c.id}</h3>${badge(c.status)}</div><small>${date(c.created)} ${c.booking?'· Booking #'+c.booking:''} ${c.item?'· Listing #'+c.item:''}</small><p class="pre">${esc(c.body)}</p>`+
 (c.photo?`<img class="wide" src="${esc(c.photo)}" alt="Evidence">`:'')+
 (admin&&c.booking&&(c.before||c.after||c.accessories)?'<details><summary>Review handover evidence</summary>'+conditionRecord(c,'case'+c.id)+'</details>':'')+
 (c.reply?hint('Response · '+esc(c.reply)):admin?form('resolve:'+c.id,area('reply','Decision & reason','','required minlength="5" maxlength="700"')+submit('Resolve case','Check')):''));
}

function dashboard(){
 const pending=d.pending||[],reports=d.reports||[];
 const stats=[['students','Students',d.members.filter(m=>!m.admin&&m.verification!=='closed').length],['verification','Pending IDs',pending.length],['reports','Open reports',reports.length],['transactions','Active exchanges',d.overview?.[0]?.active||0]];
 const queue=pending.map(doc=>{
  const m=user(doc.user);
  return row(avatar(m),esc(m.name),esc(m.college)+' · '+esc(m.branch)+' · '+esc(m.grad)+' · '+date(doc.submitted),B('inspect:'+m.id,'Review ID','ShieldCheck','button primary'));
 }).join('');
 const grouped=[...new Set(reports.map(r=>r.target))].map(id=>({id,list:reports.filter(r=>r.target===id)})).sort((a,b)=>b.list.length-a.list.length);
 const reportList=()=>grouped.map(({id,list})=>{
  const n=list.length,m=user(id);
  return panel(row(avatar(m),esc(m.name),n+' independent report'+(n===1?'':'s'),badge(n>=5?'Urgent review':n>=3?'High priority':'Review'))+
   list.map(r=>'<div class="report"><strong>'+esc(r.reason)+'</strong><small>From '+esc(user(r.reporter).name)+' · '+date(r.created)+'</small><p>'+esc(r.details)+'</p>'+(r.evidence?'<img class="wide" alt="Report evidence" src="'+esc(r.evidence)+'">':'')+'</div>').join('')+
   '<div class="inline wrap">'+B('flag:'+id,'Restrict trading','Flag','button danger')+B('clear:'+id,'Clear reports','Check')+'</div>');
 }).join('')||empty('No pending reports','Distinct member reports are grouped here for review.');
 const tabs={
  overview:()=>split(panel('<h2>Review queue</h2>'+(queue||'<p>All student IDs have been reviewed.</p>')+A('admin/verification','Manage verification','BadgeCheck'))+
    panel('<h2>Safety & support</h2>'+row(I('Flag'),'Reports',reports.length+' to review',I('ChevronRight'),'admin/reports')+row(I('LifeBuoy'),'Support cases',d.cases.filter(c=>c.status==='open').length+' open',I('ChevronRight'),'admin/cases')),
    panel('<h2>Campus activity</h2>'+money('Campus',esc(d.campus))+money('Live listings',live().length)+money('Total exchanges',d.overview?.[0]?.total||0)+money('Verified students',d.members.filter(m=>!m.admin&&m.verification==='verified').length)+A('account','Admin account & security','Settings'))),
  verification:()=>panel('<h2>Student IDs</h2><p>Compare the name, institution, ID number and validity. Check uncertain cases in person.</p>'+(queue||empty('No pending IDs','New student cards will appear here.'))),
  reports:reportList,
  students:()=>panel('<h2>Students</h2>'+d.members.filter(m=>!m.admin&&m.verification!=='closed').map(m=>row(avatar(m),A('profile/'+m.id,esc(m.name),'','link'),esc(m.college||d.campus)+' · '+esc(m.branch||'')+' · #'+m.id,'<div class="inline wrap">'+badgeFor(m)+B((m.flagged?'clear:':'flag:')+m.id,m.flagged?'Restore trading':'Flag')+B('mod:restrict:'+m.id,m.suspended?'Restore account':'Suspend','','button danger')+'</div>')).join(''))+
   panel('<h2>Student recovery</h2><p>Check the student’s identity independently before issuing a reset code. Share it privately with the account holder.</p>'+form('recover',mail()+submit('Issue recovery code','LockKeyhole'))),
  cases:()=>d.cases.map(c=>caseCard(c,true)).join('')||empty('No cases','All caught up.'),
  listings:()=>panel(d.items.map(i=>row(thumb(i),A('item/'+i.id,esc(i.title),'','link'),esc(user(i.owner).college||d.campus)+' · '+esc(i.status),['live','paused','blocked'].includes(i.status)?B('mod:block:'+i.id,i.status==='blocked'?'Release':'Block'):'')).join('')||'<p>No listings yet.</p>'),
  transactions:()=>panel('<h2>Recent exchanges</h2>'+((d.transactions||[]).map(o=>row(I('Package'),esc(item(o.item)?.title||'Item')+' · #'+o.id,esc(user(o.owner).name)+' · '+esc(user(o.guest).name)+' · '+date(o.start),badge(esc(o.status)))).join('')||'<p>No exchanges yet.</p>')),
  audit:()=>panel(d.audit.map(a=>row(I('History'),esc(a.action),'By '+esc(user(a.actor).name)+' · '+date(a.created))).join('')||'<p>No recent actions</p>'),
  security:()=>securityPanel()+A('account','Account & devices','Settings')
 };
 const tab=Object.hasOwn(tabs,args[0])?args[0]:'overview';
 return header('Admin dashboard',esc(d.campus),B('logout','Sign out','LogOut'))+
 '<div class="stats">'+stats.map(([to,label,val])=>'<a href="#admin/'+to+'"><small>'+label+'</small><strong>'+val+'</strong></a>').join('')+'</div>'+
 '<div class="scroll-tabs">'+Object.keys(tabs).map(k=>A('admin/'+k,k[0].toUpperCase()+k.slice(1),'','button '+(k===tab?'dark':''))).join('')+'</div><div class="stack">'+tabs[tab]()+'</div>';
}
function admin(){
 if(!me)return auth(false,true);
 return me.admin?dashboard():empty('Admin access only','Sign out of this student account to use a separate admin login.',B('logout','Sign out','LogOut'));
}
async function inspectCard(id){
 const doc=await call('admin',{id,op:'card'}),m=user(id);
 openModal('Review student ID','<div class="stack"><img class="id-card" alt="Student ID" src="'+esc(doc.card)+'">'+
 '<h3>'+esc(m.name)+'</h3>'+money('College',esc(m.college))+money('Student ID',esc(doc.number))+money('Branch',esc(m.branch))+money('Graduation',esc(m.grad))+money('Email',esc(doc.email))+money('Mobile',esc(doc.phone))+
 hint('Either decision deletes the uploaded card. Only approve after checking the details.')+
 B('approve:'+id+':'+doc.submitted,'Approve ID','BadgeCheck','button primary')+
 form('reject:'+id+':'+doc.submitted,area('note','Reason for resubmission','','required minlength="5" maxlength="300"')+submit('Request resubmission','Mail'))+'</div>');
}

function info(){
 const data=[
 ['Join your campus','Register with a personal or college email, mobile number and college ID. You can browse while the admin reviews your ID. Approval unlocks trading.'],
 ['Find what you need','Browse listings, compare prices or request a project kit. An owner must approve each booking.'],
 ['Meet in a public place','Check the condition, price and accessories together. Keep your home address and identification documents private.'],
 ['Confirm pickup','Settle directly with the owner. The borrower shows the short-lived code and the owner enters or scans it while both are present.'],
 ['Return and settle','Review pickup photos, agree on any deductions and return the deposit directly. Complete a fresh handover code. BorrowBox does not hold money.'],
 ['What if something goes wrong?','Open your booking and report the issue with a photo. An admin can review the case and respond.']
 ];
 return header(({how:'How it works',faq:'Common questions',safety:'Safer exchanges'})[route],esc(d.campus))+
 split(panel(data.map(([t,s],j)=>`<details ${route!=='faq'||!j?'open':''}><summary>${t}</summary><p>${s}</p></details>`).join('')),
 panel('<img src="/media/13.webp" alt="Campus" class="wide">'+A(me?'explore':'join',me?'Explore listings':'Join campus','ArrowRight','button primary')));
}
const missing=()=>empty('Page unavailable','This link may have expired.',A(me?'home':'welcome','Back home','House'));
const views={welcome,recovery,setup:()=>auth(false,true,true),signin:()=>auth(false),join:()=>auth(true),home,explore:()=>explore(false),saved:()=>explore(true),item:detail,list:listing,order:booking,activity,profile,account,notifications,inbox,chat,kit,compare,relay,urgent,insights,photos:photoTool,help,admin,how:info,safety:info,faq:info};
let lastScreen='';
function render(reset=true,background=false){
 pendingPaint=false;
 let path;try{path=location.hash.slice(1).split('/').map(decodeURIComponent)}catch{path=['404']}
 route=path.shift()||(me?'home':'welcome');args=path;
 if(!me&&!['welcome','signin','join','recovery','how','faq','safety','compare','admin','setup'].includes(route)){
  redirect=location.hash.slice(1);route='signin';
 }
 if(!me&&route==='admin')args=[];
 if(me&&['signin','join','recovery','welcome','setup'].includes(route))route=me.admin?'admin':'home';
 if(me&&!trading()&&['list','chat','urgent','relay'].includes(route))route='account';
 document.body.className=route+(me?' logged':'');
 const y=scrollY;
 const screen=(d.sample?'<div class="notice">'+I('Info')+'Practice campus · Changes stay in this tab and reset on refresh.'+B('logout','Exit','','link')+'</div>':me?tradingNote():'')+(Object.hasOwn(views,route)?views[route]():missing());
 if(background&&screen===lastScreen){refreshBadges();return}
 lastScreen=screen;
 root.innerHTML=markup(nav()+`<main class="${route==='welcome'?'landing':reset?'':'refresh'}">${screen}</main>`+dock()+
 `<footer><span>BorrowBox · ${esc(d.campus)}${d.demo?' · Sample data':''}</span>${A('safety','Safety','','link')}${A('faq','FAQ','','link')}${me?B('more','More tools','','link'):''}</footer>`);
 listingMode();breakdown();if(route==='compare')costs();
 lastThread='';
 if($('#messages')){
  lastThread=messageList();
  $('#messages').scrollTop=$('#messages').scrollHeight;
  updateThread();
 }
 startCountdown();scrollTo(0,reset?0:y);
}
// Only redraw the affected control. Replacing the page would clear the student's
// search, unsent message, booking dates and selected gallery image.
const saving=new Set();
async function saveItem(id){
 if(!ensure()||saving.has(id))return;
 const on=!d.saved.includes(id),viewer=me.id;
 saving.add(id);
 try{
  await call('save',{id,on});
  if(me?.id!==viewer)return;
  // New state identity also invalidates any older in-flight poll.
  d={...d,saved:on?[...new Set([...d.saved,id])]:d.saved.filter(v=>v!==id)};
  for(const btn of $$('[data-do="save:'+id+'"]')){
   btn.classList.toggle('saved',on);
   btn.title=on?'Remove from saved':'Save item';
   btn.setAttribute('aria-label',btn.title);
  }
  if(route==='saved'){
   const visible=filteredItems(true);
   const results=$('[data-listings]'),count=$('[data-listing-count]');
   if(results&&count){
    results.innerHTML=markup(listingResults(visible,true));
    count.textContent=listingCount(visible,true);
   }
  }
  toast(on?'Saved':'Removed from saved');
 }finally{saving.delete(id)}
}
function refreshBadges(){
 if(!me)return;
 for(const [selector,on] of [['.bell',d.notices.some(n=>!n.seen)],['.msg',d.messages.some(m=>m.recipient===me.id&&!m.seen)]]){
  const icon=$(selector);
  if(!icon)continue;
  const dot=icon.querySelector('i');
  if(on&&!dot)icon.append(document.createElement('i'));
  if(!on&&dot)dot.remove();
 }
}
function updateThread(){
 const box=$('#messages');
 if(!box)return;
 const html=messageList();
 if(html!==lastThread){
  box.innerHTML=html;box.scrollTop=box.scrollHeight;
  lastThread=html;
 }
 if(d.messages.some(m=>m.item===+args[0]&&m.sender===+args[1]&&!m.seen))call('read',{item:+args[0],from:+args[1]}).catch(()=>{});
}
function startCountdown(){
 clearInterval(countdownTimer);
 if(document.hidden)return;
 const nodes=$$('[data-timer]');
 function tick(){
  const now=Date.now();
  let active=false;
  for(const el of nodes){
   if(!el.isConnected)continue;
   const seconds=Math.floor((Number(el.dataset.timer)-now)/1000);
   if(seconds>0)active=true;
   const text=seconds<=0?'Expired':[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
   if(el.textContent!==text)el.textContent=text;
  }
  if(!active)clearInterval(countdownTimer);
  return active;
 }
 if(nodes.length&&tick())countdownTimer=setInterval(tick,1000);
}
function orderDialog(id,method){
 const o=order(id);
 if(!o)throw Error('Booking unavailable.');
 if(method==='confirm')openModal(o.status==='approved'?'Confirm pickup':'Confirm return',
 form('confirm:'+id,field('code','Handover code','text','','required inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="Six digits"')+
 ('BarcodeDetector' in window?B('scan','Scan QR','ScanLine')+'<video id="scan" muted playsinline hidden></video>':'<small>Enter the six digits displayed beside the QR code.</small>')+
 inspection(o)+(o.before?B('preview','Compare before confirming','ScanSearch')+'<div id="preview-result" aria-live="polite"></div>':'')+check('inspect','We checked the item together and settled payment or deposit directly.',false,'required')+submit('Confirm exchange','Check')));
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
  case 'save':await saveItem(id);break;

  case 'step':step(id);break;
  case 'editContact':case 'editPassword':case 'backup':case 'factorStart':case 'factorOff':credentialDialog(op);break;
  case 'resubmit':openModal('Update student ID',form('resubmit',schoolFields(me)+cardFields()+submit('Send for review','Check')));break;
  case 'inspect':await inspectCard(id);break;
  case 'approve':await change('admin',{id,op:'approve',submitted:+b},null,'ID approved.');break;
  case 'flag':case 'clear':openModal(op==='flag'?'Restrict trading':'Clear restrictions & reports',form(op+':'+id,hint('This decision will be logged. The reason will be shared with the student. Do not include reporter details.')+area('note','Reason for '+esc(user(id).name),'','required minlength="5" maxlength="300"')+submit('Confirm decision','Check')));break;
  case 'reportMember':openModal('Report '+esc(user(id).name),form('reportMember:'+id,select('reason','Reason',dict(['Item not returned','Damaged item','Fake listing','Payment fraud','False identity','Abusive behaviour','Misleading condition','Other']))+area('details','What happened?','','required minlength="8" maxlength="800"')+uploader('Attach evidence (optional)')+submit('Send report','Flag')));break;
  case 'logout':redirect='';await change('logout',{},'welcome');break;
  case 'view':{
   const el=$('#large'),path=item(args[0])?.photos?.[id];
   if(!el||!path)throw Error('Photo unavailable.');
   if(remote&&path.startsWith('/photo/')){el.dataset.photo=path;await loadPhoto(el);prunePhotos()}
   else el.src=remote&&path.startsWith('/media/')?'./public'+path:path;
   break;
  }
  case 'share':{
   if(!item(args[0]))throw Error('Listing unavailable.');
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
  case 'matches':await change('matches',{on:!me.match_alerts},null,me.match_alerts?'Match alerts off.':'Match alerts on.');break;
  case 'allow':confirmDialog('Approve a direct handoff?','Only these two bookings are linked. Both borrowers must confirm in person. You remain responsible for settling deposits.','approveRelay:'+id+':'+b,'Approve');break;
  case 'approveRelay':await change('relay',{op:'approve',outgoing:id,incoming:+b},null,'Direct handoff approved.');break;
  case 'stoprelay':confirmDialog('Cancel direct handoff?','Both bookings stay in place. Return and collect the item through the owner.','stopnow:'+id,'Cancel handoff');break;
  case 'stopnow':{
   const {outgoing,incoming,approved}=activeRelay(order(id));
   await change('relay',{op:'cancel',outgoing,incoming,approved},null,'Use the owner handover codes.');break;
  }
  case 'analyse':await showComparison($('#record-'+a+'-before'),$('#record-'+a+'-after'),'#review-'+a);break;
  case 'preview':await showComparison($('#modal .compare-ref'),$('#modal input[type=file]').files[0],'#preview-result');break;
  case 'read':await change('read',{matches:d.matches?.map(m=>m.need)},null,'Notifications read.');break;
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
  case 'recover':{
   const {code}=await call('recover',p);
   f.reset();openModal('Student recovery',hint('Send privately after checking the account holder. This code expires in 15 minutes.')+'<code class="private-key">'+esc(code)+'</code>');break;
  }
  case 'reportMember':await change('report',{id,details:p.details,reason:p.reason,photo:await upload(p.photos,true)},null,'Report sent for review.');break;
  case 'reject':case 'flag':case 'clear':await change('admin',{op,id,note:p.note,submitted:+b||0},null,'Decision recorded.');break;
  case 'factorStart':{
   const {key}=await call(op,p);
   openModal('Connect authenticator',form('factorFinish',hint('Add this setup key to your authenticator app as a time-based key. Confirm within 10 minutes.')+'<code class="private-key">'+esc(key)+'</code><input type="hidden" name="key" value="'+esc(key)+'">'+passField('current','Current password')+otp()+submit('Enable two-step login','ShieldCheck')));
   break;
  }
  case 'security':case 'contact':case 'factorFinish':case 'factorOff':
  case 'setup':case 'adminLogin':case 'resubmit':case 'reset':case 'register':case 'login':{
   if(op==='register'&&f.querySelectorAll('.stage')[2].hidden){
    step(f.querySelectorAll('.stage')[0].hidden?2:1);return;
   }
   if(!refreshRules(f)){f.reportValidity();return}
   if('confirm' in p&&p.password!==p.confirm)throw Error('Passwords do not match.');
   if(op==='register'||op==='resubmit'){
    p.card=await upload(p.photos,false,true);delete p.photos;p.consent=!!p.consent;
   }
   const access=['setup','adminLogin','reset','register','login'].includes(op);
   const result=await call(op,p);
   await sync();
   if(access&&!me)throw Error('Your session could not be opened. Please sign in.');
   close();
   if(access){
    const dest=me.admin?'admin':redirect||'home';
    redirect='';go(dest);
   }else render(false);
   if(result.backup){
    if(access&&location.hash)pendingBackup=result.backup;
    else showBackup(result.backup);
   }else if(!access)toast('Account updated.');
   break;
  }
  case 'listing':{
   const files=Array.from(f.elements.photos.files);
   if(files.length>5)throw Error('Choose up to five photos.');
   const photos=files.length?[]:item(args[0])?.photos;
   for(const file of files)photos.push(await upload(file));
   if(!photos?.length)throw Error('Add at least one image.');
   await change('item',{...p,id:+args[0]||undefined,photos,reference_price:+p.reference_price||0,price:+p.price||0,deposit:+p.deposit||0,buy:+p.buy||0,maxdays:+p.maxdays||1,relay:!!p.relay},r=>'item/'+r.id,'Listing saved.');break;
  }
  case 'request':{
   if(!ensure())return;
   const i=item(args[0]),start=Date.parse(p.start),end=Date.parse(p.end),sale=!!p.offer;
   if(!i||i.status!=='live')throw Error('Listing unavailable.');
   await change('request',{item:i.id,mode:sale?'sell':i.mode,start,end,offer:+p.offer,comment:p.comment,total:sale?+p.offer:i.price*Math.ceil((end-start)/day)+i.deposit},r=>'order/'+r.id,'Request sent.');break;
  }
  case 'photos':await showComparison(p.first,p.last,'#result');break;
  case 'pass':case 'receive':{
   const o=order(id),r=o&&activeRelay(o);
   if(!r||+f.dataset.approved!==r.approved||op==='receive'&&+f.dataset.offered!==r.offered)throw Error('Handoff changed. Reopen this booking.');
   const {outgoing,incoming,approved,offered}=r;
   await change('relay',{op,outgoing,incoming,approved,offered,inspect:!!p.inspect,parts:present(o,p),photo:await upload(p.photos,true)},null,op==='pass'?'Waiting for the next borrower.':'Transfer complete.');break;
  }
  case 'confirm':await change('change',{id,op,code:p.code,inspect:!!p.inspect,parts:present(order(id),p),photo:await upload(p.photos,true)},null,'Exchange confirmed.');break;
  case 'counter':await change('change',{id,op,offer:+p.offer},null,'Counteroffer sent.');break;
  case 'review':await change('review',{id,body:p.body,rating:+p.rating},null,'Review posted.');break;
  case 'chat':{
   await call('chat',{item:+args[0],to:+args[1],body:p.body});
   if(await sync()&&f.isConnected){
    const input=f.elements.body;
    if(input.value===p.body)input.value='';
    updateThread();refreshBadges();input.focus();
   }
   break;
  }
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
 const trigger=e.target.closest('.peek');
 if(trigger){revealPassword(trigger,trigger.getAttribute('aria-pressed')!=='true');return}
 if(e.target.closest('a')&&modal.open)close();
 const btn=e.target.closest('[data-do]');if(!btn||btn.disabled)return;
 btn.disabled=true;try{await click(btn.dataset.do)}catch(err){problem(err)}finally{btn.disabled=false}
});
document.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&e.target.matches('form[data-form=register] input:not([type=file])')){
  const next=e.target.closest('.stage')?.querySelector('[data-do^="step:"]');
  if(next?.classList.contains('primary')){e.preventDefault();next.click()}
 }
});
document.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target;if(f.dataset.busy)return;f.dataset.busy='1';
 const btn=f.querySelector('button[type=submit]');if(btn)btn.disabled=true;
 try{await submitForm(f)}catch(err){problem(err)}finally{if(btn)btn.disabled=false;delete f.dataset.busy}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden){concealAll();stopScanner();clearInterval(countdownTimer)}else startCountdown()});
document.addEventListener('change',e=>{if(e.target.closest('.password-field'))refreshRules(e.target.form)});
document.addEventListener('input',e=>{
 if(e.target.closest('.password-field'))refreshRules(e.target.form);
 const form=e.target.form;
 if(form?.dataset.form?.match(/^(need|pass|receive|resolve|recover|offer|search|filters|profile|request|listing|kit|photos|case)/)){
  if(form.dataset.form==='search'&&e.target.value===e.target.defaultValue)delete form.dataset.editing;
  else form.dataset.editing='yes';
 }
 if(route==='compare'&&e.target.closest('[data-form=comparison]'))costs();
 if(route==='item'&&['start','end'].includes(e.target.name))breakdown();
 if(route==='kit'&&e.target.closest('[data-form=kit]')&&$('#kit-results')&&!$('#kit-results').dataset.dirty){
  $('#kit-results').dataset.dirty='yes';
  $('#kit-results').innerHTML=hint('Find kits to update your matches.');
 }
});
document.addEventListener('change',e=>{
 if(e.target.name==='mode')listingMode();
 if(e.target.name==='recipe')$('textarea[name=parts]').value=recipes[e.target.value].join('\n');
 if(e.target.name==='photos'){
  const target=e.target.closest('form').querySelector('[data-previews]');if(!target)return;
  target.replaceChildren();
  for(const file of [...e.target.files].slice(0,5)){
   const el=new Image(),url=URL.createObjectURL(file);
   el.className='thumb';
   el.onload=el.onerror=()=>{URL.revokeObjectURL(url);el.onload=el.onerror=null};
   el.src=url;target.append(el);
  }
 }
});
let pendingBackup;
window.addEventListener('pagehide',()=>{stopScanner();concealAll()});
window.addEventListener('hashchange',()=>{close();if(d)render();if(pendingBackup){showBackup(pendingBackup);pendingBackup=''}});
window.addEventListener('online',()=>{if(!d)location.reload();else poll()});
window.addEventListener('offline',()=>toast('Offline · changes require a connection.'));
// Compare only data used on this screen. An unread dot should not restart
// the main entrance animation, replace form controls, or reset scroll.
const dependencies={
 home:['items','orders','members','saved'],
 explore:['items','saved'],saved:['items','saved'],
 activity:['orders','items','members'],inbox:['messages','items','members'],
 notifications:['notices'],urgent:['needs','offers','items','slots','matches'],
 insights:['demand','items','orders','slots'],relay:['items','slots','relays','orders'],
 order:['orders','items','members','relays','reviews'],
 admin:['items','cases','members','pending','reports','audit','transactions','overview']
};
let pendingPaint=false;
function refreshPage(old,rescan){
 const changed=k=>JSON.stringify(old[k])!==JSON.stringify(d[k]);
 if(route==='chat'&&changed('messages'))updateThread();
 const needsTime=rescan&&(route==='insights'||(route==='order'||route==='relay')&&d.relays?.length||route==='urgent'&&d.needs.length);
 const fields=Object.hasOwn(dependencies,route)?dependencies[route]:[];
 pendingPaint ||= !!needsTime||changed('me')||fields.some(changed);
 const accessChanged=me.flagged!==old.me.flagged||me.verification!==old.me.verification;
 if(accessChanged||pendingPaint&&!$('[data-editing]')&&!document.activeElement?.matches('input,textarea,select')){
  render(false,true);
 }else refreshBadges();
}
async function poll(){
 if(polling||!me||document.hidden||modal.open||Date.now()-lastPoll<3000||!navigator.onLine||$('[data-busy]')||saving.size)return;
 polling=true;
 const old=d;
 try{
  const clock=Date.now();
  const expires=old.notices.some(n=>n.deadline<=clock)||old.needs.some(n=>n.status==='open'&&n.deadline<=clock&&n.deadline>timedRefresh);
  const rescan=expires||clock-timedRefresh>=60000&&(old.relays?.length||route==='insights'||me.match_alerts);
  if(d.sample&&!rescan){
   if(pendingPaint)refreshPage(old,false);
   return;
  }
  const next=await call(d.hosted&&!rescan?'state?revision='+d.revision+'&viewer='+me.id:'state');
  if(old!==d||modal.open||$('[data-busy]')||saving.size)return;
  lastPoll=Date.now();
  if(rescan)timedRefresh=clock;
  if(next.unchanged){if(pendingPaint)refreshPage(old,false);return}
  d=next;me=d.me;
  if(!me||me.id!==old.me?.id){redirect='';go(me?'home':'signin');return}
  const existing=new Set(old.notices.map(n=>n.id));
  const fresh=d.notices.find(n=>!n.seen&&!existing.has(n.id));
  if(fresh&&(d.me.alerts||fresh.deadline))toast(fresh.text);
  refreshPage(old,rescan);
 }catch(e){
  if(e instanceof TypeError&&e.message!=='Failed to fetch')console.error('Campus refresh failed',e);
 }finally{polling=false}
}
setInterval(poll,7000);
if(remote)new MutationObserver(changes=>{
 if(changes.some(change=>Array.from(change.removedNodes).some(node=>node.nodeType===1)))prunePhotos();
 for(const change of changes)for(const node of change.addedNodes){
  if(node.nodeType!==1)continue;
  if(node.matches('img[data-photo]'))loadPhoto(node);
  node.querySelectorAll('img[data-photo]').forEach(loadPhoto);
 }
}).observe(document.body,{childList:true,subtree:true});
if(!remote&&'serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
async function start(){
 try{await sync()}catch{root.innerHTML=empty('Unable to connect','Check your network and reopen BorrowBox.',B('retry','Try again','RefreshCw'),'WifiOff');$('[data-do=retry]').onclick=()=>location.reload();return}
 render();
}
start();

