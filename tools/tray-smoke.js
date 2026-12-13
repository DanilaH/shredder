'use strict';
// Offline, public input paths, model-produced checkpoints. Pass an HTML file to
// verify a particular downloadable build rather than starting a local server.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const E=require('../web/economy.js'),A=require('../web/collection.js');
const M=require('../web/machine.js'),V=require('../web/vault.js');
const input=process.argv[2]||require('./bundle.js')(),url=pathToFileURL(path.resolve(input)).href;
const dir=path.resolve(__dirname,'../out/tray');fs.mkdirSync(dir,{recursive:true});
const failures=[],log=[];
function checkpoint(wave,reduced=false){
  const e=E.create(),a=A.create();
  for(let k=1;k<wave;k++){
    for(const item of e.snapshot().items) {
      const cut=e.settle(item.id);if(cut.rare)a.discover(cut);
    }
    assert.ok(e.finishClear());assert.ok(e.refill());
  }
  const engine=e.save(),album=a.save();
  assert.ok(E.valid(engine)&&A.consistent(engine,album));
  return {engine,album,settings:{...V.defaults,sound:false,reduced}};
}
function state(p){return p.evaluate(()=>Vault.open(localStorage,{economy:Economy.valid,collection:Collection.valid,consistent:Collection.consistent}).data);}
async function pageFor(browser,width,height,fixture){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:2,isMobile:true,offline:true,hasTouch:true,locale:'ru-RU'});
  const p=await context.newPage();p.setDefaultTimeout(8000);
  p.on('pageerror',err=>{console.error(err);failures.push(err.message);});
  p.on('request',r=>{if(/^https?:/.test(r.url()))failures.push(r.url());});
  await p.addInitScript(({key,data})=>{
    if(!sessionStorage.started){
      sessionStorage.started='true';
      localStorage.setItem(key,data);
    }
    window.arc=[];
    function sample(){
      const flight=document.querySelector('.trayFlight');
      if(flight){
        const box=flight.getBoundingClientRect();
        window.arc.push({x:box.x+box.width/2,y:box.y+box.height/2});
      }
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  },{key:V.PREFIX+'1',data:V.encode(fixture,1)});
  await p.goto(url);await p.waitForFunction(()=>document.querySelector('#board')?.tabIndex===0);
  await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(625);
  return p;
}
async function bounds(p){
  const b=await p.locator('#board').boundingBox(),s=await p.locator('#shelfBtn').boundingBox();
  assert.ok(s.height>=44&&s.width>=44&&s.x>=b.x&&s.x+s.width<b.x+152*b.width/360);
  assert.ok(s.y>b.y+310*b.height/400 && s.y+s.height<=b.y+b.height+1);
  assert.equal(await p.locator('#shelfBtn').count(),1);
  return {b,s};
}
async function run(browser,route,width,height,wave,reduced=false,reloadInFlight=false){
  const fixture=checkpoint(wave,reduced),p=await pageFor(browser,width,height,fixture);
  const {b,s}=await bounds(p),piece=M.layout(E.create(fixture.engine).snapshot()).find(i=>i.rare);
  assert.ok(piece,'rare pickup in fixture wave '+wave);
  const sx=b.x+piece.home.x*b.width/360,sy=b.y+piece.home.y*b.height/400;
  const pending=fixture.album.found.length;
  if(!pending)await p.screenshot({path:path.join(dir,route+'-empty.png')});
  if(route==='belt')await p.touchscreen.tap(sx,sy);
  else{
    await p.mouse.move(sx,sy);await p.mouse.down();
    await p.mouse.move(b.x+.68*b.width,b.y+.826*b.height,{steps:7});await p.mouse.up();
  }
  if(!reduced){
    await p.waitForFunction(()=>window.arc.length>0);
    assert.equal(await p.locator('#shelfCount').evaluate(n=>n.hidden?0:Number(n.textContent)),pending);
    if(reloadInFlight)await p.reload();
    else{
      await p.waitForTimeout(190);
      await p.screenshot({path:path.join(dir,route+'-flight.png')});
    }
  }
  await p.waitForFunction(n=>{const c=document.querySelector('#shelfCount');return !c.hidden&&Number(c.textContent)===n;},pending+1);
  await p.waitForTimeout(100);
  const arc=await p.evaluate(()=>window.arc);
  if(reduced||reloadInFlight)assert.equal(arc.length,0);
  else{
    const first=arc[0],last=arc.at(-1),peak=Math.min(...arc.map(q=>q.y));
    assert.ok(first.x>b.x+152*b.width/360&&first.x<b.x+b.width);
    assert.ok(first.y>b.y+.73*b.height&&first.y<b.y+.89*b.height);
    assert.ok(peak<first.y-b.height*.12);
    assert.ok(Math.abs(last.x-(s.x+s.width/2))<s.width*.22&&Math.abs(last.y-(s.y+s.height*.45))<s.height*.45);
  }
  assert.equal(await p.locator('.trayFlight').count(),0);
  const after=await state(p);
  assert.equal(after.album.found.length,pending+1);assert.equal(after.album.claimed.length,0);
  const name=route+'-'+width+(reduced?'-reduced':reloadInFlight?'-reload':'');
  await p.screenshot({path:path.join(dir,name+'-pile.png')});
  await p.locator('#shelfBtn').tap();
  await p.waitForSelector('#returnBoard');
  const claimed=await state(p);
  assert.deepEqual(claimed.album.claimed,[after.album.found.at(-1)]);
  assert.equal(claimed.engine.walletKopecks,fixture.engine.walletKopecks);
  await p.locator('#returnBoard').tap();
  await p.reload();await p.waitForFunction(()=>document.querySelector('#board')?.tabIndex===0);
  assert.deepEqual((await state(p)).album,claimed.album);
  if(pending){
    assert.equal(await p.locator('#shelfCount').textContent(),String(pending));
    await p.locator('#shelfBtn').focus();await p.keyboard.press('Enter');await p.waitForSelector('#returnBoard');
    assert.deepEqual((await state(p)).album.claimed,[after.album.found.at(-1),after.album.found.at(-2)]);
  }else assert.ok(await p.locator('#shelfCount').isHidden());
  const result={name,wave,pending,frames:arc.length,first:arc[0],apex:arc.length?Math.min(...arc.map(q=>q.y)):null,last:arc.at(-1),tray:s};
  log.push(result);console.log('PASS',JSON.stringify(result));await p.context().close();
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--disable-dev-shm-usage']});
  try{
    await run(browser,'belt',360,720,2);
    await run(browser,'direct',320,480,8);
    await run(browser,'direct',390,844,43,true);
    await run(browser,'belt',640,360,4,false,true);
    assert.deepEqual(failures,[]);
    fs.writeFileSync(path.join(dir,'results.json'),JSON.stringify(log,null,2));
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
