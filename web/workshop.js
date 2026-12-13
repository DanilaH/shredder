/* Experimental physical attachments. No new money source, no SDK dependencies.
   Integration passes the very same item objects as Machine, never a second ledger. */
((root)=>{
  'use strict';
  const LOAD=24, START=3, PERIOD=6;
  const goals={hand:12,belt:18,motor:12};
  const nodes=[
    ['brush','Щётка',3,1,'grip','Шире полоса сбора, ещё один предмет по пути.'],
    ['cam','Кулачок',7,1,'drive','Маховик подаёт сразу три предмета вместо двух.'],
    ['relay','Реле',9,1,'drive','Привод сам заряжает маховик.'],
    ['bucket','Ковш',12,2,'grip','Можно провести через три лишние позиции.','brush'],
    ['bypass','Обгон',18,2,'drive','Подача маховика идёт сразу в ножи.','cam'],
    ['finish','Дожим',22,2,'drive','Привод заберёт два последних обычных предмета без паузы.','relay'],
    ['switch','Развилка',40,3,'grip','Меняй насадку: длинный захват или лента с быстрым зарядом.'],
    ['bank','Накопитель',68,4,'drive','Хранит второй полный заряд для следующей партии.','cam'],
    ['sort','Сортировщик',98,5,'drive','Привод берёт сначала дорогие стопки, находки отправляет в лоток.','relay']
  ].map(([id,name,wave,price,icon,text,needs])=>Object.freeze({id,name,wave,price,icon,text,needs}));
  Object.freeze(nodes);
  const budget=nodes.reduce((total,n)=>total+n.price,0);
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const band=w=>w<START?-1:Math.floor((w-START)/PERIOD);
  const index=n=>Number.isSafeInteger(n)&&n>=0;
  const base=w=>({version:1,wave:w,mask:0,band:band(w),won:0,
    hand:0,belt:0,motor:0,earned:0,heat:0,owned:[],lane:'hand'});
  const cap=s=>s.owned.includes('bank')?2*LOAD:LOAD;
  const cost=s=>s.owned.reduce((n,id)=>n+byId.get(id).price,0);
  const distance=(a,b,p)=>{
    const dx=b.x-a.x,dy=b.y-a.y;
    const t=Math.min(1,Math.max(0,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
    return {t,d2:(p.x-a.x-t*dx)**2+(p.y-a.y-t*dy)**2};
  };
  function valid(s,w) {
    if(!s||s.version!==1||!index(s.wave)||s.wave<1||s.wave>w||s.band!==band(s.wave)||
      !index(s.mask)||s.mask>0x3ffffff||!index(s.won)||s.won>1||!index(s.earned)||
      s.earned>budget||s.earned>Math.max(0,s.band+s.won)||s.won&&(!s.earned||s.band<0)||
      !['hand','belt'].includes(s.lane)||!Array.isArray(s.owned)||s.owned.length>nodes.length||
      new Set(s.owned).size!==s.owned.length)return false;
    for(const id of s.owned){
      const n=byId.get(id);
      if(!n||n.wave>s.wave||n.needs&&!s.owned.includes(n.needs))return false;
    }
    if(s.lane==='belt'&&!s.owned.includes('switch'))return false;
    if(!Object.keys(goals).every(k=>index(s[k])&&s[k]<=goals[k])||
       s.won!==Number(Object.keys(goals).some(k=>s[k]===goals[k])))return false;
    return index(s.heat)&&s.heat<=cap(s)&&s.earned>=cost(s);
  }
  function create(saved,wave=1) {
    if(!index(wave)||wave<1)throw Error('Invalid lifetime wave');
    const s=valid(saved,wave)?{...saved,owned:saved.owned.slice()}:base(wave);
    const has=id=>s.owned.includes(id);
    const save=()=>({...s,owned:s.owned.slice()});
    const free=()=>s.earned-cost(s);
    function begin(w) {
      if(!index(w)||w<=s.wave)return;
      s.wave=w;s.mask=0;
      if(s.band!==band(w))Object.assign(s,{band:band(w),won:0,hand:0,belt:0,motor:0});
    }
    begin(wave);
    function eligible(n){return n&&!has(n.id)&&n.wave<=s.wave&&(!n.needs||has(n.needs))&&n.price<=free();}
    function buy(id){
      if(!eligible(byId.get(id)))return false;
      s.owned.push(id);return true;
    }
    function lane(id) {
      if(!has('switch')||!['hand','belt'].includes(id)||s.lane===id)return false;
      s.lane=id;return true;
    }
    function sweep(held,to,available,grip) {
      if(!held||s.wave<START||to.x<0||to.x>247||to.y<0||to.y>294)return 0;
      const limit=grip+1+Number(has('brush'))+Number(has('bucket'))+Number(has('switch')&&s.lane==='hand');
      if(held.group.length>=limit||(held.p.x-to.x)**2+(held.p.y-to.y)**2<.25)return 0;
      const radius=has('brush')?26:17;
      const candidates=[];
      for(const item of available){
        if(item.route||held.group.includes(item))continue;
        const {t,d2}=distance(held.p,to,item.home);
        if(d2<=radius*radius)candidates.push({item,t,d2});
      }
      candidates.sort((a,b)=>a.t-b.t||a.d2-b.d2||a.item.slot-b.item.slot);
      const n=Math.min(limit-held.group.length,candidates.length);
      for(let i=0;i<n;i++)held.group.push(candidates[i].item);
      return n;
    }
    function cut(paid,item) {
      // Only confirmed cuts qualify. This is not called for a pointer event or routing.
      if(!paid||!item||paid.id!==item.id||paid.lifetimeWave!==s.wave||!index(item.slot)||
         item.slot>=26||item.id!==s.wave+':'+item.slot||!item.route||s.mask&(1<<item.slot))return null;
      s.mask|=1<<item.slot;
      if(paid.rare||item.rare||s.wave<START)return null;
      const r=item.route, wheel=r.wheelCost;
      if(wheel===8||wheel===12){s.heat=Math.max(0,s.heat-wheel);return null;}
      if(r.finish)return null;
      const key=!r.manual?'motor':r.name==='belt'?'belt':'hand';
      if(s.wave>=7&&r.name==='belt'){
        const charge=r.manual?2:has('relay')?1:0;
        s.heat=Math.min(cap(s),s.heat+charge+(charge&&has('switch')&&s.lane==='belt'?1:0));
      }
      if(s.earned<budget&&!s.won&&++s[key]===goals[key]){
        s.won=1;s.earned++;
        return key;
      }
      return null;
    }
    function mayDispatch(count,drive) {
      return s.wave>=7&&count>0&&(s.heat>=LOAD||(drive&&count<=2&&s.mask&&has('finish')));
    }
    function extras(items,available,drive) {
      // Offer actual unreserved slots only. A reload before a cut leaves both
      // charge and item intact. Only a confirmed bonus cut spends charge.
      if(s.wave<7||!available.length)return null;
      const pool=available.filter(item=>!item.rare&&!item.route);
      if(!pool.length)return null;
      if(s.heat>=LOAD&&!items.some(x=>x.route?.wheelCost)) {
        const n=has('cam')?3:2;
        return {items:pool.slice(0,n),route:has('bypass')?'direct':'belt',meta:{wheelCost:LOAD/n}};
      }
      if(drive&&has('finish')&&pool.length<=2&&pool.length===items.length&&s.mask)
        return {items:pool.slice(),route:'direct',meta:{finish:true}};
      return null;
    }
    function compare(a,b){
      return Number(a.rare)-Number(b.rare)||(has('sort')?-1:1)*(a.kopecks-b.kopecks)||a.slot-b.slot;
    }
    function snapshot(){
      return {...save(),finished:s.earned===budget,free:free(),until:START+PERIOD*(s.band+1)-1,
        goals:{...goals},maxHeat:cap(s),nodes:nodes.map(n=>({...n,owned:has(n.id),available:!!eligible(n)}))};
    }
    return Object.freeze({begin,cut,sweep,extras,mayDispatch,compare,buy,lane,snapshot,save,
      get charge(){return s.heat;} });
  }
  const api=Object.freeze({create,valid,nodes,LOAD,START,PERIOD});
  root.RouteWorkshop=api;
  if(typeof module==='object')module.exports=api;
})(globalThis);
