// Set the initial palette before the first paint. Only the chosen mode is saved.
(() => {
 const key='borrowbox.theme',system=matchMedia('(prefers-color-scheme: dark)');
 let selected;
 try{selected=localStorage.getItem(key)}catch{}
 function paint(){
  const mode=['light','dark'].includes(selected)?selected:system.matches?'dark':'light';
  document.documentElement.dataset.theme=mode;
  document.querySelector('meta[name="theme-color"]').content=mode==='dark'?'#10141d':'#ffffff';
  const label=mode==='dark'?'Switch to light mode':'Switch to dark mode';
  document.querySelectorAll('.theme-switch').forEach(button=>{
   button.setAttribute('aria-label',label);
   button.title=label;
  });
 }
 paint();
 document.addEventListener('click',e=>{
  if(!e.target.closest('.theme-switch'))return;
  selected=document.documentElement.dataset.theme==='dark'?'light':'dark';
  try{localStorage.setItem(key,selected)}catch{}
  paint();
 });
 system.addEventListener?.('change',paint);
 window.addEventListener('storage',e=>{if(e.key===key){selected=e.newValue;paint()}});
})();
