/* One application entry for the local Android origin and the portable offline build. */
(function(){
'use strict';
function boot(){
  const $=id=>document.getElementById(id), board=$('board'), bridge=ShredNative;
  const setText=(id,text)=>{const el=$(id);if(el.textContent!==text)el.textContent=text;};
  const badge=(id,n)=>{const b=$(id);b.hidden=!n;if(n)setText(id,String(n));};
  const DAY=86400000;
  const localDay=()=>Math.floor((Date.now()-new Date().getTimezoneOffset()*60000)/DAY);
  let storage;
  try{storage=window.localStorage;}catch{storage=null;}
  const vault=Vault.open(storage,{economy:Economy.valid,collection:Collection.valid,consistent:Collection.consistent});
  const saved=vault.data;
  const settings=saved?.settings||{...Vault.defaults,reduced:!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches};
  const record=saved?.record||{date:localDay(),count:0,best:0,manual:0,conveyor:0,days:0,stamp:0};
  const ledger=Economy.create(saved?.engine);
  const album=Collection.create(saved?.album);
  const tools=RouteWorkshop.create(saved?.tools,ledger.snapshot().lifetimeWave);
  const m=Machine.create(ledger,album,Economy.TIMINGS,event,tools);
  const atlas=globalThis.CatalogRuntime?.create(saved?.atlas||null,m.state.lifetimeWave) || null;
  const fx=Effects.create(board,$('shelfBtn'),m,album,settings,updateShelf);
  const panels=Panels.create({machine:m,album,atlas,settings,record,commands:{
    tools,install:(id,swap=false)=>{
      if(!(swap?tools.lane(id):tools.buy(id)))return false;
      Sound.play('buy');feedback('success');persist();hud();return true;
    },
    buy,claim,promote,change,rewarded,offline,toggleAuto,onModal,saveStatus,
    canResetCorrupt:()=>corrupt,repair
  }});
  let collected=album.snapshot(),firstInput=false,
    sessionWaves=0,previousBreak=0,previousBreakWave=0,blocked=false,adBusy=false,
    corrupt=vault.damaged&&!vault.data,volatileWarned=false,conflictShown=false,
    inProgress=m.state.capacity!==m.state.remaining,lastFrame=0,paintedAt=0,
    lastSave=0,lastHud=0,activeElapsed=0,toastTimer=0,lastHaptic=-1000,
    pendingOffline=false,lastLabel='',lastBoost=m.boost;
  function track(name,meta={}){
    bridge.track(name,{wave:m.state.lifetimeWave,stage:m.state.stageIndex+1,...meta});
  }
  function notice(text,ms=2000) {
    const el=$('toast');clearTimeout(toastTimer);
    el.textContent=text;el.hidden=false;
    toastTimer=setTimeout(()=>{el.hidden=true;},ms);
  }
  function feedback(type='tap',gap=65) {
    if(!settings.haptic||!bridge.isAndroid||blocked||adBusy||m.time-lastHaptic<=gap)return;
    const kind=settings.reduced&&type!=='tap'?'tap':type;
    bridge.haptic(kind);lastHaptic=m.time;
  }
  function verifyConflict(){
    if(vault.conflict&&!conflictShown) {
      conflictShown=true;m.cancel();Sound.pause();panels.conflict();
    }
    return vault.conflict;
  }
  function persist() {
    if(corrupt||verifyConflict())return false;
    const ok=vault.save({engine:ledger.save(),album:album.save(),
      ...(atlas?{atlas:atlas.save()}:{}),tools:tools.save(),settings,record});
    if(!ok&&!verifyConflict()&&!volatileWarned) {
      volatileWarned=true;notice('Память недоступна. Прогресс пока не сохраняется.',4000);
    }
    if(ok)volatileWarned=false;
    lastSave=m.time;
    return ok;
  }
  function saveStatus(){
    if(corrupt)return 'Старые данные повреждены. Новые пока не записываются.';
    if(vault.volatile)return 'Сохранение временно недоступно.';
    return 'Прогресс сохраняется на устройстве.';
  }
  function repair(){
    if(!corrupt)return false;
    corrupt=false;
    if(!persist()){corrupt=true;return false;}
    persist();track('save_recovery',{status:'reset'});return true;
  }
  function day() {
    const d=localDay();
    if(d>record.date){record.count=0;record.date=d;}
  }
  function updateShelf() {
    collected=album.snapshot();
    if(atlas) {
      collected.pending=collected.pending.concat(atlas.pending()).sort((a,b)=>a.wave-b.wave);
      collected.claimed+=atlas.save().claimed.length;
    }
    // The model records finds at the cut; the new top is painted on landing,
    // so it never appears in two places. Restored sessions paint immediately.
    const stack=collected.pending.filter(e=>e.id!==fx.arriving);
    const n=stack.length;
    badge('shelfCount',n);badge('albumBadge',collected.pending.length);
    $('shelfBtn').setAttribute('aria-label',n?'Забрать в альбом: '+stack[n-1].name+'. В лотке: '+n:'Лоток находок');
    const art=$('shelfArt'),c=art.getContext('2d');
    c.clearRect(0,0,art.width,art.height);
    const pile=stack.slice(-7);
    const offsets=[[0,0,-.05],[-27,3,-.25],[25,-3,.29],[11,6,.19],[-14,-5,.12],[33,3,-.18],[-34,-4,.29]];
    pile.forEach((entry,i)=>{
      const [dx,dy,tilt]=offsets[pile.length-i-1];
      c.save();c.translate((73+dx*(entry.kind==='coin'?1:.63))*2,(37+dy)*2);c.rotate(tilt);
      c.shadowColor='#10232deb';c.shadowBlur=4;c.shadowOffsetY=5;
      const size=entry.kind==='coin'?91:142;
      if(!Collection.draw(c,entry,0,0,size,true)) globalThis.CatalogRuntime?.draw(c,entry,0,0,size);
      c.restore();
    });
  }
  function takeTop() {
    fx.finishFlight();
    const top=collected.pending[collected.pending.length-1];
    if(!top){panels.rack();return;}
    if(claim(top.id)){
      if(atlas?.entry(top.id)&&panels.catalogDetail)panels.catalogDetail(top.id);
      else if(atlas?.entry(top.id))notice('В коллекции · '+top.name);
      else panels.detail(top.id);
    }
  }
  function helpLine(s) {
    if(m.held) {
      if(m.held.group.length>s.grip&&!m.target)return 'Собрано: '+m.held.group.length+' · к ножам';
      if(m.target==='direct')return 'Отпусти над ножами';
      if(m.target==='belt')return 'Отпусти на ленту';
      return 'К ножам или на ленту';
    }
    if(s.phase!=='playing'){
      if(s.prestige.available)return 'Новый цех в мастерской';
      if(m.autoIn!==null)return 'Выдача через '+Math.ceil(m.autoIn/1000)+' с';
      if(s.totalWaves===1&&!s.upgrades.grip)return 'Двойной захват за 50 коп.';
      if(s.nextStageWave===s.wave+1)return 'Дальше: '+s.nextStage;
      if(collected.pending.length)return 'Находка в лотке слева';
      return 'Вся партия переработана';
    }
    if(s.remaining===m.queue)return 'Лента подаёт деньги';
    if(s.totalWaves===0&&s.remaining===s.capacity)return 'Тяни к ножам или на ленту';
    if(collected.pending.length&&s.lifetimeWave<=2)return 'Забери находку слева';
    if(!s.upgrades.grip&&s.offers[0].available)return 'Доступен двойной захват';
    if(s.totalWaves<2)return 'Касание отправит на ленту';
    if(s.lifetimeWave===3||s.lifetimeWave===4)return 'Веди по монетам, потом вниз';
    if(s.lifetimeWave===7||s.lifetimeWave===8)return 'Лента разгоняет маховик';
    if(s.upgrades.drive&&m.queue)return 'Привод работает';
    if(s.prestige.ready)return 'Закончи партию для цеха';
    if(s.nextStageWave)return s.nextStage+' · партия '+s.nextStageWave;
    return s.prestige.maxed?'Цех '+(s.prestige.level+1):'До цеха: '+
      (s.prestige.requires>s.runEarnedKopecks?Effects.compact(s.prestige.requires-s.runEarnedKopecks):
      Math.max(0,s.prestige.minWaves-s.completedWaves)+' партий');
  }
  function hud() {
    const s=m.state;
    const text=Effects.compact(s.walletKopecks);
    if(text!==lastLabel) {
      setText('wallet',text);$('wallet').dataset.digits=String(text.length);
      $('wallet').setAttribute('aria-label','Игровой баланс: '+Economy.money(s.walletKopecks));
      lastLabel=text;
    }
    setText('stage',s.stage);setText('wave','Партия '+s.wave);
    badge('shopBadge',s.prestige.available?'★':s.offers.filter(x=>x.available).length);
    const drive=$('wheelGauge'), charge=tools.charge;
    drive.hidden=s.lifetimeWave<7;
    if(!drive.hidden){
      const value=Math.min(100,100*charge/RouteWorkshop.LOAD)+'%';
      if(drive.style.getPropertyValue('--charge')!==value) {
        drive.style.setProperty('--charge',value);
        drive.classList.toggle('full',charge>=RouteWorkshop.LOAD);
        drive.setAttribute('aria-label','Заряд маховика: '+charge+' из '+RouteWorkshop.LOAD);
      }
    }
    setText('hint',helpLine(s));setText('progress',s.remaining+'/'+s.capacity);
    $('refillBtn').hidden=s.phase!=='need-refill';
    $('refillBtn').disabled=adBusy||blocked||vault.conflict;
    const boost=m.boost;
    $('boostBtn').hidden=!boost&&(s.totalWaves<16||!bridge.available('rewarded')||corrupt||vault.volatile);
    $('boostBtn').disabled=boost>0;
    setText('boostText',boost?'×2 '+Math.floor(boost/60)+':'+String(boost%60).padStart(2,'0'):'×2 Видео');
    lastHud=m.time;lastBoost=boost;
  }
  function event(name,d) {
    if(name==='gather'){Sound.play('tap',.38);feedback('tap',70);}
    else if(name==='surge'){Sound.play('press',.48);feedback('tap',130);}
    else if(name==='grip') {
      Sound.play(d.item.kind==='paper'?'paper':'grip');feedback();fx.noteAction();
    } else if(name==='send') {
      fx.noteAction(d.route);
      if(d.manual) {
        if(!firstInput){firstInput=true;track('first_action',{route:d.route,elapsed:Math.round(activeElapsed)});}
        Sound.play(d.route==='direct'?'grip':'tap',.68);
      }
    } else if(name==='return') Sound.play('deny',.5);
    else if(name==='cut'){
      fx.hit(d);
      if(d.ticket)notice('Заказ выполнен · +1 деталь',1300);
      if(d.item.route.manual)record.manual++;
      if(d.item.route.name==='belt')record.conveyor++;
      if(d.rare) {
        updateShelf();Sound.play('rare');feedback('success');
        track('collection_find',{count:collected.pending.length,type:'rare'});
      }else{
        Sound.play(d.item.kind==='coin'?'coin':'cut',d.item.route.manual?.86:.55);
        // Use just one system pulse for a manual cluster; automation does not buzz.
        if(d.item.route.manual)feedback(d.item.stack>=3||d.item.kopecks>=100000?'stackCut':
          d.item.kind==='paper'?'paperCut':'coinCut',138);
      }
      if(d.cleared) {
        Sound.play('press',.8);
        day();if(record.count===0)record.days++;
        if(++record.count===5)record.stamp++;
        const elapsed=Math.round(d.lapse);
        if(!inProgress&&elapsed>0&&(!record.best||elapsed<record.best))record.best=elapsed;
        track('batch_clear',{elapsed,count:m.state.capacity,amount:m.state.batchKopecks});
        sessionWaves++;
      }
      // In-flight items are still present in the save until their actual bite.
      persist();
    } else if(name==='clear') {
      const bonus=atlas?.settle(m.state.lifetimeWave);
      if(bonus){
        fx.museumExit(bonus);updateShelf();Sound.play('rare');feedback('success');
        track('collection_find',{count:collected.pending.length,type:'rare'});
      } else {Sound.play('flush');feedback('success');}
      persist();
    } else if(name==='refill') {
      inProgress=false;Sound.play('refill');feedback();fx.noteAction();
      if(d.newStage){notice(m.state.stage,1150);track('stage_open');}
      track('refill',{type:d.automatic?'auto':'manual'});
      persist();
    }
    hud();
  }
  function applySettings() {
    document.body.classList.toggle('reduced',settings.reduced);
    Sound.setEnabled(settings.sound);
  }
  function change(id) {
    if(!Object.prototype.hasOwnProperty.call(settings,id))return;
    settings[id]=!settings[id];applySettings();
    if(id==='sound'&&settings.sound){Sound.unlock();Sound.play('buy');}
    if(id==='haptic'&&settings.haptic)feedback();
    if(id==='contrast'||id==='reduced')fx.frame();
    persist();
  }
  function onModal(open) {
    m.cancel();fx.finishFlight();lastFrame=0;
    if(open)day();
    if(!open&&verifyConflict())setTimeout(()=>{if(vault.conflict&&!panels.opened)panels.conflict();},0);
    if(!open&&pendingOffline)setTimeout(checkOffline,0);
    hud();
  }
  function buy(id) {
    if(!ledger.buyUpgrade(id)){Sound.play('deny');return false;}
    m.sync();Sound.play('buy');feedback('success');
    track('upgrade',{type:id==='cassette'?'issuance':id,level:m.state.upgrades[id]});
    persist();hud();return true;
  }
  function toggleAuto() {
    if(ledger.setAutoRefill(!m.state.autoRefillEnabled)) {m.sync();persist();hud();}
  }
  function promote(){
    if(!ledger.prestige())return false;
    fx.reset();m.reset();inProgress=false;
    Sound.play('prestige');feedback('success');track('prestige',{level:m.state.prestige.level});
    persist();hud();return true;
  }
  function claim(id) {
    const item=album.claim(id);
    if(!item&&!atlas?.claim(id))return false;
    Sound.play('rare');feedback('success');updateShelf();
    track('collection_claim',{count:collected.claimed});persist();hud();
    return true;
  }
  function offline(){
    const amount=ledger.claimOffline();m.sync();pendingOffline=false;
    if(amount) {
      Sound.play('buy');track('offline_claim',{amount});persist();hud();
    }
  }
  function checkOffline(){
    if(pendingOffline&&m.state.offlineKopecks&&!panels.opened&&!blocked&&!adBusy&&!vault.conflict) {
      pendingOffline=false;panels.offline();
    }
  }
  function grant() {
    const receipt=bridge.pendingReward();
    if(!receipt||receipt.placement!=='press_boost'||corrupt||verifyConflict())return false;
    const id=receipt.id;
    if(!ledger.hasReward(id)){
      if(!ledger.rewardBoost(id))return false;
      m.sync();Sound.play('buy');track('boost_claim',{placement:receipt.placement});
      notice('Двойной доход · 2 минуты');
    }
    // Native may redeliver the same receipt after process death. Only acknowledge
    // after the balance and receipt are in a verified, round-tripped save.
    if(ledger.hasReward(id)&&persist())bridge.ackReward(id);
    hud();return true;
  }
  async function rewarded() {
    if(adBusy||m.boost||blocked||corrupt||!bridge.available('rewarded')||!persist()){
      notice('Видео недоступно. Можно играть дальше.');return;
    }
    adBusy=true;previousBreak=m.time;previousBreakWave=sessionWaves;
    try{
      const confirmed=await bridge.rewarded('press_boost');
      const received=confirmed&&grant();
      if(!received&&!m.boost)notice('Просмотр не подтверждён');
      track('ad_result',{placement:'press_boost',status:received?'granted':'cancelled'});
    }catch{notice('Видео недоступно');}
    finally{adBusy=false;lastFrame=0;hud();checkOffline();}
  }
  async function nextBatch() {
    if(adBusy||blocked||vault.conflict||panels.opened||m.state.phase!=='need-refill')return;
    const s=m.state;
    const eligible=sessionWaves-previousBreakWave>=10&&m.time-previousBreak>=180000&&
      !m.boost&&!s.prestige.available&&!Economy.RARE_WAVES.includes(s.lifetimeWave)&&
      !s.autoRefillEnabled&&s.wave+1!==s.nextStageWave&&bridge.available('interstitial');
    if(eligible&&persist()) {
      adBusy=true;previousBreak=m.time;previousBreakWave=sessionWaves;hud();
      try{
        const ok=await bridge.interstitial('batch_clear');
        track('ad_result',{placement:'batch_clear',status:ok?'closed':'failed'});
      }catch{track('ad_result',{placement:'batch_clear',status:'failed'});}
      finally{adBusy=false;lastFrame=0;}
    }
    if(!vault.conflict)m.refill();
    hud();checkOffline();
  }
  function paused() {return panels.opened||blocked||adBusy||vault.conflict;}
  function point(e) {
    const r=board.getBoundingClientRect();
    return {x:(e.clientX-r.left)*360/r.width,y:(e.clientY-r.top)*400/r.height};
  }
  // WebView can follow a real touch with a compatibility click whose
  // detail is zero. Only standalone assistive clicks should feed the board.
  let lastContact=-Infinity;
  board.tabIndex=0;board.setAttribute('role','button');
  board.setAttribute('aria-label','Отправить деньги в шредер. Пробел или Enter — в шредер. Стрелка вправо — на ленту.');
  document.addEventListener('pointerdown',()=>{if(!blocked&&!adBusy)Sound.unlock();},{capture:true});
  board.addEventListener('pointerdown',e=>{
    lastContact=performance.now();
    if(paused()||e.button!==0||!e.isPrimary)return;
    e.preventDefault();
    if(m.grab(point(e),e.pointerId)){
      try{board.setPointerCapture(e.pointerId);}catch{m.cancel(e.pointerId);}
    }
  });
  board.addEventListener('pointermove',e=>{
    if(!paused()&&m.held&&m.move(point(e),e.pointerId)){e.preventDefault();hud();}
  });
  board.addEventListener('pointerup',e=>{
    lastContact=performance.now();
    if(paused())m.cancel(e.pointerId);else m.drop(point(e),e.pointerId);
    if(board.hasPointerCapture(e.pointerId))board.releasePointerCapture(e.pointerId);
    hud();
  });
  ['pointercancel','lostpointercapture'].forEach(type=>board.addEventListener(type,e=>{
    lastContact=performance.now();
    if(m.cancel(e.pointerId))hud();
  }));
  board.addEventListener('contextmenu',e=>e.preventDefault());
  board.addEventListener('click',e=>{
    if(e.detail!==0||e.pointerType||performance.now()-lastContact<500||paused())return;
    Sound.unlock();m.key('direct');
  });
  document.addEventListener('keydown',e=>{
    if(paused()||e.altKey||e.metaKey||e.ctrlKey||e.repeat)return;
    if(e.target!==board&&e.target!==document.body)return;
    if(![' ','Enter','ArrowDown','ArrowRight'].includes(e.key))return;
    e.preventDefault();Sound.unlock();
    if(m.state.phase==='need-refill')nextBatch();else m.key(e.key==='ArrowRight'?'belt':'direct');
  });
  rootListener('blur',()=>{if(m.cancel())hud();});
  function rootListener(type,handler){window.addEventListener(type,handler);}
  const bind=(id,handler)=>$(id).addEventListener('click',()=>{
    if(paused())return;
    Sound.unlock();Sound.play('tap',.58);handler();
  });
  bind('settingsBtn',panels.settings);bind('albumBtn',panels.book);bind('shopBtn',panels.shop);
  bind('shelfBtn',takeTop);bind('refillBtn',nextBatch);bind('boostBtn',panels.boost);
  rootListener('shred:pause',()=>{
    if(blocked)return;
    blocked=true;inProgress=true;m.cancel();fx.finishFlight();persist();Sound.pause();hud();
  });
  rootListener('shred:resume',()=>{
    if(!blocked)return;
    blocked=false;lastFrame=0;
    ledger.resume();m.sync();Sound.resume();if(!adBusy)grant();
    pendingOffline=!!m.state.offlineKopecks;checkOffline();persist();hud();
  });
  rootListener('shred:reward',grant);rootListener('shred:ads',hud);
  rootListener('storage',e=>{if(vault.observe(e.key,e.newValue))verifyConflict();});
  function resized() {m.cancel();fx.resize();fx.frame();hud();}
  if(typeof ResizeObserver==='function')new ResizeObserver(resized).observe(board);
  else rootListener('resize',resized);
  function frame(ts) {
    const dt=lastFrame?Math.max(0,Math.min(100,ts-lastFrame)):0;lastFrame=ts;
    if(!paused()){
      activeElapsed+=dt;
      m.advance(dt);
      if(lastBoost&&!m.boost){persist();grant();}
      if(lastBoost!==m.boost||m.time-lastHud>200)hud();
      if(m.time-lastSave>=5000){persist();if(bridge.pendingReward())grant();}
      // At idle there is no need to redraw the entire bench at display refresh rate.
      const busy=m.held||m.queue||fx.animating||m.time<900||m.items.length>0&&!m.ready||
        (m.lastClear!==null&&m.time-m.lastClear<900);
      if(busy||m.time-paintedAt>=(settings.reduced?180:50)){
        fx.frame(m.time-paintedAt);paintedAt=m.time;
      }
    }
    requestAnimationFrame(frame);
  }
  $('game').inert=false;$('game').removeAttribute('aria-busy');
  applySettings();updateShelf();hud();fx.frame();
  bridge.ready();bridge.setBanner(true);track('app_start');
  if(corrupt)panels.corrupt();
  else{
    if(vault.recovered){notice('Прогресс восстановлен из резервной копии');track('save_recovery',{status:'backup'});}
    persist();grant();pendingOffline=!!m.state.offlineKopecks;checkOffline();
  }
  requestAnimationFrame(frame);
}
if(globalThis.BanknotePhotos)globalThis.BanknotePhotos.ready.then(boot);
else boot();
})();
