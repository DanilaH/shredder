'use strict';

// Deterministic discrete events against the shipping economy. No direct save edits.
// Run: node tools/simulate.js [--write|--verify].
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const E = require('../web/economy.js');
const T = E.TIMINGS;

const standard = {gesture:880, belt:0.40, shop:1200, priority:['grip','cassette','drive','press','auto']};
const policies = Object.freeze({
  normal: standard,
  relaxed: {gesture:1800, belt:0.70, shop:2450, priority:['grip','drive','auto','press','cassette'], one:true},
  quick: {gesture:470, belt:0.20, shop:690, priority:['grip','press','cassette','drive','auto']},
  auto: {gesture:920, belt:0.75, shop:1500, priority:['drive','auto','press','cassette','grip'], auto:true},
  press: {...standard, priority:['press','cassette','grip','drive','auto'], one:true},
  manual: {...standard, priority:['grip','press','cassette']},
  rewarded: {...standard, adAfter:68},
  mid: {...standard, adAfter:20},
  early: {...standard, adAfter:8},
  bare: {...standard, priority:[]}
});

const noteMetrics = {500:'five',1000:'ten',5000:'fifty',10000:'hundred',
  50000:'fivehundred',100000:'thousand',500000:'fifthousand'};
function rand(seed) {
  let x=seed>>>0;
  return () => {
    x = (Math.imul(x,1664525) + 1013904223) >>> 0;
    return x/4294967296;
  };
}

function run(policyName,seed=1,steps=220,allowPrestige=true,trace=null,cycles=null) {
  const policy = policies[policyName];
  const random = rand(seed);
  // Player pace is fixed per run; small independent jitter per gesture.
  const pace = 0.80 + 0.4*random();
  const engine = E.create(null,0);
  const stats = {gestureCount:0,manualRefills:0,purchases:0,firstBuy:null,paper:null,
    five:null,ten:null,fifty:null,hundred:null,fivehundred:null,thousand:null,
    fifthousand:null,drive:null,auto:null,firstMillion:null,firstPrestige:null,
    prestigeWave:null,allFinds:null,rare:0,ads:0,prestiges:0,firstPrestigeGestures:null,
    firstMoneyMs:null,firstRareMs:null,first16:null,secondPrestige:null,maxPrestige:null,
    firstPaperGestures:null,firstBundle:null,primaryWait:0,largestGap:0,
    firstCompleteShop:null,autopicked:0,firstPress:null,firstCassette:null,boostExtra:0};
  let active=0, lastAd=0, lastAdWave=0;
  stats.candidates=0;
  stats.beforeFirst=0;
  stats.activeToAuto=null;
  let t=0, lastChoice=0, cycleStart=0, cycleGestures=0, cyclePurchases=0;
  const elapsed = () => Math.round(t/1000);
  function step(ms) {
    t+=ms;
    active+=ms;
    engine.tick(ms);
  }
  const mark = key => { if (stats[key]===null) stats[key]=elapsed(); };
  const amount = n => Math.round(n / 100);
  let previousStage = -1;
  for (let iteration=1; iteration<=steps; iteration++) {
    const before = engine.snapshot();
    assert.equal(before.phase,'playing');
    assert.equal(before.lifetimeWave,iteration);
    assert.equal(before.batchKopecks,0);
    step(T.dropMs);
    if (before.items.some(x=>!x.rare && x.kind==='paper')) {
      mark('paper');
      if (stats.firstPaperGestures===null) stats.firstPaperGestures=stats.gestureCount;
    }
    for (const item of before.items) {
      if (!item.rare && item.kind==='paper') mark(noteMetrics[item.kopecks]);
    }
    if (before.items.some(x=>x.stack>1)) mark('firstBundle');
    const hand = !(policy.auto && before.feederInterval && before.autoRefillEnabled);
    const pool = before.items.slice().sort((a,b)=>Number(a.rare)-Number(b.rare) ||
      a.kopecks-b.kopecks || a.slot-b.slot);
    const motions = [];
    const nextGesture = () => Math.round(policy.gesture*pace*(0.84+0.32*random()));
    let nextHand = hand ? nextGesture() : Infinity, nextDrive = before.feederInterval || Infinity;
    while (pool.length) {
      const drive = nextDrive <= nextHand;
      const time = drive ? nextDrive : nextHand;
      assert.ok(Number.isFinite(time),'unreachable pile');
      const count = Math.min(pool.length, drive?before.feederCount:before.grip);
      const belt = drive || random() < policy.belt;
      const destination = time+(belt ? T.beltMs : T.directMs);
      for (let i=0; i<count; i++) {
        const pos = drive ? 0 : Math.floor(random()*pool.length);
        motions.push({at:destination+i*T.biteMs,item:pool.splice(pos,1)[0]});
      }
      if (drive) {
        stats.autopicked += count;
        nextDrive+=before.feederInterval;
      } else {
        stats.gestureCount++;
        nextHand+=nextGesture();
      }
    }
    motions.sort((a,b)=>a.at-b.at);
    let previous=-T.biteMs;
    let earnedThisWave=0, found=false;
    for (const motion of motions) {
      const bite = Math.max(motion.at,previous + T.biteMs);
      step(bite-Math.max(0,previous));
      previous = bite;
      const result = engine.settle(motion.item.id);
      assert.ok(result);
      if (result.rare) {
        stats.rare++;
        found=true;
        if (stats.firstRareMs===null) stats.firstRareMs=t;
        if (stats.rare===16) mark('first16');
        if (stats.rare===E.RARE_WAVES.length) mark('allFinds');
      }
      if (result.kopecks && stats.firstMoneyMs===null) stats.firstMoneyMs=t;
      if (before.boostRemainingMs > T.dropMs+bite) stats.boostExtra += result.kopecks/2;
      earnedThisWave+=result.kopecks;
      if (before.earnedKopecks+earnedThisWave >= 100000000) mark('firstMillion');
    }
    step(T.clearMs);
    assert.ok(engine.finishClear());
    const cleared = engine.snapshot();
    assert.equal(cleared.totalWaves,iteration);
    assert.equal(cleared.batchKopecks,earnedThisWave);
    let changed = found || before.stageIndex!==previousStage;
    previousStage = before.stageIndex;
    const purchases=[];
    if (cleared.prestige.available && stats.firstPrestige===null) {
      mark('firstPrestige');
      stats.prestigeWave=iteration;
      stats.firstPrestigeGestures=stats.gestureCount;
    }
    if (allowPrestige && cleared.prestige.available) {
      assert.ok(engine.prestige());
      stats.prestiges++;
      if (stats.prestiges === 2) mark('secondPrestige');
      if (stats.prestiges === E.MAX_PRESTIGE) mark('maxPrestige');
      const next = engine.snapshot();
      assert.equal(next.upgrades.drive,cleared.prestige.nextDrive);
      assert.equal(next.upgrades.auto,cleared.prestige.nextAuto);
      assert.equal(next.grip,cleared.prestige.nextGrip);
      if (cycles) cycles.push([policyName,seed,stats.prestiges,iteration,before.wave,elapsed(),
        elapsed()-cycleStart,stats.gestureCount-cycleGestures,stats.purchases-cyclePurchases,
        amount(cleared.prestige.requires),amount(cleared.runEarnedKopecks),
        next.grip,next.upgrades.drive,next.upgrades.auto,next.prestige.bonusPercent]);
      cycleStart=elapsed();
      cycleGestures=stats.gestureCount;
      cyclePurchases=stats.purchases;
      t+=2500; // confirmation panel pauses the clock
      changed=true;
    } else {
      for (const id of policy.priority) {
        if (engine.buyUpgrade(id)) {
          purchases.push(id);
          stats.purchases++;
          mark('firstBuy');
          if (id==='drive') mark('drive');
          if (id==='auto' && stats.auto===null) {
            mark('auto');
            stats.activeToAuto=Math.round(active/1000);
          }
          if (id==='press') mark('firstPress');
          if (id==='cassette') mark('firstCassette');
          changed=true;
          if (policy.one) break;
        }
      }
      if (purchases.length) t+=Math.round((policy.shop+350*purchases.length)*pace);
      const shop = engine.snapshot();
      if (shop.offers.every(o=>o.level===o.maxLevel)) mark('firstCompleteShop');
      if (policy.adAfter===iteration) {
        t+=30000; // single optional video in the entire test; wall time only
        assert.ok(engine.rewardBoost('ad-'+iteration));
        stats.ads++;
        lastAd=active;
        lastAdWave=iteration;
      }
      if (policy.auto && shop.autoRefillMs) step(shop.autoRefillMs);
      else {
        stats.manualRefills++;
        step(Math.round(550*pace));
        // Upper bound only: assume perfect ad availability at manual refill.
        // No SDK/network, no interstitial watch duration. Mirrors game.js.
        const now=engine.snapshot();
        if (iteration-lastAdWave>=10 && active-lastAd>=180000 && !now.boostRemainingMs &&
            !now.prestige.available && !E.RARE_WAVES.includes(now.lifetimeWave) &&
            !now.autoRefillEnabled && now.wave+1!==now.nextStageWave) {
          stats.candidates++;
          if (stats.firstPrestige===null) stats.beforeFirst++;
          lastAd=active;
          lastAdWave=iteration;
        }
      }
      assert.ok(engine.refill());
    }
    if (changed || (cleared.prestige.available && !cleared.prestige.deferred)) {
      const gap=elapsed()-lastChoice;
      stats.largestGap=Math.max(stats.largestGap,gap);
      if (stats.prestiges <= 1 && cleared.prestige.level===0 && !cleared.prestige.deferred)
        stats.primaryWait=Math.max(stats.primaryWait,gap);
      lastChoice=elapsed();
    }
    assert.ok(E.valid(engine.save(Math.round(t))),'invalid save at pile '+iteration);
    if (trace) trace.push([policyName,allowPrestige?'restart':'continue',seed,iteration,
      before.prestige.level,before.wave,elapsed(),before.stage,before.grip,before.capacity,
      before.items.find(x=>!x.rare).stack,stats.gestureCount,stats.autopicked,stats.rare,
      earnedThisWave,cleared.runEarnedKopecks,purchases.join('+') || '-',
      engine.snapshot().walletKopecks,stats.prestiges]);
  }
  const result = engine.snapshot();
  return {...stats,secondShift:stats.secondPrestige===null ? null : stats.secondPrestige-stats.firstPrestige,
    time:elapsed(),wallet:amount(result.walletKopecks),
    lifetime:amount(result.earnedKopecks),boostExtra:amount(stats.boostExtra)};
}

// Separate integration check: real Machine, including its per-frame cut limiter,
// via the same public key/direct/belt routes as the desktop application.
function frameSample(policyName='normal',seed=2654435761,fps=60) {
  const Machine = require('../web/machine.js');
  const engine = E.create(null,0);
  const policy = policies[policyName];
  const random = rand(seed), pace=0.8+0.4*random();
  let elapsed=0, gestures=0, found=0, firstMoneyMs=null;
  const transport = Machine.create(engine,{discover(){found++;}},T,(name,event)=>{
    if (name==='cut' && event.kopecks && firstMoneyMs===null) firstMoneyMs=Math.round(elapsed);
  });
  const nextGesture=()=> Math.round(policy.gesture*pace*(0.84+0.32*random()));
  const step=1000/fps;
  for (let wave=1;wave<=160;wave++) {
    let due=transport.time+T.dropMs+nextGesture();
    while (transport.state.phase!=='need-refill') {
      elapsed+=step;
      transport.advance(step);
      assert.ok(elapsed<2400000,'machine stalled');
      if (transport.time>=due && transport.ready && transport.items.length>transport.queue) {
        const count=Math.min(transport.state.grip,transport.items.length-transport.queue);
        assert.ok(transport.key(random()<policy.belt?'belt':'direct'));
        gestures++;
        for(let i=0;i<count;i++) random(); // match hand jitter stream to the main model
        due=transport.time+nextGesture();
      }
    }
    if (transport.state.prestige.available)
      return {seconds:Math.round(elapsed/1000),wave,gestures,found,firstMoneyMs};
    let bought=0;
    for (const id of policy.priority) {
      if (engine.buyUpgrade(id)) {
        bought++;
        if (policy.one) break;
      }
    }
    if (bought) elapsed+=Math.round((policy.shop+350*bought)*pace);
    transport.sync();
    const wait=Math.round(550*pace);
    transport.advance(wait);
    elapsed+=wait;
    assert.ok(transport.refill());
  }
  throw new Error('no promotion');
}

function quantile(values,p) {
  const arr=values.filter(x=>x!==null).sort((a,b)=>a-b);
  return arr.length ? arr[Math.floor((arr.length-1)*p)] : null;
}
const earlyMetrics = ['time','firstMoneyMs','firstRareMs','firstBuy','paper','firstPaperGestures',
  'firstCassette','firstPress',...Object.values(noteMetrics),'drive','auto','firstMillion',
  'firstPrestige','prestigeWave','firstPrestigeGestures','secondShift','first16','firstBundle',
  'prestiges','purchases','gestureCount','manualRefills','autopicked','rare','primaryWait',
  'largestGap','lifetime','wallet','ads','boostExtra'];
const lateMetrics = ['time','firstPrestige','secondPrestige','first16','allFinds',
  'maxPrestige','firstCompleteShop','prestiges','purchases','gestureCount','manualRefills',
  'autopicked','rare','largestGap','lifetime','wallet'];
function report(seeds=60,lateSeeds=8) {
  const summary = [['strategy','mode','seeds','p',...earlyMetrics]];
  const late = [['strategy','mode','seeds','p','waves',...lateMetrics]];
  const trace = [['strategy','mode','seed','lifetimeWave','prestige','wave','second','stage','grip',
    'width','stack','gestures','autoItems','rareCount','waveKopecks','runKopecks','buys','walletKopecks','prestiges']];
  const cycles = [['strategy','seed','prestige','lifetimeWave','wave','second','shiftSeconds',
    'gestures','purchases','requiredRub','earnedRub','nextGrip','nextDrive','nextAuto','nextBonusPercent']];
  const ads = [['strategy','mode','seeds','rewardedAtWave','activeToAutoP50',
    'runsWithBreakBeforePrestige','runsWithAnyBreak','breakCandidatesP10','breakCandidatesP50',
    'breakCandidatesP90','deltaFirstPrestigeP10','deltaFirstPrestigeP50','deltaFirstPrestigeP90',
    'runsWithNetSaving']];
  let baseline;
  const frames = [['strategy','seed','fps','firstMoneyMs','gestures','finds','prestigeWave','prestigeSec','idealWave','idealSec']];
  const modes = [...Object.keys(policies).map(name=>[name,true]), ['normal',false], ['auto',false], ['quick',false]];
  const seedAt=i=>Math.imul(i+1,2654435761)>>>0;
  for (const [name,cycle] of modes) {
    const mode=cycle?'restart':'continue';
    const records=[];
    for (let i=0; i<seeds; i++)
      records.push(run(name,seedAt(i),220,cycle,i===0 && name==='normal' ? trace : null));
    for (const p of [0.1,0.5,0.9]) summary.push([name,mode,seeds,p,
      ...earlyMetrics.map(m=>quantile(records.map(r=>r[m]),p))]);
    if (name==='normal' && cycle) baseline=records;
    const paired = policies[name].adAfter ? records.map((r,i)=>baseline[i].firstPrestige-r.firstPrestige) : [];
    ads.push([name,mode,seeds,policies[name].adAfter || null,
      quantile(records.map(r=>r.activeToAuto),0.5),
      records.filter(r=>r.beforeFirst>0).length,records.filter(r=>r.candidates>0).length,
      ...[0.1,0.5,0.9].map(p=>quantile(records.map(r=>r.candidates),p)),
      ...[0.1,0.5,0.9].map(p=>quantile(paired,p)),
      paired.length ? paired.filter(delta=>delta>0).length : null]);
    if (cycle && ['normal','quick','relaxed'].includes(name)) {
      for (const fps of [30,60,90]) {
        const a=frameSample(name,seedAt(0),fps);
        frames.push([name,seedAt(0),fps,a.firstMoneyMs,a.gestures,a.found,a.wave,a.seconds,
          records[0].prestigeWave,records[0].firstPrestige]);
      }
    }
    if (name==='early' || name==='mid' || (!cycle && name==='quick') || !lateSeeds) continue;
    const waves=cycle && name!=='bare' ? 2600 : 1000;
    // Stride over the seed sequence. The consecutive first eight LCG starts
    // only span 0.90–0.96x; a stride of six spans 0.81–1.16x initial pace.
    const end=[];
    for (let i=0; i<lateSeeds; i++)
      end.push(run(name,seedAt(i*6),waves,cycle,null,i===0 && name==='normal' && cycle ? cycles : null));
    for (const p of [0.1,0.5,0.9]) late.push([name,mode,lateSeeds,p,waves,
      ...lateMetrics.map(m=>quantile(end.map(r=>r[m]),p))]);
  }
  return {summary,trace,late,cycles,frames,ads};
}
if (require.main===module) {
  const {summary,trace,late,cycles,frames,ads}=report();
  const preview=rows=>rows.filter((r,i)=>i&&r[3]===0.5).map(row=>Object.fromEntries(rows[0].map((k,i)=>[k,row[i]])));
  console.table(preview(summary),['strategy','mode','firstBuy','paper','drive','auto','firstPrestige','first16','ads']);
  console.table(preview(late),['strategy','mode','allFinds','maxPrestige','firstCompleteShop','prestiges']);
  for (const [name,rows] of [['balance',summary],['balance-trace',trace],['balance-late',late],
    ['balance-cycles',cycles],['balance-frames',frames],['balance-ads',ads]]) {
    const file=path.join(__dirname,'..','docs',name+'.csv');
    const csv=rows.map(row=>row.join(',')).join('\n')+'\n';
    if (process.argv.includes('--write')) fs.writeFileSync(file,csv);
    if (process.argv.includes('--verify'))
      assert.ok(fs.readFileSync(file,'utf8')===csv,'regenerate '+name+'.csv with --write');
  }
}
module.exports={run,frameSample,report};
