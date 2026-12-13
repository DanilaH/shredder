'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {createCanvas}=require('@napi-rs/canvas');
const {create,valid,signature}=require('../web/texture-mask');
function fixture(){
  const c=createCanvas(64,64),o=c.getContext('2d');
  o.fillStyle='#fff';o.fillRect(0,0,64,64);
  o.fillStyle='#664422';o.beginPath();o.arc(31,32,29,0,Math.PI*2);o.fill();
  o.fillStyle='#fff';o.fillRect(28,29,6,6);
  const uri=c.toDataURL('image/png');
  c.getAttribute=()=>uri;
  const row={id:'specimen',sourceSha:require('node:crypto').createHash('sha256').update(c.toBuffer('image/png')).digest('hex'),
    tag:signature(uri),w:64,h:64,sx:2/64,sy:3/64,sw:58/64,sh:58/64,geometry:'ellipse'};
  const dst=createCanvas(64,64).getContext('2d');
  const pixel=(x,y)=>[...dst.getImageData(x,y,1,1).data];
  return {c,row,dst,pixel};
}
test('reviewed off-centre contour removes the exterior but not internal whites or the rim',()=>{
  const {c,row,dst,pixel}=fixture();
  assert.ok(valid(row));assert.equal(create([row]).draw(dst,c,row.id,0,0,64,64),true);
  assert.deepEqual(pixel(0,0),[0,0,0,0]);assert.deepEqual(pixel(31,31),[255,255,255,255]);
  assert.deepEqual(pixel(3,31),[102,68,34,255]);assert.equal(pixel(61,32)[3],0);
  dst.fillStyle='red';dst.fillRect(0,0,1,1);
  assert.deepEqual(pixel(0,0),[255,0,0,255],'clip must not leak into next sprite');
});
test('unknown, untouched, invalid or replaced artwork uses the normal full-face path',()=>{
  const {c,row,dst}=fixture(),draw=r=>create([r]).draw(dst,c,row.id,0,0,64,64);
  for(const p of [{...row,id:'other'},{...row,geometry:'rectangle',sx:0,sy:0,sw:1,sh:1},
    {...row,sx:1},{...row,clip:[[0,0],[1,0],[2,1]]},{...row,sourceSha:'x'},{...row,tag:'0'}])
    assert.equal(draw(p),false);
  const api=create([row]);assert.equal(api.draw(dst,c,row.id,0,0,64,64),true);
  c.getAttribute=()=>null;c.src='data:image/png;base64,YQ==';assert.equal(api.draw(dst,c,row.id,0,0,64,64),false);
});
test('irregular paper perimeter is local, alias-aware, and CSS hides exactly that outline',()=>{
  const {c,row,dst,pixel}=fixture(),classes=new Set();
  const api=create([{...row,id:'exhibit:ticket',geometry:'rectangle',clip:[[.07,.08],[1,0],[1,1],[0,.96]]}]);
  assert.equal(api.draw(dst,c,'ticket',0,0,64,64),true);
  assert.equal(pixel(0,0)[3],0);assert.deepEqual(pixel(31,31),[255,255,255,255]);
  const img={getAttribute:c.getAttribute,style:{removeProperty(){delete this.clipPath;}},
    classList:{add:c=>classes.add(c),contains:c=>classes.has(c),toggle:(c,b)=>b?classes.add(c):classes.delete(c),
      remove:(...list)=>list.forEach(c=>classes.delete(c))}};
  assert.equal(api.apply(img,'exhibit:ticket'),true);
  assert.match(img.style.clipPath,/^polygon\(7% 8%/);assert.ok(classes.has('shred-texture-paper'));
  assert.equal(api.apply(img,'unknown'),false);assert.equal(classes.size,0);assert.equal(img.style.clipPath,undefined);
});
