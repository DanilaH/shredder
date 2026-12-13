'use strict';
// Test the exact portable entry with a synthetic, opt-in Android postMessage host.
// There is no SDK, ad network, commercial ID, request or impression in this suite.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const E=require('../web/economy.js'), C=require('../web/collection.js'), V=require('../web/vault.js'), A=require('../web/ad-policy.js');
const file=pathToFileURL(path.resolve(process.argv[2]||require('./bundle.js')())).href;
const out=path.resolve(__dirname,'../out/ads');fs.mkdirSync(out,{recursive:true});
const id='dcffe8cf-7e5e-4039-afa1-cb94fcc22034', wrong='effe00c5-145c-428e-96f7-fc3474a08a1a';
const logs=[], errors=[];
const report=(name,data)=>{logs.push({name,data});console.log('PASS',name,data||'');};
function sealed(w=21,played=120500,policy={},refill=false){
 const e=E.create(null,Date.now()),a=C.create();
 for(let n=1;n<w;n++){
  for(const i of e.snapshot().items){const cut=e.settle(i.id);if(cut.rare)a.discover(cut);}
  assert(e.finishClear());assert(e.refill());
 }
 if(refill){
  for(const i of e.snapshot().items){const cut=e.settle(i.id);if(cut.rare)a.discover(cut);}
  assert(e.finishClear());
 }
 const engine=e.save(),album=a.save(),ads={...A.create().save(),foreground:played,played,...policy};
 assert(E.valid(engine)&&C.consistent(engine,album)&&A.valid(ads,engine));
 return V.encode({engine,album,settings:{...V.defaults,sound:false,reduced:true},ads},1);
}
async function launch(browser,raw,opt={}){
 const c=await browser.newContext({viewport:opt.viewport||{width:360,height:720},deviceScaleFactor:1,isMobile:true,hasTouch:true,offline:true});
 const p=await c.newPage();p.setDefaultTimeout(6500);
 p.on('pageerror',err=>errors.push(String(err)));p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
 await p.addInitScript(({key,raw,opt})=>{
  if(!sessionStorage.seedReload){sessionStorage.seedReload='x';localStorage.setItem(key,raw);}
  window.allowStorageRecovery=false;window.grantWrites=0;
  if(opt.failWrite){
   const real=Storage.prototype.setItem;
   Storage.prototype.setItem=function(k,v){
     if(k.startsWith('rubles.machine.v2.')&&!window.allowStorageRecovery&&
       JSON.parse(JSON.parse(v).body)?.data?.ads?.handled?.length&&++window.grantWrites>=opt.failWrite)
        throw new DOMException('synthetic quota','QuotaExceededError');
     return real.call(this,k,v);
   };
  }
  let machine, api;
  Object.defineProperty(window,'Machine',{configurable:true,get(){return api},set(target){
   api={...target,create(...args){machine=target.create(...args);window.verifiedMachine=machine;return machine;}};
  }});
  window.packets=[];
  if(opt.host===false)return;
  window.mock={rewarded:opt.inventory!==false,receipt:opt.receipt||'',receiptPlacement:opt.receiptPlacement||''};
  window.state=over=>ShredNative.__receive({op:'state',paused:false,interstitial:true,...window.mock,...over});
  window.ShredHost={postMessage(json){
    const m=JSON.parse(json);packets.push(m);
    if(m.op==='ready'||m.op==='sync')queueMicrotask(()=>window.state());
    if(m.op==='ack'){
      const ok=!window.mock.receipt||window.mock.receipt===m.id;
      if(ok)window.mock.receipt='';
      if(opt.dropFirstAck&&packets.filter(x=>x.op==='ack').length===1)return;
      queueMicrotask(()=>window.ShredNative.__receive({op:'ack',id:m.id,ok}));
    }
  }};
 },{key:V.PREFIX+'1',raw,opt});
 await p.goto(file);await p.waitForFunction(()=>window.verifiedMachine?.ready||window.verifiedMachine?.state.phase==="need-refill");
 return p;
}
async function saved(p){
 return p.evaluate(()=>Vault.open(localStorage,{economy:Economy.valid,collection:Collection.valid,consistent:Collection.consistent}).data);
}
async function hidden(p){return p.locator('#boostBtn').isHidden();}
async function available(p){await p.waitForSelector('#boostBtn',{state:'visible'});return p.locator('#boostBtn');}
async function send(p){
 const x=await p.evaluate(()=>verifiedMachine.items.filter(i=>!i.rare&&!i.route).at(-1).home);
 const b=await p.locator('#board').boundingBox();
 await p.touchscreen.tap(b.x+x.x*b.width/360,b.y+x.y*b.height/400);
}
async function start(p,placement){
 await (await available(p)).tap();await p.locator('#watchReward').tap();
 const packet=await p.evaluate(()=>window.packets.find(x=>x.op==='show'));
 assert.equal(packet.kind,'rewarded');assert.equal(packet.placement,placement);
 assert.equal((await saved(p)).ads.intent.placement,placement);
 return packet;
}
function reply(p,packet,extra){
 return p.evaluate(({packet,extra})=>ShredNative.__receive({...packet,op:'result',...extra}),{packet,extra});
}
async function clear(p){await p.waitForFunction(()=>!ShredNative.paused);return saved(p);}
async function stop(p){await p.context().close();}
const compactView={width:320,height:480};
async function compactHud(page,successful=false){
 if(successful)await page.locator('#toast').waitFor({state:'visible'});
 const layout=await page.evaluate(successful=>{
  const nodes=Object.fromEntries(['stage','wave','shopBtn','boostBtn'].map(key=>[key,document.getElementById(key)]));
  const label=nodes.shopBtn.querySelector('.shop-title');
  const text=[...label.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim());
  const range=document.createRange();range.selectNodeContents(text||label);
  const rect=nodes.shopBtn.getBoundingClientRect(),ad=nodes.boostBtn.getBoundingClientRect();
  const head=document.querySelector('.deskTop').getBoundingClientRect(),notice=document.getElementById('toast').getBoundingClientRect();
  return {stage:nodes.stage.scrollWidth<=nodes.stage.clientWidth,wave:nodes.wave.scrollWidth<=nodes.wave.clientWidth,
   lines:range.getClientRects().length,
   sizes:[rect.width,rect.height,ad.width,ad.height],
   noticeClear:!successful||notice.top>head.bottom};
 },successful);
 assert(layout.stage&&layout.wave&&layout.lines===1&&layout.sizes.every(n=>n>=48)&&layout.noticeClear,JSON.stringify(layout));
}
(async()=>{
 const browser=await chromium.launch({args:['--disable-dev-shm-usage'],executablePath:process.env.CHROME_BIN||process.env.CHROMIUM_PATH||undefined});
 try{
  const gate=await launch(browser,sealed(21,119450));
  assert(await hidden(gate));await gate.waitForTimeout(1100);assert(await hidden(gate),'Foreground idle alone is insufficient');
  await send(gate);let button=await available(gate);assert.match(await button.innerText(),/Турбо/);
  await button.tap();await gate.screenshot({path:path.join(out,'turbo-offer.png')});
  await gate.locator('#skipReward').tap();assert(await hidden(gate));
  assert.equal((await saved(gate)).ads.turboUntil,0);assert((await saved(gate)).ads.cooldownUntil>120000);
  assert.deepEqual(await gate.evaluate(()=>packets.filter(x=>x.op==='show')),[]);
  assert.deepEqual(await gate.evaluate(()=>packets.filter(x=>x.name==='ad_choice').map(x=>x.params.status)),['declined']);
  assert.equal(await gate.evaluate(()=>packets.filter(x=>x.name==='ad_offer').length),1);
  await stop(gate);report('20 piles + true play time; reject without showing; cooldown');

  for(const [label,wave,opt] of [['no host',21,{host:false}],['explicit NONE',21,{inventory:false}],
      ['too early',20,{}],['after early window',50,{}],['before late window',67,{}],['after late window',79,{}]]){
    const p=await launch(browser,sealed(wave),opt);assert(await hidden(p),label);
    assert(await p.evaluate(()=>packets.every(x=>x.op!=='show')));await stop(p);
  }
  report('No-host/NONE/open-window guards; no unsolicited impressions');

  for(const [label,mode] of [['skip/cancel','deny'],['wrong placement','wrong'],['leave page','away']]){
    const p=await launch(browser,sealed());
    const show=await start(p,A.TURBO);
    if(mode==='away'){
      await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
      await p.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
    }
    await reply(p,show,{ok:mode==='wrong',receipt:id,...(mode==='wrong'?{placement:A.PRESS}:{})});
    await p.waitForFunction(()=>packets.some(e=>e.name==='ad_result'&&e.params.status==='cancelled'));
    if(mode==='away')await reply(p,show,{ok:true,receipt:id}); // stale result, already authoritatively idle
    const s=await clear(p);assert.equal(s.ads.turboUntil,0,label);assert.deepEqual(s.engine.rewards,[]);
    assert.equal(s.ads.intent,null);assert(await hidden(p));
    await send(p);await p.waitForFunction(()=>verifiedMachine.queue>0);
    assert.equal(await p.evaluate(()=>packets.filter(x=>x.kind==='interstitial').length),0);
    await stop(p);
  }
  report('Cancelled, mismatched and away callbacks pay nothing; continue actual play');

  let p=await launch(browser,sealed(),{dropFirstAck:true,viewport:compactView});
  await available(p);await compactHud(p);
  let show=await start(p,A.TURBO);
  await reply(p,{...show,id:show.id+1},{ok:true,receipt:wrong});
  assert.equal((await saved(p)).ads.turboUntil,0);
  await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  assert.equal((await saved(p)).ads.intent.placement,A.TURBO);
  await p.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
  // A final durable state can arrive before the result, including after a
  // preview/backend interruption; a live SDK window is not authoritative.
  await p.evaluate(({id,k})=>state({adPending:true,receipt:id,receiptPlacement:k}),{id,k:A.TURBO});
  assert.equal((await saved(p)).ads.turboUntil,0);
  await p.evaluate(({id,k})=>state({adPending:false,receipt:id,receiptPlacement:k}),{id,k:A.TURBO});
  let s=await clear(p);
  assert.equal(await p.evaluate(()=>ShredNative.pendingReward()?.id),id);
  await p.waitForFunction(()=>packets.filter(e=>e.op==='ack').length===2&&!ShredNative.pendingReward());
  assert.equal(s.ads.turboUntil-s.ads.foreground,150000);assert.equal(s.engine.boostRemainingMs,0);
  assert.deepEqual(s.ads.handled,[id]);assert.equal(s.ads.intent,null);
  await compactHud(p,true);
  assert.equal(await p.evaluate(()=>verifiedMachine.activeGrip),2);assert(await p.locator('#boostBtn').isDisabled());
  await p.evaluate(()=>state({paused:true}));const paused=await saved(p);
  await p.waitForTimeout(780);
  await p.evaluate(()=>state({paused:false}));
  assert.equal((await saved(p)).ads.foreground,paused.ads.foreground);
  await reply(p,show,{ok:true,receipt:id});await p.evaluate(({id,k})=>state({receipt:id,receiptPlacement:k}),{id,k:A.TURBO});
  assert.deepEqual((await saved(p)).ads.handled,[id]);assert.equal((await saved(p)).ads.turboUntil,s.ads.turboUntil);
  await p.reload();await p.waitForFunction(()=>window.verifiedMachine?.ready||window.verifiedMachine?.state.phase==="need-refill");
  assert.equal(await p.evaluate(()=>verifiedMachine.activeGrip),2);
  assert.equal((await saved(p)).ads.turboUntil,s.ads.turboUntil);await stop(p);
  report('Valid Turbo final/ledger immediately; paused/resume time; duplicate+reload without extension');

  p=await launch(browser,sealed(67,120500,{},true),{viewport:compactView});
  assert(await hidden(p));await p.locator('#refillBtn').tap();
  await p.waitForFunction(()=>verifiedMachine.state.lifetimeWave===68);
  assert.equal(await p.evaluate(()=>packets.filter(x=>x.op==='show').length),0);
  await available(p);await compactHud(p);
  show=await start(p,A.PRESS);
  await reply(p,show,{ok:true,receipt:id});s=await clear(p);
  await compactHud(p,true);
  assert.deepEqual(s.engine.rewards,[id]);assert(s.engine.boostRemainingMs>0);
  assert.equal(s.ads.turboUntil,0);assert.equal(s.ads.pressUsed,true);
  assert.equal(await p.evaluate(()=>verifiedMachine.activeGrip),1);
  await stop(p);report('Late ×2 only after free wave issuance, not Turbo');

  const held={intent:{placement:A.TURBO,at:120500,wave:21},cooldownUntil:720500};
  for(const [label,wave,receipt,grant,intent] of [['valid final stays durable',21,id,true,held],
    ['forward progress before recovery preserves original intent',50,id,true,held],
    ['orphan receipt without intent cannot replay',50,id,false,{}],
    ['no final receipt after kill',21,'',false,held]]){
    p=await launch(browser,sealed(wave,120500,intent),{receipt,receiptPlacement:A.TURBO});
    s=await saved(p);assert.equal(s.ads.turboUntil>0,grant,label);assert.equal(s.ads.intent,null);
    assert.equal(await p.evaluate(()=>packets.filter(x=>x.op==='ack').length),receipt?1:0,label);
    await stop(p);
  }
  report('Durable native replay after kill; preserves previously qualified users across forward progress');
  for(const failWrite of [1,2]){
    p=await launch(browser,sealed(),{failWrite});
    show=await start(p,A.TURBO);
    await p.evaluate(({id,k})=>Object.assign(mock,{receipt:id,receiptPlacement:k}),{id,k:A.TURBO});
    await reply(p,show,{ok:true,receipt:id});s=await clear(p);
    assert.equal(s.ads.turboUntil>0,failWrite===2,'Only prior verified first write can activate effect');
    assert.equal(await p.evaluate(()=>packets.filter(e=>e.op==='ack').length),0);
    await p.evaluate(()=>{window.allowStorageRecovery=true;state({paused:true});state({paused:false});});
    await p.waitForFunction(()=>packets.some(e=>e.op==='ack')&&!ShredNative.pendingReward());
    const two=await p.evaluate(id=>[0,1].map(n=>{
      const block=Vault.decode(localStorage.getItem(Vault.PREFIX+n),{
        economy:Economy.valid,collection:Collection.valid,consistent:Collection.consistent});
      return block.data.ads.handled.filter(x=>x===id).length;
    }),id);
    assert.deepEqual(two,[1,1]);if(failWrite===2)assert.equal((await saved(p)).ads.turboUntil,s.ads.turboUntil);
    await stop(p);
  }
  report('First/backup write quota failures, never ACK before both saves, no duplicated grant on retry');
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(logs,null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
