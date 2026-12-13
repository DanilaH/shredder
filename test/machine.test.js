const test=require('node:test'), assert=require('node:assert/strict');
const Economy=require('../web/economy.js'), Machine=require('../web/machine.js');
function init() {
  const engine=Economy.create(), calls=[],events=[];
  const album={discover(e){calls.push(e.id);return {id:'first'};}};
  const m=Machine.create(engine,album,Economy.TIMINGS,(k,b)=>events.push({k,b}));
  m.advance(421);return {engine,m,calls,events};
}
test('uncredited queue restored, cancel / late pointer has no side effect',()=>{
  const {m,engine}=init();
  const p=m.items[0].home;
  assert.ok(m.grab(p,1));assert.ok(!m.grab(p,2));assert.ok(!m.drop(p,2));m.cancel(1);
  assert.ok(!m.drop(p,1));assert.equal(m.queue,0);
  assert.ok(m.grab(p,1));assert.ok(m.drop(p,1));assert.equal(m.queue,1);
  m.advance(1149);assert.equal(m.state.remaining,14);
  const restored=Economy.create(engine.save());assert.equal(restored.snapshot().remaining,14);
  m.advance(1);assert.equal(m.state.remaining,13);assert.equal(m.queue,0);
});
test('cut order, 280 ms empty beat and manual refill with one collectible',()=>{
  const {m,calls,events}=init();
  for(let i=0;i<14;i++)assert.ok(m.key(i===0?'belt':'direct'));
  assert.equal(m.queue,14);assert.ok(!m.key());
  m.advance(240);for(let i=1;i<14;i++)m.advance(90);
  assert.equal(m.state.phase,'clear');assert.equal(m.state.walletKopecks,89);
  assert.equal(calls.length,0);assert.equal(events.filter(e=>e.k==='cut').length,14);
  m.advance(279);assert.ok(!m.refill());m.advance(1);assert.equal(m.state.phase,'need-refill');
  m.advance(9000);assert.equal(m.state.wave,1);assert.ok(m.refill());assert.ok(!m.refill());
  assert.equal(m.state.wave,2);assert.ok(!m.ready);m.advance(420);assert.ok(m.ready);
  while(m.key()){}
  for(let i=0;i<30;i++)m.advance(100);
  assert.equal(calls.length,1);
});
test('two routes, rejected center drop, and no sticky second pointer',()=>{
  const {m}=init(),p=m.items[0].home;
  m.grab(p,8);m.move({x:279,y:7},8);assert.equal(m.target,'belt');
  m.drop({x:130,y:170},8);assert.equal(m.queue,0);
  m.grab(p,8);m.drop({x:130,y:320},8);assert.equal(m.queue,0,'the tray is not a cutter');
  m.grab(p,8);m.drop({x:232,y:320},8);assert.equal(m.queue,1);
  m.advance(239);assert.equal(m.state.remaining,14);m.advance(1);assert.equal(m.state.remaining,13);
  assert.equal(m.held,null);
});
test('automatic drive does not take held items, clear or issue extra piles when paused',()=>{
  const {m,engine}=init();
  for(let w=0;w<4;w++) {
    while(m.key()){}
    for(let i=0;i<30;i++)m.advance(100);
    assert.ok(m.refill());m.advance(421);
  }
  assert.ok(engine.buyUpgrade('drive'));m.sync();
  const held=m.items.find(i=>!i.rare);assert.ok(m.grab(held.home,3));
  for(let i=0;i<520;i++)m.advance(100);
  assert.equal(m.state.remaining,1);assert.equal(m.state.wave,5);
  assert.equal(m.held.group[0].id,m.items[0].id);m.cancel();
  for(let i=0;i<60;i++)m.advance(100);
  assert.equal(m.state.phase,'need-refill');assert.equal(m.state.wave,5);
});
