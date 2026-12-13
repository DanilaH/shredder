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
  const motionPreference=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const settings=saved?.settings||{...Vault.defaults,reduced:!!motionPreference?.matches};
  const record=saved?.record||{date:localDay(),count:0,best:0,manual:0,conveyor:0,days:0,stamp:0};
  const ledger=Economy.create(saved?.engine);
  const album=Collection.create(saved?.album);
  const ads=AdPolicy.create(saved?.ads,saved?.engine), shownOffers=new Set();
  const tools=RouteWorkshop.create(saved?.tools,ledger.snapshot().lifetimeWave);
  const m=Machine.create(ledger,album,Economy.TIMINGS,event,tools);
  const atlas=globalThis.CatalogRuntime?.create(saved?.atlas||null,m.state.lifetimeWave) || null;
  const fx=Effects.create(board,$('shelfBtn'),m,album,settings,updateShelf);
  const panels=Panels.create({machine:m,album,atlas,settings,record,commands:{
    tools,install:(id,swap=false)=>{
      if(!(swap?tools.lane(id):tools.buy(id)))return false;
      Sound.play('buy');feedback('success');persist();hud();return true;
    },
    buy,claim,promote,change,rewarded,skipReward,offline,toggleAuto,onModal,saveStatus,
    canResetCorrupt:()=>corrupt,repair
  }});
  let collected=album.snapshot(),firstInput=false,
    blocked=false,adBusy=false,lastMove=-Infinity,
    corrupt=vault.damaged&&!vault.data,volatileWarned=false,conflictShown=false,
    inProgress=m.state.capacity!==m.state.remaining,lastFrame=0,paintedAt=0,
    lastSave=0,lastHud=0,activeElapsed=0,toastTimer=0,lastHaptic=-1000,
    pendingOffline=false,lastLabel='',lastBoost=m.boost,lastTurbo=0,waitingChoice=null,
    lastWallet=null,walletPulse=null,lastGlintAt=-Infinity;
  function track(name,meta={}){
    bridge.track(name,{wave:m.state.lifetimeWave,stage:m.state.stageIndex+1,...meta});
  }
  function adTrack(name,placement,status) {
    track(name,{placement,elapsed:Math.floor(ads.engaged/1000)*1000,...(status?{status}:{})});
  }
  function placeNotice(el) {
    const header=$('game').querySelector('.deskTop')?.getBoundingClientRect();
    if(header?.height)el.style.setProperty('--notice-top',Math.ceil(header.bottom)+7+'px');
  }
  function notice(text,ms=2000) {
    const el=$('toast');clearTimeout(toastTimer);
    placeNotice(el);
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
      ...(atlas?{atlas:atlas.save()}:{}),tools:tools.save(),ads:ads.save(),settings,record});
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
      const presented={origin:'field',justClaimed:true,fromId:'shelfBtn'};
      if(atlas?.entry(top.id)&&panels.catalogDetail)panels.catalogDetail(top.id,false,presented);
      else if(atlas?.entry(top.id))notice('В коллекции · '+top.name);
      else panels.detail(top.id,false,presented);
    }
  }
  function helpLine(s) {
    if(m.held) {
      if(m.held.group.length>m.activeGrip&&!m.target)return 'Собрано: '+m.held.group.length+' · к ножам';
      if(m.target==='direct')return 'Отпусти над ножами';
      if(m.target==='belt')return 'Отпусти на ленту';
      return 'К ножам или на ленту';
    }
    if(s.phase!=='playing'){
      if(s.prestige.available)return 'Новый цех в «Улучшениях»';
      if(m.autoIn!==null)return 'Выдача через '+Math.ceil(m.autoIn/1000)+' с';
      if(s.nextStageWave===s.wave+1)return 'Дальше: '+s.nextStage;
      if(collected.pending.length)return 'Находка в лотке слева';
      return 'Вся партия переработана';
    }
    if(s.remaining===m.queue)return 'Лента подаёт деньги';
    if(collected.pending.length&&s.lifetimeWave<=2)return 'Забери находку слева';
    if(s.totalWaves<2)return 'Тап — на ленту · тяни к ножам';
    if(s.lifetimeWave===3||s.lifetimeWave===4)return 'Веди по монетам, потом вниз';
    if(s.lifetimeWave===7||s.lifetimeWave===8)return 'Лента разгоняет маховик';
    if(s.upgrades.drive&&m.queue)return 'Привод работает';
    if(s.prestige.ready)return 'Закончи партию для цеха';
    if(s.nextStageWave)return s.nextStage+' · партия '+s.nextStageWave;
    return s.prestige.maxed?'Цех '+(s.prestige.level+1):'До цеха: '+
      (s.prestige.requires>s.runEarnedKopecks?Effects.compact(s.prestige.requires-s.runEarnedKopecks):
      Math.max(0,s.prestige.minWaves-s.completedWaves)+' партий');
  }
  function shopSignal(s) {
    const offer=s.offers.find(o=>o.available);
    const attachment=!offer&&!s.prestige.available&&s.lifetimeWave>=3?
      tools.snapshot().nodes.find(o=>o.available):null;
    const caption=offer?
      (offer.id==='grip'?'Захват ×'+(s.grip+1):offer.name)+' · '+Effects.compact(offer.priceKopecks):
      s.prestige.available?'Новый цех доступен':
      attachment?attachment.name+' · '+attachment.price+' дет.':
      s.upgrades.grip?'Захват: '+s.grip+' за раз':'Первым: двойной захват';
    $('shopBtn').toggleAttribute('data-affordable',!!(offer||attachment||s.prestige.available));
    setText('shopOffer',caption);
  }
  function walletHud(value) {
    const text=Effects.compact(value);
    if(text!==lastLabel) {
      setText('wallet',text);$('wallet').dataset.digits=String(text.length);
      lastLabel=text;
    }
    if(value===lastWallet)return;
    const exact=Economy.money(value);
    $('wallet').setAttribute('aria-label','Игровой баланс: '+exact);
    $('wallet').title=exact===text?'':exact;
    if(lastWallet!==null&&!settings.reduced&&!motionPreference?.matches&&
      (value<lastWallet||m.time-lastGlintAt>=112)) {
      lastGlintAt=m.time;
      const glint=$('cashGlint'), receive=value>lastWallet;
      const direction=receive?1:-1;
      walletPulse?.cancel();
      glint.dataset.direction=receive?'credit':'spend';
      walletPulse=glint.animate?.([
        {opacity:0,transform:'translateX('+(-direction*65)+'%)'},
        {opacity:.7,offset:.38},
        {opacity:0,transform:'translateX('+(direction*65)+'%)'}
      ],{duration:265,easing:'ease-out'});
    }
    lastWallet=value;
  }
  function hud() {
    const s=m.state;
    walletHud(s.walletKopecks);
    setText('stage',s.stage);setText('wave','Партия '+s.wave);
    $('wave').toggleAttribute('data-long',s.wave>=1000000);
    shopSignal(s);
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
    const boost=m.boost, turbo=Math.ceil(ads.remaining/1000), next=adOffer(), left=turbo||boost;
    $('boostBtn').hidden=!left&&!next;
    $('boostBtn').parentElement.classList.toggle('boost-visible',!$('boostBtn').hidden);
    $('boostBtn').disabled=!!left;
    $('boostBtn').setAttribute('aria-label',turbo?'Турборежим: ещё '+turbo+' секунд':
      boost?'Двойной доход: ещё '+boost+' секунд':next===AdPolicy.TURBO?'Ускорить шредер за видео':'Удвоить доход за видео');
    setText('boostText',left?(turbo?'⚡ ':'×2 ')+Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):
      next===AdPolicy.PRESS?'×2 за видео':'Турбо за видео');
    if(next&&!left&&!panels.opened&&!shownOffers.has(next)){
      shownOffers.add(next);adTrack('ad_offer',next);
    }
    lastHud=m.time;lastBoost=boost;lastTurbo=turbo;
  }
  function event(name,d) {
    if(name==='gather'){Sound.play('tap',.38);feedback('tap',70);}
    else if(name==='surge'){Sound.play('press',.48);feedback('tap',130);}
    else if(name==='grip') {
      Sound.play(d.item.kind==='paper'?'paper':'grip');feedback();fx.noteAction();
    } else if(name==='send') {
      fx.noteAction(d.route);
      if(d.manual) {
        lastMove=m.time;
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
      if(!d.automatic)lastMove=m.time;
      inProgress=false;Sound.play('refill');feedback();fx.noteAction();
      if(d.newStage)track('stage_open');
      track('refill',{type:d.automatic?'auto':'manual'});
      persist();
    }
    hud();
  }
  function applySettings() {
    document.body.classList.toggle('reduced',settings.reduced);
    if(settings.reduced)walletPulse?.cancel();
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
  function adOffer() {
    if(adBusy||blocked||corrupt||vault.volatile||vault.conflict||!bridge.available('rewarded'))return null;
    return ads.offer(m.state);
  }
  function grant() {
    const receipt=bridge.pendingReward();
    if(!receipt||!AdPolicy.placement(receipt.placement)||corrupt||verifyConflict())return false;
    const id=receipt.id, k=receipt.placement;
    if(ads.has(id)||ledger.hasReward(id)){
      // A crash after the first write may leave the older buffer without
      // this receipt. Repair both copies without reapplying the effect.
      if(persist()&&persist())bridge.ackReward(id);
      return false;
    }
    if(!ads.matches(k,m.state)){
      if(ads.pending===k)ads.cancel(k);
      if(ads.discard(id,()=>persist()&&persist()))bridge.ackReward(id);
      return false;
    }
    const granted=ads.claim(receipt,m.state,k=>k===AdPolicy.PRESS?ledger.rewardBoost(id,persist):persist());
    if(!granted)return false;
    // The first write and in-memory grant already succeeded. If the
    // second write fails, keep the benefit and retry before acknowledging.
    if(persist())bridge.ackReward(id);
    m.sync();m.setTurbo(ads.remaining>0?AdPolicy.tuning:null);Sound.play('buy');
    if(waitingChoice===k){adTrack('ad_result',k,'granted');waitingChoice=null;}
    track('boost_claim',{placement:k});
    notice(k===AdPolicy.TURBO?'Турбо · 2:30':'Двойной доход · 2 минуты');
    hud();return true;
  }
  function skipReward(k){
    if(ads.skip(k,m.state,persist)){adTrack('ad_choice',k,'declined');hud();}
  }
  async function rewarded(k) {
    if(adOffer()!==k||!ads.begin(k,m.state,persist)){
      notice('Видео недоступно. Можно играть дальше.');return;
    }
    adBusy=true;waitingChoice=k;adTrack('ad_choice',k,'accepted');
    try{
      const confirmed=await bridge.rewarded(k);
      if(confirmed&&!grant()){
        adTrack('ad_result',k,'pending');notice('Не удалось сохранить награду. Игра продолжится.');
      }
    }catch{
      notice('Видео недоступно. Можно играть дальше.');
    }finally{
      // A JS timeout or disappearing WebView isn't a negative SDK result.
      // Keep the intention until a fresh authoritative native state arrives.
      adBusy=false;lastFrame=0;bridge.sync();hud();checkOffline();
    }
  }
  function nextBatch() {
    if(adBusy||blocked||vault.conflict||panels.opened||m.state.phase!=='need-refill')return;
    m.refill();hud();checkOffline();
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
  bind('shelfBtn',takeTop);bind('refillBtn',nextBatch);bind('boostBtn',()=>{const k=adOffer();if(k)panels.boost(k);});
  rootListener('shred:pause',()=>{
    if(blocked)return;
    blocked=true;inProgress=true;m.cancel();fx.finishFlight();fx.restShake();persist();Sound.pause();hud();
  });
  rootListener('shred:resume',()=>{
    if(!blocked)return;
    blocked=false;lastFrame=0;
    ledger.resume();m.sync();Sound.resume();if(!adBusy)grant();
    pendingOffline=!!m.state.offlineKopecks;checkOffline();persist();hud();
  });
  rootListener('shred:reward',()=>{if(!adBusy)grant();});
  rootListener('shred:ads',e=>{
    // An old intent (e.g. force-killed before a dismissal) cannot block
    // all future offers after the idle native host confirms no pending reward.
    if(!adBusy&&!blocked&&e.detail?.source==='host-state'&&e.detail.idle&&ads.cancel()){
      persist();
      if(waitingChoice){adTrack('ad_result',waitingChoice,'cancelled');waitingChoice=null;
        notice('Видео не засчитано. Можно играть дальше.');}
    }
    hud();
  });
  rootListener('storage',e=>{if(vault.observe(e.key,e.newValue))verifyConflict();});
  function resized() {m.cancel();fx.resize();fx.frame();hud();const toast=$('toast');if(!toast.hidden)placeNotice(toast);}
  if(typeof ResizeObserver==='function')new ResizeObserver(resized).observe(board);
  else rootListener('resize',resized);
  function frame(ts) {
    const dt=lastFrame?Math.max(0,Math.min(100,ts-lastFrame)):0;lastFrame=ts;
    if(!paused()){
      activeElapsed+=dt;
      const speed=ads.speed(dt);
      const engaged=!!(m.held||m.queue||m.state.autoRefillEnabled&&m.state.feederInterval||m.time-lastMove<20000);
      ads.tick(dt,engaged);
      m.setTurbo(ads.remaining>0?AdPolicy.tuning:null);
      m.advance(dt,speed);
      const turbo=Math.ceil(ads.remaining/1000);
      if(lastBoost&&!m.boost||lastTurbo&&!turbo){persist();grant();}
      if(lastBoost!==m.boost||lastTurbo!==turbo||m.time-lastHud>200)hud();
      if(m.time-lastSave>=5000){persist();if(bridge.pendingReward())grant();}
      // At idle there is no need to redraw the entire bench at display refresh rate.
      const busy=m.held||m.queue||fx.animating||m.time<900||m.items.length>0&&!m.ready||
        (m.lastClear!==null&&m.time-m.lastClear<900);
      if(busy||m.time-paintedAt>=(settings.reduced?180:50)){
        fx.frame(m.time-paintedAt,ads.remaining>0?AdPolicy.SPEED:1);paintedAt=m.time;
      }
    }
    requestAnimationFrame(frame);
  }
  $('game').inert=false;$('game').removeAttribute('aria-busy');
  m.setTurbo(ads.remaining>0?AdPolicy.tuning:null);
  applySettings();updateShelf();hud();fx.frame();
  bridge.ready();bridge.setBanner(true);track('app_start');
  if(corrupt)panels.corrupt();
  else{
    if(vault.recovered){notice('Прогресс восстановлен из резервной копии');track('save_recovery',{status:'backup'});}
    persist();grant();pendingOffline=!!m.state.offlineKopecks;checkOffline();
  }
  requestAnimationFrame(frame);
}
const waitForArt=[globalThis.BanknotePhotos?.ready,globalThis.CoinPhotos?.ready].filter(Boolean);
if(waitForArt.length)Promise.all(waitForArt.map(p=>Promise.resolve(p).catch(()=>null))).then(boot);
else boot();
})();
