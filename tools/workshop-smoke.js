'use strict';
const {chromium}=require('playwright'),build=require('./bundle.js');
const {pathToFileURL}=require('node:url');
const A=require('node:assert/strict'), path=require('node:path');
async function test(){
  const html=process.argv[2]||build();
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:360,height:640},hasTouch:true,isMobile:true,offline:true,deviceScaleFactor:1,locale:'ru-RU'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
    page.setDefaultTimeout(6000);
    await page.goto(pathToFileURL(html).href);
    await page.waitForFunction(()=>globalThis.RouteWorkshop&&document.getElementById('stage').textContent==='Копейки');
    const read=()=>page.evaluate(()=>Vault.open(localStorage,{economy:Economy.valid,collection:Collection.valid,consistent:Collection.consistent}).data);
    const game=page.locator('#board'),more=page.locator('#refillBtn');
    async function clear(route='Enter') {
      await game.focus();
      for(let i=0;i<14;i++)await page.keyboard.press(route);
      await more.waitFor({state:'visible'});
    }
    async function issue(){
      await more.tap();await more.waitFor({state:'hidden'});
      await page.waitForTimeout(550);
    }
    await page.waitForTimeout(560);
    await clear();A.equal((await read()).engine.walletKopecks,89);
    await issue();await clear();A.equal((await read()).album.found.length,1);await issue();
    const items=await page.evaluate(()=>{
      const data=Vault.open(localStorage,{economy:Economy.valid,collection:Collection.valid,consistent:Collection.consistent}).data;
      return Machine.layout(Economy.create(data.engine).snapshot()).map(x=>x.home);
    });
    const b=await game.boundingBox();
    const p=({x,y})=>[b.x+b.width*x/360,b.y+b.height*y/400];
    await page.mouse.move(...p(items[0]));await page.mouse.down();
    await page.mouse.move(...p(items[1]),{steps:7});
    await page.mouse.move(...p({x:230,y:335}),{steps:9});await page.mouse.up();
    await page.waitForTimeout(450);
    A.equal((await read()).engine.remaining.length,12);
    await clear();
    const saved=await read();
    A.equal(saved.tools.earned,1);
    await page.locator('#shopBtn').tap();await page.locator('#attachments').tap();
    await page.locator('#fit-brush').tap();
    A.deepEqual((await read()).tools.owned,['brush']);
    for (const [w,h] of [[320,568],[360,640],[412,880]]) {
      await page.setViewportSize({width:w,height:h});
      const overflow=await page.evaluate(()=>[...document.querySelectorAll('#sheetBody,#sheetBody .row,#sheetBody .rowMain,#sheetBody button,#sheetTitle')]
        .filter(x=>x.scrollWidth>x.clientWidth+2).map(x=>x.innerText));
      A.deepEqual(overflow,[]);
    }
    await page.setViewportSize({width:360,height:640});
    await page.screenshot({path:path.join(__dirname,'..','out','attachments.png')});
    await page.reload();await more.waitFor({state:'visible'});
    A.deepEqual((await read()).tools.owned,['brush']);
    for(let i=4;i<7;i++){await issue();await clear();}
    await issue();
    A.equal((await read()).engine.wave,7);
    A.equal(await page.locator('#wheelGauge').isVisible(),true);
    await game.focus();
    for(let i=0;i<12;i++)await page.keyboard.press('ArrowRight');
    await more.waitFor({state:'visible'});
    const after=await read();A.equal(after.engine.remaining.length,0);
    A.equal(after.tools.heat,0);A.equal(after.engine.batchKopecks,10500);
    A.deepEqual(after.album.found,['chelyabinsk','kostroma']);
    // The public SKU intentionally has no Atlas dataset. The exact same
    // behavior is required in the optional private Atlas-enabled SKU.
    if(await page.evaluate(()=>Boolean(globalThis.CatalogRuntime))) A.deepEqual(after.atlas?.found,[]);
    else A.equal(after.atlas,undefined);
    A.deepEqual(errors,[]);
    console.log('OFFLINE PASS · mouse sweep ×2 → order → attachment purchased → reload → 12 belt items + 2 free feeds ·',JSON.stringify({wave:after.engine.wave,claimed:after.album.claimed,pending:after.album.found}));
  }finally{await browser.close();}
}
test().catch(e=>{console.error(e);process.exitCode=1;});
