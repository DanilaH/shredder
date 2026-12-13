'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const A=require('../web/ad-policy.js'), E=require('../web/economy.js'), M=require('../web/machine.js');
const C=require('../web/collection.js'), V=require('../web/vault.js');
const id='dcffe8cf-7e5e-4039-afa1-cb94fcc22034';
const model=(wave,extra)=>({lifetimeWave:wave,phase:'playing',totalWaves:wave-1,boostRemainingMs:0,...extra});
const ready=(played=120000)=>({...A.create().save(),played,foreground:played});
const durable=()=>true;
test('engaged time, completed piles, windows and no overlapping/repeated press offers',()=>{
 const p=A.create(ready(119900));
 p.tick(100,false);assert.equal(p.offer(model(21)),null);
 p.tick(100,true);assert.equal(p.offer(model(21)),A.TURBO);
 for(const w of [19,20,50,67,79,95])assert.equal(p.offer(model(w)),null,w);
 assert.equal(p.offer(model(49)),A.TURBO);
 assert.equal(p.offer(model(68)),A.PRESS);
 assert.equal(p.offer(model(78)),A.PRESS);
 assert.equal(p.offer(model(78,{phase:'need-refill'})),null);
 assert.equal(p.offer(model(21,{totalWaves:19})),null);
 assert.equal(p.offer(model(21,{boostRemainingMs:1000})),null);
 assert(!p.begin(A.TURBO,model(68),durable));
 assert(p.begin(A.PRESS,model(68),durable));
 assert(!p.claim({id,placement:A.TURBO},model(68),durable));
 assert(p.claim({id,placement:A.PRESS},model(68),durable));
 const u=p.save();u.cooldownUntil=0;
 assert.equal(A.create(u).offer(model(70)),null);
});
test('the sealed intent binds wave and placement; cancellation and failed storage pay nothing',()=>{
 const p=A.create(ready());
 assert(!p.begin(A.TURBO,model(21),()=>false));
 assert.equal(p.pending,null);
 assert(p.begin(A.TURBO,model(21),durable));
 assert.equal(p.offer(model(21)),null);
 const intent=p.save();
 assert(A.valid(intent));
 assert.equal(A.create(intent).pending,A.TURBO);
 assert(!p.claim({id,placement:A.TURBO},model(19),durable));
 assert(!p.claim({id,placement:A.TURBO},model(54),()=>false));
 assert(!p.claim({id,placement:A.TURBO},model(21),()=>false));
 assert.equal(p.remaining,0);assert(!p.has(id));
 assert(p.cancel(A.TURBO));assert(!p.claim({id,placement:A.TURBO},model(21),durable));
 assert.equal(p.offer(model(21)),null);
 assert(p.discard(id,durable));assert(p.has(id));
 const q=A.create(ready());assert(!q.skip(A.TURBO,model(21),()=>false));
 assert(q.skip(A.TURBO,model(21),durable));assert.equal(q.offer(model(21)),null);
});
test('valid final receipt yields 150 real seconds, expires without hidden credit, and is never repeated',()=>{
 const p=A.create(ready());assert(p.begin(A.TURBO,model(21),durable));
 assert(p.claim({id,placement:A.TURBO},model(21),durable));
 assert.equal(p.remaining,150000);assert.equal(p.speed(100),1.6);
 for(let j=0;j<1499;j++)p.tick(100,false);
 p.tick(50.5,true);assert.equal(p.remaining,49.5);assert.equal(p.speed(99),1.3);
 const q=A.create(p.save());assert.equal(q.remaining,50);
 q.tick(100,false);assert.equal(q.remaining,0);assert.equal(q.speed(100),1);
 assert(!q.claim({id,placement:A.TURBO},model(21),durable));assert.equal(q.offer(model(21)),null);
});

function fixture(w=22){
 const e=E.create(null,2000000000000),a=C.create();
 while(e.snapshot().lifetimeWave<w){
   for(const i of e.snapshot().items){const x=e.settle(i.id);if(x.rare)a.discover(x);}
   assert(e.finishClear());assert(e.refill());
 }
 return {engine:e.save(2000000000000),album:a.save()};
}
test('bounded transport speed changes lanes only and preserves the payoff per cut',()=>{
 const src=fixture(), a=E.create(src.engine,2000000000000),b=E.create(src.engine,2000000000000);
 const normal=M.create(a,C.create(src.album),E.TIMINGS),fast=M.create(b,C.create(src.album),E.TIMINGS);
 fast.setTurbo(A.tuning);assert.equal(fast.activeGrip,2*normal.activeGrip);
 for(const m of [normal,fast]){m.advance(421);assert(m.key('belt'));}
 fast.advance(718,1.6);assert.equal(fast.state.remaining,fast.state.capacity);
 fast.advance(1,1.6);assert.equal(fast.state.remaining,fast.state.capacity-1);
 normal.advance(719);assert.equal(normal.state.remaining,normal.state.capacity);
 normal.advance(431);assert.equal(normal.state.walletKopecks,fast.state.walletKopecks);
 fast.setTurbo(null);assert.equal(fast.activeGrip,normal.activeGrip);assert.equal(fast.queue,1);
 fast.advance(100,1);assert.equal(fast.state.remaining,fast.state.capacity-2);
});
test('Vault rejects malformed ad blocks; commit failure rolls back late reward',()=>{
 const fixture21=fixture(21),validators={economy:E.valid,collection:C.valid,consistent:C.consistent};
 const p=A.create(ready());assert(p.begin(A.TURBO,model(21),durable));
 const block=V.encode({engine:fixture21.engine,album:fixture21.album,ads:p.save()},1);
 assert.equal(V.decode(block,validators).data.ads.intent.placement,A.TURBO);
 const bad=V.encode({...fixture21,ads:{...p.save(),played:2000000}},2);
 assert.equal(V.decode(bad,validators),null);
 const e=E.create(fixture21.engine,2000000000000);
 assert(!e.rewardBoost(id,()=>false));assert.equal(e.snapshot().boostRemainingMs,0);assert(!e.hasReward(id));
 assert(e.rewardBoost(id,()=>true));assert.equal(e.snapshot().boostRemainingMs,E.BOOST_MS);assert(e.hasReward(id));
});
