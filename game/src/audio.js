// Sound from oscillators only — no audio files to ship. A low sawtooth
// engine note that follows the throttle, a wind rush that follows speed,
// a chime for a ring and a dull thud for a touchdown. Everything starts
// on the first user gesture (browsers refuse sound before one) and M
// mutes the lot.

export function createAudio() {
  let ctx = null;
  let engine = null, engineGain = null, wind = null, windGain = null;
  let muted = false;

  function start() {
    if (ctx) { ctx.resume(); return; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      engine = ctx.createOscillator();
      engine.type = 'sawtooth';
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 420;
      engineGain = ctx.createGain(); engineGain.gain.value = 0;
      engine.connect(lp).connect(engineGain).connect(ctx.destination);
      engine.start();

      const len = ctx.sampleRate * 1.2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      wind = ctx.createBufferSource();
      wind.buffer = buf; wind.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass'; hp.frequency.value = 700; hp.Q.value = 0.6;
      windGain = ctx.createGain(); windGain.gain.value = 0;
      wind.connect(hp).connect(windGain).connect(ctx.destination);
      wind.start();
    } catch { ctx = null; }
  }

  function blip(freq, dur, vol, type = 'sine') {
    if (!ctx || muted) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g).connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + dur);
  }

  return {
    start,
    toggleMute() { muted = !muted; return muted; },
    update(plane) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const eg = muted ? 0 : 0.015 + plane.throttle * 0.05;
      engineGain.gain.setTargetAtTime(eg, t, 0.12);
      engine.frequency.setTargetAtTime(52 + plane.throttle * 68 + plane.speed * 0.32, t, 0.12);
      windGain.gain.setTargetAtTime(muted ? 0 : clamp01(plane.speed / 90) * 0.045, t, 0.2);
    },
    ring(centre) { blip(centre ? 880 : 620, 0.22, 0.12); if (centre) setTimeout(() => blip(1320, 0.3, 0.1), 90); },
    thud() { blip(72, 0.28, 0.22, 'triangle'); },
    crash() { blip(48, 0.7, 0.3, 'sawtooth'); },
  };
}

function clamp01(v) { return Math.max(0, Math.min(1, v)); }
