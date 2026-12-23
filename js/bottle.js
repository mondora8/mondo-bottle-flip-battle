// PET bottle with volume-conserving, rippling water. Visual only: the physics body lives in physics.js.
import * as THREE from 'three';
import { BOTTLE } from './physics.js';
import { canvasTex, noiseNormal } from './env.js';

const V = THREE.Vector3;

// Deterministic points filling the interior, used to find the water level at any angle.
const SAMPLES = [];
{
  const layers = 26, per = 18, H = BOTTLE.body + 0.2;
  for (let i = 0; i < layers; i++) {
    for (let j = 0; j < per; j++) {
      const rad = BOTTLE.r * 0.92 * Math.sqrt((j + 0.5) / per), a = j * 2.39996 + i;
      SAMPLES.push(new V(Math.cos(a) * rad, ((i + 0.5) / layers) * H + 0.04, Math.sin(a) * rad));
    }
  }
}
const depths = new Float32Array(SAMPLES.length);

function profile(k) {
  const { r, body } = BOTTLE;
  const pts = [[0, 0.07], [0.12, 0.05], [r * 0.72, 0], [r * 0.93, 0.04], [r, 0.13], [r, 0.2]];
  for (let y = 0.24; y < 0.66; y += 0.105) pts.push([r, y], [r * 0.93, y + 0.045], [r, y + 0.09]);   // grip ribs
  pts.push([r * 0.9, 0.73], [r * 0.9, 0.8], [r, 0.87], [r, 1.38], [r * 0.95, 1.45], [r, 1.52], [r * 0.99, body - 0.02],
    [r * 0.86, body + 0.14], [r * 0.6, body + 0.27], [0.155, body + 0.36], [0.135, body + 0.42], [0.175, body + 0.43], [0.175, body + 0.455], [0.13, body + 0.47], [0.13, body + 0.5]);
  return pts.map(([x, y]) => new THREE.Vector2(x * k, y));
}

const normalRough = () => noiseNormal(128, 1.2, 8, [3, 2]);
let shared;
function geometry() {
  if (shared) return shared;
  const cap = new THREE.CylinderGeometry(0.168, 0.172, 0.15, 72, 1);
  const p = cap.attributes.position;
  for (let i = 0; i < p.count; i++) {           // knurled grip
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z);
    if (r > 0.1) { const k = 1 + 0.035 * Math.sign(Math.sin(Math.atan2(z, x) * 36)); p.setX(i, x * k); p.setZ(i, z * k); }
  }
  cap.computeVertexNormals();
  shared = {
    shell: new THREE.LatheGeometry(profile(1), 40),
    water: new THREE.LatheGeometry([...profile(0.93), new THREE.Vector2(0, BOTTLE.body + 0.5)], 32),
    cap, ripple: normalRough(),
  };
  return shared;
}

/** Cuts a material at a rippling water plane. */
function cut(material, uniforms) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = 'varying vec3 vCut;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vCut = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = 'varying vec3 vCut; uniform vec3 uN, uT, uB; uniform float uLevel, uAmp, uTime;\n'
      + s.fragmentShader.replace('void main() {', `void main() {
        float wave = sin(dot(vCut, uT) * 11.0 + uTime * 14.0) + 0.6 * sin(dot(vCut, uB) * 17.0 - uTime * 19.0);
        if (dot(vCut, uN) > uLevel + uAmp * wave) discard;`);
  };
  material.customProgramCacheKey = () => 'water-cut';
  return material;
}

export class Bottle {
  constructor(color, name) {
    const geo = geometry();
    this.group = new THREE.Group();     // origin at the bottle base
    this.body = new THREE.Group();      // squashes on impact
    this.group.add(this.body);
    const u = this.uniforms = { uN: { value: new V(0, 1, 0) }, uT: { value: new V(1, 0, 0) }, uB: { value: new V(0, 0, 1) }, uLevel: { value: 0 }, uAmp: { value: 0 }, uTime: { value: 0 } };
    const mesh = (g, m, order, y = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.y = y; o.renderOrder = order; o.userData.noAO = !!m.transparent;
      this.body.add(o);
      return o;
    };

    // water: the inner back faces read as the surface
    mesh(geo.water, cut(new THREE.MeshStandardMaterial({ color: 0x9fd8f2, emissive: 0x0a3f5c, roughness: 0.08, side: THREE.BackSide }), u), 1);
    mesh(geo.water, cut(new THREE.MeshPhysicalMaterial({ color: 0x3fb4ef, transparent: true, opacity: 0.62, roughness: 0.04, clearcoat: 1, emissive: 0x05405f, envMapIntensity: 1.3, depthWrite: false }), u), 2);

    // PET: a faint tinted body, plus an additive pass that only adds reflections and a bright rim
    mesh(geo.shell, new THREE.MeshStandardMaterial({ color: 0xd8f1ff, transparent: true, opacity: 0.13, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }), 3);
    const gloss = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.07, metalness: 0, envMapIntensity: 1.5, normalMap: geo.ripple, normalScale: new THREE.Vector2(0.18, 0.18), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    gloss.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
        float rim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.5);
        outgoingLight += vec3(0.22, 0.34, 0.45) * rim;
        #include <opaque_fragment>`);
    };
    const shine = mesh(geo.shell, gloss, 4);
    shine.castShadow = false;
    const shadow = mesh(geo.shell, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), 0);
    shadow.castShadow = true; shadow.userData.noAO = true;

    const label = canvasTex(1024, 256, (g, w, h) => {
      g.fillStyle = '#' + color.toString(16).padStart(6, '0'); g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(0, 16, w, 10); g.fillRect(0, h - 26, w, 10);
      g.textAlign = 'center';
      for (const x of [256, 768]) {
        g.fillStyle = '#fff'; g.font = '900 84px system-ui, sans-serif'; g.fillText('MONDO', x, 122);
        g.font = '700 38px system-ui, sans-serif'; g.fillText(`SPRING WATER · ${name}`, x, 188, 440);
      }
    });
    mesh(new THREE.CylinderGeometry(BOTTLE.r * 1.012, BOTTLE.r * 1.012, 0.46, 40, 1, true), new THREE.MeshPhysicalMaterial({ map: label, roughness: 0.42, clearcoat: 0.5 }), 1, 1.13).castShadow = true;
    const plastic = new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, clearcoat: 0.6 });
    mesh(geo.cap, plastic, 1, BOTTLE.body + 0.565).castShadow = true;
    const ring = mesh(new THREE.TorusGeometry(0.155, 0.014, 8, 32), plastic, 1, BOTTLE.body + 0.475);
    ring.rotation.x = Math.PI / 2;

    this.drops = [];
    const dropGeo = new THREE.SphereGeometry(0.035, 8, 6);
    const dropMat = new THREE.MeshPhysicalMaterial({ color: 0x8fdcff, roughness: 0.03, clearcoat: 1, emissive: 0x0d5c80 });
    for (let i = 0; i < 18; i++) {
      const d = mesh(dropGeo, dropMat, 2);
      d.visible = false;
      this.drops.push(d);
    }
    this.normal = new V(0, 1, 0);
    this.squash = 0; this.agitation = 0;
    this.lastPos = new V(); this.lastUp = new V(0, 1, 0);
  }

  impact(strength) {
    this.squash = Math.min(1, strength / 22);
    this.agitation = Math.min(1, this.agitation + strength / 18);
  }

  /** water = the sim's slosh state while flying, otherwise null. One third of the bottle stays full. */
  update(dt, time, water) {
    const spread = water ? water.spread : 0;
    const g = this.group;
    this.squash *= Math.exp(-dt * 11);
    const wob = this.squash * Math.cos(time * 48) * 0.055;
    this.body.scale.set(1 + wob, 1 - wob, 1 + wob);
    g.updateWorldMatrix(true, true);

    // moving the bottle stirs the water, which then settles
    const up = new V(0, 1, 0).transformDirection(g.matrixWorld);
    const pos = new V().setFromMatrixPosition(g.matrixWorld);
    if (dt > 0) this.agitation = Math.max(this.agitation * Math.exp(-dt * 2.2), Math.min(1, up.distanceTo(this.lastUp) / dt / 9 + pos.distanceTo(this.lastPos) / dt / 70));
    this.lastUp.copy(up); this.lastPos.copy(pos);

    const n = this.normal.set(0, 1, 0);
    if (water) {
      const s = new V(water.qx * 6, 0, water.qz * 6);      // sim space -> world space
      if (g.parent) s.applyQuaternion(g.parent.getWorldQuaternion(new THREE.Quaternion()));
      n.sub(s);
      if (spread > 0.01) n.addScaledVector(up, spread * 0.8 * Math.sin(time * 17));
      n.normalize();
    } else {
      n.x += Math.sin(time * 5.3) * this.agitation * 0.12; n.z += Math.cos(time * 4.1) * this.agitation * 0.12;
      n.normalize();
    }
    const tmp = new V();
    for (let i = 0; i < SAMPLES.length; i++) depths[i] = tmp.copy(SAMPLES[i]).applyMatrix4(this.body.matrixWorld).dot(n);
    depths.sort();
    const u = this.uniforms;
    u.uLevel.value = depths[Math.floor(SAMPLES.length * BOTTLE.fill)];
    u.uN.value.copy(n);
    u.uT.value.set(1, 0, 0).addScaledVector(n, -n.x).normalize();
    u.uB.value.crossVectors(n, u.uT.value);
    u.uAmp.value = 0.004 + this.agitation * 0.05;
    u.uTime.value = time;

    this.drops.forEach((d, i) => {
      d.visible = spread > 0.12 || this.agitation > 0.55;
      if (!d.visible) return;
      const a = time * 9 + i * 2.4, reach = Math.max(spread, this.agitation * 0.55);
      d.position.set(Math.cos(a) * 0.2, 0.2 + (i / 18) * 1.6 * reach + 0.08 * Math.sin(a * 1.7), Math.sin(a) * 0.2);
      d.scale.setScalar(0.5 + reach * (0.5 + (i % 3) * 0.35));
    });
  }
}
