'use strict';
// Real Web Audio, real offline file, real pointer events. Observation only:
// initialisation, selected buffer, actual non-zero signal on the output bus.
const {chromium}=require('playwright'), assert=require('node:assert/strict');
const path=require('node:path'), {pathToFileURL}=require('node:url');
const E=require('../web/economy.js'), A=require('../web/collection.js');
const M=require('../web/machine.js'), V=require('../web/vault.js');
const file=process.argv[2]||require('./bundle.js')();
const url=pathToFileURL(path.resolve(file)).href;
const sources={coin:10320,paper:8160,cut:9960,rare:9792};
function setup(wave=1){
  const e=E.create(), a=A.create();
  for(let i=1;i<wave;i++){
    for(const item of e.snapshot().items) {
      const cut=e.settle(item.id);if(cut.rare)a.discover(cut);
    }
    assert.ok(e.finishClear());assert.ok(e.refill());
  }
  return {e, a};
}
async function pageFor(browser,wave=1){
  const {e,a}=setup(wave), p=await browser.newPage({viewport:{width:390,height:844},
    hasTouch:true,isMobile:true,deviceScaleFactor:1,offline:true});
  const errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('External request '+r.url());});
  p.setDefaultTimeout(5000);
  await p.addInitScript(({saved,key})=>{
    if(!sessionStorage.foleyFixture){
      localStorage.setItem(key,saved);sessionStorage.foleyFixture='1';
    }
    const probe={starts:[],deviceTimes:[],max:0,contacts:[],state:()=>current?.state};
    window.probe=probe;
    let current=null;
    const Base=window.AudioContext, connect=AudioNode.prototype.connect;
    window.AudioContext=class extends Base{
      constructor(...args){
        const t=performance.now();super(...args);
        probe.deviceTimes.push(performance.now()-t);
        current=this;this.monitor=this.createAnalyser();this.monitor.fftSize=2048;
      }
    };
    AudioNode.prototype.connect=function(output,...rest){
      if(this.context===current&&output===current.destination){
        connect.call(this,current.monitor);
      }
      return connect.call(this,output,...rest);
    };
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      const t=performance.now(), ok=start.apply(this,args);
      probe.starts.push({t,audioMs:performance.now()-t,frames:this.buffer?.length,rate:this.buffer?.sampleRate});
      return ok;
    };
    document.addEventListener('pointerdown',()=>probe.contacts.push(performance.now()),true);
    const block=new Float32Array(2048);
    function raf(){
      if(current?.state==='running'){
        current.monitor.getFloatTimeDomainData(block);
        let max=0;for(const x of block)max=Math.max(max,Math.abs(x));
        probe.max=Math.max(max,probe.max);
      }
      requestAnimationFrame(raf);
    }
    requestAnimationFrame(raf);
  },{saved:V.encode({engine:e.save(),album:a.save(),settings:{...V.defaults,sound:true}},1),key:V.PREFIX+'1'});
  await p.goto(url);
  await p.waitForFunction(()=>document.querySelector('#board')?.tabIndex===0);
  await p.waitForTimeout(630);
  assert.equal(await p.evaluate(()=>probe.starts.length),0);
  assert.equal(await p.evaluate(()=>probe.deviceTimes.length),0);
  const box=await p.locator('#board').boundingBox();
  const to=(x,y)=>[box.x+box.width*x/360,box.y+box.height*y/400];
  const items=M.layout(e.snapshot());
  const pos=i=>to(i.home.x,i.home.y);
  const starts=()=>p.evaluate(()=>probe.starts);
  const waitSound=(n,count=1)=>p.waitForFunction(([size,c])=>
    probe.starts.filter(x=>x.frames===size&&x.rate===24000).length>=c,[sources[n],count]);
  const progress=s=>p.waitForFunction(s=>document.querySelector('#progress')?.textContent===s,s);
  const count=async n=>(await starts()).filter(x=>x.frames===sources[n]).length;
  return {p,items,starts,waitSound,progress,count,errors,to,pos};
}
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROME_BIN||process.env.CHROMIUM_PATH||undefined,args:['--disable-dev-shm-usage']});
  try{
    let a=await pageFor(b);
    const {p,items}=a;
    await p.touchscreen.tap(...a.pos(items[0]));
    await p.waitForTimeout(145);
    await p.touchscreen.tap(...a.pos(items[1]));
    await a.progress('12/14');await a.waitSound('coin',2);
    await p.waitForFunction(()=>probe.max>.02&&probe.state()==='running');
    const instrument=await p.evaluate(()=>({deviceConstructorMs:probe.deviceTimes[0],
      firstSourceMs:probe.starts[0].t-probe.contacts[0], peakOutput:probe.max,
      maxStartNativeMs:Math.max(0,...probe.starts.map(x=>x.audioMs))}));
    await p.locator('#settingsBtn').tap();
    await p.locator('#setting-sound').tap();
    await p.locator('#closeBtn').tap();
    await p.waitForFunction(()=>probe.state()==='suspended');
    const before=(await a.starts()).length;
    await p.touchscreen.tap(...a.pos(items[2]));
    await a.progress('11/14');
    assert.equal((await a.starts()).length,before,'muted gameplay emitted a sound');
    await p.locator('#settingsBtn').tap();
    await p.locator('#setting-sound').tap();
    await p.locator('#closeBtn').tap();
    await p.touchscreen.tap(...a.pos(items[3]));
    await a.progress('10/14');await a.waitSound('coin',3);
    assert.deepEqual(a.errors,[]);
    await p.context().close();
    console.log('PASS two close touches → two coins, sound off → still settles and silent, sound back → coin', JSON.stringify(instrument));
    a=await pageFor(b,2);
    const find=a.items.find(x=>x.rare);assert.ok(find);
    await a.p.touchscreen.tap(...a.pos(find));
    await a.waitSound('rare');
    await a.p.waitForFunction(()=>!document.getElementById('shelfCount').hidden);
    await a.p.waitForTimeout(500);
    await a.p.locator('#shelfBtn').tap();await a.waitSound('rare',2);
    assert.equal(await a.count('rare'),2);
    assert.deepEqual(a.errors,[]);
    await a.p.context().close();
    console.log('PASS rare find and claim each start the recorded coin');
    a=await pageFor(b,7);
    const bills=a.items.filter(x=>x.kind==='paper'&&!x.rare);assert.ok(bills.length>3);
    for(const item of bills.slice(0,4)){
      await a.p.mouse.move(...a.pos(item));
      await a.p.mouse.down();
      await a.p.mouse.move(...a.to(234,338),{steps:2});
      await a.p.mouse.up();
      await a.p.waitForTimeout(66);
    }
    await a.progress('10/14');await a.waitSound('paper',2);await a.waitSound('cut');
    const cuts=(await a.starts()).filter(x=>x.frames===sources.cut);
    assert.ok(cuts.length<4,'rapid notes scheduled an unbounded motor per note');
    for(let i=1;i<cuts.length;i++)assert.ok(cuts[i].t-cuts[i-1].t>350);
    assert.deepEqual(a.errors,[]);
    await a.p.context().close();
    console.log('PASS paper and motor for rapid direct feed; four bills settled with '+cuts.length+' recorded motor start(s)');
  } finally{await b.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
