'use strict';
/* Test the actual local file and the unbundled Android asset entry. Fixtures are
   produced by the public gameplay model, not a backdoor in the shipping client. */
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const bundle=require('./bundle.js');
const Economy=require('../web/economy.js'),Collection=require('../web/collection.js');
const Machine=require('../web/machine.js'),Vault=require('../web/vault.js');
const file=pathToFileURL(bundle()).href;
const assets=pathToFileURL(path.resolve(__dirname,'../web/index.html')).href;
const qa=path.resolve(__dirname,'../out/qa');fs.mkdirSync(qa,{recursive:true});
const errors=[],checks=[],shots=[];
const report=(name,info)=>{checks.push({name,info});console.log('PASS',name,info||'');};
function prepared(waves,{offline=false,playing=false,all=false,untilPrestige=false}={}) {
  const now=Date.now()-(offline?3600000:0),e=Economy.create(null,now),a=Collection.create();
  for(let k=0;k<waves;k++) {
    for(const item of e.snapshot().items){
      const r=e.settle(item.id);if(r.rare){const entry=a.discover(r);if(all||entry.id==='chelyabinsk')a.claim(entry.id);}
    }
    assert.ok(e.finishClear());
    for(const id of ['press','grip','cassette','drive','auto'])while(e.buyUpgrade(id)){}
    e.setAutoRefill(false);
    if(untilPrestige&&e.snapshot().prestige.available)break;
    if(k+1<waves||playing)assert.ok(e.refill());
  }
  const engine=e.save(now),album=a.save();
  assert(Economy.valid(engine)&&Collection.consistent(engine,album));
  return {engine,album,settings:{...Vault.defaults,sound:false}};
}
function getState(p) {
  return p.evaluate(()=>Vault.open(localStorage,{
    economy:Economy.valid,collection:Collection.valid,consistent:Collection.consistent
  }).data);
}
const waitFor=(p,f,arg)=>p.waitForFunction(f,arg,{timeout:9000});
async function shot(p,name) {
  await p.waitForTimeout(270);
  await p.screenshot({path:path.join(qa,name+'.png'),animations:'disabled'});
  shots.push(name);
}
async function create(browser,w=360,h=640,d=2,{url=file,fixture=null,host=false,damaged=0}={}) {
  const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:d,
    isMobile:w<850,hasTouch:true,offline:true,locale:'ru-RU'});
  const p=await ctx.newPage();
  p.setDefaultTimeout(7000);
  p.on('pageerror',e=>{console.error('pageerror',e);errors.push(String(e));});
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('External: '+r.url());});
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await p.addInitScript(({host,raw,damaged,prefix})=>{
    if(host) {
      window.events=[];
      window.ShredHost={postMessage(s){
        const m=JSON.parse(s);window.events.push(m);
        if(m.op==='ack')queueMicrotask(()=>window.ShredNative.__receive({op:'ack',id:m.id,ok:true}));
        if(m.op==='ready'||m.op==='sync')queueMicrotask(()=>window.ShredNative.__receive({
          op:'state',paused:false,rewarded:true,interstitial:true
        }));
      }};
    }
    if(!sessionStorage.getItem('initialized')) {
      sessionStorage.setItem('initialized','yes');
      if(raw)localStorage.setItem(prefix+'1',raw);
      if(damaged>=1)localStorage.setItem(prefix+'0','broken');
      if(damaged===2)localStorage.setItem(prefix+'1','broken');
    }
  },{host,raw:fixture&&Vault.encode(fixture,1),damaged,prefix:Vault.PREFIX});
  await p.goto(url);
  await waitFor(p,()=>document.querySelector('#board')?.tabIndex===0);
  await p.evaluate(()=>document.fonts.ready);
  return p;
}
async function bounds(p,ids) {
  const bad=await p.evaluate(ids=>ids.map(id=>{
    const el=document.getElementById(id),r=el.getBoundingClientRect();
    return {id,l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height,
      over:Math.max(0,el.scrollWidth-el.clientWidth),wMax:innerWidth,hMax:innerHeight};
  }).filter(x=>x.l<-.6||x.t<-.6||x.r>x.wMax+.6||x.b>x.hMax+.6||x.h<1||x.w<1||x.over>3),ids);
  assert.deepEqual(bad,[],'Inaccessible layout: '+JSON.stringify(bad));
}
// The private photo pack is an optional extension, never a public dependency.
// Verify what the actual production painters draw, not just the preload cache.
async function banknoteArt(p) {
  if(!fs.existsSync(path.resolve(__dirname,'../web/bill-photos.js')))return;
  const checks=await p.evaluate(async()=>{
    const photos=globalThis.BanknotePhotos;
    if(!photos)throw new Error('Photo pack present but not included in the entry');
    await photos.ready;
    const result=[];
    const faces=Object.keys(photos.sources.regular).map(Number).sort((a,b)=>a-b);
    const paper=Collection.entries.filter(e=>e.kind==='paper').map(e=>e.id);
    const exhibits=Object.keys(photos.sources.exhibit);
    for(const [role,id] of [...faces.map(id=>['regular',id]),...exhibits.map(id=>['exhibit',id])]){
      const descriptor=photos.sources[role][id],texture=photos[role](id);
      if(!texture||!texture.complete||!texture.src.startsWith('data:image/'))
        throw new Error('Undecoded or non-local texture '+role+':'+id);
      if(role==='exhibit'&&!paper.includes(id))throw new Error('Not a paper exhibit: '+id);
      const [w,h]=descriptor.dimensions;
      const bytes=Uint8Array.from(atob(texture.src.split(',')[1]),ch=>ch.charCodeAt(0));
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
      if(hash!==descriptor.sha256||texture.naturalWidth!==w||texture.naturalHeight!==h)
        throw new Error('Texture identity mismatch '+role+':'+id);
      const canvas=document.createElement('canvas');canvas.width=canvas.height=300;
      const ctx=canvas.getContext('2d'),draw=ctx.drawImage.bind(ctx);
      let painted=false;
      ctx.drawImage=(source,...args)=>{
        if(source===texture){
          const crop=args.length===8?args.slice(0,4):[0,0,w,h];
          const [dw,dh]=args.length>2?args.slice(-2):[w,h];
          painted=crop.every((v,i)=>v===[0,0,w,h][i])&&dw>0&&dh>0&&Math.abs(dw/dh-w/h)<.01;
        }
        draw(source,...args);
      };
      if(role==='regular')Art.money(ctx,id,150,150,0,1,false,1);else Collection.draw(ctx,id,150,150,240);
      if(!painted)throw new Error('Missing, cropped or stretched texture '+role+':'+id);
      result.push(id);
    }
    return {faces,exhibits,drawn:result.length};
  });
  assert.deepEqual(checks.faces,[500,1000,5000,10000,50000,100000,500000]);
  for(const id of ['novgorod','snowboard','sevastopol','vladivostok','chimes','ural'])assert(checks.exhibits.includes(id),id);
  report('Offline banknote photos: SHA-256, full-frame drawing and aspect ratio',checks.drawn);
}
async function photoCards(browser) {
  if(!fs.existsSync(path.resolve(__dirname,'../web/bill-photos.js')))return;
  const wave=Math.max(...Collection.entries.map(e=>e.wave));
  const p=await create(browser,360,640,2,{fixture:prepared(wave,{all:true})});
  // Regression: the 1917 and 1923 notes are squarer than modern bills.
  // Rendering the entire source rectangle is not enough if the target canvas clips it.
  const ids=await p.evaluate(()=>{
    window.photoBounds=[];
    const original=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(src,...args){
      if(src instanceof HTMLImageElement && (this.canvas.classList.contains('detailArt')||!this.canvas.id&&this.canvas.width===240) && args.length===4) {
        const [x,y,w,h]=args,m=this.getTransform();
        const points=[[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(([x,y])=>m.transformPoint({x,y}));
        const fitted=points.every(pt=>pt.x>=-.01&&pt.y>=-.01&&pt.x<=this.canvas.width+.01&&pt.y<=this.canvas.height+.01);
        const id=Object.keys(BanknotePhotos.sources.exhibit).find(k=>BanknotePhotos.exhibit(k)===src);
        if(id)window.photoBounds.push({id,detail:this.canvas.classList.contains('detailArt'),fitted});
      }
      return original.call(this,src,...args);
    };
    return Object.keys(BanknotePhotos.sources.exhibit);
  });
  for(const id of ids){
    await p.locator('#albumBtn').tap();
    await p.locator('#exhibit-'+id).tap();
    await p.waitForSelector('.detailArt');
    const images=await p.evaluate(id=>window.photoBounds.filter(item=>item.id===id),id);
    assert(images.some(item=>item.detail)&&images.some(item=>!item.detail),'Missing album image '+id);
    assert(images.every(item=>item.fitted),'Album card clips '+id);
    await p.locator('#returnBoard').tap();
  }
  await p.context().close();report('Unlocked thumbnails and exhibit cards fit their canvases',ids.length);
}
async function inputPath(browser) {
  const p=await create(browser);
  await p.waitForTimeout(1150);
  const b=await p.locator('#board').boundingBox(),items=Machine.layout(Economy.create().snapshot());
  const pos=i=>[b.x+i.home.x*b.width/360,b.y+i.home.y*b.height/400];
  assert.equal(await p.locator('#progress').innerText(),'14/14');
  assert(!await p.isVisible('#boostBtn'));
  await shot(p,'start');
  assert.equal(items.length,14);
  assert(items.every(i=>!i.rare&&i.kind==='coin'&&[1,5,10,50].includes(i.kopecks)),
    'The starter batch is strictly kopecks, without a valuable exhibit');
  const tap=items.find(i=>i.kopecks===50),direct=items.find(i=>i.kopecks===10);
  await p.touchscreen.tap(...pos(tap));
  // A compatibility click must not consume another piece in the same touch.
  await p.locator('#board').evaluate(el=>el.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:0})));
  await waitFor(p,()=>document.querySelector('#progress').textContent==='13/14');
  const first=await getState(p);
  assert.equal(first.engine.walletKopecks,50);
  assert.equal(first.album.found.length,0);
  await p.mouse.move(...pos(direct));await p.mouse.down();await p.mouse.move(b.x+b.width*.68,b.y+b.height*.826,{steps:4});
  await p.mouse.up();
  await waitFor(p,()=>document.querySelector('#progress').textContent==='12/14');
  assert.equal((await getState(p)).engine.walletKopecks,60);
  await p.click('#shopBtn');await p.click('#buy-grip');
  const bought=await getState(p);
  assert.equal(bought.engine.walletKopecks,10);assert.equal(bought.engine.upgrades.grip,1);
  await p.click((await p.locator('#upgradeBack').isVisible())?'#upgradeBack':'#closeBtn');
  await p.focus('#board');
  await p.waitForTimeout(520);
  await p.locator('#board').evaluate(el=>el.click()); // standalone assistive activation
  await waitFor(p,()=>document.querySelector('#progress').textContent==='10/14');
  for(let i=0;i<5;i++)await p.keyboard.press('Space');
  await waitFor(p,()=>!document.querySelector('#refillBtn').hidden);
  const paid=await getState(p);
  assert.equal(paid.engine.walletKopecks,39);assert.equal(paid.engine.batchKopecks,89);
  assert.deepEqual(paid.album.found,[]);
  await p.waitForTimeout(850);await shot(p,'done');
  await p.reload();await waitFor(p,()=>!document.querySelector('#refillBtn').hidden);
  assert.equal((await getState(p)).engine.walletKopecks,39);
  await p.click('#refillBtn');await p.waitForTimeout(850);
  assert.equal(await p.locator('#wave').textContent(),'Партия 2');
  // The first exhibit travels to the tray; only the one regular coin beside
  // it pays when the new grip sends both in a single gesture.
  const second=await getState(p),snap=Economy.create(second.engine).snapshot();
  const coins=Machine.layout(snap),rare=coins.find(i=>i.rare);
  assert(rare&&rare.kind==='coin');assert.equal(snap.grip,2);
  const expectedTotal=coins.reduce((sum,i)=>sum+(i.rare?0:i.kopecks*i.stack),second.engine.walletKopecks);
  await p.touchscreen.tap(...pos(rare));
  await waitFor(p,()=>!document.querySelector('#shelfCount').hidden&&document.querySelector('#progress').textContent==='12/14');
  const afterFind=await getState(p),settled=coins.filter(i=>!afterFind.engine.remaining.includes(i.slot));
  assert.equal(settled.length,2);assert.deepEqual(afterFind.album.found,['chelyabinsk']);
  const expectedBalance=second.engine.walletKopecks+settled.find(i=>!i.rare).kopecks;
  assert.equal(afterFind.engine.walletKopecks,expectedBalance,'A find must not be sold');
  await p.reload();await waitFor(p,()=>document.querySelector('#progress').textContent==='12/14');
  await p.locator('#shelfBtn').tap(); // The top find is claimed in one gesture.
  await p.locator('#exhibit-title').waitFor();
  assert.match(await p.locator('#exhibit-title').innerText(),/Челябинск/);
  await shot(p,'exhibit');await p.click('#returnBoard');
  const afterClaim=await getState(p);
  assert.deepEqual(afterClaim.album.claimed,['chelyabinsk']);assert.equal(afterClaim.engine.walletKopecks,expectedBalance);
  await p.focus('#board');for(let i=0;i<6;i++)await p.keyboard.press('ArrowRight');
  await waitFor(p,()=>!document.querySelector('#refillBtn').hidden);
  assert.equal((await getState(p)).engine.walletKopecks,expectedTotal);
  for(let wave=3;wave<=7;wave++){
    await p.click('#refillBtn');await p.waitForTimeout(850);
    const batch=Economy.create((await getState(p)).engine).snapshot();
    assert.equal(batch.wave,wave);
    if(wave===7){
      assert(batch.items.every(i=>!i.rare&&i.kind==='paper'));
      assert.deepEqual([...new Set(batch.items.map(i=>i.kopecks))].sort((a,b)=>a-b),[500,1000]);
      break;
    }
    assert(batch.items.every(i=>i.kind==='coin'),'No paper until batch 7');
    await p.focus('#board');
    for(let k=0;k<batch.items.length;k+=batch.grip)await p.keyboard.press('Space');
    await waitFor(p,()=>!document.querySelector('#refillBtn').hidden);
  }
  await shot(p,'paper');await banknoteArt(p);
  await p.click('#settingsBtn');await p.click('#setting-sound');await p.click('#setting-reduced');
  await p.click('#setting-contrast');await p.keyboard.press('Escape');
  await p.reload();await waitFor(p,()=>document.body.classList.contains('reduced'));
  const pref=(await getState(p)).settings;
  assert.equal(pref.sound,false);assert.equal(pref.contrast,true);
  await p.context().close();
  report('Portable: kopecks only, grip for 50 kopecks, taps, drag, second-batch tray, restart, 5/10 notes after six coin batches, settings');
}
async function layout(browser) {
  const sizes=[[320,480,1],[320,568,1.5],[360,590,2],[360,640,2],[390,844,3],[412,915,2.65],[768,1024,1],[1280,720,1],[640,360,1]];
  for(const [w,h,d] of sizes) {
    const p=await create(browser,w,h,d,{url:assets});
    await p.waitForTimeout(520);
    await bounds(p,['board','wallet','stage','wave','shopBtn','albumBtn','settingsBtn','shelfBtn','progress','hint']);
    if([320,390,640].includes(w))await shot(p,'layout-'+w+'x'+h);
    for(const id of ['shopBtn','albumBtn','settingsBtn']){
      await p.click('#'+id);
      await p.locator('#sheet').evaluate(sheet=>Promise.all(sheet.getAnimations().map(animation=>animation.finished)));
      const backId=await p.locator('#upgradeBack').isVisible()?'upgradeBack':'closeBtn';
      await bounds(p,[backId,'sheetTitle','sheetBody']);
      if(w===390&&id==='shopBtn')await shot(p,'workshop');
      await p.click('#'+backId);
    }
    await p.context().close();
  }
  report('Unbundled entry: layouts and sheets',sizes.map(([w,h])=>w+'x'+h).join(', '));
}
async function restored(browser){
  const source=prepared(20,{offline:true,playing:true});
  const p=await create(browser,390,844,2,{fixture:source,damaged:1});
  await waitFor(p,()=>document.querySelector('#takeOffline')!==null);
  const prior=await getState(p);assert(prior.engine.offlineKopecks>0);
  await p.click('#takeOffline');
  const restored=await getState(p);
  assert.equal(restored.engine.walletKopecks,prior.engine.walletKopecks+prior.engine.offlineKopecks);
  assert.equal(restored.engine.offlineKopecks,0);
  await p.waitForTimeout(950);await shot(p,'large-denominations');
  await p.click('#albumBtn');await shot(p,'collection');
  await p.click('#closeBtn');await p.context().close();
  const rejected=await create(browser,360,640,1,{damaged:2});
  await waitFor(rejected,()=>document.querySelector('#repair')!==null);
  await rejected.click('#repair');await rejected.keyboard.press('Escape');await rejected.click('#closeBtn');
  assert.equal(await rejected.evaluate(prefix=>localStorage.getItem(prefix+'0'),Vault.PREFIX),'broken');
  await rejected.context().close();report('Backup restoration, one-time offline payout and corrupt-save opt-in');
}
async function promotion(browser) {
  const source=prepared(150,{untilPrestige:true,all:true});
  assert(Economy.create(source.engine).snapshot().prestige.available);
  const p=await create(browser,360,640,2,{fixture:source});
  await p.click('#shopBtn');await p.click('#openPrestige');await p.keyboard.press('Escape');
  assert.equal((await getState(p)).engine.prestigeLevel,0);
  await p.click('#openPrestige');await p.click('#confirmPrestige');
  const result=await getState(p);
  assert.equal(result.engine.prestigeLevel,1);
  assert.equal(result.engine.wave,1);assert.equal(result.engine.walletKopecks,0);
  assert.deepEqual(result.album.claimed,source.album.claimed);
  await p.reload();await waitFor(p,()=>document.querySelector('#progress')?.textContent==='14/14');
  assert.equal((await getState(p)).engine.prestigeLevel,1);
  await p.context().close();report('Confirm/cancel prestige and preserve claimed exhibits across restart');
}
async function bridge(browser){
  const source=prepared(67,{playing:true});
  const AdPolicy=require('../web/ad-policy.js');
  source.ads={...AdPolicy.create().save(),played:130000,foreground:130000};
  const p=await create(browser,360,590,2,{fixture:source,host:true});
  await waitFor(p,()=>!document.querySelector('#boostBtn').hidden);
  // The count badge deliberately hangs 3px over the key. Its 220ms pop must
  // grow inward, not into the adjacent key. Check both the peak and rest.
  const pop=await p.evaluate(async()=>{
    const el=document.getElementById('albumBadge');
    const next=document.getElementById('boostBtn');
    const previous=el.textContent;
    el.textContent='32';
    const fx=el.getAnimations().find(a=>a.animationName==='badge-in') ||
      el.animate([{transform:'none'},{transform:'scale(1.2)',offset:.65},{transform:'none'}],220);
    if(fx){fx.pause();fx.currentTime=fx.effect.getTiming().duration*.65;}
    const r=el.getBoundingClientRect(),n=next.getBoundingClientRect();
    const result={visible:r.width>0&&r.height>0,inside:r.top>=0&&r.bottom<=innerHeight,
      clear:r.right<=n.left&&document.elementFromPoint(n.x+n.width/2,n.y+n.height/2)?.closest('button')===next};
    if(fx)fx.finish();
    el.textContent=previous;
    const nav=document.querySelector('nav');
    await Promise.all(nav.getAnimations({subtree:true}).map(a=>a.finished));
    return result;
  });
  assert.deepEqual(pop,{visible:true,inside:true,clear:true},'Badge covers the adjacent video key');
  await bounds(p,['boostBtn','shopBtn','albumBtn','wallet','hint']);
  await p.click('#boostBtn');await p.click('#watchReward');
  await waitFor(p,()=>window.events.some(e=>e.op==='show'));
  const receipt='5d36033d-b529-4ab1-b1c6-fb98fedee619';
  const packet=await p.evaluate(()=>window.events.find(e=>e.op==='show'));
  assert.equal(packet.kind,'rewarded');
  await p.evaluate(({id,receipt})=>{
    ShredNative.__receive({op:'result',kind:'rewarded',id,receipt,ok:true,placement:'press_boost'});
  },{id:packet.id,receipt});
  await waitFor(p,()=>window.events.some(e=>e.op==='ack'));
  let result=await getState(p);
  assert.deepEqual(result.engine.rewards,[receipt]);
  assert(result.engine.boostRemainingMs>0);
  assert.equal(await p.evaluate(()=>window.events.find(e=>e.name==='ad_result')?.params.status),'granted');
  await p.evaluate(receipt=>ShredNative.__receive({op:'state',paused:false,receipt,receiptPlacement:'press_boost'}),receipt);
  assert.deepEqual((await getState(p)).engine.rewards,[receipt]);
  await p.evaluate(()=>ShredNative.__receive({op:'state',paused:true}));
  const pause=await getState(p);await p.waitForTimeout(560);
  await p.evaluate(()=>ShredNative.__receive({op:'state',paused:false}));
  result=await getState(p);assert.equal(result.engine.boostRemainingMs,pause.engine.boostRemainingMs);
  await p.click('#settingsBtn');assert.equal(await p.evaluate(()=>ShredNative.__back()),true);
  assert.equal(await p.evaluate(()=>ShredNative.__back()),false);
  await p.context().close();report('Synthetic native host: reward confirmation, duplicate, pause/resume, Back');
}
(async()=>{
  const launch={headless:true,args:['--disable-dev-shm-usage']};
  if(process.env.CHROME_BIN)launch.executablePath=process.env.CHROME_BIN;
  const browser=await chromium.launch(launch);
  console.log('Chromium '+browser.version());
  try{
    await inputPath(browser);await photoCards(browser);await restored(browser);await promotion(browser);
    await bridge(browser);await layout(browser);
    assert.deepEqual(errors,[]);
    fs.writeFileSync(path.join(qa,'report.json'),JSON.stringify({chromium:browser.version(),checks,shots,errors},null,2)+'\n');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
