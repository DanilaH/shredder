'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const E = require('../web/economy.js');
const sim = require('../tools/simulate.js');

const start = () => E.create(null,0);
const copy = value => JSON.parse(JSON.stringify(value));
const shop = engine => {
  for (const id of ['grip','cassette','drive','press','auto']) engine.buyUpgrade(id);
};
function clear(engine) {
  let k=0;
  const before=engine.snapshot();
  for (const item of before.items) {
    const result=engine.settle(item.id);
    assert.ok(result);
    assert.equal(result.rare,item.rare);
    k+=result.kopecks;
  }
  assert.equal(engine.snapshot().batchKopecks,before.batchKopecks+k);
  assert.ok(engine.finishClear());
  return k;
}
function complete(engine,n,upgrade=false) {
  for (let i=0;i<n;i++) {
    clear(engine);
    if (upgrade) shop(engine);
    assert.ok(engine.refill());
  }
}

test('classic browser and Node surfaces agree; 14 kopeck coins worth exactly 89 kopecks',()=>{
  const env={};
  vm.runInNewContext(fs.readFileSync(require.resolve('../web/economy.js'),'utf8'),env);
  assert.ok(env.Economy && Object.isFrozen(env.Economy));
  const e=start(), initial=e.snapshot();
  assert.deepEqual(copy(env.Economy.create(null,0).snapshot()),initial);
  assert.equal(initial.capacity,14);
  assert.equal(initial.grip,1);
  assert.equal(initial.autoRefillMs,null);
  assert.equal(initial.offers.reduce((sum,o)=>sum+o.maxLevel,0),52);
  assert.equal(E.money(583),'5,83 ₽');
  assert.equal(E.money(10),'10 коп.');
  assert.equal(E.money(0),'0 коп.');
  assert.equal(E.money(100),'1 ₽');
  assert.equal(E.money(NaN),'0 коп.');
  assert.equal(E.money(-10),'0 коп.');
  assert.equal(E.money(9000000000000000).replace(/\s/g,''),'90000000000000₽');
  assert.equal(initial.stage,'Копейки');
  assert.equal(initial.items.every(x=>x.kind==='coin' && !x.rare),true);
  assert.deepEqual([...new Set(initial.items.map(x=>x.kopecks))],[1,5,10,50]);
  assert.equal(clear(e),89);
  assert.equal(e.snapshot().cut,14);
  assert.equal(e.snapshot().walletKopecks,89);
});

test('one payment per physical cut, mid-batch grip, empty beat, manual refill and stale dispatches',()=>{
  const e=start();
  assert.equal(e.buyUpgrade('grip'),false);
  assert.equal(e.settle('1:13').kopecks,50);
  assert.equal(e.snapshot().offers[0].priceKopecks,50);
  assert.equal(e.snapshot().offers[0].available,true);
  assert.ok(e.buyUpgrade('grip'));
  assert.equal(e.snapshot().grip,2);
  assert.equal(e.snapshot().walletKopecks,0);
  assert.ok(E.valid(e.save(0)));
  assert.equal(e.settle('1:12').kopecks,10);
  assert.equal(e.refill(),false);
  assert.equal(e.finishClear(),false);
  for (const id of [false,null,{},1,undefined,'1','1:01','1:13','1:14','1:12','0:12','2:1']) {
    assert.equal(e.settle(id),null);
  }
  for (const item of e.snapshot().items) e.settle(item.id);
  const done=e.snapshot();
  assert.equal(done.phase,'clear');
  assert.equal(done.batchKopecks,89);
  assert.equal(done.walletKopecks,39);
  assert.equal(done.totalWaves,1);
  assert.equal(e.refill(),false);
  const after=E.create(copy(e.save(0)),0);
  assert.equal(after.snapshot().phase,'clear');
  assert.ok(after.finishClear());
  assert.equal(after.finishClear(),false);
  assert.equal(after.snapshot().autoRefillMs,null);
  assert.ok(after.refill());
  assert.equal(after.refill(),false);
  assert.equal(after.settle('1:3'),null);
  assert.equal(after.snapshot().batchKopecks,0);
  assert.equal(after.snapshot().walletKopecks,39);
  assert.equal(after.snapshot().lifetimeWave,2);
  assert.ok(after.snapshot().items.every(x=>x.kind==='coin' && x.kopecks>=100));
  const rare=after.snapshot().items.find(x=>x.rare);
  assert.equal(rare.slot,13);
  assert.equal(after.settle(rare.id).kopecks,0);
  assert.equal(after.settle(rare.id),null);
});

test('regular paper opens in denomination steps for both bare and upgraded play',()=>{
  for (const purchases of [false,true]) {
    const e=start(), milestones=new Map();
    for (let wave=1;wave<=120;wave++) {
      for (const item of e.snapshot().items) {
        if (!item.rare && item.kind==='paper' && !milestones.has(item.kopecks))
          milestones.set(item.kopecks,wave);
      }
      complete(e,1,purchases);
      assert.ok(E.valid(e.save(0)));
    }
    assert.deepEqual([...milestones],[[500,7],[1000,7],[5000,17],[10000,40],
      [50000,68],[100000,98],[500000,115]]);
  }
});

test('issued pile never resizes or rerolls when purchasing the cassette or reloading',()=>{
  const e=start();
  complete(e,1);
  for (const piece of e.snapshot().items.filter(x=>!x.rare).sort((a,b)=>b.kopecks-a.kopecks).slice(0,7)) e.settle(piece.id);
  const before=e.snapshot();
  assert.equal(before.walletKopecks,6089);
  assert.ok(e.buyUpgrade('cassette'));
  assert.equal(e.buyUpgrade('cassette'),false);
  assert.equal(e.snapshot().capacity,14);
  assert.deepEqual(e.snapshot().items,before.items);
  const after=E.create(copy(e.save(10)),10);
  assert.equal(after.snapshot().capacity,14);
  assert.deepEqual(after.snapshot().items,before.items);
  clear(after);
  assert.ok(after.refill());
  assert.equal(after.snapshot().capacity,18);
  assert.equal(after.snapshot().stage,'Рубли');
  assert.equal(after.snapshot().nextStageWave,7);
});

test('restore rejects impossible balances, stale slots, corrupted dates, arrays and reward records',()=>{
  const e=start(), s=e.save(0);
  const invalid=[
    null,[],undefined,true,'v1',{}, {version:1}, {...s,version:E.VERSION+1},
    {...s,wave:0}, {...s,wave:Number.POSITIVE_INFINITY}, {...s,at:NaN},
    {...s,baseWaves:1},{...s,cut:1},{...s,earnedKopecks:10},
    {...s,offlineKopecks:10},{...s,issued:1},
    {...s,remaining:[12,12]},{...s,remaining:[-1]},{...s,remaining:[14]},
    {...s,remaining:Array(14)},{...s,remaining:[]},{...s,phase:'clear'},
    {...s,upgrades:{...s.upgrades,drive:-1}}, {...s,upgrades:{...s.upgrades,press:200}},
    {...s,autoRefillEnabled:true},{...s,deferred:true}, {...s,boostRemainingMs:1},
    {...s,rewards:['tag','tag']},{...s,rewards:['']},{...s,rewards:Array(1)},
    {...s,rewards:['a'],boostRemainingMs:E.BOOST_MS+1},
    {...s,batchKopecks:1},{...s,earnedKopecks:100,runEarnedKopecks:100,walletKopecks:100}
  ];
  for (const form of invalid) {
    assert.equal(E.valid(form),false);
    assert.deepEqual(E.create(form,0).save(0),s);
  }
  for (const id of ['__proto__','hasOwnProperty','constructor','toString',undefined,null,false,1,{}])
    assert.equal(e.buyUpgrade(id),false);
  const clone=start().snapshot();
  clone.items[0].kopecks=999;
  clone.upgrades.grip=90;
  s.upgrades.grip=80;
  s.remaining.pop();
  s.rewards.push('x');
  assert.deepEqual(e.snapshot(),start().snapshot());
  const external=e.save(0);
  const loaded=E.create(external,0);
  external.upgrades.auto=1;
  external.remaining.pop();
  assert.deepEqual(loaded.snapshot(),start().snapshot());
});

test('booster needs a fresh receipt and doubles only active cuts; reload, fractions and paused time',()=>{
  const e=start();
  for (const id of [undefined,null,9,'','  ',' x','x ','x'.repeat(161)]) assert.equal(e.rewardBoost(id),false);
  assert.ok(e.rewardBoost('receipt-1'));
  assert.equal(e.rewardBoost('receipt-1'),false);
  assert.equal(e.rewardBoost('receipt-2'),false);
  assert.equal(e.snapshot().lastRewardId,'receipt-1');
  assert.equal(e.settle('1:12').kopecks,20);
  assert.equal(e.settle('1:13').kopecks,100);
  for(const bad of [NaN,-1,Infinity,0]) assert.equal(e.tick(bad),false);
  for (let i=0;i<3600;i++) e.tick(1000/60);
  assert.equal(e.snapshot().boostRemainingMs,60000);
  const after=E.create(copy(e.save(100)),E.OFFLINE_MS+100);
  assert.ok(after.hasReward('receipt-1'));
  assert.equal(after.snapshot().boostRemainingMs,60000);
  assert.equal(after.snapshot().offlineKopecks,0);
  after.tick(59999);
  assert.equal(after.settle('1:11').kopecks,20);
  after.tick(1);
  assert.equal(after.settle('1:10').kopecks,5);
  assert.equal(after.rewardBoost('receipt-1'),false);
  assert.ok(after.rewardBoost('receipt-2'));
  after.tick(Number.MAX_SAFE_INTEGER);
  assert.equal(after.snapshot().boostRemainingMs,0);
  for (let i=3;i<=50;i++) {
    assert.ok(after.rewardBoost('receipt-'+i));
    after.tick(E.BOOST_MS);
  }
  assert.ok(after.hasReward('receipt-19'));
  assert.equal(after.rewardBoost('receipt-19'),false);
  assert.equal(after.save(0).rewards.length,32);
  assert.ok(E.valid(after.save(0)));
});

test('offline reserve requires drive, clocks are monotone, 4h caps and no free exhibits or ad multiplier',()=>{
  const e=start();
  complete(e,4);
  assert.equal(e.resume(E.OFFLINE_MS),0);
  assert.ok(e.buyUpgrade('drive'));
  const at=2*E.OFFLINE_MS;
  e.save(at);
  const full=clear(E.create(copy(e.save(at)),at))*4;
  assert.ok(e.rewardBoost('ad'));
  const before=e.snapshot();
  const restored=E.create(copy(e.save(at)),at+100*E.OFFLINE_MS);
  assert.equal(restored.snapshot().offlineKopecks,full);
  assert.equal(restored.snapshot().boostRemainingMs,E.BOOST_MS);
  assert.equal(restored.snapshot().batchKopecks,0);
  assert.equal(restored.snapshot().wave,before.wave);
  assert.equal(restored.snapshot().cut,before.cut);
  assert.deepEqual(restored.snapshot().items,before.items);
  assert.equal(restored.resume(at+102*E.OFFLINE_MS),0); // reserve already full
  assert.equal(restored.claimOffline(),full);
  assert.equal(restored.claimOffline(),0);
  assert.equal(restored.snapshot().batchKopecks,0);
  assert.equal(restored.snapshot().walletKopecks,before.walletKopecks+full);
  assert.equal(restored.resume(at),0);
  assert.equal(restored.resume(at+102*E.OFFLINE_MS),0);
  const top=at+102*E.OFFLINE_MS;
  assert.equal(restored.save(0).at,top);
  assert.ok(E.valid(restored.save(0)));
  assert.equal(e.resume(at+59999),0);
  assert.equal(e.resume(at+59999+E.OFFLINE_MS/2),Math.floor(full/2));
  const partial=e.save(0);
  assert.equal(E.valid({...partial,offlineKopecks:Number.MAX_SAFE_INTEGER-1e14}),false);
  const current=E.create(copy(partial),partial.at);
  assert.equal(current.snapshot().offlineKopecks,Math.floor(full/2));
  current.resume(partial.at+E.OFFLINE_MS);
  assert.equal(current.claimOffline(),full);
});

test('auto is optional, needs drive, and pauses once at the prestige decision',()=>{
  const e=start();
  assert.equal(e.setAutoRefill(true),false);
  assert.equal(e.prestige(),false);
  complete(e,33);
  assert.equal(e.buyUpgrade('auto'),false);
  assert.equal(e.snapshot().offers.find(o=>o.id==='auto').requiresDrive,true);
  assert.ok(e.buyUpgrade('drive'));
  assert.ok(e.buyUpgrade('auto'));
  assert.equal(e.snapshot().autoRefillMs,3500);
  assert.equal(e.setAutoRefill('false'),false);
  assert.ok(e.setAutoRefill(false));
  assert.equal(e.snapshot().autoRefillMs,null);
  assert.ok(e.setAutoRefill(true));
  for (let i=0;i<150;i++) {
    clear(e);
    if(e.snapshot().prestige.available) break;
    shop(e);
    assert.ok(e.refill());
  }
  const ready=e.snapshot();
  assert.equal(ready.prestige.available,true);
  assert.equal(ready.autoRefillMs,null);
  assert.equal(ready.prestige.deferred,false);
  assert.ok(e.refill());
  assert.equal(e.snapshot().prestige.ready,true);
  assert.equal(e.snapshot().prestige.available,false);
  assert.equal(e.prestige(),false);
  assert.ok(e.snapshot().autoRefillMs);
  clear(e);
  assert.equal(e.snapshot().prestige.deferred,true);
  assert.ok(e.snapshot().autoRefillMs);
  assert.ok(E.valid(e.save(0)));
  assert.ok(e.rewardBoost('persist'));
  assert.ok(e.resume(E.OFFLINE_MS));
  const s=e.snapshot();
  assert.ok(e.prestige());
  const promoted=e.snapshot();
  assert.equal(promoted.earnedKopecks,s.earnedKopecks+s.offlineKopecks);
  assert.equal(promoted.walletKopecks,0);
  assert.equal(promoted.batchKopecks,0);
  assert.equal(promoted.offlineKopecks,0);
  assert.equal(promoted.runEarnedKopecks,0);
  assert.equal(promoted.cut,s.cut);
  assert.equal(promoted.totalWaves,s.totalWaves);
  assert.equal(promoted.lifetimeWave,s.lifetimeWave+1);
  assert.equal(promoted.prestige.level,1);
  assert.equal(promoted.prestige.bonusPercent,50);
  assert.equal(promoted.grip,2);
  assert.equal(promoted.boostRemainingMs,E.BOOST_MS);
  assert.ok(e.hasReward('persist'));
  assert.equal(e.prestige(),false);
  assert.equal(e.settle('1:12'),null);
  assert.equal(e.settle(promoted.lifetimeWave+':12').kopecks,30);
  assert.ok(E.valid(e.save(0)));
});

test('all 32 exhibit events, 52 upgrades and 24 shifts are available without ads; starter perks survive',()=>{
  let e=start(), seen=[], denomination=new Set(), purchases=new Set(), totals=0;
  let count=0, maxStack=0, shift=0;
  for (let i=1;i<=2700;i++) {
    const before=e.snapshot();
    assert.equal(before.lifetimeWave,i);
    assert.ok(before.capacity>=14 && before.capacity<=26);
    while (shift<before.prestige.level) shift++;
    const rare=before.items.filter(x=>x.rare);
    assert.equal(rare.length,E.RARE_WAVES.includes(i)?1:0);
    for (const item of before.items) {
      assert.ok(Number.isSafeInteger(item.kopecks) && item.kopecks>0);
      assert.ok(item.stack>=1 && item.stack<=900);
      assert.equal(item.id,i+':'+item.slot);
      maxStack=Math.max(maxStack,item.stack);
      const result=e.settle(item.id);
      assert.ok(result);
      assert.ok(Number.isSafeInteger(result.kopecks));
      if (item.rare) {
        seen.push(i);
        assert.equal(item.slot,E.RARE_SLOT);
        assert.equal(item.stack,1);
        assert.equal(result.kopecks,0);
        assert.equal(e.settle(item.id),null);
      } else {
        assert.ok(result.kopecks>0);
        count++;
        totals+=result.kopecks;
        if(item.kind==='paper') denomination.add(item.kopecks/100);
      }
    }
    assert.ok(e.finishClear());
    const after=e.snapshot(), p=after.prestige;
    assert.equal(after.earnedKopecks,totals);
    assert.equal(after.cut,count);
    assert.ok(E.valid(e.save(i)));
    if (p.available) {
      assert.ok(after.runEarnedKopecks>=p.requires && after.wave>=p.minWaves);
      if (p.level===7) assert.ok(e.setAutoRefill(false));
      assert.ok(e.prestige());
      const next=e.snapshot();
      assert.equal(next.grip,p.nextGrip);
      assert.equal(next.upgrades.drive,p.nextDrive);
      assert.equal(next.upgrades.auto,p.nextAuto);
      assert.equal(next.upgrades.drive,[3,6,12,18].filter(n=>n<=p.level+1).length);
      assert.equal(next.upgrades.auto,p.level+1>=8?1:0);
      if(p.level===7) assert.equal(next.autoRefillEnabled,false);
      assert.equal(next.walletKopecks,0);
      assert.equal(next.totalWaves,i);
      assert.ok(E.valid(e.save(i)));
    } else {
      for (const o of after.offers) {
        if (e.buyUpgrade(o.id)) purchases.add(o.id+':'+(o.level+1));
      }
      assert.ok(e.refill());
    }
    if (i%23===0 || p.available) {
      const saved=e.save(i);
      assert.ok(E.valid(saved));
      const loaded=E.create(copy(saved),i);
      assert.deepEqual(loaded.snapshot(),e.snapshot());
      e=loaded;
    }
  }
  assert.deepEqual(seen,E.RARE_WAVES);
  assert.equal(seen.length,32);
  assert.equal(seen.at(-1),951);
  assert.equal(maxStack,900);
  assert.equal(purchases.size,52);
  assert.equal(shift,E.MAX_PRESTIGE);
  assert.equal(e.snapshot().prestige.maxed,true);
  assert.equal(e.snapshot().prestige.available,false);
  assert.equal(e.prestige(),false);
  for(const offer of e.snapshot().offers) {
    assert.equal(offer.level,offer.maxLevel);
    assert.equal(offer.priceKopecks,null);
    assert.equal(offer.available,false);
    assert.equal(e.buyUpgrade(offer.id),false);
  }
  assert.deepEqual([...denomination].sort((a,b)=>a-b),[5,10,50,100,500,1000,5000]);
});

test('manual route, press, automation and an opt-in ad are meaningful alternatives',()=>{
  const a=sim.run('normal',123);
  const auto=sim.run('auto',123);
  const hand=sim.run('manual',123);
  const press=sim.run('press',123);
  const ad=sim.run('rewarded',123);
  const bare=sim.run('bare',123);
  assert.deepEqual(a,sim.run('normal',123));
  assert.ok(a.firstBuy>=8 && a.firstBuy<=20);
  assert.ok(a.paper>=45 && a.paper<=75 && a.drive<=70 && a.auto<=240);
  assert.ok(a.five===a.ten && a.paper===a.five && a.fifty>=120 && a.fifty<=180 && a.hundred>=240 && a.hundred<=360);
  assert.ok(a.hundred<a.fivehundred && a.fivehundred<a.thousand && a.thousand<a.fifthousand);
  assert.ok(a.thousand>a.auto);
  assert.ok(a.thousand>=600 && a.firstPrestige>=600 && a.firstPrestige<=780);
  assert.ok(a.primaryWait<51);
  assert.ok(a.prestiges>=3 && a.rare===18);
  assert.ok(press.prestigeWave<a.prestigeWave && press.drive>a.drive);
  assert.ok(auto.firstPrestigeGestures<hand.firstPrestigeGestures);
  assert.ok(auto.firstPrestige>hand.firstPrestige);
  assert.ok(!!bare.firstPrestige && bare.purchases===0 && bare.ads===0);
  assert.ok(ad.ads===1 && ad.boostExtra>0 && ad.firstPrestige<a.firstPrestige);
  assert.ok(sim.run('mid',123).firstPrestige>a.firstPrestige);
  const quick=sim.run('quick',123);
  assert.ok(quick.paper>=30 && quick.fifty>=75 && quick.hundred>=175 && quick.thousand>=400);
  assert.equal(ad.rare,a.rare);
});

test('actual Machine input at 30/60/90 FPS gives the same promotion as the event model',()=>{
  const seed=2654435761;
  const ideal=sim.run('normal',seed);
  for(const fps of [30,60,90]) {
    const actual=sim.frameSample('normal',seed,fps);
    assert.equal(actual.wave,ideal.prestigeWave);
    assert.ok(Math.abs(actual.seconds-ideal.firstPrestige) < ideal.firstPrestige*0.08);
  }
});

test('mixed lifecycle, upgrades, clock rollback and reload never produce an invalid save',()=>{
  const stress=process.env.ECONOMY_STRESS==='1';
  let reloads=0, shifts=0, reserves=0, rewards=0, checks=0;
  for (let seed=1;seed<=(stress?12:3);seed++) {
    let r=Math.imul(seed,2654435761)>>>0;
    function rnd(){r=(Math.imul(1664525,r)+1013904223)>>>0;return r/4294967296;}
    let e=start(), now=0;
    for (let i=0;i<(stress?10000:3500);i++) {
      const s=e.snapshot();
      const activity=rnd();
      if (activity<.01) {
        if (e.rewardBoost('test-'+seed+'-'+i)) rewards++;
      } else if(activity<.05) {
        const t=now+(rnd()<.25?-1:1)*Math.floor(1.1*E.OFFLINE_MS*rnd());
        if (e.resume(t)) reserves++;
        now=t;
      } else if(activity<.08) {
        e.claimOffline();
      } else if(activity<.16) {
        if (s.autoRefillMs && rnd()<.1) e.setAutoRefill(false);
        else e.buyUpgrade(s.offers[Math.floor(rnd()*5)].id);
      } else if(activity<.24) {
        const save=copy(e.save(now));
        e=E.create(save,now);
        reloads++;
      } else if (s.phase==='playing') {
        e.settle(s.items[Math.floor(rnd()*s.items.length)].id);
      } else if (s.phase==='clear') {
        e.finishClear();
      } else if (s.prestige.available && rnd()<.4) {
        assert.ok(e.prestige());
        shifts++;
      } else {
        assert.ok(e.refill());
      }
      const dt=Math.floor(rnd()*850);
      e.tick(dt);
      now+=dt;
      assert.ok(E.valid(e.save(now)),'seed '+seed+', action '+i);
      checks++;
    }
  }
  assert.ok(reloads && shifts && reserves && rewards);
  if (stress) console.log({checks,reloads,shifts,reserves,rewards});
});

// Opt-in. Uses real buttons, the shipping scripts and offline browser storage.
// Keep the regular model tests independent of Playwright and an installed browser.
if (process.env.ECONOMY_BROWSER==='1') {
  test('last workshop transition round-trips progress through the actual mobile UI',async()=>{
    const {chromium}=require('playwright');
    const {pathToFileURL}=require('node:url');
    const C=require('../web/collection.js'), V=require('../web/vault.js');
    const engine=start(), album=C.create();
    for(let n=1;n<=2600;n++){
      for(const item of engine.snapshot().items) {
        const paid=engine.settle(item.id);
        if(paid.rare){
          const entry=album.discover(paid);
          assert.ok(entry);
          if(n%2) album.claim(entry.id); // exercise both album and tray
        }
      }
      assert.ok(engine.finishClear());
      const p=engine.snapshot().prestige;
      if(p.available){
        if(p.level===E.MAX_PRESTIGE-1) break;
        assert.ok(engine.prestige());
      } else {
        shop(engine);
        assert.ok(engine.refill());
      }
    }
    const before=engine.snapshot();
    assert.equal(before.prestige.level,E.MAX_PRESTIGE-1);
    assert.equal(before.prestige.available,true);
    const state={engine:engine.save(),album:album.save(),settings:{...V.defaults,sound:false}};
    assert.ok(E.valid(state.engine) && C.consistent(state.engine,state.album));
    const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN || undefined});
    try{
      const ctx=await browser.newContext({viewport:{width:360,height:640},locale:'ru-RU',
        isMobile:true,hasTouch:true,offline:true});
      const page=await ctx.newPage(), errors=[];
      page.setDefaultTimeout(8000);
      page.on('pageerror',err=>errors.push(err.message));
      await page.addInitScript(({data,id})=>{
        if (!sessionStorage.getItem('prepared')) {
          localStorage.setItem(id,data);
          sessionStorage.setItem('prepared','yes');
        }
      },{data:V.encode(state,1),id:V.PREFIX+'1'});
      await page.goto(pathToFileURL(require.resolve('../web/index.html')).href);
      const read=()=>page.evaluate(()=>Vault.open(localStorage,{
        economy:Economy.valid,collection:Collection.valid,consistent:Collection.consistent
      }).data);
      const oversized=()=>page.evaluate(()=>Array.from(document.querySelectorAll(
        '#wallet,#sheetBody .row button,#sheetBody .rowMain,#sheetBody .amount'
      )).filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>el.innerText));
      assert.equal((await read()).engine.prestigeLevel,E.MAX_PRESTIGE-1);
      await page.locator('#shopBtn').tap();
      assert.deepEqual(await oversized(),[]);
      await page.locator('#openPrestige').tap();
      await page.locator('#confirmPrestige').tap();
      const saved=await read();
      assert.equal(saved.engine.prestigeLevel,E.MAX_PRESTIGE);
      assert.equal(saved.engine.baseWaves,before.totalWaves);
      assert.equal(saved.engine.wave,1);
      assert.equal(saved.engine.batchKopecks,0);
      assert.deepEqual(saved.album,state.album);
      assert.equal(saved.engine.upgrades.auto,before.prestige.nextAuto);
      assert.equal(saved.engine.upgrades.drive,before.prestige.nextDrive);
      await page.reload();
      await page.waitForFunction(()=>document.getElementById('board').tabIndex===0&&
        !document.getElementById('game').hasAttribute('aria-busy'));
      await page.locator('#shopBtn').tap();
      assert.equal((await read()).engine.prestigeLevel,E.MAX_PRESTIGE);
      assert.equal(await page.locator('#openPrestige').count(),0);
      assert.match(await page.locator('#sheetBody').innerText(),/Последний цех/);
      assert.deepEqual(await oversized(),[]);
      assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
  });
}
