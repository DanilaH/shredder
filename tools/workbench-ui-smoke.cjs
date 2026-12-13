'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright'),E=require('../web/economy.js'),M=require('../web/machine.js');
const root=path.resolve(__dirname,'..');
const url=pathToFileURL(path.join(root,'out/shredder.html')).href;
const read=p=>p.evaluate(()=>Vault.open(localStorage,{economy:Economy.valid,collection:Collection.valid,consistent:Collection.consistent}).data);
const boot=p=>p.waitForFunction(()=>!document.querySelector('#game').inert&&document.querySelector('#board').tabIndex===0);
const amount=(p,x)=>p.waitForFunction(x=>document.querySelector('#wallet').textContent===x,x);
const progress=(p,x)=>p.waitForFunction(x=>document.querySelector('#progress').textContent===x,x);
const ready=p=>p.waitForFunction(()=>!document.querySelector('#refillBtn').hidden);
const btn=(p,id)=>p.locator('#'+id);
const screenshot=(p,width,label)=>p.screenshot({path:path.join(root,'out',width+'-'+label+'.png')});
const cap=async(p,width,height,selector)=>{
  const value=await p.locator(selector).boundingBox();
  assert(value&&value.x>=0&&value.y>=0&&value.x+value.width<=width+.1&&value.y+value.height<=height+.1,[selector,JSON.stringify(value),width,height].join(' '));
  return value;
};
function coordinate(b,x,y){return {x:b.x+b.width*x/360,y:b.y+b.height*y/400}}
function screenTap(p,b,item){const {x,y}=coordinate(b,item.home.x,item.home.y);return p.touchscreen.tap(x,y)}
async function screenDrag(p,b,item){
  const from=coordinate(b,item.home.x,item.home.y),to=coordinate(b,245,334),id=1;
  const cdp=await p.context().newCDPSession(p);
  try {
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...from,id}]});
    for(let i=1;i<=6;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:from.x+(to.x-from.x)*i/6,y:from.y+(to.y-from.y)*i/6,id}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }finally{await cdp.detach()}
}
async function clearGroup(p,b,saved){
  const state=E.create(saved.engine).snapshot();
  for(const item of M.layout(state))await screenTap(p,b,item);
  await ready(p);
}
async function caseFor(browser,width,height,reducedMotion){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:2,isMobile:true,hasTouch:true,offline:true,reducedMotion,locale:'ru-RU'});
  p.setDefaultTimeout(12000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url);await boot(p);await p.waitForTimeout(610);
  const initial=await cap(p,width,height,'#board');
  const baseline=width===320?[275,306]:[348,387];
  assert(initial.width>baseline[0]+1&&initial.height>baseline[1]+1,JSON.stringify(initial));
  for(const id of ['shopBtn','albumBtn','settingsBtn']){
    const box=await cap(p,width,height,'#'+id);assert(box.width>=48&&box.height>=48);
  }
  const meter=await cap(p,width,height,'.meter');assert(meter.width<=146&&meter.height===36);
  assert.equal(await p.locator('#shopBtn[data-affordable]').count(),0);
  assert.equal(await p.locator('#sheet:visible').count(),0);
  await screenshot(p,width,'fresh');

  const first=M.layout(E.create().snapshot()),fifty=first.find(i=>i.kopecks===50);
  await screenTap(p,initial,fifty);
  await amount(p,'50 коп.');
  assert.equal((await read(p)).engine.remaining.length,13);
  assert.equal(await btn(p,'shopOffer').textContent(),'Захват ×2 · 50 коп.');
  assert.equal(await p.locator('#shopBtn[data-affordable]').count(),1);
  if(reducedMotion==='reduce')assert.equal(await btn(p,'cashGlint').evaluate(el=>el.getAnimations().length),0);
  for(const item of first.filter(i=>i!==fifty))await screenTap(p,initial,item);
  await ready(p);await amount(p,'89 коп.');
  assert.equal(await btn(p,'shopOffer').textContent(),'Захват ×2 · 50 коп.');
  assert.equal((await read(p)).engine.walletKopecks,89);
  await screenshot(p,width,'affordable');

  await btn(p,'shopBtn').tap();assert.equal(await btn(p,'sheetTitle').textContent(),'Улучшения');
  await p.locator('#sheet').evaluate(sheet=>Promise.all(sheet.getAnimations().map(a=>a.finished.catch(()=>{}))));
  assert.equal((await read(p)).engine.walletKopecks,89);
  assert.equal(await p.locator('[data-state="ready"]').count(),1);
  assert.equal(await p.locator('[data-state="short"]').count(),2);
  assert.equal(await p.locator('[data-state="locked"]').count(),2);
  assert.match(await p.locator('[data-state="ready"]').innerText(),/Бери 2 за раз вместо 1[\s\S]*Купить[\s\S]*50 коп\./);
  assert.match(await p.locator('[data-state="short"]').last().innerText(),/Не хватает 23,11 ₽/);
  assert.match(await p.locator('[data-state="locked"]').first().innerText(),/После партии 4/);
  assert.equal(await btn(p,'buy-drive').isDisabled(),true);
  for(const id of ['buy-grip','upgradeBack','closeBtn']){
    const box=await cap(p,width,height,'#'+id);assert(box.width>=48&&box.height>=48);
  }
  assert.equal(await p.evaluate(()=>document.activeElement.id),'closeBtn');
  await screenshot(p,width,'shop');
  await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.id),'buy-grip');
  await p.keyboard.press('Shift+Tab');assert.equal(await p.evaluate(()=>document.activeElement.id),'closeBtn');
  await p.keyboard.press('Shift+Tab');assert.equal(await p.evaluate(()=>document.activeElement.id),'upgradeBack');
  await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.id),'closeBtn');

  await btn(p,'buy-grip').tap();
  const paid=await read(p);
  assert.equal(paid.engine.walletKopecks,39);
  assert.equal(paid.engine.upgrades.grip,1);
  assert.equal(await p.locator('.upgrade-checkout .amount').textContent(),'39 коп.');
  assert.match(await btn(p,'upgrade-receipt').textContent(),/Куплено: по 2 за раз/);
  assert.match(await p.locator('.upgrade-row').first().innerText(),/После партии 3/);
  assert.equal(await p.locator('#shopBtn[data-affordable]').count(),0);
  await screenshot(p,width,'bought');
  await btn(p,'upgradeBack').tap();
  assert.equal(await p.evaluate(()=>document.activeElement.id),'shopBtn');
  assert.equal(await p.locator('#sheet:visible').count(),0);
  assert.deepEqual(await btn(p,'board').boundingBox(),initial);
  await p.reload();await boot(p);await ready(p);await amount(p,'39 коп.');
  assert.equal((await read(p)).engine.upgrades.grip,1);

  await btn(p,'refillBtn').tap();await p.waitForTimeout(600);
  const second=await read(p);
  const items=M.layout(E.create(second.engine).snapshot());
  await screenDrag(p,initial,items.find(i=>i.rare));
  await progress(p,'12/14');
  const moved=await read(p);
  assert.equal(moved.engine.remaining.length,12);
  assert.deepEqual(moved.album.found,['chelyabinsk']);
  await p.reload();await boot(p);await progress(p,'12/14');
  const reloaded=await read(p);
  assert.equal(reloaded.engine.walletKopecks,moved.engine.walletKopecks);
  assert.equal(reloaded.engine.remaining.length,12);

  // No seeded money or fake tap handlers: finish six further batches with actual touches.
  for(let wave=2;wave<=7;wave++) {
    if(wave>2){await btn(p,'refillBtn').tap();await p.waitForTimeout(620)}
    const current=await read(p);assert.equal(current.engine.wave,wave);
    await clearGroup(p,initial,current);
    const after=await read(p),s=E.create(after.engine).snapshot(),offer=s.offers.find(o=>o.available);
    if(offer){
      assert.equal(await p.locator('#shopBtn[data-affordable]').count(),1);
      assert.match(await btn(p,'shopOffer').textContent(),new RegExp('^'+offer.name));
    }
    if(wave===3||wave===7) {
      await btn(p,'shopBtn').tap();
      assert.equal(await btn(p,'attachments').count(),1);
      assert.equal(await p.locator('.upgrade-row[data-state="ready"]').count(),s.offers.filter(o=>o.available).length);
      await screenshot(p,width,'shop-wave'+wave);
      await p.keyboard.press('Escape');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'shopBtn');
    }
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({width,height,baseline,board:[initial.width,initial.height],meter:[meter.width,meter.height],paid:paid.engine.walletKopecks,proof:'real taps, shop, keyboard focus trap, reload, two items from one touch drag, actual waves 3–7'}));
  await p.context().close();
}
(async()=>{
  const browser=await chromium.launch({headless:true, executablePath:process.env.CHROME_BIN});
  try{await Promise.all([caseFor(browser,320,480,'reduce'),caseFor(browser,360,720,'no-preference')])}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
