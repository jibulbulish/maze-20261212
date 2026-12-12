// Synthesised sound: no audio files, every cue is an oscillator shaped by
// hand — wet footsteps, hedge bumps, brass, water and the beacon's chord.
// One job: turn world events into sound, and stay silent until first input.

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let ambientStarted = false;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    return true;
  }

  function tone(freq, dur, { type = 'sine', gain = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, { gain = 0.15, freq = 800, q = 0.8, delay = 0 } = {}) {
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, t0);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(env).connect(master);
    src.start(t0);
  }

  // A low tide-pad: two detuned sines breathing under everything.
  function startAmbient() {
    if (!ctx || ambientStarted) return;
    ambientStarted = true;
    for (const [freq, gain] of [[110, 0.035], [164.8, 0.022], [220.5, 0.012]]) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      env.gain.value = gain;
      lfo.frequency.value = 0.07 + freq / 4000;
      lfoGain.gain.value = gain * 0.6;
      lfo.connect(lfoGain).connect(env.gain);
      osc.connect(env).connect(master);
      osc.start();
      lfo.start();
    }
  }

  const cues = {
    step() { noiseBurst(0.09, { gain: 0.05, freq: 420 + Math.random() * 160, q: 1.4 }); },
    bump() { tone(82, 0.16, { type: 'triangle', gain: 0.22, slideTo: 55 }); noiseBurst(0.08, { gain: 0.08, freq: 300 }); },
    locked() { tone(196, 0.12, { type: 'square', gain: 0.05 }); tone(147, 0.18, { type: 'square', gain: 0.05, delay: 0.09 }); },
    key() { tone(1318, 0.22, { gain: 0.14 }); tone(1760, 0.34, { gain: 0.12, delay: 0.09 }); },
    door() {
      tone(98, 0.7, { type: 'sawtooth', gain: 0.06, slideTo: 65 });
      noiseBurst(0.55, { gain: 0.1, freq: 900, q: 0.5 });
      tone(523, 0.4, { gain: 0.08, delay: 0.45 });
    },
    moth() { tone(1568, 0.16, { gain: 0.1 }); tone(2093, 0.24, { gain: 0.08, delay: 0.07 }); },
    flask() { tone(392, 0.2, { type: 'triangle', gain: 0.14, slideTo: 587 }); },
    wheel() {
      for (let i = 0; i < 5; i++) noiseBurst(0.07, { gain: 0.09, freq: 650, delay: i * 0.11 });
      tone(73, 0.8, { type: 'triangle', gain: 0.16, slideTo: 110, delay: 0.2 });
      noiseBurst(0.9, { gain: 0.07, freq: 1400, q: 0.4, delay: 0.3 });
    },
    deadend() { tone(220, 0.4, { type: 'triangle', gain: 0.07, slideTo: 174 }); },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.65, { gain: 0.14, delay: i * 0.13 }));
      tone(1318, 1.1, { gain: 0.1, delay: 0.55 });
      noiseBurst(1.2, { gain: 0.04, freq: 2400, q: 0.3, delay: 0.2 });
    },
    start() { tone(440, 0.25, { type: 'triangle', gain: 0.1 }); tone(659, 0.35, { type: 'triangle', gain: 0.1, delay: 0.1 }); },
  };

  return {
    unlock() { if (ensureContext()) startAmbient(); },
    play(name) { if (ctx && cues[name]) cues[name](); },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() { return muted; },
  };
}
