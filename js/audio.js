// All sounds are synthesised with WebAudio, so there are no audio files.
let ctx = null, master = null, noiseBuf = null, muted = false, musicNodes = [];

export function unlock() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.6;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch { ctx = null; }
}

export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.6; }
export const isMuted = () => muted;
export function pauseAudio(p) { if (!ctx) return; p ? ctx.suspend() : ctx.resume(); }

function tone(freq, dur, { type = 'sine', vol = 0.3, at = 0, to = null, attack = 0.005 } = {}) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + dur + 0.02);
  return o;
}

function noise(dur, { vol = 0.3, at = 0, from = 1000, to = null, filter = 'bandpass', q = 1 } = {}) {
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf;
  f.type = filter; f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t); s.stop(t + dur + 0.02);
}

const sounds = {
  launch() { noise(0.45, { from: 300, to: 2600, vol: 0.35, q: 2 }); tone(180, 0.25, { to: 520, type: 'triangle', vol: 0.15 }); },
  land(k = 1) {
    const v = Math.min(1, 0.3 + k / 30);
    tone(140, 0.18, { to: 55, vol: 0.5 * v });
    noise(0.09, { from: 2400, vol: 0.35 * v, q: 0.7 });       // plastic click
    noise(0.3, { from: 700, to: 250, vol: 0.2 * v, q: 4 });   // water slosh
  },
  wobble() { for (let i = 0; i < 5; i++) { tone(260 - i * 18, 0.09, { type: 'triangle', vol: 0.14 - i * 0.02, at: i * 0.13, to: 180 }); noise(0.08, { from: 600, vol: 0.08, at: i * 0.13, q: 6 }); } },
  success() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, { type: 'square', vol: 0.12, at: i * 0.09 })); },
  // the sad trombone
  fail() {
    [[233, 0.3], [220, 0.3], [208, 0.3], [196, 0.85]].forEach(([f, len], i) => tone(f, len, { type: 'sawtooth', vol: 0.11, at: 0.15 + i * 0.3, to: i === 3 ? f * 0.82 : f * 0.97, attack: 0.04 }));
  },
  cheer() {
    noise(2.2, { from: 700, to: 1500, vol: 0.22, q: 0.6 });
    [0.1, 0.45, 0.9].forEach((at) => tone(1400, 0.22, { to: 2300, vol: 0.06, at }));
    [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.18, { type: 'triangle', vol: 0.14, at: 0.2 + i * 0.07 }));
  },
  tick(n) { tone(n === 1 ? 1500 : 1100, 0.07, { type: 'square', vol: 0.16 }); tone(n === 1 ? 750 : 550, 0.09, { type: 'triangle', vol: 0.12, at: 0.45 }); },
  timeout() { [0, 0.28].forEach((at) => tone(160, 0.22, { type: 'square', vol: 0.22, at })); tone(300, 0.7, { type: 'sawtooth', vol: 0.14, at: 0.6, to: 70 }); },
  pop() { noise(0.14, { from: 1500, vol: 0.9, filter: 'highpass' }); tone(900, 0.07, { to: 90, type: 'square', vol: 0.4 }); },
  eliminate() {
    tone(600, 1.1, { to: 60, type: 'sawtooth', vol: 0.22 });
    noise(1.2, { from: 3000, to: 80, filter: 'lowpass', vol: 0.55, at: 0.15 });
    [392, 370, 349, 262].forEach((f, i) => tone(f, 0.35, { type: 'square', vol: 0.1, at: 0.9 + i * 0.28 }));
  },
  turn() { tone(660, 0.12, { type: 'triangle', vol: 0.22 }); tone(990, 0.18, { type: 'triangle', vol: 0.22, at: 0.11 }); },
  click() { tone(500, 0.05, { type: 'square', vol: 0.05 }); },
};

export function play(name, arg) { if (ctx && !muted) sounds[name](arg); }

export function stopMusic() {
  musicNodes.forEach((o) => { try { o.stop(); } catch { /* already stopped */ } });
  musicNodes = [];
}

export function victoryMusic() {
  if (!ctx) return;
  stopMusic();
  const beat = 0.15;
  const lead = [523, 523, 523, 659, 784, 0, 659, 784, 1047, 0, 880, 988, 1047, 0, 784, 659, 698, 880, 1047, 880, 988, 1175, 988, 784, 1047, 0, 1047, 0, 1047, 0, 0, 0];
  const bass = [131, 165, 175, 196, 175, 196, 131, 131];
  for (let loop = 0; loop < 2; loop++) {
    const off = loop * lead.length * beat;
    lead.forEach((f, i) => { if (f) musicNodes.push(tone(f, beat * 1.6, { type: 'square', vol: 0.11, at: off + i * beat })); });
    bass.forEach((f, i) => {
      musicNodes.push(tone(f, beat * 3.5, { type: 'triangle', vol: 0.3, at: off + i * beat * 4 }));
      noise(0.08, { from: 5000, vol: 0.12, at: off + i * beat * 4, filter: 'highpass' });
    });
  }
}
