// Workshop mixer: embedded recordings plus original interface signals. No network, autoplay or game RNG.
(function (root) {
  'use strict';

  // Hz, seconds. A fixed mono sample rate keeps the cache and processing
  // bounded even on a 96 kHz output.
  const RATE = 24000, TAU = Math.PI * 2, MAX_VOICES = 12, ORDINARY = 7;
  // Duration, peak, retrigger interval, priority (machines < actions < milestones).
  const cues = Object.freeze({
    tap:      [.075, .18, .055, 1],
    grip:     [.120, .25, .052, 0],
    coin:     [.255, .23, .060, 0],
    paper:    [.185, .30, .068, 0],
    cut:      [.228, .31, .090, 0],
    press:    [.220, .36, .110, 1],
    buy:      [.360, .32, .090, 1],
    deny:     [.165, .19, .180, 1],
    rare:     [.810, .33, .305, 2],
    flush:    [.590, .36, .250, 2],
    refill:   [.355, .32, .170, 1],
    prestige: [1.25, .39, .450, 2]
  });

  const recorded = root.ShredFoley;
  // Retrigger interval, voices per cue, trim. One motor voice at a time:
  // a cluster of bills reads as one cut without cutting off its tail.
  const recordedMix = Object.freeze({
    coin: [.074, 3, .67], paper: [.082, 2, .65],
    cut: [.185, 1, .71], rare: [.305, 1, .79]
  });

  function makeSynthetic(name) {
    const { sin, exp, abs, min, round } = Math;
    const [seconds, peak] = cues[name];
    const samples = new Float32Array(Math.ceil(seconds * RATE));
    let seed = 0x4c5c3e51 ^ name.charCodeAt(0);
    function noise() {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      return seed / 2147483648;
    }

    // A sine mode with a falling pitch. Integrating frequency avoids jumps in
    // phase on the little bass thumps. Every layer has its own soft attack.
    function mode(at, length, start, end, level, attack = .002, decay = 6) {
      const offset = round(at * RATE);
      const n = min(round(length * RATE), samples.length - offset);
      const sweep = exp(-7 / n), fade = exp(-decay / n);
      const base = end * TAU / RATE, rise = 1 / (RATE * attack);
      let phase = 0, pitch = (start - end) * TAU / RATE, gain = level;
      for (let i = 0; i < n; i++) {
        phase += base + pitch;
        samples[offset + i] += sin(phase) * min(1, i * rise, (n - i) / 48) * gain;
        gain *= fade;
        pitch *= sweep;
      }
    }

    // Two one-pole filters, a short amplitude contour and a varying cutoff
    // distinguish the broad swishes, narrow paper snaps and blunt motor impacts.
    function friction(at, length, from, to, level, flutter = 0) {
      const offset = round(at * RATE);
      const n = min(round(length * RATE), samples.length - offset);
      let fast = 0, slow = 0;
      for (let i = 0; i < n; i++) {
        const u = i / n, k = from + (to - from) * u;
        fast += k * (noise() - fast);
        slow += k * .32 * (fast - slow);
        const env = min(1, u * 9, (1 - u) * 6) * (1 - u * .5);
        const teeth = flutter ? .64 + .36 * sin(TAU * flutter * i / RATE) : 1;
        samples[offset + i] += (fast - slow) * level * env * teeth;
      }
    }
    function knock(at, k, level) {
      friction(at, .023, .90, .29, level * .52);
      mode(at, .071, 615 * k, 342 * k, .69 * level, .001);
      mode(at, .062, 1240 * k, 827 * k, .23 * level);
    }
    function ring(at, pitch, length, level) {
      mode(at, length, pitch, pitch, level, .003, 4.8);
      mode(at, length * .56, pitch * 2.005, pitch * 2, level * .30);
      mode(at, length * .33, pitch * 3.21, pitch * 3.18, level * .17);
    }
    function chord(pitches, step, length) {
      pitches.forEach((p, i) => ring(.012 + step * i, p, length, .62 + i * .06));
    }

    switch (name) {
      case 'tap':
        knock(0, 1.14, .8);
        break;
      case 'grip':
        friction(0, .064, .15, .65, .78);
        knock(.022, .78, .68);
        mode(.025, .080, 154, 225, .38);
        break;
      case 'coin':
        // Inharmonic rim modes, then one quieter bounce on the table.
        friction(0, .015, .85, .35, .58);
        mode(0, .248, 1470, 1455, .59);
        mode(.001, .120, 2427, 2410, .28);
        mode(.002, .078, 3910, 3905, .19);
        mode(.004, .093, 572, 395, .30);
        mode(.061, .131, 1501, 1483, .22);
        break;
      case 'paper':
        friction(0, .090, .32, .92, .82, 38);
        friction(.041, .034, .96, .41, .72);
        friction(.073, .105, .60, .07, 1.18);
        break;
      case 'cut':
        mode(.001, .218, 215, 104, .22, .012, 2.7);
        mode(.006, .183, 423, 212, .11, .008, 2.9);
        friction(.002, .188, .69, .17, .74, 54);
        for (let j = 0; j < 4; j++) knock(.011 + j * .041, .57 - j * .045, .29 - j * .03);
        friction(.137, .074, .53, .11, .59);
        break;
      case 'press':
        friction(0, .065, .13, .64, .62);
        mode(.030, .176, 285, 87, .8, .003, 5);
        mode(.034, .121, 450, 184, .54);
        knock(.031, .7, .69);
        knock(.122, .51, .34);
        break;
      case 'buy':
        knock(0, 1.33, .53);
        ring(.019, 659.25, .196, .73);
        ring(.094, 987.77, .248, .70);
        break;
      case 'deny':
        mode(0, .148, 276, 173, .40, .004, 3.9);
        knock(.066, .54, .29);
        break;
      case 'rare':
        // Same E/A colour as the register, but a brighter long tail.
        chord([659.25, 830.61, 987.77, 1318.51], .089, .526);
        friction(.014, .115, .16, .76, .32);
        break;
      case 'flush':
        knock(0, .52, 1.12);
        mode(.01, .182, 198, 110, .65);
        chord([329.63, 493.88, 659.25, 987.77], .077, .34);
        break;
      case 'refill':
        // The tray slides out, slips ripple over one another, the catch closes.
        mode(0, .177, 115, 260, .27, .035, 2.7);
        friction(0, .220, .22, .42, .98, 30);
        for (let i = 0; i < 5; i++) friction(.066 + i * .037, .067, .73, .16, .88);
        knock(.241, .73, .84);
        mode(.246, .101, 251, 146, .54);
        break;
      case 'prestige':
        knock(0, .68, .80);
        chord([329.63, 493.88, 659.25, 830.61, 987.77, 1318.51], .104, .703);
        ring(.520, 329.63, .704, .52);
        break;
    }
    let max = .001;
    for (let i = 0; i < samples.length; i++) max = Math.max(max, abs(samples[i]));
    const scale = peak / max;
    for (let i = 0; i < samples.length; i++) samples[i] *= scale;
    return samples;
  }

  // These short UI signals can be needed during the unlocking pointer event.
  // Prepare them without touching audio hardware or delaying input handlers.
  const immediate = new Map();
  if (recorded) for (const key of ['tap', 'grip', 'buy', 'deny']) {
    immediate.set(key, makeSynthetic(key));
  }
  function makeSample(ac, name) {
    const foley = recorded?.create(ac, name);
    if (foley) return foley;
    const samples = immediate.get(name) || makeSynthetic(name);
    const buffer = ac.createBuffer(1, samples.length, RATE);
    buffer.getChannelData(0).set(samples);
    return buffer;
  }

  let context = null, output = null, limiter = null, pending = null;
  let enabled = true, paused = false, pitchStep = 0;
  const cache = new Map(), voices = new Set(), last = new Map();
  // Keep uncommon cold clip generation away from pointer and render callbacks.
  // No audio access before unlock. Hosts without idle slots stay fully lazy.
  const warmOrder = ['coin', 'rare', 'tap', 'grip', 'press', 'flush',
    'buy', 'refill', 'paper', 'cut', 'deny', 'prestige'];
  let idle = null;
  function prepare() {
    if (!enabled || paused || !context || idle !== null ||
        cache.size === warmOrder.length || typeof root.requestIdleCallback !== 'function') return;
    const active = context;
    try {
      const job = root.requestIdleCallback(deadline => {
        if (idle !== job || active !== context) return;
        idle = null;
        if (!enabled || paused || active.state !== 'running') return;
        const next = warmOrder.find(key => !cache.has(key));
        if (!next) return;
        if (deadline.didTimeout || deadline.timeRemaining() > 4) {
          try { cache.set(next, makeSample(active, next)); }
          catch (_) { return; }
        }
        prepare();
      }, { timeout: 1500 });
      idle = job;
    } catch (_) { /* opportunistic only */ }
  }
  function quietly(node, method) {
    try {
      const result = node[method]();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch (_) { /* a closed context must never block the game */ }
  }
  function release(voice) {
    if (!voices.delete(voice)) return;
    voice.source.onended = null;
    quietly(voice.source, 'disconnect');
    quietly(voice.gain, 'disconnect');
  }
  function stop(voice) {
    release(voice);
    quietly(voice.source, 'stop');
  }
  function silence() {
    pending = null;
    if (idle !== null) {
      try { root.cancelIdleCallback(idle); } catch (_) { /* stale callbacks are ignored */ }
      idle = null;
    }
    voices.forEach(stop);
    last.clear();
    if (context) quietly(context, 'suspend');
  }
  function dispose() {
    silence();
    if (output) quietly(output, 'disconnect');
    if (limiter) quietly(limiter, 'disconnect');
    if (context) quietly(context, 'close');
    cache.clear();
    limiter = output = context = null;
  }

  function wake() {
    if (!enabled || paused || !context) return Promise.resolve(false);
    if (pending) return pending;
    const current = context;
    let request;
    // Even when state still says "running", a suspend may be queued. Resume
    // is idempotent and ordered after it; an old promise cannot revive this bus.
    try {
      request = Promise.resolve(current.resume()).then(() => {
        if (current !== context || pending !== request) return false;
        pending = null;
        if (!enabled || paused || current.state !== 'running') { silence(); return false; }
        prepare();
        return true;
      }).catch(() => {
        if (pending === request) silence();
        return false;
      });
      pending = request;
      return request;
    } catch (_) {
      silence();
      return Promise.resolve(false);
    }
  }
  function unlock() {
    if (!enabled || paused) return Promise.resolve(false);
    if (context && context.state === 'closed') dispose();
    if (!context) {
      const Context = root.AudioContext || root.webkitAudioContext;
      if (!Context) return Promise.resolve(false);
      try {
        try { context = new Context({ latencyHint: 'interactive' }); }
        catch (_) { context = new Context(); }
        output = context.createGain();
        output.gain.value = .73;
        if (context.createWaveShaper) {
          // Zero-latency overload guard. The quiet part is linear, so a single
          // strike never changes timbre. Simultaneous bursts bend below ±0.9.
          const knee = new Float32Array(1025);
          for (let i = 0; i < knee.length; i++) {
            const x = i / 512 - 1;
            knee[i] = Math.abs(x) <= .58 ? x :
              Math.sign(x) * (.58 + .34 * Math.tanh((Math.abs(x) - .58) / .34));
          }
          limiter = context.createWaveShaper();
          limiter.curve = knee;
          output.connect(limiter);
          limiter.connect(context.destination);
        } else {
          output.gain.value = .45;
          output.connect(context.destination);
        }
      } catch (_) {
        dispose();
        return Promise.resolve(false);
      }
    }
    if (context.state === 'running' && !pending) { prepare(); return Promise.resolve(true); }
    return wake();
  }

  function play(name, intensity = 1) {
    if (!enabled || paused || !context || !output || context.state === 'closed'
      || (context.state !== 'running' && !pending) || typeof name !== 'string'
      || !Object.prototype.hasOwnProperty.call(cues, name)) return false;
    if (!Number.isFinite(intensity) || intensity <= 0) return false;
    const now = context.currentTime, [, , fallbackInterval, priority] = cues[name];
    const sampleMix = recorded?.has(name) ? recordedMix[name] : null;
    const interval = sampleMix ? sampleMix[0] : fallbackInterval;
    if (last.has(name) && now - last.get(name) < interval) return false;
    if (sampleMix) {
      let count = 0;
      for (const playing of voices) {
        if (playing.name === name && ++count >= sampleMix[1]) return false;
      }
    }
    // The motor cannot use the last five slots. A milestone can also displace
    // an older, lower-priority sound, but not another milestone.
    if (voices.size >= (priority ? MAX_VOICES : ORDINARY)) {
      let victim;
      for (const v of voices) {
        if (v.priority < priority) { victim = v; break; }
      }
      if (!victim) return false;
      stop(victim);
    }
    let voice, source, gain;
    try {
      if (!cache.has(name)) cache.set(name, makeSample(context, name));
      source = context.createBufferSource();
      gain = context.createGain();
      source.buffer = cache.get(name);
      // Tiny repeat variations use a separate deterministic sequence and never
      // affect the economy RNG. Melodies keep concert pitch.
      if (priority === 0) {
        pitchStep = (pitchStep + 5) % 11;
        source.playbackRate.value = 1 + (pitchStep - 5) * .008;
      }
      gain.gain.value = Math.min(1, intensity) * (sampleMix ? sampleMix[2] : 1);
      voice = { source, gain, priority, name };
      source.connect(gain);
      gain.connect(output);
      source.onended = () => release(voice);
      voices.add(voice);
      source.start();
      last.set(name, now);
      return true;
    } catch (_) {
      if (voice && voices.has(voice)) release(voice);
      else {
        if (source) quietly(source, 'disconnect');
        if (gain) quietly(gain, 'disconnect');
      }
      return false;
    }
  }

  function setEnabled(value) {
    enabled = !!value;
    if (!enabled) silence();
    else if (context && !paused) return wake();
    return Promise.resolve(false);
  }
  function pause() { paused = true; silence(); }
  function resume() { paused = false; return wake(); }
  root.Sound = Object.freeze({ unlock, play, setEnabled, pause, resume, dispose });
})(typeof globalThis !== 'undefined' ? globalThis : window);
