// Optional browser acceptance suite. Requires Playwright and a Chromium installation.
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const {mkdtempSync,rmSync}=require('node:fs');
const os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const tmp=mkdtempSync(path.join(os.tmpdir(),'borrowbox-ui-'));
const child=spawn(process.execPath,['server.js','--demo'],{env:{...process.env,DATA_DIR:tmp,PORT:'0',HOST:'127.0.0.1',APP_ORIGIN:''}});
child.stderr.pipe(process.stderr);
const errors=[];
let browser;
async function test(){
 const base=await new Promise((res,rej)=>{child.stdout.once('data',x=>res(String(x).trim().split(' ').pop()));child.once('exit',rej)});
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
 async function open(width){
  const p=await browser.newPage({viewport:{width,height:width<600?852:980}});
  p.setDefaultTimeout(4500);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',e=>{if(e.type()==='error')console.log('Console',e.text())});
  await p.goto(base);await p.locator('.hero').waitFor();return p;
 }
 async function capture(p,name){
  await p.evaluate(()=>document.fonts.ready);
  if(process.env.SCREEN_DIR)await p.screenshot({path:path.join(process.env.SCREEN_DIR,name+'.png'),animations:'disabled'});
 }
 const act=async(p,selector)=>p.locator(selector).first().click();
 const button=async(p,name)=>p.getByRole('button',{name,exact:true}).first().click();
 const go=async(p,name)=>{await p.goto(base+'/#'+name);await p.waitForSelector('body.'+name.split('/')[0])};
 const person=async(p,role)=>{await go(p,'signin');await button(p,role);await p.locator('.home-top').waitFor()};
 const s=await open(1440),o=await open(390);
 await capture(s,'desktop');await capture(o,'mobile');
 await person(s,'Student');await person(o,'Owner');await capture(s,'home');
 await go(s,'explore');await capture(s,'explore');
 await act(s,'.card a[href="#item/1"]');await s.locator('#summary').waitFor();await capture(s,'details');
 await button(s,'Request rental');await s.locator('body.order').waitFor();
 await o.reload();await go(o,'activity');await act(o,'a[href="#order/1"]');
 await button(o,'Approve request');await button(o,'Confirm');await o.locator('button[data-do="confirm:1"]').waitFor();
 for(const op of ['pickup','return']){
  await s.reload();await button(s,'Show '+op+' code');
  const code=await s.locator('.digits').textContent();assert.match(code,/^\d{6}$/);
  await button(o,'Enter or scan code');await o.locator('input[name=code]').fill(code);
  await o.locator('input[name=inspect]').check();await button(o,'Confirm exchange');
  await o.locator('dialog').waitFor({state:'hidden'});
 }
 await o.getByText('Return confirmed',{exact:true}).waitFor();
 console.log('Desktop and mobile accounts completed pickup and return');
 await go(s,'kit');await button(s,'Find matching kits');await s.getByText('Lowest cost').waitFor();await capture(s,'kit');
 await go(s,'list');
 await s.locator('[name=title]').fill('Portable light');
 await s.locator('[name=description]').fill('Light with a clip');
 await s.locator('[name=photos]').setInputFiles('public/media/5.webp');
 await s.locator('[name=price]').fill('40');await s.locator('[name=spot]').fill('Library');
 await s.locator('[name=consent]').check();await button(s,'Publish listing');
 await s.locator('body.item').waitFor();await s.locator('h1').filter({hasText:'Portable light'}).waitFor();
 console.log('New listing and photo upload verified');
 await go(o,'account');await button(o,'Sign out');await o.locator('.hero').waitFor();await person(o,'Admin');
 let count=0;
 for(const width of [360,768,1366]){
  await o.setViewportSize({width,height:900});
  for(const page of ['home','explore','saved','list','item/1','item/3','kit','activity','compare','inbox','notifications','urgent','relay','insights','account','profile/1','help','admin','admin/students','admin/listings','admin/audit','how','safety','faq']){
   await go(o,page);count++;
   const overflow=await o.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
   if(overflow>1)errors.push(page+' at '+width+' px overflow '+overflow);
   if(width===360&&['home','explore','item/1','list'].includes(page))await capture(o,'mobile-'+page.replace('/','-'));
  }
 }
 console.log(count+' responsive checks. Browser errors:',errors);
 assert.deepEqual(errors,[]);
}
test().catch(e=>{console.log(e,errors);process.exitCode=1}).finally(async()=>{await browser?.close();child.kill();rmSync(tmp,{force:true,recursive:true})});
