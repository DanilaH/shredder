'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = fs.readFileSync(require.resolve('../web/sound.js'), 'utf8');
const names = 'tap grip coin paper cut press buy deny rare flush refill prestige'.split(' ');

// Keep the actual signal generator. Only replace the hardware/scheduler.
function world(options = {}) {
  const contexts = [];
  function node() {
    return {
      connect(other) { this.target = other; },
      disconnect() { this.target = null; }
    };
  }
  class Hardware {
    constructor(config) {
      if (options.broken || (options.legacy && config)) throw Error('unavailable');
      this.state = 'suspended';
      this.currentTime = 0;
      this.destination = node();
      this.allocations = 0;
      this.sources = [];
      if (options.legacy) this.createWaveShaper = null;
      contexts.push(this);
    }
    resume() {
      if (options.refused) return Promise.reject(Error('denied'));
      if (options.wait) return options.wait;
      this.state = 'running';
      return Promise.resolve();
    }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
    createWaveShaper() { this.guard = node(); return this.guard; }
    createGain() { return { ...node(), gain: { value: 1 } }; }
    createBuffer(channels, length, rate) {
      assert.equal(channels, 1);
      this.allocations++;
      const pcm = new Float32Array(length);
      return { rate, getChannelData: channel => channel === 0 ? pcm : null };
    }
    createBufferSource() {
      const source = {
        ...node(), playbackRate: { value: 1 }, started: false, stopped: false,
        start() {
          if (options.badStart) throw Error('audio device went away');
          this.started = true;
        },
        stop() { this.stopped = true; }
      };
      this.sources.push(source);
      return source;
    }
  }
  const env = {};
  if (options.jobs) {
    let id = 0;
    env.requestIdleCallback = fn => { options.jobs.set(++id, fn); return id; };
    env.cancelIdleCallback = key => options.jobs.delete(key);
  }
  if (!options.missing) env[options.legacy ? 'webkitAudioContext' : 'AudioContext'] = Hardware;
  vm.runInNewContext(code, env);
  return { sound: env.Sound, contexts };
}

test('no playback or hardware access before gesture, after mute, or on unsupported hosts', async () => {
  for (const options of [{}, { missing: true }, { broken: true }, { refused: true }]) {
    const { sound, contexts } = world(options);
    assert.equal(sound.play('coin'), false);
    assert.equal(await sound.resume(), false);
    assert.equal(contexts.length, 0);
    sound.setEnabled(false);
    assert.equal(await sound.unlock(), false);
    assert.equal(contexts.length, 0);
    sound.setEnabled(true);
    const supported = !Object.keys(options).length;
    assert.equal(await sound.unlock(), supported);
    assert.equal(sound.play('grip'), supported);
    sound.dispose();
  }
});

test('each cue generates a distinct, finite, bounded mono clip; hot replay uses cache', async () => {
  const { sound, contexts } = world();
  await sound.unlock();
  const ac = contexts[0], buffers = new Set(), hashes = new Set();
  const curve = ac.guard.curve;
  assert.equal(curve[512], 0);
  assert.equal(curve[384], -.25);
  assert.ok(curve[0] > -.90 && curve[1024] < .90);
  assert.ok(curve.every((x, i) => !i || x >= curve[i-1]));
  let bytes = 0;
  for (const name of names) {
    assert.ok(sound.play(name), name);
    const voice = ac.sources.at(-1);
    assert.ok(voice.started && voice.target.target.target === ac.guard);
    const pcm = voice.buffer.getChannelData(0);
    buffers.add(voice.buffer);
    hashes.add(require('node:crypto').createHash('sha256').update(pcm).digest('hex'));
    bytes += pcm.byteLength;
    assert.equal(voice.buffer.rate, 24000);
    assert.equal(pcm[0], 0);
    assert.ok(Math.abs(pcm.at(-1)) < .001);
    const peak = pcm.reduce((p, x) => Math.max(p, Math.abs(x)), 0);
    const rms = Math.sqrt(pcm.reduce((s, x) => s + x * x, 0) / pcm.length);
    assert.ok(peak > .16 && peak <= .40 && rms > .012 && rms < .15,
      name + ': peak ' + peak + ' RMS ' + rms);
    voice.onended();
    assert.equal(voice.target, null);
    ac.currentTime += 2;
    assert.ok(sound.play(name));
    assert.equal(ac.sources.at(-1).buffer, voice.buffer);
    ac.sources.at(-1).onended();
  }
  assert.equal(ac.allocations, names.length);
  assert.equal(buffers.size, names.length);
  assert.equal(hashes.size, names.length);
  assert.ok(bytes < 512 * 1024);
});

test('tap storms are bounded; reserved voices let a find sound over machinery', async () => {
  const { sound, contexts } = world();
  await sound.unlock();
  const ac = contexts[0];
  const active = () => ac.sources.filter(s => s.target && s.started && !s.stopped);
  for (const key of ['__proto__', 'constructor', null, 'unknown']) assert.equal(sound.play(key), false);
  for (const x of [-1, 0, Infinity, NaN]) assert.equal(sound.play('grip', x), false);
  assert.ok(sound.play('grip', 800));
  assert.equal(ac.sources[0].target.gain.value, 1);
  for (let i = 0; i < 1000; i++) assert.equal(sound.play('grip'), false);
  for (let i = 0; i < 20; i++) {
    ac.currentTime += .100;
    sound.play('cut');
  }
  assert.equal(active().length, 7);
  for (const name of ['buy', 'tap', 'refill', 'press', 'deny']) assert.ok(sound.play(name));
  assert.equal(active().length, 12);
  assert.ok(sound.play('rare'));
  assert.ok(ac.sources[0].stopped);
  assert.equal(active().length, 12);
  sound.pause();
  assert.equal(active().length, 0);
  assert.equal(ac.state, 'suspended');
  assert.equal(sound.play('rare'), false);
  await sound.resume();
  assert.ok(sound.play('rare'));
  sound.setEnabled(false);
  assert.equal(active().length, 0);
  assert.equal(await sound.resume(), false);
  assert.equal(sound.play('tap'), false);
  await sound.setEnabled(true);
  assert.ok(sound.play('tap'));
  sound.dispose();
  assert.equal(active().length, 0);
  assert.equal(ac.state, 'closed');
  assert.equal(ac.guard.target, null);
});

test('stale unlock cannot restart muted audio; failed start releases its graph', async () => {
  let resolve;
  const wait = new Promise(done => { resolve = done; });
  const { sound, contexts } = world({ wait });
  const pending = sound.unlock();
  assert.ok(sound.play('coin')); // Scheduled as part of the unlocking gesture.
  sound.setEnabled(false);
  resolve();
  assert.equal(await pending, false);
  assert.equal(contexts[0].sources[0].target, null);
  assert.equal(sound.play('coin'), false);
  const lost = world({ badStart: true });
  await lost.sound.unlock();
  assert.equal(lost.sound.play('paper'), false);
  assert.equal(lost.contexts[0].sources[0].target, null);
});

test('legacy constructor and closed context recovery are non-fatal', async () => {
  const { sound, contexts } = world({ legacy: true });
  assert.ok(await sound.unlock());
  assert.ok(sound.play('flush'));
  contexts[0].close();
  assert.equal(sound.play('tap'), false);
  assert.ok(await sound.unlock());
  assert.equal(contexts.length, 2);
  assert.ok(sound.play('tap'));
  sound.dispose();
  sound.dispose();
});

test('idle prewarming is incremental, silent and cancelled by lifecycle events', async () => {
  const jobs = new Map();
  const { sound, contexts } = world({ jobs });
  const step = budget => {
    assert.equal(jobs.size, 1);
    const [id, callback] = jobs.entries().next().value;
    jobs.delete(id);
    callback({ timeRemaining: () => budget, didTimeout: false });
  };
  await sound.unlock();
  const ac = contexts[0];
  step(0);
  assert.equal(ac.allocations, 0);
  step(16);
  assert.equal(ac.allocations, 1);
  const stale = jobs.values().next().value;
  sound.pause();
  assert.equal(jobs.size, 0);
  await sound.resume();
  stale({ didTimeout: true });
  assert.equal(ac.allocations, 1);
  for (let i = 1; i < names.length; i++) step(16);
  assert.equal(jobs.size, 0);
  assert.equal(ac.sources.length, 0);
  assert.equal(ac.allocations, names.length);
  assert.ok(sound.play('prestige'));
  assert.equal(ac.allocations, names.length);
  sound.dispose();
});
