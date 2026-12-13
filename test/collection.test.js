'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const C = require('../web/collection.js');
const E = require('../web/economy.js');
const Vault = require('../web/vault.js');
const Machine = require('../web/machine.js');

const route = C.entries.slice().sort((a,b)=>a.wave-b.wave);
const validators = {economy:E.valid, collection:C.valid, consistent:C.consistent};
const find = e => ({id:e.wave+':'+E.RARE_SLOT, lifetimeWave:e.wave, rare:true});
function rubles() {
  const engine=E.create(null,0);
  for(const item of engine.snapshot().items) assert.equal(engine.settle(item.id).rare,false);
  assert.ok(engine.finishClear());
  assert.ok(engine.refill());
  return engine;
}

test('untouched v1 installs adopt kopecks; in-flight v1 retains old money, price and first find',()=>{
  const fresh=E.create(null,0).save(0);
  const old={...fresh,version:1};
  assert.ok(E.valid(old));
  assert.deepEqual(E.create(old,0).save(0),fresh);
  const partial={...old,remaining:old.remaining.filter(i=>i!==12),cut:1,
    walletKopecks:200,batchKopecks:200,earnedKopecks:200,runEarnedKopecks:200};
  assert.ok(E.valid(partial));
  const engine=E.create(partial,0),album=C.create();
  assert.deepEqual(engine.save(0),partial);
  assert.equal(engine.snapshot().offers[0].priceKopecks,300);
  assert.ok(C.consistent(engine.save(0),album.save()));
  const event=engine.settle('1:13');
  assert.equal(album.discover(event),route[0]);
  assert.ok(C.consistent(engine.save(0),album.save()));
  assert.ok(album.claim(route[0].id));
  for (const item of engine.snapshot().items) engine.settle(item.id);
  assert.ok(engine.finishClear());
  assert.ok(engine.buyUpgrade('grip'));
  assert.equal(engine.snapshot().walletKopecks,283);
  assert.ok(E.valid(engine.save(0)));
  assert.ok(engine.refill());
  assert.ok(!engine.snapshot().items.some(x=>x.rare));
  assert.ok(C.consistent(engine.save(0),album.save()));
  const restored=E.create(engine.save(0),0);
  assert.deepEqual(restored.snapshot(),engine.snapshot());
  assert.ok(C.consistent(restored.save(0),C.create(album.save()).save()));
});

test('32 researched pieces; 8 sets; wave table and first completion are intentional', () => {
  assert.equal(C.entries.length,32);
  assert.equal(C.sets.length,8);
  assert.equal(new Set(C.entries.map(x=>x.id)).size,32);
  assert.equal(new Set(C.sets.map(x=>x.id)).size,8);
  assert.deepEqual(route.map(e=>e.wave),E.RARE_WAVES);
  assert.equal(route[0].catalog,'5714-0104');
  assert.equal(route[0].name,'Челябинск');
  assert.equal(route.at(-1).wave,951);
  for (const set of C.sets) assert.equal(C.entries.filter(e=>e.set===set.id).length,4);
  for (const e of C.entries) {
    assert.ok(Object.isFrozen(e));
    assert.match(e.id,/^[a-z-]+$/);
    assert.match(e.face,/^\d[\d ]* (?:₽|коп\.|червонец)$/);
    assert.ok(e.story.length>=75 && e.story.length<=185);
    assert.ok(e.year>=1800 && e.year<=2026 && Number.isInteger(e.year));
    assert.match(e.source,/^https:\/\/(www\.cbr\.ru|museum\.cbr\.ru|www\.museum\.goznak\.ru)\//);
    if(e.catalog) assert.ok(e.source.endsWith('cat_num='+e.catalog));
  }
  const album=C.create();
  for (const e of route.slice(0,6)) {
    assert.equal(album.discover(find(e)),e);
    assert.equal(album.claim(e.id),e);
  }
  const finished=album.snapshot().sets.filter(s=>s.total===s.claimed);
  assert.deepEqual(finished.map(s=>s.id),['tens']);
});

test('shelf is non-blocking and idempotent across reload, duplicates and out-of-order claims', () => {
  let album=C.create();
  const a=route[0], b=route[1], c=route[2];
  assert.equal(album.peek(),a);
  assert.equal(album.claim(a.id),null);
  for(const event of [null, {}, find(c),{...find(a),rare:false},{...find(a),id:'1:14'},
    {...find(a),lifetimeWave:1},{rare:true,id:'1:13',lifetimeWave:1},{...find(a),rare:1}]) assert.equal(album.discover(event),null);
  assert.equal(album.discover(find(a)),a);
  assert.equal(album.discover(find(a)),null);
  assert.equal(album.peek(),b);
  album=C.create(JSON.parse(JSON.stringify(album.save())));
  assert.equal(album.discover(find(a)),null);
  assert.equal(album.discover(find(b)),b);
  assert.equal(album.discover(find(c)),c);
  assert.deepEqual(album.snapshot().pending,[a,b,c]);
  assert.equal(album.claim(b.id),b);
  assert.equal(album.claim(b.id),null);
  assert.equal(album.claim('__proto__'),null);
  const frozen=album.save(), copy=C.create(frozen);
  frozen.found.length=0; frozen.claimed[0]='x';
  copy.snapshot().entries[0].claimed=true;
  copy.snapshot().pending.shift();
  assert.deepEqual(copy.snapshot().pending,[a,c]);
  assert.deepEqual(copy.save(),album.save());
  assert.equal(copy.snapshot().claimed,1);
  assert.equal(copy.snapshot().entries.find(e=>e.id===a.id).claimed,false);
  assert.equal(copy.snapshot().entries.find(e=>e.id===b.id).pending,false);
});

test('invalid album versions, gaps, duplicate claims and torn engine/album saves are rejected', () => {
  const album=C.create(), engine=rubles(), future=route[1].id, a=route[0].id;
  const empty=album.save(), before=engine.save(0);
  const result=engine.settle(find(route[0]).id);
  album.discover(result);
  const saved=album.save(), after=engine.save(0);
  for (const bad of [null,[],false,{}, {...saved,version:0},{...saved,version:2},
      {...saved,claimed:[future]},{...saved,found:[future]},{...saved,found:[a,a]},
      {...saved,claimed:'abc'},{...saved,found:Array(1)},{...saved,claimed:Array(1)},
      {...saved,found:[a,future],claimed:[a,a]}]) assert.equal(C.valid(bad),false);
  assert.equal(C.valid(saved),true);
  assert.equal(C.consistent(before,empty),true);
  assert.equal(C.consistent(after,saved),true);
  for (const [e,s] of [[before,saved],[after,empty]]) {
    assert.equal(C.consistent(e,s),false);
    assert.equal(Vault.decode(Vault.encode({engine:e,album:s},4),validators),null);
  }
  const files = new Map(), storage={getItem:k=>files.get(k),setItem:(k,v)=>files.set(k,v)};
  const vault=Vault.open(storage,validators);
  assert.ok(vault.save({engine:before,album:empty}));
  assert.ok(vault.save({engine:after,album:saved}));
  storage.setItem(Vault.PREFIX+'1',Vault.encode({engine:after,album:empty},3));
  const reloaded=Vault.open(storage,validators);
  assert.ok(reloaded.recovered);
  assert.deepEqual(reloaded.data.album,saved);
  assert.equal(C.create(reloaded.data.album).claim(a),route[0]);
});

test('live machine: rare piece survives an interrupted belt trip, then exits to tray with no payout', () => {
  let engine=rubles(), album=C.create(), move=Machine.create(engine,album,E.TIMINGS);
  move.advance(E.TIMINGS.dropMs+1);
  const coin=move.items.find(e=>e.rare);
  assert.ok(move.grab(coin.home,1));
  assert.ok(move.drop({x:307,y:120},1));
  move.advance(E.TIMINGS.beltMs-1);
  assert.equal(album.snapshot().pending.length,0);
  assert.ok(C.consistent(engine.save(0),album.save()));
  engine=E.create(engine.save(0),0);
  album=C.create(album.save());
  const events=[];
  move=Machine.create(engine,album,E.TIMINGS,(event,d)=>{if(event==='cut') events.push(d);});
  move.advance(E.TIMINGS.dropMs+1);
  const restored=move.items.find(e=>e.rare);
  assert.equal(restored.id,coin.id);
  assert.ok(move.grab(restored.home,2));
  assert.ok(move.drop({x:160,y:325},2));
  move.advance(E.TIMINGS.directMs);
  assert.equal(events.length,1);
  assert.equal(events[0].exhibit,route[0]);
  assert.equal(engine.snapshot().walletKopecks,89);
  assert.equal(engine.snapshot().cut,14);
  assert.deepEqual(album.snapshot().pending,[route[0]]);
  assert.ok(C.consistent(engine.save(0),album.save()));
  assert.equal(album.claim(route[0].id),route[0]);
  assert.equal(album.claim(route[0].id),null);
  assert.ok(C.consistent(engine.save(0),album.save()));
});

test('every catalogue slot in live Economy: no ads, manual prestige, restart and full tray', () => {
  let album=C.create(), engine=E.create(null,0), n=0, shifts=0;
  const verify=() => {
    const engineSave=engine.save(0), albumSave=album.save();
    assert.ok(E.valid(engineSave),'engine at wave '+(engineSave.baseWaves+engineSave.wave));
    assert.ok(C.valid(albumSave));
    assert.ok(C.consistent(engineSave,albumSave));
  };
  for(let wave=1;wave<=E.RARE_WAVES.at(-1)+2;wave++) {
    const s=engine.snapshot();
    assert.equal(s.lifetimeWave,wave);
    assert.equal(s.items.filter(e=>e.rare).length,Number(E.RARE_WAVES.includes(wave)));
    verify();
    // Change the tray timing: first thing in one batch, last in the next.
    for(const item of s.items.sort((a,b)=>(n%2?1:-1)*(Number(a.rare)-Number(b.rare)))) {
      const event=engine.settle(item.id);
      if(!item.rare) { assert.equal(album.discover(event),null); continue; }
      assert.equal(event.kopecks,0);
      assert.equal(item.slot,E.RARE_SLOT);
      const expected=route[n++];
      assert.equal(album.peek(),expected);
      assert.equal(item.kopecks,expected.kopecks);
      assert.equal(item.kind,expected.kind);
      assert.equal(album.discover(event),expected);
      verify();
      album=C.create(album.save()); engine=E.create(engine.save(0),0);
      assert.equal(album.discover(event),null);
      assert.equal(engine.settle(item.id),null);
    }
    assert.ok(engine.finishClear());
    for (const o of engine.snapshot().offers) { if (o.available) engine.buyUpgrade(o.id); }
    if(engine.snapshot().prestige.available && shifts<3) {
      assert.ok(engine.prestige());
      assert.equal(engine.snapshot().wave,1);
      assert.equal(engine.save(0).baseWaves,wave);
      ++shifts;
      verify();
    } else assert.ok(engine.refill());
  }
  assert.ok(shifts>0);
  assert.equal(n,route.length);
  assert.equal(album.peek(),null);
  assert.equal(album.discover({rare:true,id:'1500:13',lifetimeWave:1500}),null);
  assert.deepEqual(album.snapshot().pending,route);
  const wallet=engine.snapshot().walletKopecks;
  for (const e of route.slice().reverse()) assert.equal(album.claim(e.id),e);
  verify();
  assert.equal(engine.snapshot().walletKopecks,wallet);
  assert.equal(album.snapshot().claimed,route.length);
  assert.equal(album.snapshot().pending.length,0);
  assert.ok(album.snapshot().sets.every(s=>s.total===s.claimed));
});

// Tiny in-memory test surface. Check actual motif pixels, not just asset filenames or
// different dates/denominations. Real Canvas and native-WebView rendering are QA gates.
test('art: every motif is distinct, cached, centered, bounded and restores the caller state', () => {
  class Stamp {
    constructor(width,height) {
      this.width=width; this.height=height;
      this.data=new Uint32Array(width*height);
    }
    getContext(type) {
      assert.equal(type,'2d');
      const {width,height,data}=this;
      return {fillRect(x,y,w,h) {
        if(x<0 || y<0 || w<1 || h<1 || x+w>width || y+h>height ||
            !Number.isInteger(x+y+w+h) || !/^#[0-9a-f]{6}$/i.test(this.fillStyle))
          assert.fail('bad pixel '+[x,y,w,h,this.fillStyle].join('/'));
        const color=Number.parseInt(this.fillStyle.slice(1),16);
        for(let row=y;row<y+h;row++) data.fill(color,row*width+x,row*width+x+w);
      }};
    }
  }
  const frames=[];
  const c={canvas:new Stamp(320,500),imageSmoothingEnabled:true,
    save(){this.previous=this.imageSmoothingEnabled;},restore(){this.imageSmoothingEnabled=this.previous;},
    drawImage(...args){assert.equal(this.imageSmoothingEnabled,false);frames.push(args);}};
  const distinct=new Set();
  for (const e of C.entries) {
    const paper=e.kind==='paper';
    const width=paper?76:42, height=paper?38:42;
    assert.ok(C.draw(c,e,50,80,width));
    assert.ok(c.imageSmoothingEnabled);
    const [img,...bounds]=frames.pop();
    assert.deepEqual(bounds,[50-width/2,80-height/2,width,height]);
    assert.ok(C.draw(c,e.id,0,0,width));
    assert.equal(frames.pop()[0],img);
    const digest = createHash('sha256');
    for (let y=paper?11:18;y<(paper?58:47);y++) {
      const start=y*img.width;
      digest.update(img.data.subarray(start+(paper?82:22),start+(paper?148:62)));
    }
    distinct.add(digest.digest('hex'));
  }
  assert.equal(distinct.size,C.entries.length);
  assert.equal(C.draw(c,'missing',0,0,10),false);
  assert.equal(C.draw(c,route[0],0,0,NaN),false);
  assert.equal(frames.length,0);
});


// Optional long-tail UI regression. No browser, network or dev dependencies for
// ordinary unit runs. The disposable context enters through the same local HTML
// as Android. All state is produced by the public models, not a game test hook.
if (process.env.COLLECTION_BROWSER === '1') {
  test('compact UI: collect every exhibit backwards, inspect stories and reload', {timeout:120000}, async () => {
    const {chromium}=require('playwright');
    const {pathToFileURL}=require('node:url');
    const engine=E.create(), album=C.create(), errors=[];
    for(let i=1;i<=route.at(-1).wave;i++) {
      for (const e of engine.snapshot().items) album.discover(engine.settle(e.id));
      assert.ok(engine.finishClear());
      if(i<route.at(-1).wave) assert.ok(engine.refill());
    }
    const data={engine:engine.save(),album:album.save(),settings:{...Vault.defaults,reduced:true,sound:false}};
    assert.ok(E.valid(data.engine)&&C.consistent(data.engine,data.album));
    assert.deepEqual(album.snapshot().pending,route);
    const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
      headless:true,args:['--disable-dev-shm-usage']});
    try {
      const page=await browser.newPage({viewport:{width:320,height:568},deviceScaleFactor:1,
        hasTouch:true,isMobile:true,offline:true,locale:'ru-RU'});
      page.setDefaultTimeout(7000);
      page.on('pageerror',e=>errors.push(e.message));
      page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
      await page.addInitScript(({key,value})=>{
        if (!sessionStorage.getItem('seeded')) {
          sessionStorage.setItem('seeded','yes');
          localStorage.setItem(key,value);
        }
      },{key:Vault.PREFIX+'1',value:Vault.encode(data,1)});
      await page.goto(pathToFileURL(require.resolve('../web/index.html')).href);
      await page.evaluate(()=>document.fonts.ready);
      const tap=id=>page.locator('#'+id).tap();
      for(const [index,e] of route.slice().reverse().entries()) {
        assert.equal(await page.locator('#shelfCount').textContent(),String(route.length-index));
        if(index % 2 === 0) {
          // The physical tray now sends its top find straight into the album.
          await tap('shelfBtn');
        } else {
          // The book still allows arbitrary pending finds to be selected.
          await tap('albumBtn');
          await tap('bookToRack');
          await tap('claim-'+e.id);
        }
        assert.equal(await page.locator('#exhibit-title').textContent(),e.name);
        assert.equal(await page.locator('#sheetBody .ev-face').textContent(),e.face+' · '+e.year);
        const short=require('../web/exhibit-view.js').shortStory(e.story);
        if(short)assert.equal(await page.locator('#exhibit-fact').textContent(),short);
        else assert.equal(await page.locator('#exhibit-fact').count(),0);
        assert(await page.locator('#exhibit-passport-body').isHidden());
        await tap('exhibit-passport');
        if(short!==e.story)assert((await page.locator('#exhibit-passport-body').textContent()).includes(e.story));
        await tap('exhibit-passport');
        const geometry=await page.evaluate(()=>{
          const a=document.getElementById('sheetBody'), h=document.getElementById('exhibit-title');
          return {body:a.scrollWidth,bodyVisible:a.clientWidth,head:h.scrollWidth,headVisible:h.clientWidth,
            headHeight:h.scrollHeight,headHeightVisible:h.clientHeight,text:h.textContent};
        });
        assert(geometry.body<=geometry.bodyVisible+1 && geometry.head<=geometry.headVisible+1 &&
          geometry.headHeight<=geometry.headHeightVisible+1,e.id+': '+JSON.stringify(geometry));
        await tap('returnBoard');
        for(let depth=0;depth<3&&!await page.locator('#modal').isHidden();depth++)await page.keyboard.press('Escape');
        assert(await page.locator('#modal').isHidden());
      }
      await page.reload();
      await tap('albumBtn');
      assert.equal(await page.locator('.albumItem:enabled').count(),route.length);
      assert.equal(await page.locator('.albumItem:disabled').count(),0);
      const saved=await page.evaluate(()=>Vault.open(localStorage,{economy:Economy.valid,
        collection:Collection.valid,consistent:Collection.consistent}).data);
      assert.deepEqual(saved.album.claimed,route.map(e=>e.id).reverse());
      assert.equal(saved.engine.walletKopecks,data.engine.walletKopecks);
      assert.deepEqual(errors,[]);
    } finally {await browser.close();}
  });
}
