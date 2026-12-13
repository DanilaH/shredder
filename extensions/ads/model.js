'use strict';
const path=require('node:path'),A=require('node:assert/strict');
// Reduced first-workshop version of tools/simulate.js: same timing, PRNG and
// purchase order. No save patches; this is the discrete cross-check, not the
// real per-frame transport. The public economy is loaded from this checkout.
const E=require(path.join(require('./project').web,'economy.js'));
const H=require('./turbo');
const standard = {gesture:880, belt:0.40, shop:1200, priority:['grip','cassette','drive','press','auto']};
const policies = Object.freeze({
  normal: standard,
  quick: {gesture:470, belt:0.20, shop:690, priority:['grip','press','cassette','drive','auto']},
  auto: {gesture:920, belt:0.75, shop:1500, priority:['drive','auto','press','cassette','grip'], auto:true},
  manual: {...standard, priority:['grip','press','cassette']},
});

function rand(seed) {
  let x=seed>>>0;
  return () => {
    x = (Math.imul(x,1664525) + 1013904223) >>> 0;
    return x/4294967296;
  };
}


function run(policyName,seed,opts){
  const policy=policies[policyName],random=rand(seed),pace=.80+.40*random();
  const engine=E.create(null,0);
  const stats={gestures:0,rare:0};
  let t=0,active=0;
  const elapsed=()=>Math.round(t/1000);
  const step=ms=>{active+=ms;t+=ms;engine.tick(ms);};
  for(let iteration=1;iteration<=160;iteration++){
    const raw=engine.snapshot();
    const hot=stats.started&&active-stats.startActive<opts.seconds*1000;
    const T=hot?H.faster:E.TIMINGS;
    const before=hot?H.hardware(raw):raw;
    step(T.dropMs);
    if(!stats.hundred&&before.items.some(x=>!x.rare&&x.kind==='paper'&&x.kopecks===10000))stats.hundred=elapsed();
    if(!stats.thousand&&before.items.some(x=>!x.rare&&x.kind==='paper'&&x.kopecks===100000))stats.thousand=elapsed();
    const hand = !(policy.auto && before.feederInterval && before.autoRefillEnabled);
    const pool = before.items.slice().sort((a,b)=>Number(a.rare)-Number(b.rare) ||
      a.kopecks-b.kopecks || a.slot-b.slot);
    const motions = [];
    const nextGesture = () => Math.round(policy.gesture*pace*(0.84+0.32*random()));
    let nextHand = hand ? nextGesture() : Infinity, nextDrive = before.feederInterval || Infinity;
    while (pool.length) {
      const drive = nextDrive <= nextHand;
      const time = drive ? nextDrive : nextHand;
      A.ok(Number.isFinite(time),'unreachable pile');
      const count = Math.min(pool.length, drive?before.feederCount:before.grip);
      const belt = drive || random() < policy.belt;
      const destination = time+(belt ? T.beltMs : T.directMs);
      for (let i=0; i<count; i++) {
        const pos = drive ? 0 : Math.floor(random()*pool.length);
        motions.push({at:destination+i*T.biteMs,item:pool.splice(pos,1)[0]});
      }
      if (drive) {
        nextDrive+=before.feederInterval;
      } else {
        stats.gestures++;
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
      A.ok(result);
      if (result.rare) {
        stats.rare++;
        found=true;
      }
      earnedThisWave+=result.kopecks;
    }
    step(T.clearMs);
    A.ok(engine.finishClear());
    const cleared = engine.snapshot();
    A.equal(cleared.totalWaves,iteration);
    A.equal(cleared.batchKopecks,earnedThisWave);

    if(cleared.prestige.available)return {...stats,firstPrestige:elapsed(),firstPrestigeGestures:stats.gestures};
    const purchases=policy.priority.filter(key=>engine.buyUpgrade(key));
    if(purchases.length)t+=Math.round((policy.shop+350*purchases.length)*pace);
    const shop=engine.snapshot();
    if(opts.mode==='physical'){
      if(!stats.started&&active>=120000&&iteration>=20&&
        !found&&!shop.prestige.available&&shop.wave+1!==shop.nextStageWave){
        stats.started=iteration;stats.startTime=elapsed();stats.startActive=active;
        stats.shop=Number(!!purchases.length);stats.manual=Number(!shop.autoRefillEnabled);
        if(opts.seconds)t+=30000;
      }
      if(stats.started&&!stats.done&&active-stats.startActive>=opts.seconds*1000){stats.done=elapsed();stats.batches=iteration-stats.started;}

    }else{
      if(iteration===opts.wave){
        stats.testSecond=elapsed(); stats.activeAtTest=Math.round(active/1000);
        stats.noAuto=Number(!shop.autoRefillEnabled);
        stats.shopAtTest=Number(!!purchases.length);
        if(opts.away){
          const at=engine.save(t).at;
          const previous=engine.snapshot();
          const n=engine.resume(at+opts.away*60000);
          A.equal(engine.claimOffline(),n);
          stats.reserve=n; stats.batches=n/(previous.batchKopecks||1);
          if(opts.ad&&n) {
            // Same credit arithmetic as one extra reserve of the frozen amount.
            A.equal(engine.resume(at+2*opts.away*60000),n);
            A.equal(engine.claimOffline(),n);
            t+=30000;
          }
          A.equal(engine.snapshot().remaining,previous.remaining);
          A.equal(engine.snapshot().batchKopecks,previous.batchKopecks);
        }else if(opts.ad){
          A.ok(engine.rewardBoost('bench-'+iteration));t+=30000;
        }
      }

    }
    if(policy.auto&&shop.autoRefillMs)step(shop.autoRefillMs);
    else step(Math.round(550*pace));
    A.ok(engine.refill()&&E.valid(engine.save(Math.round(t))));
  }
  throw Error('No first promotion in 160 waves');
}
module.exports={run};
