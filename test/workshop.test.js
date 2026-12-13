'use strict';
const test=require('node:test'), A=require('node:assert/strict');
const W=require('../web/workshop.js');
const E=require('../web/economy.js'), C=require('../web/collection.js');
const M=require('../web/machine.js');
function init(wave=1){
  const e=E.create(null,0),album=C.create();
  for(let w=1;w<wave;w++){
    for(const it of e.snapshot().items)album.discover(e.settle(it.id));
    A.ok(e.finishClear()&&e.refill());
  }
  return {e,album};
}
function paid(w,i,manual=true,name='direct',meta={}){
  const id=w+':'+i;
  return [{id,lifetimeWave:w,rare:false},{id,slot:i,route:{manual,name,...meta}}];
}
test('a sweep catches crossed items only, in order, within capacity; no cut or donation on cancel',()=>{
  const {e,album}=init(3),t=W.create(null,3),m=M.create(e,album,E.TIMINGS,undefined,t);
  m.advance(430);
  const held=m.items[0];
  A.ok(m.grab(held.home,7));A.equal(m.held.group.length,1);
  A.equal(m.move(m.items[1].home,3),false);
  A.ok(m.move(m.items[1].home,7));A.equal(m.held.group.length,2);
  m.move(m.items[4].home,7);A.equal(m.held.group.length,2);
  A.ok(m.cancel(7));
  A.equal(e.snapshot().remaining,14);A.equal(t.snapshot().hand,0);
  const old=W.create(null,2);
  A.equal(old.sweep({p:{x:0,y:0},group:[]},{x:150,y:0},[],1),0);
  const obj={p:{x:10,y:20},group:[held]};
  const line=[{home:{x:92,y:20},slot:3},{home:{x:60,y:20},slot:7},{home:{x:30,y:20},slot:1,route:{}}];
  A.equal(t.sweep(obj,{x:170,y:20},line,1),1);
  A.equal(obj.group[1].slot,7);
});
test('one unrepeatable order per six lifetime waves; all 9 fittings remain through restart; no infinite stamps',()=>{
  let t=W.create(null,3);
  A.equal(t.buy('brush'),false);A.equal(t.buy('__proto__'),false);
  A.equal(t.lane('belt'),false);
  for(let w=3;w<=155;w++){
    t.begin(w);
    for(let i=0;i<14;i++){
      const p=paid(w,i);
      t.cut(...p);
      A.equal(t.cut(...p),null);
    }
    if(w===3){
      A.equal(t.snapshot().earned,1);
      A.ok(t.buy('brush'));A.equal(t.buy('brush'),false);
    }
    while(t.snapshot().nodes.some(n=>n.available))A.ok(t.buy(t.snapshot().nodes.find(n=>n.available).id));
    const saved=t.save();
    A.ok(W.valid(saved,w));
    t=W.create(saved,w);A.deepEqual(t.save(),saved);
  }
  A.equal(t.snapshot().earned,21);A.equal(t.snapshot().free,0);
  A.equal(t.snapshot().owned.length,9);A.ok(t.snapshot().finished);
  A.ok(t.lane('belt'));A.ok(W.create(t.save(),156).lane('hand'));
  A.equal(t.buy('constructor'),false);
  const save=t.save();
  for(const bad of [{...save,owned:['unknown']},{...save,heat:49},{...save,earned:22},
    {...save,band:1},{...save,owned:['bucket']},{...save,mask:2**26}]){
    A.equal(W.valid(bad,155),false);
    A.equal(W.create(bad,155).snapshot().owned.length,0);
  }
});
test('only real cuts charge the wheel; an interrupted burst is unspent, never self-charging',()=>{
  const {e,album}=init(7);let t=W.create(null,7);
  let m=M.create(e,album,E.TIMINGS,undefined,t);m.advance(430);
  const total=e.snapshot().items.reduce((n,x)=>n+x.kopecks,0);
  for(let i=0;i<12;i++)A.ok(m.key('belt'));
  A.equal(t.snapshot().heat,0);
  m.advance(1150);for(let i=0;i<11;i++)m.advance(90);
  A.equal(t.snapshot().heat,24);A.equal(e.snapshot().remaining,2);
  m.advance(1);A.equal(m.queue,2);
  A.equal(e.snapshot().remaining,2);
  const restored=E.create(e.save(0),0);t=W.create(t.save(),7);
  m=M.create(restored,album,E.TIMINGS,undefined,t);
  m.advance(1);A.equal(m.queue,2);
  m.advance(1150);A.equal(t.snapshot().heat,12);m.advance(90);
  A.equal(t.snapshot().heat,0);A.equal(restored.snapshot().batchKopecks,total);
  A.ok(E.valid(restored.save(0)));A.ok(C.consistent(restored.save(0),album.save()));
});
test('museum routing is unconditional and outside charging and orders',()=>{
  const {e,album}=init(8),t=W.create(null,8);
  const m=M.create(e,album,E.TIMINGS,undefined,t);
  m.advance(500);const item=m.items.find(x=>x.rare);
  A.ok(item&&m.grab(item.home,1)&&m.drop({x:315,y:100},1));m.advance(1150);
  A.equal(t.snapshot().heat,0);A.equal(t.snapshot().belt,0);
  A.equal(album.snapshot().pending.length,3);
  A.ok(C.consistent(e.save(0),album.save()));
  A.ok(W.valid(t.save(),8));
  const machine=W.create(null,7);
  for(let i=0;i<12;i++)machine.cut(...paid(7,i,true,'belt'));
  A.equal(machine.extras([item],[item],true),null);
});
