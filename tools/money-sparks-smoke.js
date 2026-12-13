'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const E=require('../web/economy.js'),A=require('../web/collection.js'),V=require('../web/vault.js');
const file=process.argv[2]||require('./bundle.js')(),baseline=process.argv[3];
const folder=path.resolve(__dirname,'../out/money-sparks');fs.mkdirSync(folder,{recursive:true});
function fixture(wave,reduced){
 const e=E.create(),a=A.create();
 while(e.snapshot().lifetimeWave<wave){
  for(const x of e.snapshot().items){const r=e.settle(x.id);if(r.rare)a.discover(r);}
  assert(e.finishClear());assert(e.refill());
 }
 return {engine:e.save(),album:a.save(),settings:{...V.defaults,sound:false,reduced}};
}
async function run(browser,width,height,wave,reduced,asset=file,before=false){
 const c=await browser.newContext({viewport:{width,height},deviceScaleFactor:2,isMobile:true,hasTouch:true,offline:true});
 const p=await c.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
 p.setDefaultTimeout(9000);
 const seed=fixture(wave,reduced);
 await p.addInitScript(({key,raw})=>{
  if(!sessionStorage.began){localStorage.setItem(key,raw);sessionStorage.began='1';}
  const tx=window.CanvasRenderingContext2D.prototype, oldText=tx.fillText, oldBlit=tx.drawImage;
  const atlas=x=>x?.width===840&&x?.height===252;
  window.paid=[];window.labels=[];window.plays=[];window.watched=[];
  let m,machineAPI,effectsAPI;
  tx.fillText=function(text,x,y,...tail){
    if(atlas(this.canvas))labels.push({t:m?.time,text,color:this.fillStyle});
    return oldText.call(this,text,x,y,...tail);
  };
  tx.drawImage=function(source,...args){
    if(this.canvas.id==='board'&&atlas(source)){
      const t=this.getTransform(),vw=this.canvas.width/360;
      plays.push({t:m?.time,x:t.e/vw,y:t.f/vw,w:args[6],h:args[7],
        theta:Math.atan2(t.b,t.a),alpha:this.globalAlpha,slot:[args[0],args[1]].join('/')});
    }
    return oldBlit.call(this,source,...args);
  };
  Object.defineProperty(window,'Machine',{get(){return machineAPI},set(api){
    machineAPI={...api,create(e,a,t,handler,tools){
      m=api.create(e,a,t,(name,d)=>{
        if(name==='cut')paid.push({id:d.item.id,t:m.time,amount:d.kopecks,kind:d.item.kind,rare:d.rare,x:d.item.route.targetX,route:d.item.route.name});
        return handler(name,d);
      },tools);window.m=m;return m;
    }};
  }});
  Object.defineProperty(window,'Effects',{get(){return effectsAPI},set(api){
      effectsAPI={...api,create(...args){
       const fx=api.create(...args), original=fx.frame;
       fx.frame=function(...xs){
        const t=performance.now(), marker=plays.length;
        const r=original.apply(this,xs);
        watched.push({time:m?.time,ms:performance.now()-t,blits:plays.length-marker,paid:paid.length});
        return r;
       };
       return fx;
      }};
  }});
 },{key:V.PREFIX+'1',raw:V.encode(seed,1)});
 await p.goto(pathToFileURL(path.resolve(asset)).href);
 await p.waitForFunction(()=>window.m?.ready);
 await p.evaluate(()=>document.fonts.ready);
 const b=await p.locator('#board').boundingBox(),from=x=>b.x+x*b.width/360,fy=y=>b.y+y*b.height/400;
 async function feed(rare=false,drag=false,amount=0){
   const x=await p.evaluate(({want,amount})=>{
    const items=m.items.filter(i=>!i.route),rare=items.find(i=>i.rare);
    const open=items.filter(i=>!i.rare&&(!rare||!Machine.hit(rare,i.home,10)));
    return (want?rare:open.find(i=>i.kopecks===amount)||open[0]||items.at(-1)).home;
   },{want:rare,amount});
   if(drag){
    await p.mouse.move(from(x.x),fy(x.y));await p.mouse.down();
    await p.mouse.move(from(310),fy(158),{steps:1});await p.mouse.up();
   }else await p.touchscreen.tap(from(x.x),fy(x.y));
 }
 const want=7;
 await feed(wave===8,true,wave===1?50:0);
 const values=wave===1?[10,5,1,5,10,1]:[500,1000,500,1000,500,1000];
 for(let i=1;i<want;i++)await feed(false,false,values[i-1]);
 await p.waitForFunction(n=>paid.length===n,want);
 if(!before&&!reduced)await p.screenshot({path:path.join(folder,wave===1?'rapid-kopecks.png':'rapid-banknotes.png')});
 await p.waitForTimeout(700);
 const got=await p.evaluate(()=>({paid,labels,plays,watched,state:Vault.open(localStorage,{
  economy:Economy.valid,collection:Collection.valid,consistent:Collection.consistent}).data,
  addedNodes:document.querySelectorAll('.moneySpark,.receiptTag,.paidLabel').length}));
 const settled=got.paid.filter(r=>r.amount>0&&!r.rare);
 assert(got.paid.every(x=>x.route==='belt'));
 assert.equal(got.state.engine.walletKopecks,seed.engine.walletKopecks+settled.reduce((a,x)=>a+x.amount,0));
 assert.equal(got.state.engine.remaining.length,seed.engine.remaining.length-want);
 if(wave===8)assert.equal(got.paid.filter(x=>x.rare).length,1);
 assert.equal(got.addedNodes,0);
 if(!before&&!reduced){
  assert.deepEqual(got.labels.map(p=>' '+p.text),settled.map(e=>' +'+E.money(e.amount)));
  assert(!got.labels.some(p=>p.text.startsWith('+0 ')));
  assert(got.plays.every(x=>x.x-(x.w+Math.abs(x.theta)*x.h)/2>=150&&x.x+(x.w+Math.abs(x.theta)*x.h)/2<=361));
  assert(new Set(got.labels.map(p=>p.color)).size>=2);
  assert(new Set(got.labels.map(p=>p.text)).size>=2);
  assert(new Set(got.plays.map(x=>x.w.toFixed(2))).size>4);
  assert(Math.max(...got.watched.map(f=>f.blits))>=3);
  assert(got.watched.filter(f=>f.time>got.paid.at(-1).t+580).every(f=>f.blits===0));
  assert(got.plays.some(x=>x.theta>0)&&got.plays.some(x=>x.theta<0));
 }else if(reduced)assert.equal(got.labels.length+got.plays.length,0);
 assert.deepEqual(errors,[]);
 await c.close();
 const profile=got.watched.filter(x=>x.time>=got.paid[0].t&&x.time<=got.paid.at(-1).t+420).map(x=>x.ms).sort((a,b)=>a-b);
 return {mode:before?'baseline':reduced?'reduced':'new',view:[width,height],wave,paid:got.paid,stamps:got.labels,
   simultaneous:Math.max(...got.watched.map(f=>f.blits)),frames:profile.length,cpuP50:profile[Math.floor((profile.length-1)*.50)],
   cpuP95:profile[Math.floor((profile.length-1)*.95)],domNodes:got.addedNodes};
}
(async()=>{
 const browser=await chromium.launch({args:['--disable-dev-shm-usage'],executablePath:process.env.CHROME_BIN||undefined});
 try{
  const results=[];
  for(const fixture of [[320,480,1,false],[360,720,8,false],[320,480,1,true]]){
   if(baseline&&!fixture[3])results.push(await run(browser,...fixture,baseline,true));
   results.push(await run(browser,...fixture));
  }
  fs.writeFileSync(path.join(folder,'report.json'),JSON.stringify(results,null,2));
  console.log(results.map(({mode,view,wave,cpuP50,cpuP95,simultaneous})=>({mode,view,wave,cpuP50,cpuP95,simultaneous})));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
