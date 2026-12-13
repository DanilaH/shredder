'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), {pathToFileURL}=require('node:url');
const E=require('../web/economy.js'),A=require('../web/collection.js'),V=require('../web/vault.js');
const file=process.argv[2]||require('./bundle.js')(), url=pathToFileURL(path.resolve(file)).href;
const qa=path.resolve(__dirname,'../out/belt');fs.mkdirSync(qa,{recursive:true});
function fixture(wave,reduced){
  const e=E.create(), a=A.create();
  for(let w=1;w<wave;w++){
    for(const i of e.snapshot().items){const t=e.settle(i.id);if(t.rare)a.discover(t);}
    assert.ok(e.finishClear());assert.ok(e.refill());
  }
  return {engine:e.save(),album:a.save(),settings:{...V.defaults,sound:false,reduced}};
}
async function run(browser,width,height,wave,reduced){
  const c=await browser.newContext({viewport:{width,height},deviceScaleFactor:2,isMobile:true,hasTouch:true,offline:true,reducedMotion:reduced?'reduce':'no-preference'});
  const p=await c.newPage(), failures=[];p.on('pageerror',e=>failures.push(String(e)));
  p.on('request',r=>{if(/^https?:/.test(r.url()))failures.push(r.url());});
  p.setDefaultTimeout(8000);
  await p.addInitScript(({prefix,data,reduced})=>{
    if(!sessionStorage.init){
      sessionStorage.init='1';localStorage.setItem(prefix+'1',data);
    }
    window.cuts=[];
    let m,api;
    function sample(){
      if(m)for(const i of m.items){
        if(i.route&&m.time<i.route.arrival) {
          (window.samples[i.id]||=[]).push({q:(m.time-i.route.startTime)/(i.route.arrival-i.route.startTime),...m.pose(i,reduced)});
        }
      }
      requestAnimationFrame(sample);
    }
    window.samples={};requestAnimationFrame(sample);
    Object.defineProperty(window,'Machine',{configurable:true,get(){return api;},set(a){
      api={...a,create(engine,album,timing,original,tools){
        m=a.create(engine,album,timing,(type,e)=>{
          if(type==='cut')cuts.push({id:e.item.id,route:e.item.route.name,x:e.item.route.targetX,hop:e.item.route.hop,travel:e.item.route.arrival-e.item.route.startTime,kind:e.item.kind,kopecks:e.kopecks,left:m.state.remaining,wallet:m.state.walletKopecks});
          return original(type,e);
        },tools);window.transport=m;return m;
      }};
    }});
  },{prefix:V.PREFIX,data:V.encode(fixture(wave,reduced),1),reduced});
  await p.goto(url);await p.waitForFunction(()=>window.transport?.ready);
  const b=await p.locator('#board').boundingBox();
  const wx=x=>b.x+x*b.width/360, wy=y=>b.y+y*b.height/400;
  const baseline=await p.evaluate(()=>({wallet:transport.state.walletKopecks,left:transport.state.remaining}));
  async function send(i,direct=false){
    const from=await p.evaluate(()=>{const rem=transport.items.filter(x=>!x.route),rare=rem.find(i=>i.rare);return (rem.find(i=>!i.rare&&(!rare||!Machine.hit(rare,i.home,10)))||rem.at(-1)).home;});
    await p.mouse.move(wx(from.x),wy(from.y));await p.mouse.down();
    await p.mouse.move(wx(direct?240:310),wy(direct?333:160),{steps:1});await p.mouse.up();
    await p.waitForFunction(i=>cuts.length===i+1,i);
  }
  const n=6;
  for(let i=0;i<n;i++){
    await send(i);
    if(i===0){
      await p.waitForTimeout(reduced?90:149);
      await p.screenshot({path:path.join(qa,'credit-'+width+'.png')});
    }
  }
  await send(n,true);
  const observed=await p.evaluate(()=>({cuts,samples}));
  const charges=observed.cuts.slice(0,n), last=observed.cuts.at(-1);
  assert(charges.every(x=>x.route==='belt'&&Math.abs(x.travel-1150)<.001),JSON.stringify(charges));
  assert.equal(last.route,'direct');assert(Math.abs(last.travel-240)<.001);assert(Math.abs(last.x-230)<1.1);assert(!last.hop);
  const xs=charges.map(x=>x.x);
  assert(new Set(xs).size>=4&&charges.every((x,i)=>!i||Math.abs(x.x-charges[i-1].x)>=18));
  assert(new Set(charges.map(x=>x.hop.flex)).size===n);
  assert(new Set(charges.map(x=>x.hop.growth)).size===n);
  assert(charges.some(x=>x.hop.tilt<0)&&charges.some(x=>x.hop.tilt>0));
  for(const hit of charges){
    const min=hit.kind==='coin'?189:207,max=hit.kind==='coin'?322:304;
    assert(hit.x>=min&&hit.x<=max);
    const frames=observed.samples[hit.id].filter(s=>s.q>hit.hop.from);
    assert(frames.length>=4);
    if(reduced){
      assert(frames.every(s=>s.y>=299&&s.angle===0&&Math.abs(s.size-.88)<.001));
      assert(frames.every((s,i)=>i===0||s.y>=frames[i-1].y));
    }else{
      assert(Math.min(...frames.map(s=>s.y))<291);
      assert(frames.some(s=>Math.abs(s.angle)>.1));
    }
    const final=frames.at(-1);
    assert(Math.abs(final.x-hit.x)<19);
  }
  assert.equal(last.wallet,baseline.wallet+observed.cuts.reduce((s,x)=>s+x.kopecks,0));
  assert.equal(last.left,baseline.left-observed.cuts.length);
  assert.equal(await p.locator('#wallet').textContent(),E.money(last.wallet));
  // Reload before another bite: the item stays unpaid and present in the pit.
  const from=await p.evaluate(()=>{const rem=transport.items.filter(x=>!x.route),rare=rem.find(i=>i.rare);return (rem.find(i=>!i.rare&&(!rare||!Machine.hit(rare,i.home,10)))||rem.at(-1)).home;});
  await p.touchscreen.tap(wx(from.x),wy(from.y));
  await p.waitForFunction(()=>transport.queue===1);await p.reload();
  await p.waitForFunction(()=>window.transport?.ready);
  assert.deepEqual(await p.evaluate(()=>({wallet:transport.state.walletKopecks,left:transport.state.remaining,queue:transport.queue})),{wallet:last.wallet,left:last.left,queue:0});
  await send(0);await p.waitForTimeout(100);
  assert.equal(await p.evaluate(()=>transport.state.remaining),last.left-1);
  assert(!failures.length,failures.join('\n'));await c.close();
  return {width,height,wave,reduced,route:'6 belt true pointer drags; 1 cutter drag; interrupted then repeated real tap',xs,
    visibleFrames:charges.map(x=>observed.samples[x.id].length),kopekLedger:last.wallet,remaining:last.left};
}
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROME_BIN||process.env.CHROMIUM_PATH||undefined,args:['--disable-dev-shm-usage']});
  try{
    const results=await Promise.all([run(b,320,480,1,false),run(b,360,720,8,true)]);
    fs.writeFileSync(path.join(qa,'results.json'),JSON.stringify(results,null,2));
    results.forEach(r=>console.log('PASS',JSON.stringify(r)));
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
