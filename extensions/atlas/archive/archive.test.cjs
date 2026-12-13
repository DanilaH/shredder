'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),archive=require('./archive-plan.js');
const make=(n=30)=>{
  const groups=Math.ceil(n/16);
  return {id:'archive-synthetic-r1',format:1,
    chapters:Array.from({length:groups},(_,k)=>({id:'group-'+k,cards:Array.from({length:Math.min(16,n-k*16)},(_,i)=>'demo-'+(k*16+i))}))};
};
const clone=x=>JSON.parse(JSON.stringify(x));
const tick=(m,end)=>{for(let i=m.summary().completed+1;i<=end;i++)m.complete(i);};
test('Manifest positions and IDs are unique; no physical aliases or orphan chapters',()=>{
 const spec=make();assert(archive.plan(spec,['legacy-1']).ids.length===30);
 assert.throws(()=>archive.plan(spec,['demo-0']),/Non-unique/);
 const ctr=make();ctr.chapters[1].cards[0]=ctr.chapters[0].cards[0];
 assert.throws(()=>archive.plan(ctr),/Non-unique/);
 const d=make();d.chapters[1].id=d.chapters[0].id;assert.throws(()=>archive.plan(d),/chapter/);
 assert.throws(()=>archive.plan({id:'archive-r0',chapters:[{id:'part',cards:[]}]}),/Empty/);
});
test('Wave 82 is first spend; active old party skipped; no catch-up, duplicate finish or refill credit',()=>{
 const p=archive.plan(make()),m=p.create({liveWave:1});
 assert.equal(m.summary().nextStampWave,82);
 const early=m.quote('group-0');assert.equal(early.ids.length,3);assert.equal(early.affordable,false);
 assert.equal(m.receive(early),null);
 assert.equal(m.complete(81),false);assert.equal(m.complete(81),false);assert.equal(m.complete(83),false);
 assert(m.complete(82));assert(p.valid(m.save(),82));assert(!p.valid(m.save(),81));
 assert.equal(m.summary().stamps,1);assert.deepEqual(m.receive(early),early.ids);
 assert.equal(m.receive(early),null);assert.equal(m.summary().stamps,0);assert.equal(m.status('demo-0'),'pending');
 const old=p.create({liveWave:480});
 assert.equal(old.summary().nextStampWave,482);assert(!old.complete(480));assert(!old.complete(481));assert(old.complete(482));
 assert.equal(old.summary().stamps,1);assert.equal(old.pending().length,0);assert.equal(old.status('demo-0'),'unissued');
});
test('A second explicitly selected chapter fills a short tail, quote is immutable/replay safe',()=>{
 const p=archive.plan(make(18)),m=p.create({liveWave:80});tick(m,96);
 const single=m.quote('group-1');assert.deepEqual(single.ids,['demo-16','demo-17']);
 const mixed=m.quote('group-1','group-0');
 assert.deepEqual(mixed.ids,['demo-16','demo-17','demo-0']);
 assert.deepEqual(mixed.chapters.map(x=>x.count),[2,1]);assert(Object.isFrozen(mixed.ids));
 assert.equal(m.receive({...mixed,ids:['demo-8','demo-17','demo-0']}),null);
 assert.deepEqual(m.receive(mixed),mixed.ids);assert.equal(m.receive(mixed),null);
 assert.equal(m.quote('group-1','group-0'),null);
 assert.equal(m.status('demo-0'),'pending');assert.equal(m.status('demo-1'),'unissued');
});
test('Bulk collect, partial read and atomic restore do not touch unissued, no double grants',()=>{
 const p=archive.plan(make()),m=p.create();tick(m,82);
 const before=m.save(),estimate=m.quote('group-0');m.receive(estimate);
 assert.equal(m.take(['demo-0','demo-0','demo-21']),1);
 assert.deepEqual(m.pending(),['demo-1','demo-2']);
 const durable=clone(m.save());assert(p.valid(durable,82));
 const loaded=p.create({existing:durable});assert.equal(loaded.take(['demo-1','demo-2']),2);
 assert.equal(loaded.take(['demo-1','demo-2']),0);
 assert.equal(loaded.receive(estimate),null);assert.deepEqual(loaded.snapshot().claimed,['demo-0','demo-1','demo-2']);
 assert(m.restore(before));assert.equal(m.summary().stamps,1);assert.equal(m.status('demo-0'),'unissued');
 assert(!m.restore({...before,manifest:'archive-other'}));
 assert(!p.valid({...before,claimedBits:'8'+'0'.repeat(7)}));
});
test('Forensic constraints: forged cursor, future grant, invalid nibble, mismatched edition rejected',()=>{
 const p=archive.plan(make()),m=p.create();tick(m,86);
 const raw=m.save(),bad=[{...raw,cursors:[17,0]},{...raw,cursors:[1]},
   {...raw,cursors:[2,0]},{...raw,spent:10},{...raw,claimedBits:'z'.repeat(8)},
   {...raw,claimedBits:'0'.repeat(7)+'8'},{...raw,lastCompleted:raw.lastCompleted+1},{...raw,manifest:'other'}];
 for(const x of bad)assert(!p.valid(x,86));
});
test('A full synthetic 1910-card archive from alternating chapters stays bounded and unique',()=>{
 const n=1910,spec=make(n),p=archive.plan(spec),m=p.create({liveWave:80});
 const got=new Set();let packages=0,actual=80;
 function available(){return p.groups.filter(g=>m.progress(g.id).found<g.cards.length);}
 while(got.size<n){
   m.complete(++actual);m.complete(++actual);
   const options=available();
   const offset=(packages*17)%options.length, primary=options[offset].id;
   const second=options[(offset+1)%options.length].id;
   const q=m.quote(primary,second);assert(q.affordable);
   for(const id of m.receive(q)){assert(!got.has(id));got.add(id);}
   packages++;
   if(packages%17===0)m.take(m.pending(1910));
   assert(p.valid(m.save(),actual));
 }
 m.take(m.pending(n));
 assert.equal(m.summary().claimed,n);
 assert.equal(m.snapshot().claimed.length,n);
 assert.equal(m.save().claimedBits.length,478);
 assert(Buffer.byteLength(JSON.stringify(m.save()))<1080);
 for(const g of p.groups)assert.equal(m.quote(g.id),null);
});


test('Optional adapter mounts only with an explicit synthetic approval policy',()=>{
 const {configure}=require('./archive-runtime.js'),f=require('./fixture.cjs');
 assert.throws(()=>configure(f.spec,{getRecord:f.approved()}),/approval/);
 assert.throws(()=>configure(f.spec,{getRecord:f.approved(),approveRecord:()=>false}),/approved records/);
 assert.throws(()=>configure(f.spec,{getRecord:f.approved(),approveRecord:f.approve,excluded:['test-1']}),/Non-unique/);
 const adapter=configure(f.spec,{getRecord:f.approved(),approveRecord:f.approve});
 const m=adapter.create(null,480);
 assert.equal(m.summary().total,24);assert.equal(m.record('test-2').synthetic,true);
 assert.equal(m.record('unlisted'),null);assert.equal(m.shelves.length,2);
 assert(!m.complete(481));assert(m.complete(482));assert(adapter.valid(m.save(),482));
 assert(!adapter.valid(m.save(),481));assert.equal(m.receive(m.quote(m.shelves[0].id)).length,3);
});
