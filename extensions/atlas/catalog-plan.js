/** Independent second ledger for expansion finds. Authoritative record IDs and
 * sequence never derive from locale, visual metadata or the reward RNG.
 * Loading a base-only save cannot backfill or replace anything it earned. */
((root)=>{
  'use strict';
  const version=1, maxWave=1000000000, earliest=10, maxRecords=2500;
  const isWave=(x)=>Number.isSafeInteger(x)&&x>=1&&x<=maxWave;
  const validId=(value)=>typeof value==='string' && /^[a-z][a-z0-9-]{2,63}$/.test(value);
  const ids=(name,values)=>{
    if(!Array.isArray(values)||values.length>maxRecords||!values.every(validId)||new Set(values).size!==values.length)
      throw new Error('Invalid '+name);
    return values.slice();
  };
  function plan(spec){
    if(!spec||!validId(spec.id))throw new Error('Missing plan identifier');
    const route=ids('expansion sequence',spec.route),
      reserved=new Set((spec.reserved||[]).map(x=>{if(!isWave(x))throw new Error('Invalid reserved wave');return x;}));
    const avoid=(x)=>{while(reserved.has(x))x++;return x;};
    const timelineCache=new Map();
    function forecast(start){
      if(!isWave(start)||start<earliest)throw new Error('Invalid expansion start');
      if(timelineCache.has(start))return timelineCache.get(start);
      let wave=avoid(start);
      const timeline=Object.freeze(route.map((id,i)=>{
        // A few visible early additions, then a slower, still predictable flow.
        // This progression is fixed for this plan, not tuned using player stats.
        const step=i<18 ? 2 : i<64 ? 3 : 4;
        const entry=Object.freeze({id,wave});
        wave=avoid(wave+step);
        return entry;
      }).filter(x=>isWave(x.wave)));
      if(timelineCache.size>=4)timelineCache.delete(timelineCache.keys().next().value);
      timelineCache.set(start,timeline);return timeline;
    }
    function valid(saved,lastCompleted){
      if(!saved||saved.version!==version||saved.plan!==spec.id||
        !isWave(saved.start)||saved.start<earliest||!Array.isArray(saved.found)||!Array.isArray(saved.claimed))
        return false;
      const schedule=forecast(saved.start);
      if(saved.found.length>schedule.length||saved.claimed.length>saved.found.length)return false;
      for(let i=0;i<saved.found.length;i++) if(saved.found[i]!==schedule[i].id)return false;
      const found=new Set(saved.found), claimed=new Set(saved.claimed);
      if(claimed.size!==saved.claimed.length||saved.claimed.some(id=>!found.has(id)))return false;
      if(lastCompleted!==undefined) {
        if(!Number.isSafeInteger(lastCompleted)||lastCompleted<0||lastCompleted>maxWave)return false;
        let lo=0,hi=schedule.length;
        while(lo<hi){const mid=(lo+hi)>>>1;if(schedule[mid].wave<=lastCompleted)lo=mid+1;else hi=mid;}
        if(saved.found.length!==lo)return false;
      }
      return true;
    }
    function create({existing=null,liveWave=1}={}){
      if(existing && !valid(existing)) throw new Error('Refusing to overwrite invalid expansion progress');
      if(!isWave(liveWave)||liveWave>=maxWave) throw new Error('Invalid live wave');
      const start=existing?.start ?? Math.max(earliest,liveWave+1),
        schedule=forecast(start),found=existing?.found.slice()||[],
        claimed=existing?.claimed.slice()||[],claimedSet=new Set(claimed),
        pending=new Set(found.filter(id=>!claimedSet.has(id)));
      function next(){return schedule[found.length]||null;}
      function settle(wave){
        const entry=next();
        if(!entry||entry.wave!==wave)return null;
        found.push(entry.id);
        pending.add(entry.id);
        return entry.id;
      }
      function claim(id){
        if(!pending.delete(id))return false;
        claimed.push(id);claimedSet.add(id);
        return true;
      }
      function save(){return {version,plan:spec.id,start,found:found.slice(),claimed:claimed.slice()};}
      function snapshot(){
        return {found:found.slice(),claimed:claimed.slice(),nextId:next()?.id||null,
          nextWave:next()?.wave||null,activeIds:route.slice()};
      }
      return Object.freeze({settle,claim,save,snapshot,next,pending:()=>[...pending]});
    }
    return Object.freeze({forecast,valid,create,activeIds:route.slice()});
  }
  const api=Object.freeze({plan,version,maxRecords,earliest});
  root.CatalogPlan=api;
  if(typeof module==='object')module.exports=api;
})(globalThis);
