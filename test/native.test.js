'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const code = fs.readFileSync(require.resolve('../web/native.js'), 'utf8');

function bridge(android = true) {
  const sent = [], timers = [], events = [];
  const doc = new EventTarget();
  const win = new EventTarget();
  class CustomEvent extends Event {
    constructor(name, options) { super(name, options); this.detail = options.detail; }
  }
  Object.assign(win, { document: doc, CustomEvent,
    setTimeout: fn => timers.push(fn), clearTimeout: i => { timers[i - 1] = null; } });
  if (android) win.ShredHost = { postMessage: json => sent.push(JSON.parse(json)) };
  vm.runInNewContext(code, { window: win });
  const api = win.ShredNative;
  for (const type of ['pause', 'resume', 'reward']) {
    win.addEventListener('shred:' + type, () => events.push(type));
  }
  api.ready();
  const state = detail => api.__receive({ op: 'state', ...detail });
  const result = (ad, detail) => api.__receive({ op: 'result', id: ad.id, kind: ad.kind, ...detail });
  return { api, sent, events, win, doc, timers, state, result };
}
const id = '555d8728-44ab-409d-8027-a6728c50498b';

test('web: no native bridge, no ad, reward or outgoing request', async () => {
  const { api, sent } = bridge(false);
  assert.equal(api.isAndroid, false);
  assert.equal(await api.rewarded('press_boost'), false);
  assert.equal(await api.interstitial('batch_clear'), false);
  assert.equal(api.haptic(), false);
  assert.equal(api.track('first_action'), false);
  assert.equal(api.pendingReward(), null);
  assert.equal(sent.length, 0);
});

test('Android: only one eligible show, confirmed reward and matching acknowledgement', async () => {
  const { api, sent, state, result, events } = bridge();
  assert.equal(await api.rewarded('press_boost'), false);
  state({ rewarded: true, interstitial: true });
  assert.equal(await api.rewarded('anything'), false);
  const first = api.rewarded('press_boost'), ad = sent.at(-1);
  assert.equal(await api.interstitial('batch_clear'), false);
  assert.equal(await api.rewarded('press_boost'), false);
  result({ ...ad, id: 42 }, { ok: true, receipt: id });
  assert.equal(api.pendingReward(), null);
  result(ad, { ok: true, receipt: id });
  assert.equal(await first, true);
  assert.deepEqual(events, ['pause', 'resume']);
  state({ rewarded: true, receipt: id });
  assert.equal(api.available('rewarded'), false);
  assert.equal(api.pendingReward().id, id);
  assert.equal(api.pendingReward().placement, 'press_boost');
  assert.equal(api.ackReward('anything'), false);
  assert.equal(api.ackReward(id), true);
  assert.deepEqual(sent.at(-1), { op: 'ack', id });
  assert.equal(api.pendingReward().id,id);
  api.__receive({op:'ack',id,ok:false});assert.equal(api.pendingReward().id,id);
  api.__receive({op:'ack',id,ok:true});assert.equal(api.pendingReward(),null);
  assert.equal(api.ackReward(id), false);
  result(ad, { ok: true, receipt: id });
  assert.equal(api.pendingReward(), null);
});

test('a closed or failed video is not a receipt; missed callbacks cannot grant', async () => {
  const { api, sent, state, result, timers } = bridge();
  for (const outcome of [{ ok: true }, { ok: true, receipt: 'wrong' }, { ok: false, receipt: id }]) {
    state({ rewarded: true });
    const play = api.rewarded('press_boost');
    result(sent.at(-1), outcome);
    assert.equal(await play, false);
  }
  state({ rewarded: true });
  const play = api.rewarded('press_boost'), stale = sent.at(-1);
  timers.at(-1)();
  assert.equal(await play, false);
  result(stale, { ok: true, receipt: id });
  assert.equal(api.pendingReward(), null);
});

test('independent blockers retain pause across ad return, native dialog and page hide', async () => {
  const { api, sent, state, result, events, doc, win } = bridge();
  state({ interstitial: true });
  const play = api.interstitial('batch_clear'), ad = sent.at(-1);
  state({ paused: true });
  doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange'));
  win.dispatchEvent(new Event('pagehide'));
  result(ad, { ok: true });
  assert.equal(await play, true);
  state({ paused: false });
  win.dispatchEvent(new Event('pageshow'));
  assert.deepEqual(events, ['pause']);
  doc.hidden = false; doc.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(events, ['pause', 'resume']);
});

test('recovered receipts replay once, back falls through unless consumed', () => {
  const { api, events, state, win } = bridge();
  state({ receipt: id }); state({ receipt: id });
  assert.deepEqual(events, ['reward']);
  assert.equal(api.pendingReward().id, id);
  assert.equal(api.__back(), false);
  win.addEventListener('shred:back', e => e.preventDefault());
  assert.equal(api.__back(), true);
});


test('a final durable state may precede result; explicit matching ACK backs off and resyncs',async()=>{
  const {api,state,sent,result,timers}=bridge();
  const k='shredder_turbo';
  state({paused:false,rewarded:true});
  const play=api.rewarded(k), ad=sent.at(-1);
  state({paused:false,adPending:true,receipt:id,receiptPlacement:k});
  assert.equal(api.pendingReward(),null);
  state({paused:false,adPending:false,receipt:id,receiptPlacement:k});
  assert.equal(await play,true);assert.equal(api.pendingReward().placement,k);
  assert.equal(api.ackReward(id),true);
  const before=sent.length;assert.equal(api.ackReward(id),true);assert.equal(sent.length,before);
  api.__receive({op:'ack',id:'bad',ok:true});assert.equal(api.pendingReward().id,id);
  timers.at(-1)();assert.deepEqual(sent.slice(-2),[{op:'sync'},{op:'ack',id}]);
  api.__receive({op:'ack',id,ok:true});assert.equal(api.pendingReward(),null);
  result(ad,{placement:k,ok:true,receipt:id});assert.equal(api.pendingReward(),null);
});
