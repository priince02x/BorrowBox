// Compute alerts from current inventory so a stale booking cannot keep an alert alive.
export function matchRequests(state,now=Date.now()){
 const {me,items,slots,needs,offers,members}=state;
 const words=s=>s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu)||[];
 const skip=new Set(['a','an','the','with','for','of','to','please','need','urgent','urgently','on','rent','borrow','today','tomorrow','my','me','any','i']);
 const mine=items.filter(i=>i.owner===me.id&&i.status==='live'&&i.mode!=='sell');
 const trusted=new Set(members.filter(u=>!u.flagged&&!u.suspended&&(u.admin||u.verification==='verified')).map(m=>m.id));
 const seen=new Set(JSON.parse(me.match_seen||'[]'));
 delete me.match_seen;
 const notices=[];
 state.matches=[];
 if(!me.match_alerts||!trusted.has(me.id)||!mine.length)return;
 for(const n of needs){
  if(n.status!=='open'||n.deadline<=now||n.user===me.id||!trusted.has(n.user)||offers.some(f=>f.need===n.id&&f.owner===me.id))continue;
  const start=Math.min(n.deadline,now+3600000),terms=words(n.title).filter(w=>!skip.has(w));
  const match=mine.find(i=>{
   if(i.price>n.budget||i.category!==n.category||slots.some(s=>s.item===i.id&&(s.mode==='sell'||s.status==='disputed'||(s.status==='active'&&s.end<=now)||(s.start<start+86400000&&s.end>start))))return false;
   const keys=words(i.title);
   return terms.length&&terms.filter(w=>keys.some(k=>k===w||w===k+'s'||k===w+'s')).length>=Math.ceil(terms.length*.6);
  });
  if(match){
   state.matches.push({need:n.id,item:match.id});
   notices.push({id:'need-'+n.id,text:'Urgent match · '+match.title+' for “'+n.title+'”',created:n.created,seen:+seen.has(n.id),link:'urgent',deadline:n.deadline});
  }
 }
 state.notices=[...notices,...state.notices].sort((a,b)=>b.created-a.created);
}
