/** Companion save/award ledger. The factory is only present in the private
 * atlas build. It never replaces the engraved catalogue's base 32 finds. */
((root)=>{
  'use strict';
  const data=CatalogIndex, rules=CatalogPlan.plan(CatalogRoute);
  const memo=new Map();
  function scheduled(start){
    if(memo.has(start))return memo.get(start);
    if(memo.size>=4)memo.delete(memo.keys().next().value);
    const index=new Map(rules.forecast(start).map(x=>[x.id,x.wave]));
    memo.set(start,index);return index;
  }
  function valid(saved,state){
    if(!saved||!state||!Number.isSafeInteger(state.baseWaves)||!Number.isSafeInteger(state.wave))return false;
    const completed=state.baseWaves+state.wave-Number(state.phase!=='need-refill');
    return rules.valid(saved,completed);
  }
  function create(saved,liveWave){
    const model=rules.create({existing:saved,liveWave});
    const index=scheduled(model.save().start);
    const fixtures=new Map();
    function entry(id){
      if(fixtures.has(id))return fixtures.get(id);
      const source=data.get(id);
      if(!source)return null;
      const s=Object.freeze({...source,wave:index.get(id)||null});
      if(index.has(id))fixtures.set(id,s);
      return s;
    }
    const warm=()=>{const id=model.next()?.id;if(id)acquiredImage(id);};
    warm();
    return Object.freeze({...model,entry,
      pending:()=>model.pending().map(entry).filter(Boolean),
      settle:wave=>{const id=model.settle(wave);if(id)warm();return id?entry(id):null;}
    });
  }
  const decoded=new Map();
  function acquiredImage(id){
    if(decoded.has(id))return decoded.get(id);
    const src=root.CatalogImages?.lookup(id);
    if(!src||!root.Image||!/^data:image\/webp;base64,/.test(src.src))return null;
    const image=new Image();
    image.src=src.src;decoded.set(id,image);
    if(decoded.size>32)decoded.delete(decoded.keys().next().value);
    return image;
  }
  function draw(c,e,x,y,size){
    if(!e||!e.id.startsWith('cbr-'))return false;
    const photo=acquiredImage(e.id);
    c.save();c.translate(x,y);
    if(photo?.naturalWidth) {
      const w=photo.naturalWidth,h=photo.naturalHeight,scale=size/Math.max(w,h);
      c.drawImage(photo,-w*scale/2,-h*scale/2,w*scale,h*scale);
      c.restore();return true;
    }
    const r=size/2, note=e.kind==='paper', paper='#d3ceae', graphite='#354345';
    c.lineWidth=Math.max(1,r*.06);
    c.strokeStyle=graphite;
    if(note){
      c.fillStyle=paper;c.fillRect(-r,-r*.47,size,r*.94);c.strokeRect(-r,-r*.47,size,r*.94);
      c.strokeRect(-r*.90,-r*.37,size*.90,r*.74);
    } else {
      const gold=e.bimetal===true;
      c.beginPath();c.arc(0,0,r*.9,0,Math.PI*2);c.fillStyle=gold?'#d4a85a':'#a6a49f';c.fill();c.stroke();
      c.beginPath();c.arc(0,0,r*.68,0,Math.PI*2);c.fillStyle=gold?'#c7c9c7':'#d3cebe';c.fill();c.stroke();
    }
    c.font='bold '+Math.round(size*.26)+'px system-ui,sans-serif';c.fillStyle='#32403a';
    c.textAlign='center';c.textBaseline='middle';
    c.fillText(e.face || (e.kopecks?Economy.money(e.kopecks):'₽'),0,-size*.03,size*.72);
    c.font='bold '+Math.round(size*.15)+'px system-ui,sans-serif';
    c.fillText(String(e.inscribedYear||e.year||''),0,size*.14,size*.55);
    c.restore();return true;
  }
  root.CatalogRuntime=Object.freeze({create,valid,draw});
})(globalThis);
