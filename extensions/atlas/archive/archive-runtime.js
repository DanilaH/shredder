/* Optional, source-agnostic binding. Does not ship cards, media or host hooks. */
((root)=>{
'use strict';
const pure=typeof module==='object'&&module.exports?require('./archive-plan.js'):root.ArchivePlan;
function configure(spec,{getRecord,approveRecord,excluded=[]}={}){
  if(!pure||typeof getRecord!=='function'||typeof approveRecord!=='function')throw new Error('Archive approval policy required');
  const rule=pure.plan(spec,excluded),names=new Map(spec.chapters.map(g=>[g.id,String(g.title||g.id)])),cards=new Map();
  for(const id of rule.ids){
    const r=getRecord(id);
    if(!r||r.id!==id||!r.name||approveRecord(r)!==true)throw new Error('Archive card not in approved records: '+id);
    cards.set(id,Object.freeze({...r}));
  }
  const shelves=Object.freeze(rule.groups.map(g=>Object.freeze({id:g.id,title:names.get(g.id),cards:g.cards})));
  const byChapter=new Map(shelves.map(x=>[x.id,x]));
  // Normal game economy is authoritative about completed lifetime waves.
  // The adapter cannot invent clears or grant any gameplay balance.
  function valid(saved,completed){return rule.valid(saved,completed);}
  function create(existing=null,liveWave=1){
    const model=rule.create({existing,liveWave});
    return Object.freeze({...model,id:rule.id,unlock:rule.unlock,period:rule.period,shelves,
      shelf:id=>byChapter.get(id)||null,record:id=>cards.get(id)||null});
  }
  return Object.freeze({create,valid,unlock:rule.unlock,period:rule.period});
}
const api=Object.freeze({configure});
if(typeof module==='object'&&module.exports)module.exports=api;
else root.ShredderArchiveExtension=api;
})(globalThis);
