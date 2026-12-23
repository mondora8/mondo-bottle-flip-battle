// Scene orchestration: players, balloons, effects, aim guides, cameras and graphics quality.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BOTTLE } from './physics.js';
import { buildEnvironment, canvasTex, noiseNormal, GROUND_Y, TABLE_Y } from './env.js';
import { Human, loadAnims, loadCharacter, outfit } from './human.js';
import { Bottle } from './bottle.js';
import { pick, CELEBRATIONS } from './reactions.js';
import { buildAtlas } from './crowd.js';
import { CHARACTERS } from './cast.js';

export const RADIUS = 11;
export const PLAYER_COLORS = [0x1eb85a, 0xe02f2f, 0x2a6ce8];
const V = THREE.Vector3, Q = THREE.Quaternion;
const UP = new V(0, 1, 0);
const PLAY_X = -4.3, REST_X = -9.5, HAND_Z = -1.55;
const COASTER = new V(-1.3, TABLE_Y + 0.08, 2.7);
const SPECTATOR = new V(-13.6, GROUND_Y + 0.5, 5.2);       // where eliminated players watch from
const ease = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.max(0, Math.min(1, t));

export const QUALITY = {
  low: { label: 'Low', ratio: 1, shadow: 0, crowd: 220, particles: 0.4, normals: false, lod: 1, ao: false, bloom: false, dof: false, hi: false },
  medium: { label: 'Medium', ratio: 1.4, shadow: 1024, crowd: 500, particles: 0.7, normals: true, lod: 'auto', ao: false, bloom: false, dof: false, hi: false },
  high: { label: 'High', ratio: 1.75, shadow: 2048, crowd: 900, particles: 1, normals: true, lod: 'auto', ao: true, bloom: true, dof: false, hi: false },
  ultra: { label: 'Ultra', ratio: 2, shadow: 4096, crowd: 900, particles: 1.4, normals: true, lod: 0, ao: true, bloom: true, dof: true, hi: true },
};

export function textSprite(text, color = '#fff', scale = 1) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.font = '900 64px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 12; g.strokeStyle = '#12163a'; g.lineJoin = 'round';
  g.strokeText(text, 256, 64, 500);
  g.fillStyle = color; g.fillText(text, 256, 64, 500);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false }));
  s.scale.set(4 * scale, scale, 1);
  s.renderOrder = 10;
  s.userData.noAO = true;
  return s;
}

let balloonShape, rubber;
function balloonAssets() {
  if (balloonShape) return;
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const t = (i / 24) * Math.PI;                       // teardrop: narrow at the knot
    const y = -Math.cos(t), r = Math.sin(t) * (0.9 + 0.13 * y);
    pts.push(new THREE.Vector2(Math.max(0, r), y * 1.2));
  }
  balloonShape = new THREE.LatheGeometry(pts, 40);
  rubber = noiseNormal(256, 1.1, 8, [4, 3]);
}

class PlayerView {
  constructor(world, index, name, charId) {
    const color = PLAYER_COLORS[index];
    this.world = world; this.color = color; this.index = index;
    const a = Math.PI / 2 + (index * Math.PI * 2) / 3;
    this.root = new THREE.Group();
    this.root.position.set(Math.cos(a) * RADIUS, 0, Math.sin(a) * RADIUS);
    this.root.rotation.y = Math.atan2(Math.sin(a), -Math.cos(a));      // local +x points at the centre
    world.scene.add(this.root);
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const add = (geo, mat, parent, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    // landing platform: brushed frame, rubber top, steel post
    const grip = noiseNormal(128, 2.4, 2, [3, 3]);
    this.padGroup = new THREE.Group();
    this.root.add(this.padGroup);
    this.padSlab = add(new THREE.BoxGeometry(2, 0.3, 2), new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, metalness: 0.35, clearcoat: 0.6 }), this.padGroup, 0, -0.15, 0);
    this.padTop = add(new THREE.BoxGeometry(1.86, 0.02, 1.86), std({ color: 0xf0e9da, roughness: 0.82, normalMap: grip }), this.padGroup, 0, 0.001, 0);
    this.padRing = add(new THREE.RingGeometry(0.36, 0.45, 40), std({ color, roughness: 0.6, side: THREE.DoubleSide }), this.padGroup, 0, 0.018, 0);
    this.padRing.rotation.x = -Math.PI / 2;
    this.padPost = add(new THREE.CylinderGeometry(0.28, 0.42, 1, 24), std({ color: 0xcfd6e2, metalness: 1, roughness: 0.28 }), this.padGroup, 0, -1, 0);

    add(new THREE.CylinderGeometry(0.62, 0.66, 0.08, 40), std({ color, roughness: 0.7 }), this.root, COASTER.x, TABLE_Y + 0.04, COASTER.z);

    this.human = new Human(world.assets.chars.get(charId), world.assets.anims, index);
    this.human.group.position.set(REST_X, GROUND_Y, HAND_Z);
    this.root.add(this.human.group);
    this.char = this.human.group;

    this.bottle = new Bottle(color, name.toUpperCase());
    this.bottle.group.position.copy(COASTER);
    this.root.add(this.bottle.group);

    // balloons on long strings, tied to a weight behind the player
    balloonAssets();
    this.balloons = [];
    const anchor = new V(-11.8, GROUND_Y + 0.7, 0);
    add(new THREE.CylinderGeometry(0.75, 0.95, 0.9, 24), std({ color: 0x39405a, metalness: 0.7, roughness: 0.35 }), this.root, anchor.x, GROUND_Y + 0.45, anchor.z);
    const homes = [[-11.2, 8.8, -7.4], [-13, 12.4, -5.8], [-13.6, 13.8, -2.2], [-13, 12.4, 1.2], [-11.6, 9.4, -3.8]];
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      const mat = new THREE.MeshPhysicalMaterial({ color, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.08, normalMap: rubber, normalScale: new THREE.Vector2(0.12, 0.12), emissive: color, emissiveIntensity: 0.1, sheen: 0.4, sheenColor: new THREE.Color(0xffffff), transparent: true, opacity: 0.96, envMapIntensity: 1.2 });
      const skin = add(balloonShape, mat, g);
      skin.scale.setScalar(1.12);
      add(new THREE.ConeGeometry(0.17, 0.3, 14), mat, g, 0, -1.46, 0);
      add(new THREE.TorusGeometry(0.09, 0.04, 8, 16), mat, g, 0, -1.6, 0).rotation.x = Math.PI / 2;
      const home = new V(...homes[i]);
      g.position.copy(home);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 12 }, () => new V())), new THREE.LineBasicMaterial({ color: 0xf4f4f4 }));
      line.frustumCulled = false;
      this.root.add(g, line);
      this.balloons.push({ g, line, home, anchor, alive: true, inflate: 0 });
    }

    this.label = textSprite(name, '#' + color.toString(16).padStart(6, '0'), 1.1);
    this.label.position.set(PLAY_X - 1, GROUND_Y + 20.4, HAND_Z);
    this.root.add(this.label);

    const glow = std({ color: 0xffd23f, emissive: 0xffb300, emissiveIntensity: 1.1, roughness: 0.4 });
    this.marker = add(new THREE.ConeGeometry(0.5, 0.85, 4), glow, this.root, PLAY_X - 1, GROUND_Y + 22.3, HAND_Z);
    this.marker.rotation.x = Math.PI;
    this.ring = add(new THREE.TorusGeometry(2.7, 0.1, 10, 72), glow, this.root, PLAY_X, GROUND_Y + 0.12, HAND_Z);
    this.ring.rotation.x = Math.PI / 2;
    this.marker.visible = this.ring.visible = false;

    // a glowing frame round the platform of whoever's turn it is
    this.outlineMat = new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true });
    this.outline = [0, 1, 2, 3].map((i) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.13, 0.13), this.outlineMat);
      m.userData.noAO = true;
      m.rotation.y = i < 2 ? 0 : Math.PI / 2;
      this.padGroup.add(m);
      return m;
    });

    this.podium = add(new THREE.CylinderGeometry(2.1, 2.3, 0.5, 40), std({ color: 0x39405a, roughness: 0.7 }), this.root, SPECTATOR.x, GROUND_Y + 0.25, SPECTATOR.z);
    this.podium.visible = false;

    this.state = 'rest'; this.t = 0;
    this.from = new V(); this.fromQ = new Q();
    this.walking = false; this.out = false; this.yaw = 0; this.throwT = 0;
  }

  get ready() { return this.state === 'hold'; }

  setState(s) {
    this.state = s; this.t = 0;
    this.from.copy(this.bottle.group.position); this.fromQ.copy(this.bottle.group.quaternion);
  }

  beginTurn() { if (!this.out) { this.human.settle(); this.human.play('idle'); this.setState('approach'); } }
  endTurn() { if (!this.out && this.state !== 'rest' && this.state !== 'return') this.setState('return'); }
  /** Put the bottle back on its coaster without throwing it. */
  setDown() { if (!this.out) this.setState('down'); }
  release() { this.setState('flying'); this.releaseAt = this.holdGrip.clone(); this.throwT = 0; }

  /** kind: 'fail' | 'success' | 'hit4' | 'hit2' | 'hit1' | 'timeout' | 'cheerOn' | 'win'. points: world positions to look at. */
  react(kind, points = {}) {
    if (this.out && kind !== 'cheerOn') return null;
    const h = this.human;
    if (kind === 'win') {
      h.settle(); h.express('smile', 999);
      const own = CELEBRATIONS[h.asset.id];
      if (own) h.perform(own, points); else h.play('win', 0);
      return own || null;
    }
    const reaction = pick(kind, this.index);
    h.perform(reaction, points);
    return reaction;
  }

  headWorld(into = new V()) { this.root.updateWorldMatrix(true, true); return this.human.b('Head').getWorldPosition(into); }

  setPad({ x, half, height }) { this.padTarget = { x, half, height }; if (!this.padNow) this.padNow = { x, half, height }; }

  setBalloons(count) {
    this.balloons.forEach((b, i) => { b.alive = i < count; b.g.visible = b.line.visible = i < count; });
  }

  eliminate(points) {
    this.react('eliminated', points);
    this.out = true;
    this.walking = false;
    this.marker.visible = this.ring.visible = false;
    this.setState('leaving');
  }

  /** Fade the character and platform, e.g. on the way to the spectator area. */
  setOpacity(value) {
    const see = value < 0.999;
    const mats = [...Object.values(this.human.materials), this.padSlab.material, this.padTop.material, this.padRing.material, this.padPost.material];
    for (const m of mats) {
      if (!m) continue;
      if (m.userData.solid === undefined) m.userData.solid = m.transparent;
      const transparent = see || m.userData.solid;
      if (m.transparent !== transparent) { m.transparent = transparent; m.needsUpdate = true; }
      m.opacity = value;
    }
  }

  balloonWorld(i) { this.root.updateWorldMatrix(true, true); return this.balloons[i].g.getWorldPosition(new V()); }

  /** Walk towards x at the clip's own ground speed, so the feet do not slide. */
  walk(dt, x) {
    const g = this.human.group, d = x - g.position.x;
    if (Math.abs(d) < 0.02) {
      if (this.walking) { this.walking = false; this.human.play('idle', 0, 0.25); }
      return true;
    }
    if (!this.walking) { this.walking = true; this.human.settle(); this.human.play('walk', 0, 0.15); }
    const back = d < 0;
    this.human.actions.walk.setEffectiveTimeScale(back ? -1 : 1);
    g.position.x += Math.sign(d) * Math.min(Math.abs(d), this.human.travel * dt);
    return false;
  }

  /** Where the wrist goes to hold a bottle whose base is at `base`, rotated by `quat` (player space). */
  gripTarget(base, quat) {
    this.root.updateWorldMatrix(true, false);
    const rootQ = this.root.getWorldQuaternion(new Q());
    const centre = new V(0, 1.12, 0).applyQuaternion(quat).add(base);
    const wrist = new V(-0.82, -0.12, 0.45).applyQuaternion(quat).add(centre);
    this.human.ik.target.copy(this.root.localToWorld(wrist));
    // hand bone axes: x along the fingers, y out of the palm, z towards the thumb
    const basis = new THREE.Matrix4().makeBasis(new V(1, 0, -0.18).normalize(), new V(-0.18, 0, -1).normalize(), new V(0, 1, 0));
    this.human.ik.quat.copy(rootQ).multiply(quat).multiply(new Q().setFromRotationMatrix(basis));
  }

  /** pose: { height, tilt } for the held bottle; sim: the running simulation while this player's bottle flies. */
  update(dt, time, { swayZ = 0, pose = null, sim = null, focus = null, hidePad = false } = {}) {
    const k = 1 - Math.exp(-dt * 6);
    const p = this.padNow, t = this.padTarget;
    if (p) {
      p.x += (t.x - p.x) * k; p.half += (t.half - p.half) * k; p.height += (t.height - p.height) * k;
      this.padGroup.position.set(p.x, p.height, swayZ);
      this.padSlab.scale.set(p.half, 1, p.half);
      this.padTop.scale.set(p.half, 1, p.half);
      const h = Math.max(0.2, p.height - TABLE_Y - 0.3);
      this.padPost.scale.y = h; this.padPost.position.y = -0.3 - h / 2;
    }
    this.padGroup.visible = !hidePad && !(this.state === 'spectator' || (this.state === 'leaving' && this.t > 6));
    const lit = this.marker.visible && !this.out;
    const half = this.padNow ? this.padNow.half : 1;
    this.outline.forEach((m, i) => {
      m.visible = lit;
      const side = (i % 2 ? 1 : -1) * (half + 0.12);
      m.position.set(i < 2 ? 0 : side, 0.03, i < 2 ? side : 0);
      m.scale.x = half * 2 + 0.37;
    });
    this.outlineMat.opacity = 0.7 + 0.3 * Math.sin(time * 6);

    const h = this.human, b = this.bottle.group;
    this.t += dt;
    const height = pose ? pose.height : 3;
    const holdPos = new V(0, height, 0);
    const holdQ = new Q().setFromAxisAngle(new V(0, 0, 1), pose ? -pose.tilt : 0);
    let ik = 0, curl = 0, lean = 0, gripPos = null, gripQ = null;

    switch (this.state) {
      case 'approach':
        if (this.walk(dt, PLAY_X)) this.setState('reach');
        break;
      case 'reach': {
        const q = ease(clamp01(this.t / 0.5));
        gripPos = this.bottle.group.position.clone(); gripQ = b.quaternion;
        b.quaternion.copy(this.fromQ).slerp(new Q(), q);
        b.position.copy(this.from).lerp(COASTER, q);
        gripPos = b.position;
        ik = q; lean = q * 0.55; curl = clamp01((this.t - 0.3) / 0.2);
        if (this.t >= 0.55) this.setState('lift');
        break;
      }
      case 'lift': {
        const q = ease(clamp01(this.t / 0.6));
        b.position.copy(this.from).lerp(holdPos, q);
        b.position.y += Math.sin(q * Math.PI) * 0.9;
        b.quaternion.copy(this.fromQ).slerp(holdQ, q);
        gripPos = b.position; gripQ = b.quaternion;
        ik = 1; curl = 1; lean = 0.55 * (1 - q) + 0.08 * q;
        if (this.t >= 0.6) this.setState('hold');
        break;
      }
      case 'hold':
        b.position.copy(holdPos); b.quaternion.copy(holdQ);
        gripPos = holdPos; gripQ = holdQ;
        ik = 1; curl = 1; lean = 0.08 + Math.max(0, (2.5 - height) * 0.1);
        break;
      case 'flying':
      case 'thrown': {
        if (sim) {
          b.quaternion.copy(sim.bottle.quaternion);
          b.position.set(0, BOTTLE.com, 0).applyQuaternion(b.quaternion).multiplyScalar(-1).add(sim.bottle.position);
        }
        this.throwT += dt;
        // follow-through: the hand carries on up and forward, then the arm drops
        if (this.throwT < 1.1 && this.releaseAt) {
          const q = ease(clamp01(this.throwT / 0.2));
          gripPos = this.releaseAt.clone().add(new V(1.5 * q, 2 * q, 0));
          gripQ = new Q().setFromAxisAngle(new V(0, 0, 1), -0.9 * q);
          ik = 1 - ease(clamp01((this.throwT - 0.55) / 0.5));
          curl = 1 - clamp01(this.throwT / 0.12);
          lean = 0.2 * (1 - clamp01((this.throwT - 0.3) / 0.6));
        }
        break;
      }
      case 'return': {
        const q = ease(clamp01(this.t / 0.7));
        b.position.copy(this.from).lerp(COASTER, q);
        b.position.y += Math.sin(q * Math.PI) * Math.min(1.6, this.from.distanceTo(COASTER) * 0.4);
        b.quaternion.copy(this.fromQ).slerp(new Q(), q);
        this.walk(dt, REST_X);
        if (q >= 1 && !this.walking) this.setState('rest');
        break;
      }
      case 'down': {
        const q = ease(clamp01(this.t / 0.55));
        b.position.copy(this.from).lerp(COASTER, q);
        b.quaternion.copy(this.fromQ).slerp(new Q(), q);
        gripPos = b.position; gripQ = b.quaternion;
        const away = ease(clamp01((this.t - 0.55) / 0.4));
        ik = 1 - away; curl = 1 - clamp01((this.t - 0.55) / 0.15); lean = 0.55 * q * (1 - away);
        break;
      }
      case 'leaving':
        b.visible = false;
        if (this.t > 5) this.setOpacity(Math.max(0.02, 1 - (this.t - 5) / 1));
        if (this.t > 6) {                        // reappear in the spectator area
          h.settle();
          h.group.position.copy(SPECTATOR);
          h.group.rotation.set(0, 0, 0);
          this.podium.visible = true;
          this.label.position.set(SPECTATOR.x, GROUND_Y + 20.4, SPECTATOR.z);
          this.setState('spectator');
        }
        break;
      case 'spectator':
        if (this.t < 1.1) this.setOpacity(Math.min(1, this.t));
        break;
      default:
        if (this.walking) this.walk(dt, REST_X);
    }
    if (gripPos) { this.holdGrip = this.holdGrip || new V(); if (this.state === 'hold') this.holdGrip.copy(gripPos); this.gripTarget(gripPos, gripQ); }

    // turn towards whatever is happening
    {
      let want = h.wantYaw();
      const reacting = want !== null;
      if (!reacting) {
        want = 0;
        if (focus && this.state === 'rest') {
          const local = this.root.worldToLocal(focus.clone()).sub(h.group.position);
          want = THREE.MathUtils.clamp(Math.atan2(-local.z, local.x), -0.55, 0.55);
        }
      }
      h.group.rotation.y += (want - h.group.rotation.y) * Math.min(1, dt * (reacting ? 7 : 3));
    }
    h.ik.weight = ik; h.ik.curl = curl;
    h.lean += (lean - h.lean) * Math.min(1, dt * 12);
    h.lookAt = !this.out && focus && !h.gestureTime && !h.busy ? focus : null;
    h.update(dt, time);
    this.bottle.update(dt, time, this.state === 'flying' && sim ? sim.water : null);

    this.balloons.forEach((bl, i) => {
      if (!bl.alive) return;
      bl.g.position.set(bl.home.x + Math.sin(time * 0.9 + i) * 0.3, bl.home.y + Math.sin(time * 1.3 + i * 1.7) * 0.3, bl.home.z + Math.cos(time * 0.7 + i * 2) * 0.25);
      bl.g.rotation.set(Math.sin(time * 1.1 + i) * 0.1, time * 0.1 + i, Math.cos(time * 0.8 + i) * 0.09);
      if (bl.inflate > 0) {
        // shake, swell, burst
        bl.inflate += dt;
        const jitter = Math.min(1, bl.inflate / 0.45) * 0.16;
        bl.g.position.x += Math.sin(bl.inflate * 75) * jitter;
        bl.g.position.z += Math.cos(bl.inflate * 61) * jitter;
        bl.g.scale.setScalar(1 + Math.max(0, bl.inflate - 0.45) * 1.5);
        if (bl.inflate >= 0.65) { bl.inflate = 0; bl.onBurst?.(); }
      }
      const pos = bl.line.geometry.attributes.position;
      const top = bl.g.position.clone().add(new V(0, -1.6, 0).applyEuler(bl.g.rotation));
      for (let s = 0; s < 12; s++) {
        const q = s / 11, pt = top.clone().lerp(bl.anchor, q);
        pt.x += Math.sin(q * Math.PI) * (0.5 + Math.sin(time + i) * 0.25);
        pos.setXYZ(s, pt.x, pt.y, pt.z);
      }
      pos.needsUpdate = true;
    });

    if (this.marker.visible) {
      this.marker.position.y = GROUND_Y + 22.3 + Math.sin(time * 4) * 0.25;
      this.marker.rotation.y = time * 2;
    }
  }

  dispose() {
    this.world.scene.remove(this.root);
    for (const m of Object.values(this.human.materials)) m?.dispose();
  }
}

export class World {
  constructor(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 1200);
    this.camPos = new V(0, 45, 70); this.camAt = new V(0, -2, 0);
    this.wantPos = this.camPos.clone(); this.wantAt = this.camAt.clone();
    this.speed = 3; this.fov = 42; this.wantFov = 42; this.dofShot = false;
    this.env = buildEnvironment(this.scene, renderer);
    this.players = [];
    this.particles = [];
    this.excited = 0;
    this.textures2k = new Map();

    this.shardGeos = [new THREE.PlaneGeometry(0.42, 0.55, 3, 3), new THREE.PlaneGeometry(0.2, 0.75, 2, 4), new THREE.CircleGeometry(0.22, 7)];
    for (const g of this.shardGeos.slice(0, 2)) {           // torn rubber curls
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, p.getY(i) * p.getY(i) * 0.9 + Math.sin(p.getX(i) * 14) * 0.05);
      g.computeVertexNormals();
    }
    this.matCache = new Map();

    // aim guides, in the active player's space
    this.aim = new THREE.Group();
    this.dots = [];
    const dg = new THREE.SphereGeometry(0.085, 10, 8);
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(dg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.98 - i * 0.033, toneMapped: false }));
      m.userData.noAO = true;
      this.aim.add(m); this.dots.push(m);
    }
    this.hArrow = new THREE.ArrowHelper(new V(0, 1, 0), new V(), 1, 0x00d7f5, 0.45, 0.3);
    this.dArrow = new THREE.ArrowHelper(new V(1, 0, 0), new V(), 1, 0xffc400, 0.45, 0.3);
    this.hText = textSprite('', '#5cf2ff', 0.6);
    this.dText = textSprite('', '#ffd84d', 0.6);
    this.aim.add(this.hArrow, this.dArrow, this.hText, this.dText);
    this.lastText = {};
    this.aim.visible = false;
  }

  async load(ids, onProgress) {
    this.assets = { anims: await loadAnims(), chars: new Map() };
    let done = 0;
    onProgress(0.1);
    await Promise.all(ids.map((id) => this.need(id).then(() => onProgress(0.1 + 0.9 * (++done / ids.length)))));
    this.env.setAtlas(buildAtlas(this.renderer, this.assets));
  }

  /** Once the game is up, fetch the other characters so that the stands get more faces. */
  async fillStands() {
    if (this.quality?.lod === 1) return;          // Low: keep the download small
    const before = this.assets.chars.size;
    await Promise.allSettled(CHARACTERS.map((c) => this.need(c.id)));
    if (this.assets.chars.size > before) this.env.setAtlas(buildAtlas(this.renderer, this.assets));
  }

  /** Fetch a character the first time it is wanted. */
  async need(id) {
    const { chars } = this.assets;
    if (chars.has(id)) return;
    this.pending ||= new Map();
    if (!this.pending.has(id)) this.pending.set(id, loadCharacter(id).then((a) => chars.set(id, a)).finally(() => this.pending.delete(id)));
    await this.pending.get(id);
  }

  setVenue(id) {
    this.renderer.toneMappingExposure = this.env.setVenue(id);
    if (this.quality) this.env.setCrowd(this.quality.crowd);
  }

  setQuality(name) {
    const q = this.quality = QUALITY[name] || QUALITY.medium;
    this.qualityName = name;
    const r = this.renderer, sun = this.env.sun;
    r.setPixelRatio(Math.min(devicePixelRatio, q.ratio));
    sun.castShadow = q.shadow > 0;
    if (q.shadow) { sun.shadow.mapSize.set(q.shadow, q.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    this.env.setCrowd(q.crowd);
    this.applyMaps();
    if (this.composer) { this.composer.passes.forEach((p) => p.dispose?.()); this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose(); }
    this.composer = null;
    if (q.ao || q.bloom) {
      const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
      const c = this.composer = new EffectComposer(r, target);
      c.addPass(new RenderPass(this.scene, this.camera));
      if (q.ao) {
        const ao = new GTAOPass(this.scene, this.camera, 2, 2);
        ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.5, scale: 1.1, samples: q.hi ? 16 : 8 });
        ao.blendIntensity = 0.85;
        // glass, water, sprites and the sky must not cast occlusion
        const hide = ao.overrideVisibility.bind(ao);
        ao.overrideVisibility = () => { hide(); this.scene.traverse((o) => { if (o.userData.noAO || o === this.env.sky) o.visible = false; }); };
        c.addPass(ao);
      }
      if (q.bloom) c.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.35, 1.05));
      if (q.dof) { this.bokeh = new BokehPass(this.scene, this.camera, { focus: 20, aperture: 0.00018, maxblur: 0.006 }); c.addPass(this.bokeh); }
      else this.bokeh = null;
      c.addPass(new OutputPass());
    }
    this.w = 0;       // force a resize
  }

  applyMaps() {
    if (!this.assets || !this.quality) return;
    const q = this.quality;
    for (const v of this.players) {
      if (!v) continue;
      const m = v.human.materials, asset = v.human.asset, seat = v.human.seat;
      for (const [part, mat] of [['body', m.body], ['head', m.head]]) {
        mat.normalMap = q.normals ? asset.maps[part + 'N'] : null;
        mat.map = part === 'body' ? outfit(asset, seat) : asset.maps.head;
        mat.needsUpdate = true;
        if (!q.hi) continue;
        const key = `${asset.id}_${part}_2k`;
        if (!this.textures2k.has(key)) {
          this.textures2k.set(key, new THREE.ImageLoader().loadAsync(`./assets/${key}.jpg`));
        }
        this.textures2k.get(key).then((img) => {
          if (!this.quality.hi) return;
          if (part === 'body') mat.map = outfit(asset, seat, img);
          else {
            const t = new THREE.Texture(img);
            t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.needsUpdate = true;
            mat.map = t;
          }
          mat.needsUpdate = true;
        }).catch(() => {});
      }
    }
  }

  setPlayers(names, chars) {
    for (const p of this.players) p?.dispose();
    this.particles.forEach((p) => this.scene.remove(p.m));
    this.particles = [];
    this.aim.removeFromParent();
    this.players = names.map((n, i) => (n == null ? null : new PlayerView(this, i, n, chars[i])));
    this.applyMaps();
  }

  showAim(player, info) {
    if (!player) { this.aim.visible = false; return; }
    if (this.aim.parent !== player.root) player.root.add(this.aim);
    this.aim.visible = true;
    const { state, airTime, height, distanceLabel, heightLabel, padTop } = info;
    this.dots.forEach((d, i) => {
      const t = (airTime * 0.82 * (i + 1)) / this.dots.length;
      d.position.set(state.vx * t, state.y + state.vy * t - 0.5 * 98.1 * t * t + BOTTLE.com, 0);
    });
    this.hArrow.position.set(1.1, padTop, 0.9);
    this.hArrow.setLength(Math.max(0.3, height - padTop), 0.4, 0.3);
    this.dArrow.position.set(0, padTop + 0.1, 1.9);
    this.dArrow.setLength(Math.max(0.5, info.distance), 0.5, 0.35);
    this.setText('h', this.hText, heightLabel, '#5cf2ff');
    this.setText('d', this.dText, distanceLabel, '#ffd84d');
    this.hText.position.set(1.4, height + 0.5, 1);
    this.dText.position.set(Math.max(1.6, info.distance / 2), padTop - 0.5, 2.4);
  }

  setText(key, sprite, text, color) {
    if (this.lastText[key] === text) return;
    this.lastText[key] = text;
    const fresh = textSprite(text, color, 0.6);
    sprite.material.map.dispose();
    sprite.material.map = fresh.material.map;
  }

  material(color) {
    if (!this.matCache.has(color)) this.matCache.set(color, new THREE.MeshPhysicalMaterial({ color, side: THREE.DoubleSide, roughness: 0.3, clearcoat: 0.7, emissive: color, emissiveIntensity: 0.18 }));
    return this.matCache.get(color);
  }

  burst(at, color, count = 36, speed = 8, size = 1) {
    count = Math.round(count * (this.quality?.particles ?? 1));
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 500) break;
      const m = new THREE.Mesh(this.shardGeos[i % 3], this.material(Array.isArray(color) ? color[i % color.length] : color));
      m.position.copy(at);
      const v = new V(Math.random() - 0.5, Math.random() - 0.35, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.35 + Math.random()));
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      m.scale.setScalar((0.45 + Math.random() * 0.8) * size);
      this.scene.add(m);
      this.particles.push({ m, v, life: 1.3 + Math.random(), size: m.scale.x, spin: (Math.random() - 0.5) * 14 });
    }
  }

  /** The balloon shakes and swells, then tears into rubber fragments. */
  popBalloon(player, i, onBurst) {
    const b = player.balloons[i];
    b.inflate = 0.0001;
    b.onBurst = () => {
      b.onBurst = null;
      const at = player.balloonWorld(i);
      b.alive = false; b.g.visible = b.line.visible = false;
      b.g.scale.setScalar(1);
      this.burst(at, [player.color, player.color, player.color, 0xffffff], 46, 13);
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      flash.position.copy(at); flash.userData.noAO = true;
      this.scene.add(flash);
      this.particles.push({ m: flash, v: new V(), life: 0.22, flash: true });
      onBurst?.();
    };
  }

  /** Screen position (CSS pixels) of a world point. */
  toScreen(point) {
    const p = point.clone().project(this.camera), c = this.renderer.domElement;
    return { x: (p.x + 1) / 2 * c.clientWidth, y: (1 - p.y) / 2 * c.clientHeight, front: p.z < 1 };
  }

  flashTex() {
    return this.flash || (this.flash = canvasTex(128, 128, (g) => {
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,240,200,.6)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    }));
  }

  /** Camera shots. `info` carries the bottle position for the in-flight shots. */
  look(kind, player, time = 0, info = null) {
    const portrait = this.camera.aspect < 1 ? Math.min(2.1, 0.95 / this.camera.aspect) : 1;
    const local = (pos, at) => {
      player.root.updateWorldMatrix(true, false);
      this.wantPos.copy(pos); this.wantAt.copy(at);
      player.root.localToWorld(this.wantPos); player.root.localToWorld(this.wantAt);
    };
    this.speed = 2.8; this.wantFov = kind === 'aim' ? 44 : 42; this.dofShot = false;
    // name tags would loom across the close-ups
    const tags = kind === 'overview' || kind === 'aim' || kind === 'target';
    for (const v of this.players) if (v) v.label.visible = tags;
    if (kind === 'aim') {
      const at = new V(3, 0.2, 0.5), off = new V(-16, 13.5, 30);
      if (portrait > 1) { at.set(2.5, -0.5, 0); off.set(-27, 24, 11).multiplyScalar(0.62 + portrait * 0.24); }
      local(at.clone().add(off.multiplyScalar(0.84)), at);
    } else if (kind === 'launch') {
      const at = new V(1.6, info.y + 0.5, 0);
      local(new V(-2.5, info.y + 2.5, 14 * portrait), at);
      this.speed = 6; this.wantFov = 38;
    } else if (kind === 'track') {
      // side-on, framing the bottle and the platform together so the trajectory stays readable
      const mid = (info.x + info.pad.x) / 2, span = Math.abs(info.pad.x - info.x) + 6;
      const dist = Math.max(14, span * 1.35, (info.y - info.pad.height) * 2.3) * (portrait > 1 ? 0.55 + portrait * 0.55 : 1);
      local(new V(mid - 3.5, info.pad.height + 3 + info.y * 0.3, dist), new V(mid, info.pad.height + 1 + info.y * 0.35, 0));
      this.speed = 5; this.wantFov = 40;
    } else if (kind === 'slow') {
      const h = info.pad.height;
      local(new V(info.pad.x - 4.2, h + 3.2, 8.6 * portrait), new V(info.pad.x, h + 1.1, 0));
      this.speed = 4; this.wantFov = 36; this.dofShot = true;
    } else if (kind === 'replay') {
      // the opposite side of the platform, looking back at the thrower
      const h = info.pad.height;
      local(new V(info.pad.x + 6.5, h + 3, -9.5 * portrait), new V(info.x * 0.35 + info.pad.x * 0.65, h + 1.1 + (info.y - h) * 0.4, 0));
      this.speed = 5; this.wantFov = 40; this.dofShot = true;
    } else if (kind === 'fallen') {
      player.root.updateWorldMatrix(true, false);
      const at = player.root.worldToLocal(info.point.clone());
      local(at.clone().add(new V(-3.5, 4.5, 9.5 * portrait)), at.clone().add(new V(0, 0.6, 0)));
      this.speed = 5; this.wantFov = 38; this.dofShot = true;
    } else if (kind === 'react') {
      // the player from the arena side, high enough to see over the table
      const g = player.human.group.position, d = portrait > 1 ? 0.6 + portrait * 0.5 : 1;
      // look above the head, leaving room for the message
      const at = new V(g.x, GROUND_Y + 15.2 - (player.human.pose?.drop || 0) * 1.4, g.z);
      local(new V(19, 6, 14.5).multiplyScalar(d).add(at), at);
      this.speed = 4.5; this.wantFov = 40; this.dofShot = true;
    } else if (kind === 'target') {
      local(new V(-30, 25, 17).multiplyScalar(portrait > 1 ? 0.65 + portrait * 0.55 : 1), new V(9, -1, 0));
    } else if (kind === 'pop') {
      local(new V(11, 12, 21 * portrait), new V(-11.2, 9, -1.5));
      this.speed = 3.6; this.dofShot = true;
    } else if (kind === 'out') {
      local(new V(4, 10, 25 * portrait), new V(-9, 3, 0));
      this.dofShot = true;
    } else if (kind === 'victory') {
      player.root.updateWorldMatrix(true, false);
      const c = player.human.group.getWorldPosition(new V()); c.y += 12.5;
      const front = new V(1, 0, 0).applyQuaternion(player.root.quaternion);
      const a = Math.atan2(front.z, front.x) + Math.sin(time * 0.35) * 0.8;
      this.wantAt.copy(c);
      this.wantPos.set(c.x + Math.cos(a) * 19 * portrait, c.y + 3, c.z + Math.sin(a) * 19 * portrait);
      this.wantFov = 38; this.dofShot = true;
    } else {
      const d = portrait > 1 ? 0.7 + portrait * 0.55 : 1;
      this.wantPos.set(Math.sin(time * 0.06) * 16, 30 * d, 66 * d);
      this.wantAt.set(0, -1, 0);
      this.speed = 2;
    }
  }

  render(dt, time, bottomInset) {
    const c = this.renderer.domElement, w = c.clientWidth, h = c.clientHeight;
    const resized = this.w !== w || this.h !== h;
    if (resized) {
      this.w = w; this.h = h; this.inset = bottomInset;
      this.renderer.setSize(w, h, false);
      this.composer?.setPixelRatio(this.renderer.getPixelRatio());
      this.composer?.setSize(w, h);
    }
    if (resized || Math.abs(this.inset - bottomInset) > 0.5) {
      // Keep the action centred in the space above the control panel.
      this.inset += (bottomInset - this.inset) * (resized ? 1 : 1 - Math.exp(-dt * 6));
      const vis = Math.max(h * 0.5, h - this.inset);
      this.camera.aspect = w / vis;
      this.camera.setViewOffset(w, vis, 0, 0, w, h);
    }
    const k = 1 - Math.exp(-dt * this.speed);
    this.camPos.lerp(this.wantPos, k); this.camAt.lerp(this.wantAt, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camAt);
    if (Math.abs(this.fov - this.wantFov) > 0.01) {
      this.fov += (this.wantFov - this.fov) * k;
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }

    // level of detail
    const lod = this.quality?.lod ?? 0;
    for (const v of this.players) {
      if (!v) continue;
      v.human.setLod(lod === 'auto' ? (v.human.group.getWorldPosition(new V()).distanceTo(this.camPos) > 48 ? 1 : 0) : lod);
    }

    this.excited = Math.max(0, this.excited - dt);
    this.env.update(dt, time, this.excited > 0);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.flash) p.m.scale.setScalar(2 + (0.22 - p.life) * 34);
      else {
        p.v.y -= 11 * dt; p.v.multiplyScalar(Math.exp(-1.7 * dt));
        p.v.x += Math.sin(time * 9 + i) * dt * 2;                  // rubber flutters as it falls
        p.m.position.addScaledVector(p.v, dt);
        p.m.rotation.x += p.spin * dt; p.m.rotation.y += p.spin * 0.7 * dt;
        p.m.scale.setScalar(p.size * Math.min(1, p.life * 2));
      }
      if (p.life <= 0) { this.scene.remove(p.m); if (p.flash) p.m.material.dispose(); this.particles.splice(i, 1); }
    }

    if (this.composer) {
      if (this.bokeh) {
        this.bokeh.enabled = this.dofShot;
        this.bokeh.uniforms.focus.value = this.camPos.distanceTo(this.camAt);
      }
      this.composer.render(dt);
    } else this.renderer.render(this.scene, this.camera);
  }
}
