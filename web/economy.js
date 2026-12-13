/* Integer, deterministic model. Storage, animation and the album are separate concerns. */
(function install(root, build) {
  'use strict';
  const api = build();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Economy = api;
})(typeof globalThis === 'object' ? globalThis : window, function build() {
  'use strict';

  const VERSION = 2;
  const TIMINGS = Object.freeze({beltMs:1150, directMs:240, biteMs:90, dropMs:420, clearMs:280});
  const BOOST_MS = 120000;
  const OFFLINE_MS = 4 * 3600000;
  const MAX_VALUE = 9000000000000000; // integer kopecks; saturate before losing precision
  const MAX_WAVE = 1000000000;
  const MAX_PRESTIGE = 24;
  // Part of the v1 save contract: Collection checks baseWaves + wave and remaining.
  // Do not move the museum slot or renumber an issued wave without a migration.
  const RARE_SLOT = 13;
  const RARE_WAVES = Object.freeze([
    2,4,8,13,19,26,34,43,53,64,76,89,103,118,134,151,
    171,195,223,255,291,331,375,423,475,531,591,655,723,795,871,951
  ]);
  // Museum pieces are never paid. The album owns their identity and narration.
  const rareFace = [
    1000,1000,50,1000,2500,1000,50,500,300,2000,100,2500,300,100000,10000,1000,
    100,20000,200,1000,100,200000,1000,1000,100,300,1000,10000,100,1000,500000,1000
  ];
  const rarePaper = new Set([2,7,9,12,13,14,17,21,27,30]);
  // A partially played v1 shift keeps its original pile, shop ledger and museum schedule.
  // A pristine install or the next shift starts on v2; lifetime exhibit IDs do not change.
  const legacyRare = Object.freeze([1,...RARE_WAVES.slice(1)]);
  const finds = s => s.version === 1 ? legacyRare : RARE_WAVES;
  const legacyStages = [
    {wave:1,  name:'Мелочь',         kind:'coin',  values:[1,1,1,5,5,10,10,50,50,50,100,100,200,1]},
    {wave:2,  name:'Рубли',          kind:'coin',  values:[100,100,200,200,500,500,500,500,1000,1000,1000,1000,1000,1000]},
    {wave:3,  name:'Первая бумага',  kind:'paper', values:[500,500,500,1000,1000,1000,1000,5000,5000,5000,10000,10000,10000,10000]},
    {wave:6,  name:'Сотенные',       kind:'paper', values:[500,1000,1000,5000,5000,5000,10000,10000,10000,10000,10000,10000,10000,10000]},
    {wave:9,  name:'Пятисотки',      kind:'paper', values:[1000,1000,5000,5000,5000,10000,10000,10000,10000,10000,50000,50000,50000,50000]},
    {wave:14, name:'Тысячные',       kind:'paper', values:[5000,5000,10000,10000,10000,10000,50000,50000,50000,50000,50000,100000,100000,100000]},
    {wave:19, name:'Пятитысячные',   kind:'paper', values:[10000,10000,10000,50000,50000,50000,50000,100000,100000,100000,100000,100000,500000,500000]},
    {wave:28, name:'Пачки',          kind:'paper', values:[10000,10000,50000,50000,50000,50000,100000,100000,100000,100000,100000,500000,500000,500000]},
    {wave:50, name:'Хранилище',      kind:'paper', values:[50000,50000,50000,50000,100000,100000,100000,100000,100000,500000,500000,500000,500000,500000]}
  ];
  const stages = [
    {wave:1,  name:'Копейки',        kind:'coin',  values:[1,1,1,1,1,1,1,1,1,5,5,10,10,50]},
    legacyStages[1],
    {wave:3,  name:'Первая бумага',  kind:'paper', values:[500,500,500,500,500,500,500,1000,1000,1000,1000,1000,1000,1000]},
    {wave:7,  name:'Полтинники',     kind:'paper', values:[500,500,1000,1000,1000,1000,5000,5000,5000,5000,5000,5000,5000,5000]},
    {...legacyStages[3],wave:17},
    {...legacyStages[4],wave:23},
    {...legacyStages[5],wave:29},
    {...legacyStages[6],wave:36},
    {...legacyStages[7],wave:40},
    legacyStages[8]
  ];
  // The first workshop teaches the currency ladder gradually. A promoted
  // workshop still starts on kopecks, but recovers familiar bills faster.
  // Unlocks count completed physical piles only; no timer, video or purchase.
  const openingWaves = [1,2,7,17,40,68,98,115,126,139];
  const opening = stages.map((tier,i)=>({...tier,wave:openingWaves[i]}));
  const tiers = s => s.version === 1 ? legacyStages : s.prestigeLevel ? stages : opening;
  const widths = [14,18,22,26,26,26,26,26,26,26,26,26,26,26];
  const bundles = [1,1,1,1,2,3,5,8,13,17,23,30,38,45];
  const feedTimes = [null,2400,1700,1700,1200,1200,900,800,740,720,690,650];
  const feedCounts = [0,1,1,2,2,3,3,4,5,6,7,8];
  const pressPercent = [0,25,50,100,150,200,300,400,600,900,1100,1400,1800,2300,2900];
  const refillTimes = [null,3500,2000,1000,850,700];
  const shop = {
    grip: {name:'Захват',
      at:[0,3,6,11,18,28,48,88,145],
      rub:[3,600,4500,46000,260000,2100000,18500000,520000000,12500000000]},
    cassette: {name:'Кассета',
      at:[1,4,7,15,23,31,45,69,90,110,138,166,195],
      rub:[60,1000,7800,68000,420000,2200000,19000000,145000000,900000000,
        2400000000,7500000000,29000000000,85000000000]},
    drive: {name:'Привод',
      at:[4,8,12,19,26,39,55,78,109,129,157],
      rub:[850,6500,36000,260000,1700000,8200000,48000000,380000000,
        1800000000,5500000000,21000000000]},
    press: {name:'Пресс',
      at:[1,4,7,10,17,24,36,51,72,98,121,151,178,210],
      rub:[24,1200,5600,27000,195000,1200000,6000000,41000000,245000000,
        1300000000,4200000000,15000000000,48000000000,115000000000]},
    auto: {name:'Выдача',
      at:[16,25,40,68,115],
      rub:[48000,550000,6000000,110000000,3200000000]}
  };
  // Smaller bills must not postpone useful upgrades. Prices below are in integer
  // kopecks. Later levels share the existing high-volume economy.
  const earlyPrices = {
    grip:     [50,11000,41000,350000,4000000,39000000],
    cassette: [6000,26000,78000,800000,6500000,69000000],
    drive:    [16000,75000,320000,2700000,23000000,280000000],
    press:    [2400,34000,66000,190000,1600000,30000000,300000000],
    auto:     [680000,11500000,210000000]
  };
  function priceAt(s,id,i) {
    if (s.version !== 1 && i < earlyPrices[id].length) return earlyPrices[id][i];
    return shop[id].rub[i] * 100;
  }
  const ids = Object.keys(shop);
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  const integer = (n, min=0, max=MAX_VALUE) => Number.isSafeInteger(n) && n >= min && n <= max;
  const timestamp = n => integer(n, 0, 8640000000000000);
  const credits = new Intl.NumberFormat('ru-RU', {maximumFractionDigits:0});
  function money(k) {
    if (!integer(k)) return '0 коп.';
    if (k < 100) return k+' коп.';
    const cents = k % 100;
    return credits.format((k-cents)/100) + (cents ? ',' + String(cents).padStart(2,'0') : '') + ' ₽';
  }
  const receipt = id => typeof id === 'string' && id.length > 0 && id.length <= 160 && id.trim() === id;
  function starter(p,id) {
    if (id === 'drive') return p >= 18 ? 4 : p >= 12 ? 3 : p >= 6 ? 2 : p >= 3 ? 1 : 0;
    if (id === 'auto') return p >= 8 ? 1 : 0;
    return 0;
  }
  const minForLevel = level => 32 + 4 * level;
  // Sum of minimum completed waves over earlier shifts.
  const minimumBase = level => level * (minForLevel(0) + 2 * (level - 1));
  const levelBonus = level => level * 50;
  const grip = (level,p) => level + 1 + Math.min(3,Math.ceil(p/2));
  const stackBase = w => w >= 140 ? 20 : w >= 105 ? 12 : w >= 78 ? 8 : w >= 50 ? 4 : w >= 28 ? 2 : 1;
  const cleared = s => s.wave - (s.remaining.length ? 1 : 0);
  const clock = n => timestamp(n) ? n : 0;
  const badge = s => s.baseWaves + s.wave;
  function stageAt(w,stages) {
    let index = 0;
    while (index+1 < stages.length && w >= stages[index+1].wave) ++index;
    return index;
  }
  // No randomness: reloading cannot reroll a valuable pile or miss an exhibit.
  function makePile(s) {
    const stages = tiers(s), n = badge(s), tier = stages[stageAt(s.wave,stages)];
    const rare = finds(s).indexOf(n), width = widths[s.issued];
    const stack = stackBase(s.wave) * bundles[s.issued];
    const result = [];
    for (let slot = 0; slot < width; slot++) {
      const museum = rare >= 0 && slot === RARE_SLOT;
      // Rotate the extra items over the whole distribution, not just its cheapest tail.
      const offset = slot < 14 ? slot : ((slot - 14) * 5 + n + 3) % 14;
      result.push({
        id:n+':'+slot, slot, kind:museum ? (rarePaper.has(rare) ? 'paper' : 'coin') : tier.kind,
        kopecks:museum ? rareFace[rare] : tier.values[offset], stack:museum ? 1 : stack, rare:museum
      });
    }
    return result;
  }
  function issue(s) {
    s.issued = s.upgrades.cassette;
    s.batchKopecks = 0;
    s.phase = 'playing';
    s.remaining = makePile(s).map(x=>x.slot);
  }
  function fresh(now) {
    const s = {
      version:VERSION, wave:1, baseWaves:0, issued:0, phase:'playing', remaining:[],
      upgrades:{grip:0,cassette:0,drive:0,press:0,auto:0},
      walletKopecks:0, earnedKopecks:0, runEarnedKopecks:0, cut:0, prestigeLevel:0,
      autoRefillEnabled:false, deferred:false, boostRemainingMs:0, rewards:[], at:clock(now), offlineKopecks:0
    };
    issue(s);
    return s;
  }
  function spent(s) {
    const {upgrades,prestigeLevel:level} = s;
    let result = 0;
    for (const id of ids) {
      for (let i = starter(level,id); i < upgrades[id]; i++) result += priceAt(s,id,i);
    }
    return result;
  }
  function valid(s) {
    if (!s || typeof s !== 'object' || (s.version !== VERSION && s.version !== 1) ||
        !integer(s.wave,1,MAX_WAVE) || !integer(s.baseWaves,0,MAX_WAVE-s.wave) ||
        !integer(s.prestigeLevel,0,MAX_PRESTIGE) || !timestamp(s.at) ||
        !integer(s.earnedKopecks) || !integer(s.runEarnedKopecks,0,s.earnedKopecks) ||
        !integer(s.batchKopecks,0,s.runEarnedKopecks) ||
        !integer(s.walletKopecks,0,s.runEarnedKopecks) || !integer(s.offlineKopecks) ||
        !integer(s.cut,0,26*badge(s)) || !integer(s.boostRemainingMs,0,BOOST_MS) ||
        typeof s.autoRefillEnabled !== 'boolean' || typeof s.deferred !== 'boolean' ||
        !Array.isArray(s.rewards) || s.rewards.length>32 || !s.rewards.every(receipt) ||
        new Set(s.rewards).size !== s.rewards.length || (!s.rewards.length && s.boostRemainingMs) ||
        !Array.isArray(s.remaining) || s.remaining.length>26 ||
        !s.upgrades || typeof s.upgrades!=='object' || Array.isArray(s.upgrades) ||
        !ids.every(id=>own(s.upgrades,id) && integer(s.upgrades[id],starter(s.prestigeLevel,id),shop[id].rub.length)) ||
        !integer(s.issued,0,s.upgrades.cassette)) return false;
    if (s.remaining.includes(undefined) || s.rewards.includes(undefined) ||
        !s.remaining.every(slot=>integer(slot,0,widths[s.issued]-1)) ||
        new Set(s.remaining).size !== s.remaining.length ||
        (s.remaining.length ? s.phase !== 'playing' : !['clear','need-refill'].includes(s.phase))) return false;
    if (s.upgrades.auto && !s.upgrades.drive || s.autoRefillEnabled && !s.upgrades.auto ||
        s.offlineKopecks && !s.upgrades.drive ||
        s.runEarnedKopecks - s.walletKopecks !== spent(s) ||
        !s.prestigeLevel && (s.baseWaves !== 0 || s.earnedKopecks !== s.runEarnedKopecks) ||
        s.baseWaves < minimumBase(s.prestigeLevel) ||
        s.issued > 0 && shop.cassette.at[s.issued-1] > s.wave - 1) return false;
    for (const id of ids) {
      if (s.upgrades[id] > starter(s.prestigeLevel,id) && shop[id].at[s.upgrades[id]-1] > cleared(s)) return false;
    }
    const prior = badge(s)-1, rare = finds(s).includes(badge(s)) && !s.remaining.includes(RARE_SLOT);
    const ordinary = widths[s.issued]-s.remaining.length-(rare?1:0);
    const priorRare = finds(s).filter(x=>x<=prior).length;
    if (s.cut < prior*14-priorRare+ordinary || s.cut > prior*26-priorRare+ordinary) return false;
    // A missed clock jump must not be usable as an unbounded stored payout.
    // The earlier issued pile may have been richer than this one (a museum piece
    // replaces slot 13), hence the generous per-tier upper bound, not the current sum.
    if (s.offlineKopecks) {
      const stages = tiers(s), highest = Math.max(...stages[stageAt(s.wave,stages)].values);
      const ceiling = itemValue(s,{kopecks:highest,stack:stackBase(s.wave)*bundles[s.issued]},false)
        * widths[s.issued] * (3 + s.upgrades.drive);
      if (s.offlineKopecks > ceiling) return false;
    }
    if (s.deferred && !promotion(s).ready) return false;
    if (!ordinary && s.batchKopecks !== 0) return false;
    if (s.batchKopecks > 0) {
      const upper = makePile(s).reduce((sum,x) => sum+(s.remaining.includes(x.slot)?0:itemValue(s,x,true)),0);
      if (s.batchKopecks > upper) return false;
    }
    if (s.wave === 1 && !s.prestigeLevel && !s.rewards.length) {
      // The first pile has no possible boost or price multiplier before its last item.
      const paid = makePile(s).reduce((sum,x)=>sum+(s.remaining.includes(x.slot)||x.rare?0:x.kopecks),0);
      if (paid !== s.runEarnedKopecks || paid !== s.batchKopecks) return false;
    }
    return true;
  }
  function clone(s) {
    return {...s, remaining:s.remaining.slice(), rewards:s.rewards.slice(), upgrades:{...s.upgrades}};
  }
  function description(id,level,p) {
    const seconds = ms => String(ms/1000).replace('.',',')+' с';
    if (id === 'grip') return grip(level,p)+' за раз';
    if (id === 'cassette') return widths[level]+' шт.'+(bundles[level]>1 ? ' ×'+bundles[level] : '');
    if (id === 'drive') return level ? feedCounts[level]+' за '+seconds(feedTimes[level]) : 'Вручную';
    if (id === 'press') return '+'+pressPercent[level]+'% к доходу';
    if (id === 'auto') return level ? 'Через '+seconds(refillTimes[level]) : 'Вручную';
  }
  function offer(s,id) {
    if (!own(shop,id)) return null;
    const spec = shop[id], level = s.upgrades[id], maxLevel = spec.rub.length;
    const done = level === maxLevel, unlockAfter = done ? null : spec.at[level];
    const requiresDrive = id === 'auto' && !s.upgrades.drive;
    const priceKopecks = done ? null : priceAt(s,id,level);
    const unlocked = !done && !requiresDrive && cleared(s) >= unlockAfter;
    return {
      id, name:spec.name, level, maxLevel, priceKopecks, unlockAfter, unlocked,
      requiresDrive, available:unlocked && s.walletKopecks >= priceKopecks,
      effect:description(id,level,s.prestigeLevel),
      nextEffect:done ? null : description(id,level+1,s.prestigeLevel)
    };
  }
  function promotion(s) {
    const level = s.prestigeLevel, maxed = level === MAX_PRESTIGE;
    const requires = level === 0 && s.version !== 1
      ? 3500000000 : Math.round(500 * Math.pow(1.60,level)) * 5000000;
    const minWaves = minForLevel(level);
    const next = Math.min(MAX_PRESTIGE,level+1);
    const ready = !maxed && s.runEarnedKopecks >= requires && cleared(s) >= minWaves;
    return {level,maxed,ready,available:ready && !s.remaining.length,deferred:s.deferred,requires,minWaves,
      bonusPercent:levelBonus(level),nextBonusPercent:levelBonus(next),
      nextGrip:grip(0,next),nextDrive:starter(next,'drive'),nextAuto:starter(next,'auto')};
  }
  function itemValue(s,x,boost) {
    if (x.rare) return 0;
    const press = 100 + pressPercent[s.upgrades.press];
    const factor = 100 + levelBonus(s.prestigeLevel);
    return Math.floor(x.kopecks * x.stack * press * factor / 10000) * (boost ? 2 : 1);
  }
  function credit(s,amount) {
    // Saturating the lifetime statistic must not freeze the next shift.
    const net = Math.min(MAX_VALUE - s.runEarnedKopecks,amount);
    s.earnedKopecks = Math.min(MAX_VALUE,s.earnedKopecks+net);
    s.runEarnedKopecks += net;
    s.walletKopecks += net;
    return net;
  }

  function create(saved, now=Date.now()) {
    let state = valid(saved) ? clone(saved) : fresh(now);
    if (state.version === 1 && badge(state) === 1 && state.remaining.length === 14 &&
        !state.earnedKopecks && !state.rewards.length) state.version = VERSION;
    let pile = makePile(state);

    function save(time=Date.now()) {
      state.at = Math.max(state.at,clock(time));
      return clone(state);
    }
    function resume(time=Date.now()) {
      const s = state;
      const delta = Math.min(OFFLINE_MS, Math.max(0,clock(time)-s.at));
      s.at = Math.max(s.at,clock(time));
      if (delta < 60000 || !s.upgrades.drive) return 0;
      // Equivalent scrap income, never consume the live pile or synthesize rare finds.
      const batch = pile.reduce((sum,x)=>sum+itemValue(s,x,false),0);
      const cap = batch * (3+s.upgrades.drive);
      const amount = Math.floor(cap/OFFLINE_MS) * delta + Math.floor((cap % OFFLINE_MS) * delta / OFFLINE_MS);
      const net = Math.max(0,Math.min(amount,cap-s.offlineKopecks,MAX_VALUE-s.runEarnedKopecks-s.offlineKopecks));
      s.offlineKopecks += net;
      return net;
    }
    function claimOffline() {
      const n = credit(state,state.offlineKopecks);
      state.offlineKopecks = 0;
      return n;
    }
    function snapshot() {
      const s = state, completedWaves = cleared(s), prestige = promotion(s);
      const stages = tiers(s), stageIndex = stageAt(s.wave,stages), items = s.remaining.map(slot=>({...pile[slot]}));
      return {
        wave:s.wave, lifetimeWave:badge(s), completedWaves, totalWaves:s.baseWaves+completedWaves,
        stage:stages[stageIndex].name, stageIndex, stages:stages.length,
        nextStage:stages[stageIndex+1]?.name || null, nextStageWave:stages[stageIndex+1]?.wave || null,
        phase:s.phase, items, remaining:items.length, capacity:pile.length,
        grip:grip(s.upgrades.grip,s.prestigeLevel), feederInterval:feedTimes[s.upgrades.drive],
        feederCount:feedCounts[s.upgrades.drive],
        autoRefillEnabled:s.autoRefillEnabled,
        autoRefillMs:s.autoRefillEnabled && (!prestige.available || prestige.deferred) ? refillTimes[s.upgrades.auto] : null,
        cut:s.cut, earnedKopecks:s.earnedKopecks, walletKopecks:s.walletKopecks,
        runEarnedKopecks:s.runEarnedKopecks, batchKopecks:s.batchKopecks, upgrades:{...s.upgrades},
        offers:ids.map(id=>offer(s,id)), prestige, boostRemainingMs:s.boostRemainingMs,
        offlineKopecks:s.offlineKopecks, lastRewardId:s.rewards[s.rewards.length-1] || null
      };
    }
    function settle(id) {
      const s = state;
      if (s.phase !== 'playing' || typeof id !== 'string') return null;
      const x = pile.find(item=>item.id===id);
      const index = x ? s.remaining.indexOf(x.slot) : -1;
      if (index < 0) return null;
      const kopecks = credit(s,itemValue(s,x,s.boostRemainingMs>0));
      s.batchKopecks += kopecks;
      s.remaining.splice(index,1);
      if (!x.rare) s.cut++;
      if (!s.remaining.length) s.phase = 'clear';
      return {id, kopecks, cleared:s.phase==='clear', rare:x.rare, lifetimeWave:badge(s),
        ...(s.version === 1 && x.rare && badge(s) === 1 ? {legacy:true} : {}),
        completedWaves:cleared(s), totalWaves:s.baseWaves+cleared(s)};
    }
    function finishClear() {
      if (state.phase!=='clear') return false;
      state.phase = 'need-refill';
      return true;
    }
    function refill() {
      if (state.phase!=='need-refill' || badge(state)>=MAX_WAVE) return false;
      if (promotion(state).available) state.deferred = true;
      ++state.wave;
      issue(state);
      pile = makePile(state);
      return true;
    }
    function buyUpgrade(id) {
      if (typeof id!=='string') return false;
      const o = offer(state,id);
      if (!o || !o.available) return false;
      state.walletKopecks -= o.priceKopecks;
      ++state.upgrades[id];
      if (id === 'auto' && !o.level) state.autoRefillEnabled = true;
      return true;
    }
    function setAutoRefill(on) {
      if (!state.upgrades.auto || typeof on!=='boolean' || on===state.autoRefillEnabled) return false;
      state.autoRefillEnabled = on;
      if (on && promotion(state).available) state.deferred = true;
      return true;
    }
    function prestige() {
      const s = state;
      if (!promotion(s).available || badge(s)>=MAX_WAVE) return false;
      claimOffline();
      state = Object.assign(fresh(s.at),{baseWaves:badge(s),earnedKopecks:s.earnedKopecks,
        cut:s.cut,prestigeLevel:s.prestigeLevel+1,rewards:s.rewards,boostRemainingMs:s.boostRemainingMs});
      state.upgrades.drive = starter(state.prestigeLevel,'drive');
      state.upgrades.auto = starter(state.prestigeLevel,'auto');
      state.autoRefillEnabled = !!state.upgrades.auto && (!s.upgrades.auto || s.autoRefillEnabled);
      issue(state);
      pile = makePile(state);
      return true;
    }
    function hasReward(id) { return receipt(id) && state.rewards.includes(id); }
    function rewardBoost(id, commit) {
      if (!receipt(id) || hasReward(id) || state.boostRemainingMs) return false;
      const previous=commit?state.rewards.slice():null;
      state.rewards.push(id);
      if (state.rewards.length > 32) state.rewards.shift();
      state.boostRemainingMs = BOOST_MS;
      if(commit&&!commit()){state.rewards=previous;state.boostRemainingMs=0;return false;}
      return true;
    }
    // Carry sub-millisecond fractions over RAF calls; do not round 60 fps into 62.5 fps.
    let fraction = 0;
    function tick(dt) {
      if (!state.boostRemainingMs || !Number.isFinite(dt) || dt<=0) return false;
      const ms = Math.min(BOOST_MS,dt) + fraction;
      const rounded = Math.floor(ms + 1e-9);
      state.boostRemainingMs = Math.max(0,state.boostRemainingMs-rounded);
      fraction = state.boostRemainingMs ? ms-rounded : 0;
      return true;
    }
    resume(now);
    return Object.freeze({snapshot,save,resume,claimOffline,settle,finishClear,refill,buyUpgrade,
      setAutoRefill,prestige,hasReward,rewardBoost,tick});
  }

  return Object.freeze({VERSION,TIMINGS,CLEAR_MS:TIMINGS.clearMs,BOOST_MS,OFFLINE_MS,
    RARE_WAVES,RARE_SLOT,MAX_PRESTIGE,create,valid,money});
});
