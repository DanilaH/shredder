'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createCanvas}=require('@napi-rs/canvas'), Economy=require('../web/economy.js');
const code=fs.readFileSync(require.resolve('../web/effects.js'),'utf8');
function harness(reduced=false,newHud=false){
 const board=createCanvas(360,400);Object.defineProperty(board,'clientWidth',{value:360});
 const drawings=[],stamps=[],pulse={n:0,animate(){this.n++;return {cancel(){}};}};
 const world={Economy,Collection:{},devicePixelRatio:1,Art:{board(){},front(){}},
  document:{getElementById(id){return id==='cashGlint'&&newHud?{}:id==='wallet'?pulse:null;},createElement(){
   const canvas=createCanvas(1,1),ctx=canvas.getContext('2d'),raw=ctx.fillText.bind(ctx);
   ctx.fillText=(s,x,y,max)=>{
    if(canvas.width===840&&canvas.height===252)
     stamps.push([s,ctx.fillStyle,Math.floor(x/140)*210,Math.floor(y/28)*42]);
    return raw(s,x,y,max);
   };return canvas;
  }}};
 const ctx=board.getContext('2d'),raw=ctx.drawImage.bind(ctx);
 ctx.drawImage=(src,x,y,...args)=>{
   if(src.width===840&&src.height===252)drawings.push([x,y,...args]);
   return raw(src,x,y,...args);
 };
 vm.runInNewContext(code,world);
 const m={state:{},time:0,items:[],queue:0,lastClear:null};
 const settings={reduced},fx=world.Effects.create(board,null,m,{peek(){return null;}},settings);
 const bite=(i,amount=i,rare=false)=>fx.hit({item:{id:'12:'+i,kind:i%2?'paper':'coin',
    kopecks:i%2?1000:50,route:{targetX:190+i%13*10}},rare,kopecks:amount,cleared:false});
 return {bite,fx,m,stamps,drawings,pulse};
}
test('40 real-credit projection events stamp individually, retain only newest 24 and disappear',()=>{
 const {bite,fx,m,stamps,drawings}=harness();
 for(let i=1;i<=40;i++)bite(i);
 assert.equal(stamps.length,40);
 assert.deepEqual(stamps.map(x=>x[0]),Array.from({length:40},(_,i)=>'+'+Economy.money(i+1)));
 assert(new Set(stamps.map(x=>x[1])).size>=4);
 m.time=100;fx.frame(16);
 assert.equal(drawings.length,24);
 assert.equal(new Set(drawings.map(x=>x.slice(0,2).join('/'))).size,24);
 assert.deepEqual(drawings.map(x=>x.slice(0,2)),stamps.slice(-24).map(x=>x.slice(2)));
 drawings.length=0;m.time=850;fx.frame(740);
 assert.equal(drawings.length,0);assert.equal(fx.animating,false);
});
test('a rare museum redirect cannot stamp plus zero; reduced never allocates a text atlas',()=>{
 for(const reduced of [false,true]){
  const {bite,m,stamps,drawings,fx}=harness(reduced);
  bite(2,0,true);bite(3,10);m.time=100;fx.frame(100);
  assert.deepEqual(stamps.map(x=>x[0]),reduced?[]:['+10 коп.']);
  assert.equal(drawings.length,reduced?0:1);
 }
});
test('hide clears already rendered amounts immediately and restores the idle visual origin',()=>{
 const {bite,m,drawings,fx}=harness();
 bite(1,200);m.time=100;fx.frame(100);assert.equal(drawings.length,1);
 drawings.length=0;fx.restShake();fx.frame();
 assert.equal(drawings.length,0);
});

test('the dedicated cash HUD owns the wallet accent when present',()=>{
 const legacy=harness(),dedicated=harness(false,true);
 legacy.bite(1,10);dedicated.bite(1,10);
 assert.equal(legacy.pulse.n,1);assert.equal(dedicated.pulse.n,0);
 assert.equal(legacy.stamps.length,1);assert.equal(dedicated.stamps.length,1);
});
