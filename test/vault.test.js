const test = require('node:test'), assert = require('node:assert/strict');
const Vault = require('../web/vault.js');
function memory() {
  const store = new Map();
  return {setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)??null};
}
const validators={economy:s=>s?.valid,collection:s=>s?.valid};
const state=n=>({engine:{valid:true,n},album:{valid:true},settings:{sound:false}});
test('atomic blocks survive torn last writes with both game and shelf rolled back together',()=>{
  const storage=memory(), v=Vault.open(storage,validators);
  assert.ok(v.save(state(1)));
  assert.ok(v.save(state(2)));
  storage.setItem(Vault.PREFIX+'0','{"body":"broken"}');
  const other=Vault.open(storage,validators);
  assert.ok(other.recovered);assert.equal(other.data.engine.n,1);
  assert.equal(other.data.settings.sound,false);assert.equal(other.data.record.manual,0);
  assert.equal(other.save({...state(3),album:{valid:false}}),false);
  assert.ok(other.save(state(3)));assert.equal(Vault.open(storage,validators).data.engine.n,3);
});
test('security and quota errors do not crash gameplay or acknowledge an unpaid reward',()=>{
  assert.equal(Vault.open(null,validators).save(state(0)),false);
  const storage=memory();storage.setItem=()=>{throw new Error('quota')};
  const v=Vault.open(storage,validators);assert.equal(v.save(state(1)),false);assert.ok(v.volatile);
});
test('stale document does not write over later progress',()=>{
  const storage=memory(),first=Vault.open(storage,validators),second=Vault.open(storage,validators);
  first.save(state(9));assert.equal(second.save(state(5)),false);
  assert.ok(second.conflict);assert.equal(Vault.open(storage,validators).data.engine.n,9);
});
