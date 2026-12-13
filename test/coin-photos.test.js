'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),{loadImage,createCanvas}=require('@napi-rs/canvas');
const root=path.resolve(__dirname,'..'),js=fs.readFileSync(root+'/web/coin-photos.js','utf8'),manifest=require('../docs/COIN-SOURCES.json');
const originals=[1,5,10,50,100,200,500,1000];
test('eight verified Commons denominations, new asset bytes, transparency, and immutable individual attributions',async()=>{
 const rows=JSON.parse(js.match(/const rows=(.*?);\n/)[1]);
 a.deepEqual(rows.map(x=>x[0]),manifest);
 a.deepEqual(manifest.map(r=>r.id),originals);
 for(const [r,uri] of rows){
  a.match(r.originalSha256,/^[\da-f]{64}$/);a.equal(r.author,'DmVlKam');
  a.match(r.source,/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
  a.match(r.original,/^https:\/\/upload\.wikimedia\.org\//);a.equal(r.licenseUrl,'https://creativecommons.org/licenses/by/4.0/');
  const b=Buffer.from(uri.split(',')[1],'base64');a.equal(crypto.createHash('sha256').update(b).digest('hex'),r.assetSha256);
  const img=await loadImage(b);a.equal(img.width,96);a.equal(img.height,96);
  const c=createCanvas(96,96).getContext('2d',{willReadFrequently:true});c.drawImage(img,0,0);
  for(const [x,y] of [[0,0],[95,0],[0,95],[95,95]])a.equal(c.getImageData(x,y,1,1).data[3],0);
  for(const [x,y] of [[48,48],[46,10],[48,85],[15,48],[79,43]])a.equal(c.getImageData(x,y,1,1).data[3],255);
 }
 const sandbox={};vm.runInNewContext(js,sandbox);const api=sandbox.CoinPhotos;
 a.ok(Object.isFrozen(api.credits()));a.ok(api.credits().every(Object.isFrozen));
 a.equal(api.get('1'),null);a.equal(api.get(11),null);a.equal(api.get(1),null);
 a.doesNotMatch(js,/cbr\.ru|BanknotePhotos|chelyabinsk/i);
});
