/* The game never invents an ad result. Hosts without our local Android bridge
 * stay playable without advertising or analytics. This file is a classic script. */
(function (w) {
  'use strict';
  const doc = w.document;
  const host = w.ShredHost;
  const isAndroid = !!host && typeof host.postMessage === 'function';
  const placements = { rewarded: new Set(['shredder_turbo','press_boost']), interstitial: new Set(['batch_clear']) };
  const blocked = new Set();
  const inventory = { rewarded: false, interstitial: false };
  let nextId = 0;
  let active = null;
  let receipt = null;
  let started = false;
  let ack = null;

  function send(op, data) {
    if (!isAndroid) return false;
    try { host.postMessage(JSON.stringify(Object.assign({ op }, data))); return true; }
    catch (_) { return false; }
  }
  function fire(name, detail, cancelable = false) {
    return w.dispatchEvent(new w.CustomEvent('shred:' + name, { detail, cancelable }));
  }
  function block(name, on) {
    const wasPaused = blocked.size > 0;
    if (on) blocked.add(name);
    else blocked.delete(name);
    if (started && wasPaused !== (blocked.size > 0)) {
      fire(blocked.size ? 'pause' : 'resume', { reason: name });
    }
  }
  function available(kind) {
    return isAndroid && started && !active && !blocked.size &&
      inventory[kind] === true && !(kind === 'rewarded' && receipt);
  }
  function accept(id, placement) {
    if(!placements.rewarded.has(placement))return false;
    if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) return false;
    if(receipt)return false;
    receipt = Object.freeze({ id, placement });
    return true;
  }
  function finish(request, result) {
    if (active !== request) return;
    w.clearTimeout(request.timer);
    active = null;
    block('fullscreen', false);
    request.resolve(result);
    fire('ads');
  }
  function show(kind, placement) {
    if (!placements[kind]?.has(placement) || !available(kind)) return Promise.resolve(false);
    return new Promise(resolve => {
      const current = { id: ++nextId, kind, placement, resolve };
      active = current;
      inventory[kind] = false;
      block('fullscreen', true);
      // Last resort if the bridge itself stops replying. Native has its own,
      // shorter return-to-foreground watchdog. A lost callback never earns a prize.
      current.timer = w.setTimeout(() => {
        finish(current, false);
        send('sync');
      }, 180000);
      if (!send('show', { kind, placement, id: current.id })) finish(current, false);
    });
  }
  function receive(message) {
    if (!isAndroid || !message || !started) return;
    if (message.op === 'state') {
      block('host', message.paused === true);
      inventory.rewarded = message.rewarded === true;
      inventory.interstitial = message.interstitial === true;
      const idle=message.paused===false&&message.adPending!==true;
      const placement=message.receiptPlacement??'press_boost', ad=active;
      if (message.receipt && message.paused!==true && message.adPending!==true && !ad && accept(message.receipt,placement)) fire('reward', receipt);
      else if(idle&&ad?.kind==='rewarded'&&placement===ad.placement&&
          message.receipt&&accept(message.receipt,placement)) {
        // A durable final state is the same narrow boundary as a matching
        // result, including when the native result was lost or reordered.
        finish(ad,true);
      }
      fire('ads',{source:'host-state',idle:idle&&!active&&!message.receipt&&!receipt});
    } else if (message.op === 'ack' && ack && message.id===ack.id && message.ok===true) {
      w.clearTimeout(ack.timer);ack=null;receipt=null;fire('ads');
    } else if (message.op === 'result' && active &&
        message.id === active.id && message.kind === active.kind) {
      const ad = active;
      const exact=message.placement===ad.placement ||
        message.placement===undefined && ad.placement!=='shredder_turbo';
      let ok = exact && message.ok === true;
      if (ad.kind === 'rewarded') ok = ok && accept(message.receipt,ad.placement);
      finish(ad, ok);
    }
  }
  function tryAck(current, sync=false) {
    if(ack!==current||receipt?.id!==current.id)return;
    if(!doc.hidden&&!blocked.has('page')){
      if(sync)send('sync');
      send('ack',{id:current.id});
    }
    if(ack!==current)return;
    current.timer=w.setTimeout(()=>tryAck(current,true),current.delay);
    current.delay=Math.min(15000,current.delay*2);
  }
  function visibility() {
    block('visibility', !!doc.hidden);
    if (started && !doc.hidden) send('sync');
  }
  doc.addEventListener('visibilitychange', visibility);
  w.addEventListener('pagehide', () => block('page', true));
  w.addEventListener('pageshow', () => { block('page', false); visibility(); });
  w.ShredNative = Object.freeze({
    isAndroid,
    get paused() { return blocked.size > 0; },
    ready() {
      if (!started) {
        started = true;
        if (blocked.size) fire('pause', { reason: 'visibility' });
        visibility();
        send('ready');
      } else send('sync');
    },
    available,
    rewarded: placement => show('rewarded', placement),
    interstitial: placement => show('interstitial', placement),
    pendingReward: () => receipt && Object.assign({}, receipt),
    sync:()=>send('sync'),
    ackReward(id) {
      // Only the positive matching response clears the pending UUID; the
      // native host may retain it after a failed disk commit or resend the ack.
      if(!receipt||id!==receipt.id)return false;
      if(!ack){ack={id,delay:800,timer:null};tryAck(ack);}
      return true;
    },
    setBanner: show => send('banner', { show: show === true }),
    track: (name, params = {}) => send('track', { name, params }),
    privacy: () => send('privacy'),
    haptic: (kind = 'tap') => send('haptic', { kind }),
    __receive: receive,
    __back: () => !fire('back', undefined, true)
  });
})(window);
