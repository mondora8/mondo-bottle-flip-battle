// A skinned, motion-captured human (Microsoft Rocketbox, MIT licence) with hand IK and a procedural face.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

import { sample, duration } from './reactions.js';
import { character, paintOutfit } from './cast.js';

const V = THREE.Vector3, Q = THREE.Quaternion;
const FINGERS = { open: [0, 0, 0, 0, 0], fist: [1, 1, 1, 1, 1], point: [1, 0, 1, 1, 1] };
export const UNITS = 10;   // world units per metre (1 unit = 10 cm)

const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
const bone = (n) => THREE.PropertyBinding.sanitizeNodeName('Bip01 ' + n);

const texture = (source, srgb) => {
  const t = source.isTexture ? source : new THREE.CanvasTexture(source);
  t.flipY = false;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
};

export async function loadAnims() {
  const r = await fetch('./assets/anims.json');
  if (!r.ok) throw new Error('animations missing');
  return r.json();
}

/** Model and textures for one character. */
export async function loadCharacter(id) {
  const info = character(id);
  const tex = new THREE.TextureLoader(), images = new THREE.ImageLoader();
  const load = async (file, srgb) => texture(await tex.loadAsync(`./assets/${file}`), srgb);
  const [model, body, mask, head, bodyN, headN, hair] = await Promise.all([
    // binary glTF wrapped in JSON, so it is served to every viewer
    fetch(`./assets/${id}.model.json`).then((r) => r.json()).then((j) => new GLTFLoader().parseAsync(bytes(j.glb), './assets/')),
    images.loadAsync(`./assets/${id}_body.jpg`), images.loadAsync(`./assets/${id}_mask.png`),
    load(`${id}_head.jpg`, true), load(`${id}_body_n.jpg`), load(`${id}_head_n.jpg`),
    info.hair ? load(`${id}_hair.png`, true) : null,
  ]);
  return { ...info, model, body, mask, maps: { head, bodyN, headN, hair }, outfits: new Map() };
}

/** The outfit texture in one seat's colour, painted once and kept. */
export function outfit(asset, seat, image = asset.body) {
  const key = `${seat}:${image.width}`;
  if (!asset.outfits.has(key)) asset.outfits.set(key, texture(paintOutfit(image, asset.mask, seat), true));
  return asset.outfits.get(key);
}

function buildClip(name, data, hipScale) {
  const times = Float32Array.from({ length: data.frames }, (_, i) => i / data.fps);
  const tracks = [];
  const quats = (b64) => Float32Array.from(new Int16Array(bytes(b64)), (x) => x / 32767);
  for (const [b, v] of Object.entries(data.rot)) tracks.push(new THREE.QuaternionKeyframeTrack(`${THREE.PropertyBinding.sanitizeNodeName(b)}.quaternion`, times, quats(v)));
  for (const [b, v] of Object.entries(data.still)) tracks.push(new THREE.QuaternionKeyframeTrack(`${THREE.PropertyBinding.sanitizeNodeName(b)}.quaternion`, [0], v.map((x) => x / 32767)));
  if (data.root) {
    const p = new Float32Array(bytes(data.root)).map((x) => x * hipScale);
    tracks.push(new THREE.VectorKeyframeTrack(`${bone('').slice(0, -1)}.position`, times, p));
  }
  return new THREE.AnimationClip(name, -1, tracks);
}

export class Human {
  constructor(asset, anims, seat) {
    this.asset = asset; this.seat = seat;
    this.group = new THREE.Group();          // feet at the origin, facing +x
    const model = clone(asset.model.scene);       // the loaded original is never posed or re-textured
    model.rotation.y = Math.PI / 2;
    model.scale.setScalar(UNITS);
    this.group.add(model);
    this.model = model;

    const m = asset.maps;
    const mats = {
      body: new THREE.MeshPhysicalMaterial({ map: outfit(asset, seat), normalMap: m.bodyN, roughness: 0.78, sheen: 0.25, sheenRoughness: 0.8, sheenColor: new THREE.Color(0x888888) }),
      head: new THREE.MeshPhysicalMaterial({ map: m.head, normalMap: m.headN, roughness: 0.52, sheen: 0.12, sheenColor: new THREE.Color(0xff9a80) }),
      opacity: m.hair && new THREE.MeshStandardMaterial({ map: m.hair, alphaTest: 0.35, transparent: true, side: THREE.DoubleSide, roughness: 0.6 }),
    };
    this.materials = mats;
    this.lods = [[], []];
    this.bones = {};
    model.traverse((o) => {
      if (o.isBone) this.bones[o.name] = o;
      if (!o.isSkinnedMesh) return;
      const kind = o.material.name.split('_').pop();
      o.material = mats[kind] || mats.body;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
      let p = o, lod = 0;
      while (p) { if (p.name === 'lod1') lod = 1; p = p.parent; }
      this.lods[lod].push(o);
    });
    this.setLod(0);
    this.b = (n) => this.bones[bone(n)];

    // Face bones are not animated by the clips, so expressions are offsets from these rest values.
    this.face = {};
    for (const n of ['MJaw', 'LMouthCorner', 'RMouthCorner', 'LCheek', 'RCheek', 'LInnerEyebrow', 'RInnerEyebrow', 'MMiddleEyebrow', 'LOuterEyebrow', 'ROuterEyebrow', 'REyeBlinkTop', 'LEyeBlinkTop', 'REyeBlinkBottom', 'LEyeBlinkBottom', 'LEye', 'REye']) {
      const o = this.b(n);
      if (o) this.face[n] = { o, p: o.position.clone(), q: o.quaternion.clone() };
    }
    this.mood = { smile: 0, frown: 0, surprise: 0, angry: 0, worry: 0 };
    this.gesture = null; this.pose = null; this.jaw = 0; this.pointAt = {};
    this.wantMood = 'smile'; this.moodTime = 0;
    this.blink = 1 + Math.random() * 3;

    const hipRest = this.b('Pelvis').parent.position.y;
    this.mixer = new THREE.AnimationMixer(model);
    this.actions = {};
    this.travel = 1;
    for (const [role, key] of Object.entries(asset.clips)) {
      const data = anims[key];
      const firstY = new Float32Array(bytes(data.root))[1];
      const action = this.mixer.clipAction(buildClip(key, data, hipRest / firstY));
      if (role === 'walk') this.travel = (data.travel / (data.frames - 1)) * data.fps * UNITS;   // units per second
      if (role === 'idle') { action.setLoop(THREE.LoopPingPong, Infinity); action.time = Math.random() * 5; }
      else if (role !== 'walk') { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
      this.actions[role] = action;
    }
    this.current = this.actions.idle;
    this.current.play();
    this.gestureTime = 0;
    this.lean = 0; this.flinchTime = 0;
    this.lookAt = null;
    this.ik = { weight: 0, target: new V(), quat: new Q(), curl: 0 };
    this.fingers = [];
    for (const side of ['R', 'L']) {
      for (let f = 0; f < 5; f++) {
        for (const j of ['', '1', '2']) {
          const o = this.b(`${side} Finger${f}${j}`);
          if (o) this.fingers.push({ o, side, f, j, rest: o.quaternion.clone() });
        }
      }
    }
  }

  setLod(level) {
    if (this.lod === level) return;
    this.lod = level;
    this.lods.forEach((list, i) => list.forEach((o) => { o.visible = i === level; }));
  }

  /** Crossfade to a clip. seconds = 0 keeps it until something else plays. */
  play(role, seconds = 0, fade = 0.3) {
    const next = this.actions[role] || this.actions.idle;
    this.gestureTime = seconds;
    if (next === this.current) return;
    next.enabled = true;
    if (role !== 'idle') next.reset();
    next.setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(fade).play();
    this.current.fadeOut(fade);
    this.current = next;
  }

  express(mood, seconds = 2.5) { this.wantMood = mood; this.moodTime = seconds; }
  flinch() { this.flinchTime = 0.7; this.express('surprise', 1.2); }

  /** Start a keyframed reaction from reactions.js. `points` holds world positions: bottle, foe, balloon. */
  perform(reaction, points = {}) {
    this.play('idle', 0, 0.2);
    this.gesture = { reaction, t: 0 };
    this.pointAt = points;
  }

  /** Stop reacting; the body eases back to the captured idle. */
  settle() { this.gesture = null; this.moodTime = 0; this.wantMood = 'smile'; }

  get busy() { return !!this.gesture; }

  /** Where a reaction wants the body turned (radians), or null. */
  wantYaw() {
    const face = this.pose?.face;
    if (!face || !this.gesture) return null;
    if (face.at === 'front') return 0;
    const to = this.pointAt[face.at];
    if (!to) return null;
    const local = this.group.parent.worldToLocal(to.clone()).sub(this.group.position);
    return THREE.MathUtils.clamp(Math.atan2(-local.z, local.x), -2.4, 2.4) * face.amt;
  }

  stepGesture(dt) {
    const g = this.gesture;
    const k = 1 - Math.exp(-dt * 14);
    let target = null;
    if (g) {
      g.t += dt;
      target = sample(g.reaction, g.t);
      if (target.mood) { this.wantMood = target.mood; this.moodTime = 0.3; }
      if (g.t >= duration(g.reaction)) { if (g.reaction.loop) g.t = 0; else this.gesture = null; }
    }
    if (!target && !this.pose) return;
    // everything eases, so interrupting one movement with another never snaps
    const p = this.pose || (this.pose = { bend: 0, slump: 0, pitch: 0, shake: 0, hop: 0, back: 0, sway: 0, drop: 0, kneel: 0, jaw: 0, wR: 0, wL: 0, oR: null, oL: null, cR: [0, 0, 0, 0, 0], cL: [0, 0, 0, 0, 0] });
    let alive = !!target;
    for (const n of ['bend', 'slump', 'pitch', 'shake', 'hop', 'back', 'sway', 'drop', 'kneel', 'jaw', 'wR', 'wL']) {
      p[n] += ((target ? target[n] : 0) - p[n]) * k;
      if (Math.abs(p[n]) > 0.01) alive = true;
    }
    for (const side of ['R', 'L']) {
      const want = target && FINGERS[target['f' + side.toLowerCase()] || 'open'];
      p['c' + side] = p['c' + side].map((v, i) => v + ((want ? want[i] : 0) - v) * k);
      if (target) p[side] = target[side];
    }
    p.face = target?.face; p.look = target?.look;
    if (!alive) this.pose = null;
  }

  /** World position of a wrist target given as [anchor, forward, up, outward]. */
  wrist([anchor, x, y, z], side) {
    const sign = side === 'R' ? 1 : -1;
    const bone = anchor === 'hd' ? this.b('Head') : anchor === 'hip' ? this.b('Pelvis') : this.b(`${side} UpperArm`);
    const at = this.group.worldToLocal(bone.getWorldPosition(new V()));
    at.x += x; at.y += y; at.z += z * sign;
    return this.group.localToWorld(at);
  }

  poseArms() {
    const p = this.pose;
    const facing = this.group.getWorldQuaternion(new Q());
    for (const side of ['R', 'L']) {
      const w = p['w' + side], spec = p[side];
      if (w < 0.01 || !spec) continue;
      const goal = this.wrist(spec.from, side).lerp(this.wrist(spec.to, side), spec.k);
      const sign = side === 'R' ? 1 : -1;
      const high = goal.y > this.b(`${side} UpperArm`).getWorldPosition(new V()).y;
      const pole = new V(high ? -0.2 : -0.45, high ? -0.45 : -1, sign * (high ? 1 : 0.6)).applyQuaternion(facing);
      this.solveLimb(this.b(`${side} UpperArm`), this.b(`${side} Forearm`), this.b(`${side} Hand`), goal, pole, w);
    }
  }

  update(dt, time) {
    this.stepGesture(dt);
    if (this.gestureTime > 0 && (this.gestureTime -= dt) <= 0) this.play('idle', 0, 0.6);
    this.mixer.update(dt);
    const p = this.pose;
    this.model.position.set(p ? -p.back : 0, p ? p.hop : 0, p ? p.sway : 0);
    this.group.updateWorldMatrix(true, true);
    // lower the hips while the feet stay planted, or fold onto one knee
    let feet = null;
    if (p && p.drop > 0.02) {
      feet = ['R', 'L'].map((side) => ({ side, at: this.b(`${side} Foot`).getWorldPosition(new V()), q: this.b(`${side} Foot`).getWorldQuaternion(new Q()) }));
      this.model.position.y -= p.drop;
      this.group.updateWorldMatrix(true, true);
    }
    if (feet) {
      const facing = this.group.getWorldQuaternion(new Q());
      for (const { side, at, q } of feet) {
        const knelt = this.group.localToWorld(side === 'R' ? new V(-3.6 - p.back, 1.0, 1.1) : new V(2.9 - p.back, 0.9, -1.1));
        const pole = (side === 'R' ? new V(0.6, -1, 0.2) : new V(1, 0.5, -0.2)).applyQuaternion(facing);
        this.solveLimb(this.b(`${side} Thigh`), this.b(`${side} Calf`), this.b(`${side} Foot`), at.clone().lerp(knelt, p.kneel), pole, 1, q);
      }
    }
    this.flinchTime = Math.max(0, this.flinchTime - dt);
    const right = new V(0, 0, 1).applyQuaternion(this.group.getWorldQuaternion(new Q()));
    const flinch = Math.sin((this.flinchTime / 0.7) * Math.PI) * 0.22;
    const breathe = Math.sin(time * 1.7 + this.seat * 2) * 0.012;
    this.turnBone(this.b('Spine1'), right, -this.lean + flinch + breathe - (p ? p.bend : 0));
    if (p && Math.abs(p.slump) > 0.005) {
      const ahead = new V(1, 0, 0).applyQuaternion(this.group.getWorldQuaternion(new Q()));
      this.turnBone(this.b('R Clavicle'), ahead, p.slump);
      this.turnBone(this.b('L Clavicle'), ahead, -p.slump);
    }
    const lookAt = p?.look === 'sky' ? this.group.localToWorld(new V(8, 30, 0)) : p?.look ? this.pointAt[p.look] : this.lookAt;
    if (lookAt) this.look(lookAt);
    if (p) {
      this.turnBone(this.b('Head'), right, -p.pitch);
      this.turnBone(this.b('Head'), new V(0, 1, 0), Math.sin(time * 9) * p.shake);
    }
    this.lookEyes(lookAt, time);
    if (p) this.poseArms();
    if (this.ik.weight > 0.001) this.solveArm();
    this.curlFingers();
    this.animateFace(dt, time);
  }

  turnBone(o, axis, angle) {
    if (!angle) return;
    const world = o.getWorldQuaternion(new Q());
    const parent = o.parent.getWorldQuaternion(new Q()).invert();
    o.quaternion.copy(parent.multiply(new Q().setFromAxisAngle(axis, angle).multiply(world)));
    o.updateWorldMatrix(false, true);
  }

  look(point) {
    const head = this.b('Head'), from = head.getWorldPosition(new V());
    const local = point.clone().sub(from).applyQuaternion(this.group.getWorldQuaternion(new Q()).invert());
    const yaw = THREE.MathUtils.clamp(Math.atan2(-local.z, local.x), -0.7, 0.7);
    const pitch = THREE.MathUtils.clamp(Math.atan2(local.y, Math.hypot(local.x, local.z)), -0.45, 0.35);
    const right = new V(0, 0, 1).applyQuaternion(this.group.getWorldQuaternion(new Q()));
    for (const [n, share] of [['Neck', 0.4], ['Head', 0.45]]) {
      this.turnBone(this.b(n), new V(0, 1, 0), yaw * share);
      this.turnBone(this.b(n), right, pitch * share);
    }
  }

  /** The eyes lead the head, with small darting movements. */
  lookEyes(point, time) {
    const right = new V(0, 0, 1).applyQuaternion(this.group.getWorldQuaternion(new Q()));
    let yaw = Math.sin(Math.floor(time * 0.9) * 7.3) * 0.07, pitch = Math.sin(Math.floor(time * 0.7) * 3.1) * 0.03;
    for (const n of ['LEye', 'REye']) {
      const eye = this.face[n];
      if (!eye) continue;
      eye.o.quaternion.copy(eye.q);
      eye.o.updateWorldMatrix(false, false);
      if (point) {
        const local = point.clone().sub(eye.o.getWorldPosition(new V())).applyQuaternion(this.group.getWorldQuaternion(new Q()).invert());
        yaw = THREE.MathUtils.clamp(Math.atan2(-local.z, local.x) * 0.25, -0.22, 0.22);
        pitch = THREE.MathUtils.clamp(Math.atan2(local.y, Math.hypot(local.x, local.z)) * 0.25, -0.12, 0.12);
      }
      this.turnBone(eye.o, new V(0, 1, 0), yaw);
      this.turnBone(eye.o, right, pitch);
    }
  }

  /** Two-bone IK for the throwing (right) arm, blended over the captured pose. */
  solveArm() {
    const { weight, target, quat } = this.ik;
    const facing = this.group.getWorldQuaternion(new Q());
    const pole = new V(-0.35, -1, 0.55).applyQuaternion(facing);        // elbow down and out
    const hand = this.b('R Hand');
    const now = hand.getWorldQuaternion(new Q()).slerp(quat, weight);
    this.solveLimb(this.b('R UpperArm'), this.b('R Forearm'), hand, target, pole, weight, now);
  }

  /** Bends a two-bone limb so its end reaches `target`, the middle joint leaning towards `pole`. */
  solveLimb(upper, lower, tip, target, pole, weight, endQuat = null) {
    const S = upper.getWorldPosition(new V()), E = lower.getWorldPosition(new V()), W = tip.getWorldPosition(new V());
    const a = S.distanceTo(E), b = E.distanceTo(W);
    const dir = W.clone().lerp(target, weight).sub(S);
    const d = THREE.MathUtils.clamp(dir.length(), Math.abs(a - b) + 0.05, a + b - 0.02);
    dir.normalize();
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const cos = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    const joint = S.clone().addScaledVector(dir, a * cos).addScaledVector(pole, a * Math.sqrt(1 - cos * cos));
    const aim = (o, from, to) => {
      const delta = new Q().setFromUnitVectors(from.normalize(), to.normalize());
      const world = o.getWorldQuaternion(new Q());
      o.quaternion.copy(o.parent.getWorldQuaternion(new Q()).invert().multiply(delta.multiply(world)));
      o.updateWorldMatrix(false, true);
    };
    aim(upper, E.clone().sub(S), joint.clone().sub(S));
    const E2 = lower.getWorldPosition(new V()), W2 = tip.getWorldPosition(new V());
    aim(lower, W2.sub(E2), S.clone().addScaledVector(dir, d).sub(E2));
    if (!endQuat) return;
    tip.quaternion.copy(lower.getWorldQuaternion(new Q()).invert().multiply(endQuat));
    tip.updateWorldMatrix(false, true);
  }

  curlFingers() {
    const q = new Q(), z = new V(0, 0, 1), p = this.pose;
    for (const { o, side, f, j, rest } of this.fingers) {
      const grip = side === 'R' ? this.ik.curl : 0;
      const k = Math.max(grip, p ? Math.min(1, p['c' + side][f] * p['w' + side] * 1.2) : 0);
      if (k <= 0.001) continue;
      const full = grip >= k ? 1 : 1.5;       // a fist closes further than a grip on a bottle
      const angle = f === 0 ? [0.12, 0.3, 0.35][j.length ? +j : 0] : [0.42, 0.62, 0.45][j.length ? +j : 0] + f * 0.02;
      const goal = rest.clone().multiply(q.setFromAxisAngle(z, angle));
      o.quaternion.slerp(full === 1 ? goal : rest.clone().multiply(q.setFromAxisAngle(z, angle * full)), k);
    }
  }

  animateFace(dt, time) {
    if (this.moodTime > 0 && (this.moodTime -= dt) <= 0) this.wantMood = 'smile';
    const base = this.moodTime > 0 ? 1 : 0.25;
    for (const m of Object.keys(this.mood)) this.mood[m] += ((this.wantMood === m ? base : 0) - this.mood[m]) * Math.min(1, dt * 7);
    this.blink -= dt;
    if (this.blink < -0.14) this.blink = 1.5 + Math.random() * 3.5;
    const shut = this.blink < 0 ? Math.sin((-this.blink / 0.14) * Math.PI) : 0;
    const { smile, surprise, angry, worry } = this.mood;
    const frown = Math.min(1, this.mood.frown + angry + worry * 0.6);
    this.jaw += ((this.pose ? this.pose.jaw : 0) - this.jaw) * Math.min(1, dt * 10);
    const move = (n, x, y, z) => { const f = this.face[n]; if (f) f.o.position.set(f.p.x + x, f.p.y + y, f.p.z + z); };
    // head-local axes: x up, y forward, z towards the character's left
    move('LMouthCorner', smile * 0.007 - frown * 0.006, -smile * 0.002, smile * 0.004);
    move('RMouthCorner', smile * 0.007 - frown * 0.006, -smile * 0.002, -smile * 0.004);
    move('LCheek', smile * 0.004, 0, 0); move('RCheek', smile * 0.004, 0, 0);
    const inner = surprise * 0.008 + this.mood.frown * 0.006 + worry * 0.01 - angry * 0.009;
    move('LInnerEyebrow', inner, 0, 0); move('RInnerEyebrow', inner, 0, 0);
    move('MMiddleEyebrow', surprise * 0.007 + worry * 0.004 - angry * 0.007, 0, 0);
    move('LOuterEyebrow', surprise * 0.008 - frown * 0.003 + smile * 0.002, 0, 0); move('ROuterEyebrow', surprise * 0.008 - frown * 0.003 + smile * 0.002, 0, 0);
    move('LEyeBlinkTop', -shut * 0.011, 0, 0); move('REyeBlinkTop', -shut * 0.011, 0, 0);
    move('LEyeBlinkBottom', shut * 0.002, 0, 0); move('REyeBlinkBottom', shut * 0.002, 0, 0);
    const jaw = this.face.MJaw;
    if (jaw) jaw.o.quaternion.setFromAxisAngle(new V(0, 0, 1), surprise * 0.16 + smile * 0.05 + worry * 0.05 + this.jaw).multiply(jaw.q);
  }
}
