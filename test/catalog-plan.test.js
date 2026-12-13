'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{plan}=require('../extensions/atlas/catalog-plan.js');
const on = plan({id:'museum-road-1',route:['cbr-note-100-2015','cbr-5514-0088','cbr-5514-0070','cbr-5119-0006'],reserved:[13,15,19,26,34,43]});
test('new installation and prior save both preserve current unstarted boundaries',()=>{
  const fresh=on.create(),live=on.create({liveWave:26});
  assert.equal(fresh.snapshot().nextWave,10);
  assert.equal(live.snapshot().nextWave,27);
  assert.equal(live.settle(26),null);
  assert.equal(live.settle(27),'cbr-note-100-2015');
  assert.equal(live.settle(27),null);
});
test('the base rare position is never used by the expansion',()=>{
  assert.deepEqual(on.forecast(11).map(x=>x.wave),[11,14,16,18]);
  assert.deepEqual(on.forecast(19).map(x=>x.wave),[20,22,24,27]);
});
test('finds and credits replay exactly, claims cannot repeat',()=>{
  const a=on.create();
  assert.equal(a.settle(10),'cbr-note-100-2015');
  assert.equal(a.settle(12),'cbr-5514-0088');
  assert.equal(a.claim('cbr-5514-0088'),true);
  assert.equal(a.claim('cbr-5514-0088'),false);
  const saved=a.save();
  assert.equal(on.valid(saved,12),true);
  assert.equal(on.valid(saved,11),false);
  const b=on.create({existing:saved,liveWave:12});
  assert.deepEqual(b.pending(),['cbr-note-100-2015']);
  assert.deepEqual(a.snapshot(),b.snapshot());
  assert.equal(b.settle(12),null);
  assert.equal(b.claim('cbr-note-100-2015'),true);
  assert.equal(b.claim('cbr-note-100-2015'),false);
});
test('altered sequence, old code or fake claim are rejected, not overwritten',()=>{
  const m=on.create();m.settle(10);
  const good=m.save();
  for(const bad of [{...good,plan:'museum-road-2'},
    {...good,found:['cbr-5514-0088']},{...good,claimed:['cbr-5119-0006']},
    {...good,found:['cbr-note-100-2015','cbr-note-100-2015']}]) {
    assert.equal(on.valid(bad),false);
    assert.throws(()=>on.create({existing:bad}));
  }
});
test('two thousand releases remain bounded and do not overlap reserved batches',()=>{
  const route=Array.from({length:2009},(_,i)=>'cbr-test-'+i);
  const p=plan({id:'test-large-1',route,reserved:[7,10,12,17,20,40,68,98,134,195,951]});
  const a=p.create();
  const track=p.forecast(a.save().start);
  assert.equal(track.length,route.length);
  assert.equal(new Set(track.map(x=>x.wave)).size,route.length);
  for(const [i,{wave,id}] of track.entries()){
    assert.equal(a.settle(wave),id);
    assert.equal(a.settle(wave),null);
    if(i%2)assert.equal(a.claim(id),true);
  }
  assert.equal(p.valid(a.save(),track[track.length-1].wave),true);
  assert.equal(a.snapshot().found.length,2009);
  assert.equal(a.snapshot().claimed.length,1004);
});
