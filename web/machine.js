/* Transport in logical pixels. A currency item remains UNPAID in the model until
   the matching cut. A reload on the belt therefore cannot lose or duplicate it. */
((root) => {
  'use strict';
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const lerp=(a,b,t)=>a+(b-a)*t;
  const ease=t=>1-(1-t)**3;
  const sq=(x,y)=>x*x+y*y;
  function rng(seed) {
    return () => {
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      return seed/4294967296;
    };
  }
  // Cosmetic lane centres: leave both brackets (and the tray) clear of
  // the actual sprite edges even at full paper width. No economic RNG here.
  const coinLanes=[192,215,241,267,293,319], paperLanes=[210,233,256,280,301];
  const beltX=309, beltLip=299, biteDepth=351;
  function layout(s) {
    const random=rng(Math.imul(s.lifetimeWave,0x9e3779b1));
    const positions=[];
    // Jittered stagger with a rotating start: a heap rather than denomination rows.
    // Generate all slots so an interrupted trip does not reshuffle the heap.
    const cols=s.capacity<=14?3:4,rows=Math.ceil(s.capacity/cols);
    for(let i=0;i<s.capacity;i++) {
      const row=Math.floor(i/cols),col=i%cols,n=Math.min(cols,s.capacity-row*cols);
      const x=(col+0.5+(cols-n)/2)/cols;
      const dx=(random()-.5)*23 + (row%2?5:-5);
      const dy=(random()-.5)*18, angle=(random()-.5)*.72;
      positions.push({x:clamp(25+x*221+dx,52,217), y:clamp(26+(row+.5)*274/rows+dy,45,284), angle});
    }
    for(let i=positions.length-1;i>0;i--){
      const j=Math.floor(random()*(i+1)); [positions[i],positions[j]]=[positions[j],positions[i]];
    }
    return s.items.map(item=>{
      const home={...positions[item.slot]};
      if(item.kind==='coin') {
        home.x=clamp(135+(home.x-135)*1.09,37,231);
        home.y=clamp(165+(home.y-165)*1.06,36,292);
        home.angle*=.8;
      }
      return {...item,home,route:null};
    }).sort((a,b)=>Number(a.rare)-Number(b.rare));
  }
  function zone(p){
    if(p.x< -10 || p.x>370 || p.y< -16 || p.y>410)return null;
    if(p.y>=298)return p.x>=152?'direct':null; // left of the cutter is the collection tray
    if(p.x>=253)return 'belt';
    return null;
  }
  function hit(item,p,halo=0) {
    const dx=p.x-item.home.x,dy=p.y-item.home.y;
    if(item.kind==='coin')return sq(dx,dy)<=(22+halo)**2;
    const c=Math.cos(item.home.angle),s=Math.sin(item.home.angle);
    return Math.abs(dx*c+dy*s)<=38+halo&&Math.abs(dy*c-dx*s)<=20+halo;
  }
  function create(engine,album,timing,onEvent=()=>{},tools) {
    let s=engine.snapshot(), items=layout(s), time=0, transportTime=0, nextCut=0, grip=null;
    let began=0, clearedAt=s.phase==='playing'?null:0, readyAt=0, nextFeed=Infinity;
    let activeSince=s.remaining===s.capacity?timing.dropMs:0, requesting=false;
    let boostTime=s.boostRemainingMs, turbo=null;
    const effectiveGrip=()=>Math.min(s.capacity,s.grip*(turbo?.grip||1));
    function setTurbo(tuning) { turbo=tuning||null; }
    let beltRandom,lastBeltX=-100;
    function landingX(item,arrival) {
      const lanes=item.kind==='coin'?coinLanes:paperLanes;
      // At least 18 world pixels apart even across mixed materials. Vary
      // within each lane so the hop doesn't look pinned to an invisible grid.
      const distinct=lanes.filter(x=>Math.abs(x-lastBeltX)>=21);
      const nearby=items.filter(i=>i.route?.name==='belt'&&Math.abs(i.route.arrival-arrival)<145);
      const open=distinct.filter(x=>nearby.every(i=>Math.abs(x-i.route.targetX)>=18));
      const choices=open.length?open:distinct;
      const x=choices[Math.floor(beltRandom()*choices.length)]+Math.floor(beltRandom()*7)-3;
      lastBeltX=x;
      return x;
    }
    function emit(type,detail={}){onEvent(type,detail);}
    function sync(){
      const last=s.feederInterval;
      s=engine.snapshot();boostTime=s.boostRemainingMs;
      if(last!==s.feederInterval)nextFeed=s.feederInterval?time+s.feederInterval:Infinity;
    }
    function reset(animate=true){
      sync();tools?.begin(s.lifetimeWave);items=layout(s);grip=null;nextCut=transportTime;began=time;
      beltRandom=rng(Math.imul(s.lifetimeWave,0x85ebca6b)^0x62951b45);
      clearedAt=s.phase==='playing'?null:time;readyAt=time;requesting=false;
      activeSince=animate?time+timing.dropMs:time;
      nextFeed=s.feederInterval?activeSince+s.feederInterval:Infinity;
    }
    reset(s.phase==='playing'&&s.remaining===s.capacity);
    function available(){return items.filter(i=>!i.route&&!grip?.group.includes(i));}
    function grab(p,id) {
      if(grip||s.phase!=='playing'||time<activeSince)return false;
      const free=available().reverse();
      const first=free.find(i=>hit(i,p))||free.find(i=>hit(i,p,10));
      if(!first)return false;
      const distance=i=>sq(i.home.x-first.home.x,i.home.y-first.home.y);
      const group=[first,...free.filter(i=>i!==first).sort((a,b)=>distance(a)-distance(b))].slice(0,effectiveGrip());
      grip={id,group,p,start:p,at:time,moved:false};
      emit('grip',{item:first,count:group.length});return true;
    }
    function move(p,id) {
      if(!grip||grip.id!==id)return false;
      if(tools?.sweep(grip,p,available(),effectiveGrip()))emit('gather',{count:grip.group.length});
      grip.p=p;
      if(sq(p.x-grip.start.x,p.y-grip.start.y)>64)grip.moved=true;
      return true;
    }
    function cancel(id) {
      if(grip&&(id===undefined||grip.id===id)){grip=null;return true;}
      return false;
    }
    function dispatch(group,route,origin,manual,meta={}) {
      if(group.length===0)return false;
      const duration=route==='direct'?timing.directMs:timing.beltMs;
      group.forEach((i,k)=>{
        const start=origin?{x:origin.x,y:Math.min(origin.y-13,312)}:i.home;
        const arrival=transportTime+duration+k*timing.biteMs;
        const targetX=route==='direct'?clamp(start.x+(k%3-1)*10,191,315):landingX(i,arrival);
        i.route={...meta,name:route,x:start.x,y:start.y,angle:i.home.angle,targetX,startTime:transportTime,arrival,manual};
        if(route==='belt'){
          // A light coin kicks higher and turns freely; a real stack travels
          // on a flatter, heavier curve. Randomness never affects the payment.
          const heft=clamp((i.stack-1)/8), coin=i.kind==='coin';
          const reach=clamp(Math.abs(beltX-targetX)/92);
          i.route.hop={
            from:.716+beltRandom()*.048, arc:(coin?31:26)+beltRandom()*12+reach*10-heft*7,
            flex:.71+beltRandom()*.58, bend:(beltRandom()-.5)*.64,
            tilt:(beltRandom()<.5?-1:1)*((coin?.22:.12)+beltRandom()*(coin?.5:.27))*(1-.33*heft),
            growth:-.045+beltRandom()*(coin?.23:.165)
          };
        }
      });
      emit('send',{manual,route,count:group.length});return true;
    }
    function drop(p,id){
      if(!move(p,id))return false;
      const held=grip;grip=null;
      const route=held.moved&&sq(p.x-held.start.x,p.y-held.start.y)>12**2?zone(p):'belt';
      if(!route){emit('return');return false;}
      return dispatch(held.group,route,held.moved?p:null,true);
    }
    function key(route='direct') {
      if(grip||s.phase!=='playing'||time<activeSince)return false;
      return dispatch(available().reverse().slice(0,effectiveGrip()),route,null,true);
    }
    function refill(automatic=false) {
      if(!engine.refill())return false;
      const oldStage=s.stageIndex;reset();
      emit('refill',{automatic,newStage:oldStage!==s.stageIndex});
      return true;
    }
    function advance(ms,speed=1) {
      if(!(ms>0&&Number.isFinite(ms)))return;
      time+=ms;transportTime+=ms*(Number.isFinite(speed)?clamp(speed,1,1.6):1);
      if(boostTime>0&&engine.tick(ms))boostTime=Math.max(0,boostTime-ms);
      if(tools?.mayDispatch(items.length,s.feederInterval)&&time>=activeSince&&s.phase==='playing'&&!grip) {
        const extra=tools.extras(items,available(),s.feederInterval);
        if(extra) {
          dispatch(extra.items,extra.route,null,false,extra.meta);
          emit('surge',{count:extra.items.length,finish:!!extra.meta.finish});
        }
      }
      if(time>=activeSince&&s.phase==='playing'&&s.feederInterval&&time>=nextFeed) {
        // Do not steal a drag; a rare item still travels to the collector outlet.
        const candidates=available().sort(tools?.compare||((a,b)=>Number(a.rare)-Number(b.rare)||a.kopecks-b.kopecks));
        dispatch(candidates.slice(0,s.feederCount*(turbo?.feed||1)),'belt',null,false);
        nextFeed=time+s.feederInterval;
      }
      if(transportTime>=nextCut) {
        let next=null;
        for(const item of items) if(item.route&&item.route.arrival<=transportTime&&
            (!next||item.route.arrival<next.route.arrival))next=item;
        if(next) {
          const paid=engine.settle(next.id);
          if(!paid)throw new Error('Inconsistent settlement: '+next.id);
          const exhibit=paid.rare?album.discover(paid):null;
          items.splice(items.indexOf(next),1);
          sync();nextCut=transportTime+timing.biteMs;
          if(paid.cleared)clearedAt=time;
          emit('cut',{...paid,ticket:tools?.cut(paid,next),item:next,exhibit,lapse:time-began});
        }
      }
      if(s.phase==='clear'&&time-clearedAt>=timing.clearMs&&engine.finishClear()) {
        readyAt=time;sync();emit('clear');
      }
      if(s.phase==='need-refill'&&s.autoRefillMs&&time-readyAt>=s.autoRefillMs&&!requesting){
        requesting=true;
        refill(true);
      }
    }
    function pose(item,reduced=false) {
      const h=item.home;
      if(item.route){
        const r=item.route;
        const p=clamp((transportTime-r.startTime)/(r.arrival-r.startTime));
        if(r.name==='belt'){
          const hop=r.hop, firstY=clamp(r.y,35,262);
          const boardIn=ease(clamp(p/.28)), size=1-.12*clamp(p*5);
          if(p<=hop.from) {
            const along=clamp((p-.2)/(hop.from-.2));
            return {x:lerp(r.x,beltX,boardIn),y:lerp(r.y,firstY,boardIn)+(beltLip-firstY)*along,
              angle:lerp(r.angle,0,boardIn),size};
          }
          const h=clamp((p-hop.from)/(1-hop.from)), weighted=h+hop.bend*h*(1-h);
          const across=reduced?h:weighted*weighted*(3-2*weighted);
          // All roads use the same targetX: this is where the blade sparks,
          // paid pop-up and redirection of a collectible also originate.
          const lift=reduced?0:Math.pow(Math.max(0,Math.sin(h*Math.PI)),hop.flex);
          return {x:lerp(beltX,r.targetX,across),y:lerp(beltLip,biteDepth,h)-lift*hop.arc,
            angle:hop.tilt*lift,size:size*(1+hop.growth*lift)};
        }
        const arc=reduced?0:Math.sin(p*Math.PI)*8;
        return {x:lerp(r.x,r.targetX,ease(p)),y:lerp(r.y,351,p)-arc,angle:r.angle*(1-p),size:1};
      }
      const held=grip&&grip.group.indexOf(item);
      if(grip&&held>=0){
        const t=reduced?1:ease(clamp((time-grip.at)/100));
        const dx=held%3*5-3,dy=held*3;
        return {x:lerp(h.x,clamp(grip.p.x+dx,15,345),t),
          y:lerp(h.y,clamp(grip.p.y+dy-14,12,373),t),angle:h.angle*.5,size:reduced?1:1.08,held:true};
      }
      if(!reduced&&time<activeSince){
        const p=clamp((time-began-110*(item.slot+1)/s.capacity)/Math.max(1,timing.dropMs-110));
        return {x:h.x,y:h.y-(1-ease(p))*(h.y+40)-Math.sin(p*Math.PI*2)*6*(1-p),
          angle:h.angle-(1-p)*.44,size:1};
      }
      return {x:h.x,y:h.y,angle:h.angle,size:1};
    }
    return Object.freeze({sync,reset,grab,drop,move,cancel,key,advance,refill,pose,setTurbo,
      get activeGrip(){return effectiveGrip();},get state(){return s;},get items(){return items;},get time(){return time;},
      get held(){return grip;},get queue(){return items.reduce((n,x)=>n+Number(!!x.route),0);},
      get lastClear(){return clearedAt;},get target(){return grip&&zone(grip.p);},
      get boost(){return Math.max(0,Math.ceil(boostTime/1000));},
      get ready(){return time>=activeSince&&s.phase==='playing';},
      get autoIn(){return s.phase==='need-refill'&&s.autoRefillMs?Math.max(0,s.autoRefillMs-(time-readyAt)):null;}
    });
  }
  const Machine=Object.freeze({layout,hit,zone,create});
  root.Machine=Machine;if(typeof module==='object')module.exports=Machine;
})(globalThis);
