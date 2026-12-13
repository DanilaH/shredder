'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
// Real transport and order ledger, with a test-only temporary timing/snapshot adapter.
const {web}=require('./project'),H=require('./turbo'),{placement}=require('./placements');
const E=require(path.join(web,'economy.js')),C=require(path.join(web,'collection.js'));
const W=require(path.join(web,'workshop.js')),Machine=require(path.join(web,'machine.js'));
const opts={};
const arm=process.env.TURBO_ARM||'paired';
A.ok(['hardware','transport','clock','paired','runtime','runtime-motion'].includes(arm));
const runtime=arm.startsWith('runtime');
const Policy=runtime?require(path.join(web,'ad-policy.js')):null;
if(runtime) {
  A.deepEqual(Policy.tuning,{speed:1.6,grip:2,feed:2});
  A.equal(Policy.TURBO,'shredder_turbo');
  A.equal(Policy.TURBO_MS,150000);
}
const speedTimings=Object.freeze({...E.TIMINGS,beltMs:1150/1.6,directMs:240/1.6,biteMs:90/1.6});
const fps=Number(process.env.TEST_FPS||60);
A.ok([30,60,90].includes(fps));
const T=E.TIMINGS;
const hand=['brush','bucket','switch','cam','bypass','relay','finish','bank','sort'];
const belt=['cam','bypass','relay','finish','switch','bank','sort','brush','bucket'];
const motor=['relay','finish','cam','switch','bypass','bank','sort','brush','bucket'];
const policies={
  'base-hand':{hand:true},'comb':{hand:true,add:hand},
  'base-belt':{belt:true},'wheel':{belt:true,add:belt},
  'base-idle':{auto:true},'idle-kit':{auto:true,add:motor}
};
function run(name,seed) {
  const p=policies[name.replace(/^(?:quick|slow)-/,'')],lab=p.add?W.create():null;
  const E0=E.create(null,0),album=C.create();
  const slow=name.startsWith('slow-');
  const tickets=new Set(),ads=Policy?.create(null,E0.save(0));
  let lastMove=-Infinity,lateWindow=false;
  let time=0,nextGesture=0,wave=0,gestures=0,gathered=0,bursts=0,extra=0,finishes=0;


  let active=0,hot=false,first=null,last=null,beganAt=0,eligible=false,startWave=0;
  const timers={...T};
  const engine={...E0,snapshot:()=>hot&&(arm==='hardware'||arm==='paired')?H.hardware(E0.snapshot()):E0.snapshot()};
  const m=Machine.create(engine,album,timers,(type,data)=>{
    if(type==='surge'){if(data.finish)finishes++;else bursts++;extra+=data.count;}
    if(type==='gather')gathered++;
    if(type==='send'&&data.manual)lastMove=m.time;
    if(type==='cut'&&data.ticket){
      A.ok(!data.rare);
      const order=lab.save().band;
      A.ok(!tickets.has(order),'two stamps for the same order');
      tickets.add(order);
    }
  },lab);
  let x=seed>>>0;
  function rnd(){x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;}
  const pace=.8+.4*rnd();
  function speed(){return (slow?1800:name.startsWith("quick-")?470:p.auto?920:880)*pace*(.84+.32*rnd());}
  const milestones={};
  const advance=dt=>{
    time+=dt;active+=dt;
    if(runtime){
      const speed=ads.speed(dt);
      m.setTurbo(arm==='runtime'&&ads.remaining?Policy.tuning:null);
      const engaged=!!(m.held||m.queue||m.state.autoRefillEnabled&&m.state.feederInterval||m.time-lastMove<20000);
      ads.tick(dt,engaged);m.advance(dt,speed);
      if(hot&&!ads.remaining){hot=false;last=wave;}
      return;
    }
    if(hot&&(arm==='paired'||arm==='transport')&&active-beganAt>=opts.seconds*1000){
      // Only future grabs/dispatches change. A held or travelling group remains intact.
      hot=false;last=wave;
      Object.assign(timers,T);
      m.sync();
    }
    m.advance(dt*(hot&&arm==='clock'?1.6:1));
  };
  function move() {
    if(!p.hand)return m.key('belt');
    const free=()=>m.items.filter(i=>!i.route&&!m.held?.group.includes(i));
    const candidates=free();const first=candidates[Math.floor(rnd()*candidates.length)];
    if(!first||!m.grab(first.home,17))return false;
    if(lab) {
      // Trace a smooth path over nearby positions. Each additional pickup takes
      // a fixed 100 ms budget on top of the normal drag cadence (not free).
      for(let j=0;j<4;j++){
        const last=m.held.p;
        const dist=i=>(i.home.x-last.x)**2+(i.home.y-last.y)**2;
        const next=free().filter(it=>dist(it)<110**2).sort((a,b)=>dist(a)-dist(b))[0];
        if(!next)break;
        const count=m.held.group.length;
        m.move(next.home,17);
        if(count===m.held.group.length)break;
        nextGesture+=100;
      }
    }
    return m.drop({x:230,y:335},17);
  }
  for(let i=1;i<=160;i++){
    A.equal(wave+1,m.state.wave);wave++;
    if([7,17,40,68,98,115].includes(wave))milestones[wave]=Math.round((time+T.dropMs)/1000);
    nextGesture=time+T.dropMs+speed();
    const idle=p.auto&&m.state.autoRefillEnabled;
    while(m.state.phase!=='need-refill'){
      A.ok(time<3600000,'timeout '+name);
      advance(1000/fps);
      if(runtime&&!lateWindow&&wave>=68&&wave<=78&&m.ready&&!m.held&&ads.offer(m.state)===Policy.PRESS)
        lateWindow=true;
      if(runtime&&!eligible&&m.ready&&m.state.phase==='playing'&&!m.held&&ads.offer(m.state)===Policy.TURBO) {
        eligible=true;first=Math.round(time/1000);startWave=wave;
        // Model one voluntary decision. No SDK is invoked. A fake receipt
        // reaches the real policy and must be impossible to credit twice.
        const persist=()=>Policy.valid(ads.save(),E0.save(0));
        if(opts.seconds){
          const receipt={id:'00000000-0000-4000-8000-'+String(seed).padStart(12,'0'),placement:Policy.TURBO};
          A.ok(ads.begin(Policy.TURBO,m.state,persist));time+=30000;nextGesture+=30000;
          A.ok(ads.claim(receipt,m.state,persist));hot=true;
          A.ok(!ads.claim(receipt,m.state,persist));A.equal(Math.ceil(ads.remaining),Policy.TURBO_MS);
          m.setTurbo(arm==='runtime'?Policy.tuning:null);
        }else A.ok(ads.skip(Policy.TURBO,m.state,persist));
      }
      if(!idle&&time>=nextGesture&&m.ready&&m.items.length>m.queue){
        nextGesture=time+speed();
        if(move())gestures++;
      }
    }
    A.ok(E.valid(E0.save(0)));A.ok(C.consistent(E0.save(0),album.save()));
    if(lab){
      A.ok(W.valid(lab.save(),wave));
      A.equal(lab.save().earned,tickets.size);
    }
    if(m.state.prestige.available)break;
    let buys=0;
    const order=p.auto?['drive','auto','press','cassette','grip']:['grip','cassette','drive','press','auto'];
    for(const key of order)if(E0.buyUpgrade(key))buys++;
    if(buys)time+=pace*((slow?2450:1200)+350*buys);
    if(lab) {
      const current=lab.snapshot();
      const eligible=p.add.find(id=>current.nodes.some(n=>n.id===id&&n.available));
      if(eligible){A.ok(lab.buy(eligible));time+=1400*pace;}
      if(!p.hand)lab.lane('belt');
    }

    // A candidate is not an impression. Here we assume consent, a ready
    // video and acceptance on the first opportunity to estimate an upper bound.
    if(!runtime){
      const automatic=E0.snapshot().autoRefillEnabled;
      const canOffer=!eligible&&placement({
        surface:buys?'workshop':'clear',wave,activeMs:Math.floor(active),automatic,
        clearState:true,openedByPlayer:!!buys,purchased:!!buys,workshop:1,
        available:true,consent:true,foreground:true,systemInsets:true,
        busy:false,boost:false,canSave:true,prestige:false,bannerVisible:false,
        sinceAdMs:Infinity,sinceRefusalMs:Infinity,alreadyOffered:false,
        completedSinceOffer:wave,foundThisWave:E.RARE_WAVES.includes(wave),
        nextStage:wave+1===m.state.nextStageWave
      },'turbo');
      if(canOffer){
        eligible=true;startWave=wave;first=Math.round(time/1000);beganAt=active;
        if(opts.seconds)time+=30000;
      }
      hot=eligible&&active-beganAt<opts.seconds*1000;
      if(eligible&&!hot&&last===null)last=wave;
      Object.assign(timers,hot?(arm==='hardware'?H.faster:(arm==='transport'||arm==='paired')?speedTimings:T):T);
    }else A.ok(Policy.valid(ads.save(),E0.save(0)));
    m.sync();
    if(p.auto&&m.state.autoRefillEnabled){
      while(m.state.wave===wave)advance(1000/fps);
    }else{
      if(runtime){
        let gap=550*pace;
        while(gap>0){const dt=Math.min(gap,1000/fps);advance(dt);gap-=dt;}
      }else{time+=550*pace;active+=550*pace;}
      A.ok(m.refill());
    }
  }
  A.ok(m.state.prestige.available);
  return {album:album.save(),lateWindow,first,last,startWave,seconds:Math.round(time/1000),wave,gestures,gathered,bursts,finishes,extra,
    earnedParts:lab?.save().earned||0,fitted:lab?.save().owned.length||0,
    exhibits:album.save().found.length,kopecks:m.state.earnedKopecks,
    paper:milestones[7],fifty:milestones[17],hundred:milestones[40],
    fiveHundred:milestones[68],thousand:milestones[98]};
}
function quantile(xs,n=.5){return xs.slice().sort((a,b)=>a-b)[Math.floor((xs.length-1)*n)];}
function bench(N=12){
  const lines=[['strategy','seconds','pairs','firstWaveP50','startP50','pilesP50','baselineP50','turboP50','netP10','netP50','netP90','wins','gesturesSavedP50','hundredP50','thousandP50','findsP50']];
  const modes=arm==='hardware'?[120,150]:[150];
  const routes=['comb','wheel','idle-kit','quick-comb','quick-wheel'];
  if(runtime||arm==='paired'||arm==='transport')routes.push('slow-comb','slow-wheel');
  for(const p of routes){
    const pairs=[];
    for(let i=0;i<N;i++) {
      const seed=Math.imul(i*6+1,2654435761)>>>0;
      opts.seconds=0;
      const a=run(p,seed);
      for(const seconds of modes){
        opts.seconds=seconds;
        const b=run(p,seed);
        A.ok(b.first&&b.startWave>0&&b.last>b.startWave);
        A.equal(a.first,b.first);
        A.equal(a.wave,b.wave);
        A.equal(a.exhibits,b.exhibits);
        A.deepEqual(a.album,b.album);
        A.equal(a.earnedParts,b.earnedParts);
        A.equal(a.kopecks,b.kopecks);
        pairs.push({p,seconds,lateA:a.lateWindow,lateB:b.lateWindow,first:b.first,start:b.startWave,piles:b.last-b.startWave,base:a.seconds,boost:b.seconds,
          delta:a.seconds-b.seconds,gestures:a.gestures-b.gestures,hundred:b.hundred,thousand:b.thousand,found:b.exhibits});
      }
    }
    for(const seconds of modes){
      const xs=pairs.filter(x=>x.seconds===seconds);
      if(runtime&&process.argv.includes('--windows'))
        console.error([p,'skip',xs.filter(o=>o.lateA).length,'accept',xs.filter(o=>o.lateB).length,'pairs',N].join(','));
      const q=(k,n=.5)=>quantile(xs.map(s=>s[k]),n);
      if(arm==='runtime'||arm==='paired')
        A.ok(q('delta')>0,'Turbo fails the 30 second value gate on '+p);
      lines.push([p,seconds,N,q('start'),q('first'),q('piles'),q('base'),q('boost'),q('delta',.1),q('delta'),q('delta',.9),
        xs.filter(s=>s.delta>0).length,q('gestures'),q('hundred'),q('thousand'),q('found')]);
    }
  }
  return lines.map(row=>row.join(',')).join('\n')+'\n';
}
const text=bench();process.stdout.write(text);
const dst=path.join(__dirname,arm==='hardware'?(fps===60?'turbo-integrated.csv':'turbo-fps-'+fps+'.csv'):'turbo-'+arm+'-'+fps+'.csv');
if(process.argv.includes('--write'))fs.writeFileSync(dst,text);
if(process.argv.includes('--verify'))A.equal(fs.readFileSync(dst,'utf8'),text);
