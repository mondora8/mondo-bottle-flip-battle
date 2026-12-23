// Keyframed body language, layered over the motion-captured idle. Purely visual.
//
// A frame is [seconds, pose]. Pose fields:
//   R, L      wrist target [anchor, forward, up, outward]; anchor: sh = shoulder, hd = head, hip. Absent = arm relaxed.
//   fr, fl    fingers: 'open' | 'fist' | 'point'
//   bend      lean forward (radians)      slump   shoulders drop      pitch  head down
//   shake     head-shake amount           hop     jump height         back   step backwards
//   sway      sideways dance sway         drop    hips lowered        kneel  legs folded (0..1)
//   face      { at: 'bottle'|'foe'|'balloon'|'front', amt }  turn the body
//   look      'bottle'|'foe'|'balloon'|'sky'                 head and eyes
//   mood      'smile'|'frown'|'angry'|'worry'|'surprise'     jaw  extra mouth opening

const up2 = (x = 0.6) => ({ R: ['sh', 0.8, 4.4, x + 0.8], L: ['sh', 0.8, 4.4, x + 0.8] });
const head2 = { R: ['hd', 0.5, 0.3, 1.25], L: ['hd', 0.5, 0.3, 1.25] };
const hips = { R: ['hip', 0.1, 0.9, 1.9], L: ['hip', 0.1, 0.9, 1.9] };
const cover = { R: ['hd', 1.3, -0.5, 0.35], L: ['hd', 1.3, -0.5, 0.35] };
const palms = { R: ['sh', 2.1, -2.6, 2.2], L: ['sh', 2.1, -2.6, 2.2] };
const shock = { R: ['sh', 2.4, 0.4, 1.0], L: ['sh', 2.4, 0.4, 1.0] };
const pointAt = { R: ['sh', 5.0, 0.3, -0.3], fr: 'point', face: { at: 'foe', amt: 1 }, look: 'foe' };
const pump = (y, f = 1.6) => ({ R: ['sh', f, y, 0.6], fr: 'fist' });

const watch = { face: { at: 'bottle', amt: 0.8 }, look: 'bottle' };

export const REACTIONS = {
  // ---------- missed flip ----------
  fail: [
    { name: 'head-shake', frames: [
      [0, { ...watch, mood: 'surprise' }],
      [0.6, { ...watch, slump: 0.3, bend: 0.14, pitch: 0.25, mood: 'frown' }],
      [1.1, { R: ['hd', 0.7, 0.4, 0.9], slump: 0.25, bend: 0.12, pitch: 0.3, shake: 0.45, mood: 'frown' }],
      [2.0, { R: ['hd', 0.7, 0.4, 0.9], slump: 0.25, bend: 0.1, pitch: 0.3, shake: 0.45, mood: 'frown' }],
      [2.45, { ...palms, slump: 0.2, pitch: 0.05, look: 'bottle', mood: 'frown' }],
      [3.1, { mood: 'frown' }],
    ] },
    { name: 'facepalm', frames: [
      [0, { ...watch, mood: 'surprise' }],
      [0.5, { ...watch, R: ['hd', 1.35, 0.1, 0.25], slump: 0.3, pitch: 0.35, mood: 'frown' }],
      [1.5, { R: ['hd', 1.35, 0.1, 0.25], slump: 0.35, bend: 0.2, pitch: 0.4, shake: 0.3, mood: 'frown' }],
      [2.0, { R: ['sh', 2.6, -0.8, 1.8], L: ['sh', 0.3, -4.6, 0.6], slump: 0.25, ...watch, mood: 'angry' }],
      [2.45, { R: ['sh', 1.0, -4.4, 1.2], slump: 0.3, pitch: 0.25, shake: 0.3, mood: 'frown' }],
      [3.1, { mood: 'frown' }],
    ] },
    { name: 'so-close', frames: [
      [0, { ...watch, ...shock, mood: 'surprise', jaw: 0.1 }],
      [0.55, { ...head2, ...watch, back: 0.6, mood: 'surprise', jaw: 0.12 }],
      [1.3, { ...head2, slump: 0.15, bend: -0.08, pitch: -0.25, look: 'sky', mood: 'angry' }],
      [1.8, { ...hips, slump: 0.3, pitch: 0.35, shake: 0.5, mood: 'frown' }],
      [2.5, { R: ['sh', 1.6, -3.4, 1.4], fr: 'fist', slump: 0.25, ...watch, mood: 'angry' }],
      [3.1, { mood: 'frown' }],
    ] },
  ],
  // ---------- landed ----------
  success: [
    { name: 'jump', frames: [
      [0, { bend: 0.15, drop: 0.7, mood: 'smile' }],
      [0.25, { ...up2(), hop: 2.2, mood: 'smile', jaw: 0.2, pitch: -0.15 }],
      [0.5, { ...up2(), drop: 0.6, mood: 'smile', jaw: 0.15 }],
      [0.75, { ...up2(1.2), hop: 2.0, mood: 'smile', jaw: 0.22 }],
      [1.05, { ...up2(), mood: 'smile', jaw: 0.1 }],
      [1.45, { ...pointAt, mood: 'smile' }],
      [2.2, { ...pointAt, mood: 'smile', hop: 0 }],
      [2.6, { mood: 'smile' }],
    ] },
    { name: 'fist-pump', frames: [
      [0, { ...watch, mood: 'surprise', jaw: 0.1 }],
      [0.3, { ...pump(2.2), bend: -0.05, mood: 'smile', jaw: 0.15 }],
      [0.55, { ...pump(-1.8, 1.1), bend: 0.25, drop: 0.5, mood: 'smile', jaw: 0.25 }],
      [0.8, { ...pump(2.0), mood: 'smile' }],
      [1.05, { ...pump(-1.8, 1.1), bend: 0.22, drop: 0.4, mood: 'smile', jaw: 0.2 }],
      [1.5, { ...pointAt, mood: 'smile' }],
      [2.2, { ...pointAt, L: ['hip', 0.1, 0.9, 1.9], mood: 'smile' }],
      [2.6, { mood: 'smile' }],
    ] },
    { name: 'dance', frames: [
      [0, { mood: 'smile' }],
      [0.3, { R: ['sh', 2.0, 2.4, 1.4], L: ['sh', 1.8, -2.2, 1.6], fr: 'fist', fl: 'fist', sway: 0.9, drop: 0.3, mood: 'smile', jaw: 0.1, face: { at: 'front', amt: 1 } }],
      [0.6, { R: ['sh', 1.8, -2.2, 1.6], L: ['sh', 2.0, 2.4, 1.4], fr: 'fist', fl: 'fist', sway: -0.9, hop: 0.5, mood: 'smile' }],
      [0.9, { R: ['sh', 2.0, 2.4, 1.4], L: ['sh', 1.8, -2.2, 1.6], fr: 'fist', fl: 'fist', sway: 0.9, drop: 0.3, mood: 'smile', jaw: 0.15 }],
      [1.2, { R: ['sh', 1.8, -2.2, 1.6], L: ['sh', 2.0, 2.4, 1.4], fr: 'fist', fl: 'fist', sway: -0.9, hop: 0.5, mood: 'smile' }],
      [1.55, { ...up2(1.4), hop: 1.6, mood: 'smile', jaw: 0.2 }],
      [1.95, { ...pointAt, mood: 'smile' }],
      [2.4, { ...pointAt, mood: 'smile' }],
      [2.7, { mood: 'smile' }],
    ] },
  ],
  // ---------- balloon burst: by balloons left ----------
  hit4: [
    { name: 'startle', frames: [
      [0, { face: { at: 'balloon', amt: 0.65 }, look: 'balloon', mood: 'surprise', jaw: 0.15 }],
      [0.3, { ...shock, back: 1.0, bend: -0.1, face: { at: 'balloon', amt: 0.65 }, look: 'balloon', mood: 'surprise', jaw: 0.25 }],
      [1.1, { R: ['sh', 1.6, -2.6, 1.4], back: 1.0, look: 'balloon', face: { at: 'balloon', amt: 0.4 }, mood: 'surprise' }],
      [1.6, { slump: 0.2, back: 0.6, face: { at: 'foe', amt: 1 }, look: 'foe', mood: 'frown', shake: 0.15 }],
      [2.6, { face: { at: 'foe', amt: 1 }, look: 'foe', mood: 'frown' }],
    ] },
    { name: 'oh-no', frames: [
      [0, { face: { at: 'balloon', amt: 0.6 }, look: 'balloon', mood: 'surprise' }],
      [0.35, { ...cover, back: 0.8, face: { at: 'balloon', amt: 0.6 }, look: 'balloon', mood: 'surprise', jaw: 0.25 }],
      [1.2, { R: ['hd', 1.3, -0.5, 0.35], back: 0.8, face: { at: 'foe', amt: 1 }, look: 'foe', mood: 'surprise' }],
      [1.8, { R: ['sh', 2.4, -2.4, 2.0], face: { at: 'foe', amt: 1 }, look: 'foe', mood: 'frown', shake: 0.2 }],
      [2.6, { face: { at: 'foe', amt: 1 }, look: 'foe', mood: 'frown' }],
    ] },
  ],
  hit2: [
    { name: 'frustrated', frames: [
      [0, { face: { at: 'balloon', amt: 0.6 }, look: 'balloon', mood: 'surprise', jaw: 0.2 }],
      [0.3, { ...shock, back: 1.1, face: { at: 'balloon', amt: 0.6 }, look: 'balloon', mood: 'surprise', jaw: 0.2 }],
      [1.0, { R: ['sh', 1.4, 1.0, 0.8], fr: 'fist', face: { at: 'foe', amt: 1 }, look: 'foe', mood: 'angry' }],
      [1.3, { R: ['sh', 1.0, -3.8, 1.0], fr: 'fist', fl: 'fist', bend: 0.25, drop: 0.3, face: { at: 'foe', amt: 1 }, look: 'foe', mood: 'angry' }],
      [1.9, { ...hips, shake: 0.35, pitch: 0.2, mood: 'worry' }],
      [2.6, { mood: 'worry' }],
    ] },
    { name: 'worried', frames: [
      [0, { face: { at: 'balloon', amt: 0.6 }, look: 'balloon', mood: 'surprise', jaw: 0.2 }],
      [0.35, { ...shock, back: 1.2, bend: -0.1, face: { at: 'balloon', amt: 0.6 }, look: 'balloon', mood: 'surprise' }],
      [1.1, { R: ['hd', 0.7, 0.4, 0.9], back: 0.9, slump: 0.25, pitch: 0.2, mood: 'worry', face: { at: 'balloon', amt: 0.3 }, look: 'balloon' }],
      [1.8, { L: ['sh', 1.9, -1.4, -0.4], R: ['sh', 1.9, -1.6, -0.4], face: { at: 'foe', amt: 1 }, look: 'foe', mood: 'worry' }],
      [2.6, { face: { at: 'foe', amt: 1 }, look: 'foe', mood: 'worry' }],
    ] },
  ],
  hit1: [
    { name: 'last-chance', frames: [
      [0, { face: { at: 'balloon', amt: 0.6 }, look: 'balloon', mood: 'surprise', jaw: 0.2 }],
      [0.3, { ...shock, back: 1.3, face: { at: 'balloon', amt: 0.6 }, look: 'balloon', mood: 'surprise', jaw: 0.25 }],
      [1.0, { ...head2, back: 1.0, mood: 'worry', jaw: 0.1, look: 'balloon' }],
      [1.7, { ...head2, slump: 0.15, bend: 0.12, face: { at: 'foe', amt: 1 }, look: 'foe', mood: 'worry' }],
      [2.7, { ...head2, bend: 0.15, face: { at: 'foe', amt: 1 }, look: 'foe', mood: 'worry' }],
      [3.0, { mood: 'worry' }],
    ] },
    { name: 'nervous', frames: [
      [0, { face: { at: 'balloon', amt: 0.6 }, look: 'balloon', mood: 'surprise', jaw: 0.2 }],
      [0.35, { ...cover, back: 1.3, drop: 0.5, face: { at: 'balloon', amt: 0.6 }, look: 'balloon', mood: 'surprise' }],
      [1.1, { ...head2, back: 1.0, shake: 0.3, mood: 'worry' }],
      [1.9, { ...head2, bend: 0.2, drop: 0.5, face: { at: 'foe', amt: 1 }, look: 'foe', mood: 'worry' }],
      [2.7, { ...head2, face: { at: 'foe', amt: 1 }, look: 'foe', mood: 'worry' }],
      [3.0, { mood: 'worry' }],
    ] },
  ],
  eliminated: [
    { name: 'kneel', frames: [
      [0, { face: { at: 'balloon', amt: 0.5 }, look: 'balloon', mood: 'surprise', jaw: 0.3 }],
      [0.35, { ...shock, back: 1.0, mood: 'surprise', jaw: 0.3, look: 'balloon', face: { at: 'balloon', amt: 0.4 } }],
      [1.1, { ...head2, mood: 'surprise', jaw: 0.15, face: { at: 'front', amt: 0.6 } }],
      [2.0, { drop: 4.3, kneel: 1, slump: 0.35, bend: 0.3, pitch: 0.4, mood: 'frown', face: { at: 'front', amt: 0.6 } }],
      [3.1, { drop: 4.3, kneel: 1, slump: 0.4, bend: 0.4, pitch: 0.5, shake: 0.3, R: ['hd', 1.3, 0.1, 0.3], mood: 'frown', face: { at: 'front', amt: 0.6 } }],
      [6.0, { drop: 4.3, kneel: 1, slump: 0.4, bend: 0.4, pitch: 0.5, R: ['hd', 1.3, 0.1, 0.3], mood: 'frown', face: { at: 'front', amt: 0.6 } }],
    ] },
    { name: 'collapse', frames: [
      [0, { face: { at: 'balloon', amt: 0.5 }, look: 'balloon', mood: 'surprise', jaw: 0.3 }],
      [0.4, { ...cover, back: 1.4, mood: 'surprise', jaw: 0.3, look: 'balloon' }],
      [1.3, { ...palms, look: 'sky', pitch: -0.25, mood: 'worry', face: { at: 'front', amt: 0.6 } }],
      [2.2, { ...head2, drop: 4.3, kneel: 1, bend: 0.3, slump: 0.3, pitch: 0.35, mood: 'frown', face: { at: 'front', amt: 0.6 } }],
      [6.0, { ...head2, drop: 4.3, kneel: 1, bend: 0.45, slump: 0.35, pitch: 0.5, mood: 'frown', face: { at: 'front', amt: 0.6 } }],
    ] },
  ],
  // ---------- ran out of time ----------
  timeout: [
    { name: 'check-watch', frames: [
      [0, { mood: 'surprise', jaw: 0.15 }],
      [0.4, { L: ['sh', 2.5, -0.4, -1.7], pitch: 0.3, mood: 'surprise' }],
      [1.2, { L: ['sh', 2.5, -0.4, -1.7], pitch: 0.3, shake: 0.35, mood: 'frown' }],
      [1.7, { ...palms, slump: 0.2, shake: 0.25, mood: 'frown' }],
      [2.5, { slump: 0.2, pitch: 0.2, mood: 'frown' }],
      [2.8, { mood: 'frown' }],
    ] },
    { name: 'too-slow', frames: [
      [0, { ...shock, mood: 'surprise', jaw: 0.2 }],
      [0.6, { ...head2, mood: 'surprise', pitch: -0.2, look: 'sky' }],
      [1.4, { ...hips, slump: 0.3, pitch: 0.3, shake: 0.45, mood: 'frown' }],
      [2.5, { slump: 0.2, pitch: 0.2, mood: 'frown' }],
      [2.8, { mood: 'frown' }],
    ] },
  ],
  cheerOn: [
    { name: 'applaud', frames: [
      ...[0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1].flatMap((t) => [
        [t, { R: ['sh', 2.6, -1.4, -0.2], L: ['sh', 2.6, -1.4, -0.2], mood: 'smile', face: { at: 'foe', amt: 1 }, look: 'foe' }],
        [t + 0.15, { R: ['sh', 2.6, -1.4, -1.1], L: ['sh', 2.6, -1.4, -1.1], mood: 'smile', face: { at: 'foe', amt: 1 }, look: 'foe' }],
      ]),
      [2.6, { mood: 'smile' }],
    ] },
  ],
};

// ---------- winning: one signature celebration for each character, repeated ----------
const front = { face: { at: 'front', amt: 1 }, mood: 'smile' };
const dance = (beat, ...poses) => ({ loop: true, frames: [...poses, poses[0]].map((p, i) => [i * beat, { ...front, ...p }]) });
const high = ['sh', 1.2, 4.6, 1.2], low = ['sh', 1.6, -2.4, 1.4], wide = ['sh', 0.6, 1.0, 4.6], chest = ['sh', 2.2, -1.6, -0.6];

export const CELEBRATIONS = {
  // Jade: alternating sky points with a sway
  jade: dance(0.45, { R: high, L: ['hip', 0.1, 0.9, 1.9], fr: 'point', sway: 0.8 }, { L: high, R: ['hip', 0.1, 0.9, 1.9], fl: 'point', sway: -0.8 }),
  // Rex: big double fist pumps
  rex: dance(0.35, { R: up2(1.2).R, L: up2(1.2).L, fr: 'fist', fl: 'fist', hop: 1.8, jaw: 0.25 }, { R: chest, L: chest, fr: 'fist', fl: 'fist', drop: 0.7, bend: 0.2 }),
  // Kai: takes a bow, then spreads his arms to the stands
  kai: dance(0.9, { R: wide, L: wide }, { R: ['sh', 2.0, -2.0, -0.4], L: ['sh', -0.6, -3.0, 2.0], bend: 0.6, pitch: 0.35 }, { R: wide, L: wide, pitch: -0.2, jaw: 0.2 }),
  // Rosa: hands on hips, then a clap overhead
  rosa: dance(0.5, { R: hips.R, L: hips.L, sway: 0.7 }, { R: ['sh', 0.8, 4.4, -0.8], L: ['sh', 0.8, 4.4, -0.8], hop: 0.9 }, { R: hips.R, L: hips.L, sway: -0.7 }),
  // Sierra: champion's flex
  sierra: dance(0.7, { R: ['sh', 0.4, 2.2, 2.6], L: ['sh', 0.4, 2.2, 2.6], fr: 'fist', fl: 'fist', drop: 0.4, jaw: 0.2 }, { R: ['sh', 3.0, 0.6, 0.2], L: hips.L, fr: 'point' }),
  // Skye: a skipping wave
  skye: dance(0.32, { R: ['sh', 0.8, 3.6, 2.2], L: low, hop: 1.4 }, { R: ['sh', 0.8, 4.2, 0.4], L: low }),
  // Milo: the running man
  milo: dance(0.3, { R: ['sh', 2.6, 0.2, 0.4], L: low, fr: 'fist', fl: 'fist', sway: 0.5, drop: 0.5 }, { L: ['sh', 2.6, 0.2, 0.4], R: low, fr: 'fist', fl: 'fist', sway: -0.5, hop: 0.7 }),
  // Denny: a slow, smug victory lap of the arms
  denny: dance(0.8, { R: high, L: low, fr: 'fist' }, { R: wide, L: wide, back: 0.3, pitch: -0.15 }, { L: high, R: low, fl: 'fist' }, { R: chest, L: chest, shake: 0.25 }),
};

export const duration = (r) => r.frames[r.frames.length - 1][0];

const last = new Map();
/** A variation of `kind`, never the same one twice in a row for one character. */
export function pick(kind, who) {
  const list = REACTIONS[kind], key = `${who}:${kind}`;
  let i = Math.floor(Math.random() * list.length);
  if (list.length > 1 && i === last.get(key)) i = (i + 1) % list.length;
  last.set(key, i);
  return list[i];
}

const NUMBERS = ['bend', 'slump', 'pitch', 'shake', 'hop', 'back', 'sway', 'drop', 'kneel', 'jaw'];
const OFF = { wR: 0, wL: 0, R: ['sh', 0, -4, 0.8], L: ['sh', 0, -4, 0.8] };

/** The pose at time t, blended between keyframes. */
export function sample(reaction, t) {
  const f = reaction.frames;
  let i = 0;
  while (i < f.length - 2 && f[i + 1][0] <= t) i++;
  const [t0, a] = f[i], [t1, b] = f[i + 1];
  let k = Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
  k = k * k * (3 - 2 * k);
  const mix = (x, y) => x + (y - x) * k;
  const out = {};
  for (const n of NUMBERS) out[n] = mix(a[n] || 0, b[n] || 0);
  // jumps follow an arc rather than the smooth blend
  if ((a.hop || 0) !== (b.hop || 0)) out.hop = mix(a.hop || 0, b.hop || 0);
  for (const side of ['R', 'L']) {
    const from = a[side] || b[side] || OFF[side], to = b[side] || a[side] || OFF[side];
    out['w' + side] = mix(a[side] ? 1 : 0, b[side] ? 1 : 0);
    out[side] = { from, to, k };
  }
  const now = k < 0.5 ? a : b;
  out.fr = now.fr; out.fl = now.fl; out.look = now.look; out.mood = now.mood; out.face = now.face;
  return out;
}
