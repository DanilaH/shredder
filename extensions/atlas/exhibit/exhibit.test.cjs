'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {open,shortStory}=require('../../../web/exhibit-view.js');
test('A brief independent detail is not padded or invented',()=>{
 assert.equal(shortStory(null),'');
 assert.equal(shortStory('  Небольшая деталь. '),'Небольшая деталь.');
 assert.equal(shortStory('Это коротко. '+('Длинное продолжение '.repeat(30))),'Это коротко.');
 assert.equal(shortStory('Лишние слова '.repeat(30)),'');
});
test('No document or no live exhibit cannot open a fake sheet',()=>{
 assert.equal(open({}),false);
 let call=0;
 assert.equal(open({body:{ownerDocument:{}},show(){call++;},back(){},read:()=>null}),false);
 assert.equal(call,0);
});
