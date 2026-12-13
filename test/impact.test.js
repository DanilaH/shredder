'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createCanvas}=require('@napi-rs/canvas');
const Economy=require('../web/economy.js'),Collection=require('../web/collection.js');
const Machine=require('../web/machine.js'),Art=require('../web/art.js');
const world={Economy,Collection,Art,devicePixelRatio:1};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../web/effects.js'),'utf8'),world);

function setup(reduced,route) {
  const board=createCanvas(360,400),album=Collection.create();
  Object.defineProperty(board,'clientWidth',{value:360});
  let fx;
  const m=Machine.create(Economy.create(),album,Economy.TIMINGS,(name,d)=>{
    if(name==='cut')fx.hit(d);
  });
  fx=world.Effects.create(board,null,m,album,{reduced});
  m.advance(1200);fx.frame();
  assert.equal(fx.animating,false);
  const home=m.items.find(i=>!i.rare).home;
  assert(m.grab(home,42));assert(m.drop(route==='belt'?home:{x:240,y:320},42));
  const duration=route==='belt'?Economy.TIMINGS.beltMs:Economy.TIMINGS.directMs;
  m.advance(duration-1);fx.frame(16);
  assert.equal(m.queue,1);
  m.advance(1);
  assert.equal(m.queue,0);
  assert.equal(fx.animating,true,'The final cut still needs a frame after the queue empties');
  fx.frame(16);
  return {m,fx};
}

for(const route of ['belt','direct']){
  test(route+': impact stays live through the last label and then permits idle',()=>{
    const {m,fx}=setup(false,route);
    // The compact receipt stays readable for 550 ms. Dust and motor can last
    // a little longer; neither should keep the surface at 60 FPS indefinitely.
    for(let i=0;i<32;i++){
      m.advance(16);fx.frame(16);
      assert.equal(fx.animating,true);
    }
    for(let i=0;i<16;i++){m.advance(16);fx.frame(16);}
    assert.equal(fx.animating,false,'Do not force 60 FPS forever');
  });
  test(route+': reduced motion paints the removed item once without extending the idle timer',()=>{
    const {fx}=setup(true,route);
    assert.equal(fx.animating,false);
  });
}
