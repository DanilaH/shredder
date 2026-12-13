'use strict';
const assert=require('node:assert/strict'), path=require('node:path'), fs=require('node:fs');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const E=require('../web/economy.js'),A=require('../web/collection.js'),V=require('../web/vault.js');
const url=pathToFileURL(path.resolve(process.argv[2]||require('./bundle.js')())).href;
const out=path.resolve(__dirname,'../out/tray-shake');fs.mkdirSync(out,{recursive:true});
function fixture(reduced){
 const e=E.create(),a=A.create();
 while(e.snapshot().lifetimeWave<4){
  for(const i of e.snapshot().items){const cut=e.settle(i.id);if(cut.rare)a.discover(cut);}
  assert(e.finishClear());assert(e.refill());
 }
 return {engine:e.save(),album:a.save(),settings:{...V.defaults,sound:false,reduced}};
}
async function spawn(browser,reduced) {
 const c=await browser.newContext({viewport:{width:320,height:480},deviceScaleFactor:2,isMobile:true,hasTouch:true,offline:true});
 const p=await c.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
 p.setDefaultTimeout(7000);
 await p.addInitScript(({key,raw})=>{
  localStorage.setItem(key,raw);
  window.framesMeasured=[];window.hits=[];window.autoPause=false;window.auditOverlap=false;
  let m, machineAPI, artAPI, flight;
  const b=()=>document.querySelector('#board'),s=()=>document.querySelector('#shelfBtn');
  const box=el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height];};
  const matrix=el=>{const t=new DOMMatrixReadOnly(getComputedStyle(el).transform);return [t.m41,t.m42];};
  function trace(ctx,before,boardMeasure) {
    const btn=s(), stack=document.querySelector('#shelfArt'), badge=document.querySelector('#shelfCount');
    if(!m||!stack)return;
    const [,,bw,bh]=boardMeasure;
    const f={t:m.time,hit:hits.length,board:[before.e*bw/ctx.canvas.width,before.f*bh/ctx.canvas.height],
      pile:matrix(stack),button:box(btn),badge:badge.hidden?null:box(badge),focus:document.activeElement.id};
    const fEl=document.querySelector('.trayFlight');
    if(fEl&&flight){
      const q=Math.max(0,Math.min(1,(m.time-flight.at)/680)),t=q*q*(3-2*q),lift=4*q*(1-q);
      const expected=[flight.sx+(flight.tx-flight.sx)*t-40,flight.sy+(flight.ty-flight.sy)*q-lift*flight.arc-40];
      f.flight=matrix(fEl).map((x,i)=>x-expected[i]);
    }
    framesMeasured.push(f);
    if(autoPause&&(f.board[0]||f.board[1])){
      autoPause=false;window.pausedAt=f;
      dispatchEvent(new Event('pagehide'));
      window.neutralAtHide=matrix(stack);
    }
  }
  Object.defineProperty(window,'Machine',{configurable:true,get(){return machineAPI},set(target){
   machineAPI={...target,create(engine,album,timing,handler,tools){
    m=target.create(engine,album,timing,(kind,e)=>{
      if(kind==='cut'){
       hits.push({id:e.item.id,kopecks:e.kopecks,rare:e.rare,time:m.time,route:e.item.route.name});
       if(e.rare){
        const r=b().getBoundingClientRect(),t=s().getBoundingClientRect();
        flight={at:m.time,sx:r.left+e.item.route.targetX*r.width/360,sy:r.top+r.height*.835,
          tx:t.left+t.width/2,ty:t.top+t.height*.45,arc:Math.min(136,r.height*.265)};
       }
      }
      const result=handler(kind,e);
      // Exercise the real keyboard route in the renderer, without three
      // host-side mouse round trips consuming this 680ms flight window.
      if(kind==='cut'&&e.rare&&window.auditOverlap){
        window.auditOverlap=false;
        queueMicrotask(()=>document.body.dispatchEvent(new KeyboardEvent('keydown',{
          key:'Enter',bubbles:true,cancelable:true
        })));
      }
      return result;
    },tools);window.m=m;return m;
   }};
  }});
  Object.defineProperty(window,'Art',{configurable:true,get(){return artAPI},set(target){
   artAPI={...target,board(ctx,...args){
    if(ctx.canvas.id==='board'){
      const tx=ctx.getTransform(),r=box(ctx.canvas);
      queueMicrotask(()=>trace(ctx,tx,r));
    }
    return target.board(ctx,...args);
   }};
  }});
 },{key:V.PREFIX+'1',raw:V.encode(fixture(reduced),1)});
 await p.goto(url);await p.waitForFunction(()=>window.m?.ready);
 return {p,c,errors};
}
async function send(p,wantRare,cutNumber){
 const point=await p.evaluate(wantRare=>{
  const items=m.items.filter(i=>!i.route), rare=items.find(i=>i.rare);
  const item=wantRare?rare:items.find(i=>!i.rare&&(!rare||!Machine.hit(rare,i.home,10)));
  const r=document.querySelector('#board').getBoundingClientRect();
  return [r.x+item.home.x*r.width/360,r.y+item.home.y*r.height/400,r.x+r.width*.72,r.y+r.height*.83];
 },wantRare);
 // Focus before dispatch: a remote focus round trip after pointerup may
 // complete after the 82ms impact window on a slow headless runner.
 await p.locator('#shelfBtn').focus();
 await p.mouse.move(point[0],point[1]);await p.mouse.down();
 await p.mouse.move(point[2],point[3],{steps:1});await p.mouse.up();
 await p.waitForFunction(n=>window.hits.length>=n,cutNumber);
}
function closePair(a,b,e=.014){assert(a&&b&&a.every((v,i)=>Math.abs(v-b[i])<=e),JSON.stringify({a,b,e}));}
function still(x){return x.every(n=>Math.abs(n)<.0001);}
function stats(p){return p.evaluate(()=>Vault.open(localStorage,{
 economy:Economy.valid,collection:Collection.valid,consistent:Collection.consistent}).data);}
async function testShot(browser,reduced){
 const {p,c,errors}=await spawn(browser,reduced);
 const before=await stats(p);assert.equal(before.album.found.length,1);
 await send(p,false,1);await p.waitForTimeout(120);
 const one=await stats(p), firstHit=await p.evaluate(()=>hits[0]);
 assert(!firstHit.rare&&firstHit.route==='direct');
 assert.equal(one.engine.walletKopecks,before.engine.walletKopecks+firstHit.kopecks);
 assert.equal(one.engine.remaining.length,before.engine.remaining.length-1);
 if(!reduced)await p.evaluate(()=>{window.auditOverlap=true;});
 await send(p,true,2);
 if(!reduced){
  await p.waitForFunction(()=>window.hits.length>=3);
  await p.waitForSelector('.trayFlight',{state:'detached'});
 }
 await p.waitForFunction(()=>document.querySelector('#shelfCount').textContent==='2');
 const probe=await p.evaluate(()=>({live:framesMeasured.slice(),hits:hits.slice()}));
 const moving=probe.live.filter(f=>!still(f.board));
 const neutral=probe.live.find(f=>f.hit===1&&f.t>probe.hits[0].time+82);
 assert(neutral&&still(neutral.board)&&still(neutral.pile));
 const button=probe.live.at(-1).button;
 for(const f of probe.live)closePair(f.button,button,0.001);
 if(reduced){
  assert.equal(moving.length,0);assert(probe.live.every(f=>still(f.pile)&&!f.flight));
 }else{
  assert(moving.some(f=>f.hit===1&&f.focus==='shelfBtn'));
  assert(moving.some(f=>f.hit===2&&f.flight));assert(moving.some(f=>f.hit===3&&f.flight));
  for(const f of moving){
   closePair(f.board,f.pile);
   if(f.flight)closePair(f.board,f.flight);
  }
  const stableBadge=probe.live.find(f=>f.hit===1&&f.badge&&still(f.board)).badge;
  const shakeBadge=moving.find(f=>f.hit===1&&f.badge).badge;closePair(shakeBadge,stableBadge,.001);
  // Pause on a nonzero sample, not at rest. The foreground reset
  // must repaint and clear both projections without waiting for RAF.
  await p.evaluate(()=>{window.autoPause=true;});
  await send(p,false,4);await p.waitForFunction(()=>!!window.neutralAtHide);
  const hidden=await p.evaluate(()=>({trace:pausedAt,art:neutralAtHide,frame:framesMeasured.at(-1)}));
  assert(!still(hidden.trace.board));assert(still(hidden.art));assert(still(hidden.frame.board));
  await p.evaluate(()=>dispatchEvent(new Event('pageshow')));
 }
 const beforeClaim=await stats(p),count=beforeClaim.album.found.length;
 await p.locator('#shelfBtn').tap();await p.waitForSelector('#returnBoard');
 const after=await stats(p);assert.equal(after.album.found.length,count);
 assert.deepEqual(after.album.claimed,[beforeClaim.album.found.at(-1)]);
 await p.locator('#returnBoard').tap();
 assert.equal(Number(await p.locator('#shelfCount').textContent()),count-1);
 assert.deepEqual(errors,[]);await c.close();
 return {reduced,viewport:'320x480 @2',movementSamples:moving,neutral,ordinary:probe.hits.filter(e=>!e.rare),claimed:after.album.claimed};
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--disable-dev-shm-usage']});
 try{
  const results=[await testShot(browser,false),await testShot(browser,true)];
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));
  for(const r of results)console.log('PASS',r.viewport,'reduced='+r.reduced,'samples='+r.movementSamples.length,'claims='+r.claimed.join(','));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
