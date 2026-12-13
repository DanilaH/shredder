'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createCanvas } = require('@napi-rs/canvas');
const Art = require('../web/art.js');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const coins = [1, 5, 10, 50, 100, 200, -500, -1000];
const notes = [500, 1000, 5000, 10000, 50000, 100000, 500000];
const pixels = (ctx, x=0, y=0, w=ctx.canvas.width, h=ctx.canvas.height) =>
  ctx.getImageData(x, y, w, h).data;
const hash = (ctx, ...rect) => createHash('sha256').update(pixels(ctx, ...rect)).digest('hex');
const context = (w, h) => createCanvas(w, h).getContext('2d');
function sample(k, scale = 1, angle = 0, stack = 1, held = false) {
  const c = context(120*scale, 120*scale);
  c.scale(scale, scale);
  Art.money(c, k, 60, 60, angle, 1, held, stack);
  return c;
}

test('each denomination has its own face; signed 5 and 10 ruble coins stay distinct from paper', () => {
  const seen = new Set();
  for (const k of [...coins, ...notes]) {
    const c = sample(k);
    const image = pixels(c);
    let area = 0;
    for (let i=3; i<image.length; i+=4) if (image[i]===255) area++;
    assert.ok(coins.includes(k) ? area > 850 && area < 1700 : area > 2750 && area < 3000,
      'incorrect opaque area for '+k+': '+area);
    assert.equal(pixels(c, 60, 60, 1, 1)[3], 255, 'missing centre of '+k);
    seen.add(hash(c));
  }
  assert.equal(seen.size, 15);
  const blank = hash(context(120, 120));
  for (const unsupported of [0, -1, 3, 25, 999, 5000000, Infinity, NaN, '500', '__proto__']) {
    assert.equal(hash(sample(unsupported)), blank, 'unsupported money must not become a paid sprite');
  }
});

test('at one world pixel the moving notes keep the denomination and city silhouettes', () => {
  for (const k of notes) {
    for (const angle of [-.3, 0, .3]) {
      const c = sample(k, 1, angle);
      for (const x of [34, 65]) {
        const data = pixels(c, x, 53, 18, 14);
        let min = 255, max = 0;
        for(let i=0; i<data.length; i+=4) {
          // Relative green-channel range catches a missing stamp on a light slip.
          assert.ok(data[i+3]>240);
          min = Math.min(min, data[i+1]); max = Math.max(max, data[i+1]);
        }
        assert.ok(max-min>70, 'lost inner print or architecture on '+k+' / '+angle+' / '+x);
      }
    }
  }
});

test('grip outline and stack quantities differ, including the late-game quantity cap', () => {
  for(const k of [-500, 500000]) {
    const values = [1, 2, 3, 7, 8, 9, 11, 100, 260, 899, 900];
    const hashes = values.map(n=>hash(sample(k, 2, -.23, n)));
    assert.equal(new Set(hashes).size, values.length);
    assert.notEqual(hash(sample(k, 2, -.23, 900, true)), hashes.at(-1));
    assert.equal(hash(sample(k, 2, -.23, 2)), hashes[1], 'rebuilding an evicted count tab must be deterministic');
  }
});

test('foreground never masks the cash tray, belt, or receiving roller', () => {
  const c=context(360,400);
  Art.board(c,0,0,0);
  Art.money(c,100000,214,327,.03,1);
  const top=hash(c,0,0,360,333), bottom=hash(c,0,333,360,67);
  Art.front(c,0,1);
  assert.equal(hash(c,0,0,360,333),top);
  assert.notEqual(hash(c,0,333,360,67),bottom);
  const rgba=pixels(c);
  for(let i=3;i<rgba.length;i+=4) if(rgba[i]!==255) assert.fail('gap in machine at pixel '+((i-3)/4));
});

test('drive moves the tread, cutter and dial; repeated time is a true still frame', () => {
  const c=context(360,400);
  const frame=(t,d,clear)=>{Art.board(c,t,d,clear);Art.front(c,t,d);};
  frame(0,0,0);
  const tray=hash(c,34,48,200,230), belt=hash(c,280,30,58,230);
  const blades=hash(c,166,319,180,25), dial=hash(c,226,355,30,30);
  frame(.089,.8,0);
  assert.equal(hash(c,34,48,200,230),tray, 'felt must not crawl');
  assert.notEqual(hash(c,280,30,58,230),belt);
  assert.notEqual(hash(c,166,319,180,25),blades);
  assert.notEqual(hash(c,226,355,30,30),dial);
  const still=hash(c);
  frame(.089,.8,0); assert.equal(hash(c),still);
  const lowerLip=hash(c,35,300,198,13);
  frame(.28,0,1); assert.notEqual(hash(c,35,300,198,13),lowerLip);
  const emptyCentre=hash(c,34,46,200,230);
  frame(.57,0,1); assert.equal(hash(c,34,46,200,230),emptyCentre, 'sweep must stay off the receipt');
  frame(.7,0,0); assert.equal(hash(c,34,48,200,230),tray);
});

test('every layer preserves the caller transform, clipping, alpha and sampling mode', () => {
  const c=context(390,430);
  c.beginPath(); c.rect(15,15,360,400); c.clip(); c.translate(13,11); c.scale(1.06,1.08);
  c.globalAlpha=.64; c.imageSmoothingEnabled=true; c.fillStyle='#e73280';
  function state() {
    const {a,b,c:y,d,e,f}=c.getTransform();
    return [a,b,y,d,e,f,c.globalAlpha,c.imageSmoothingEnabled];
  }
  const before=state();
  Art.board(c,2,1,.5); assert.deepEqual(state(),before);
  Art.money(c,5000,50,50,-.19,1.03,true,900); assert.deepEqual(state(),before);
  Art.front(c,2,.7); assert.deepEqual(state(),before);
  assert.equal(pixels(c,14,15,1,1)[3],0);
  assert.notEqual(pixels(c,15,15,1,1)[3],0);
  // The native canvas binding can cache a stale fillStyle *getter* across
  // restore(). Check the actual ink of the caller's next draw instead.
  c.globalAlpha=1; c.fillRect(10,10,8,8);
  assert.deepEqual([...pixels(c,27,25,1,1)],[231,50,128,255]);
});

test('old Android WebView path uses regular canvases and reuses all stamps at steady state', () => {
  let created=0, pixelsAllocated=0;
  const env={document:{createElement(kind) {
    assert.equal(kind,'canvas'); created++;
    const el=createCanvas(1,1), make=el.getContext.bind(el);
    el.getContext=(...args)=>{pixelsAllocated+=el.width*el.height;return make(...args);};
    return el;
  }}};
  vm.runInNewContext(read('web/art.js'),env);
  const ctx=context(360,400);
  function frame(){
    env.Art.board(ctx,0,0,0);
    for(const k of [...coins,...notes])env.Art.money(ctx,k,180,165,.24,1,true,900);
    env.Art.front(ctx,0,0);
  }
  frame();
  const initial=created;
  assert.ok(initial>15 && initial<50);
  assert.ok(pixelsAllocated<600000);
  frame(); assert.equal(created,initial);
});

test('launcher vectors match the SVG and all foreground corners fit the adaptive 66 dp circle', () => {
  const res='android/app/src/main/res/';
  const source=read('docs/ICON.svg');
  const original=[...source.matchAll(/<g id="(.*?)">([\s\S]*?)<\/g>/g)].map(([,name,source])=>({
    name, paths:[...source.matchAll(/<path fill="(#[0-9a-f]+)" d="([^"]+)"/g)].map(([,fill,d])=>[fill,d])
  }));
  const android=xml=>[...xml.matchAll(/<path android:fillColor="(#[0-9a-f]+)" android:pathData="([^"]+)"/g)].map(([,fill,d])=>[fill,d]);
  const adaptive=read(res+'drawable-anydpi-v26/shredder.xml');
  assert.deepEqual(original.map(g=>g.name),['background','foreground']);
  assert.deepEqual(android(read(res+'drawable/shredder.xml')),original.flatMap(g=>g.paths));
  const mask=read(res+'drawable/shredder_mono.xml');
  const mono=[...mask.matchAll(/android:pathData="([^"]+)"/g)].map(([,d])=>['#ffffff',d]);
  assert.equal(mono.length,4);
  for(const {name,paths} of [...original,{name:'mono',paths:mono}]){
    const tag=name==='mono'?'monochrome':name;
    assert.ok(adaptive.includes('<'+tag+' android:drawable="@drawable/shredder_'+name+'"'));
    assert.ok(paths.length>0);
    const xml=read(res+'drawable/shredder_'+name+'.xml');
    if(name!=='mono')assert.deepEqual(android(xml),paths);
    if(name==='background')continue;
    const property=k=>Number(xml.match(new RegExp('android:'+k+'="([0-9.]+)"'))[1]);
    const sx=property('scaleX'),sy=property('scaleY'),dx=property('translateX'),dy=property('translateY');
    assert.equal(property('viewportWidth'),108);
    assert.equal(property('viewportHeight'),108);
    for(const [,d] of paths){
      let x=0,y=0;
      assert.doesNotMatch(d,/[^MHVZ\d \-]/);
      for(const [,cmd,a,b] of d.matchAll(/([MHV])(-?\d+)(?: (-?\d+))?/g)){
        if(cmd==='M'){x=Number(a);y=Number(b);}
        if(cmd==='H')x=Number(a);
        if(cmd==='V')y=Number(a);
        assert.ok(Math.hypot(x*sx+dx-54,y*sy+dy-54)<=33,'masked corner at '+x+','+y);
      }
    }
  }
});
