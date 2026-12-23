// What every venue shares: sky, lighting, the table and the spectators. The scenery is in venues.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VENUES } from './venues.js';

const V = THREE.Vector3;
export const TABLE_Y = -2;          // physics floor: a missed bottle comes to rest on the table
export const GROUND_Y = -9.5;       // 75 cm below the table top
export const TABLE_R = 12.8;

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // same scenery every time

export function canvasTex(w, h, draw, { repeat = [1, 1], srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Tileable speckle / bump noise. */
function speckle(g, w, h, n, colors, size = 2) {
  for (let i = 0; i < n; i++) { g.fillStyle = colors[(rnd() * colors.length) | 0]; g.fillRect(rnd() * w, rnd() * h, rnd() * size + 1, rnd() * size + 1); }
}

export function noiseNormal(size, strength, cell = 4, repeat = [1, 1]) {
  return canvasTex(size, size, (g) => {
    const n = size / cell, H = Array.from({ length: n * n }, rnd);
    const at = (x, y) => {
      const fx = x / cell, fy = y / cell, x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0;
      const h = (i, j) => H[((j % n) * n) + (i % n)];
      return (h(x0, y0) * (1 - tx) + h(x0 + 1, y0) * tx) * (1 - ty) + (h(x0, y0 + 1) * (1 - tx) + h(x0 + 1, y0 + 1) * tx) * ty;
    };
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const dx = (at((x + 1) % size, y) - at((x + size - 1) % size, y)) * strength;
      const dy = (at(x, (y + 1) % size) - at(x, (y + size - 1) % size)) * strength;
      const l = Math.hypot(dx, dy, 1);
      img.data[i] = 128 - (dx / l) * 127; img.data[i + 1] = 128 + (dy / l) * 127; img.data[i + 2] = 128 + 127 / l; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { repeat, srgb: false });
}

const pbr = (o) => new THREE.MeshStandardMaterial(o);
function add(parent, geo, mat, x = 0, y = 0, z = 0, { cast = false, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast; m.receiveShadow = receive;
  parent.add(m);
  return m;
}

function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      time: { value: 0 }, sun: { value: new V() }, zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
      sunColour: { value: new THREE.Color() }, clouds: { value: 1 }, stars: { value: 0 },
    },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `
      uniform float time, clouds, stars; uniform vec3 sun, zenith, horizon, sunColour; varying vec3 d;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+1.), f.x), f.y); }
      float fbm(vec2 p){ float v = 0., a = .5; for(int i=0;i<5;i++){ v += a*n(p); p = p*2.03 + 7.1; a *= .5; } return v; }
      void main(){
        vec3 v = normalize(d);
        float y = max(v.y, 0.);
        vec3 col = mix(horizon, zenith, pow(y, .55));
        vec2 uv = v.xz / (v.y + .18) * 1.3 + time * .006;
        float c = smoothstep(.48, .78, fbm(uv)) * clouds;
        float shade = fbm(uv + .15);
        vec3 lit = mix(vec3(1.,.99,.97), sunColour, .25), dim = mix(horizon, vec3(.72,.77,.86), .5);
        col = mix(col, mix(lit, dim, smoothstep(.45,.8,shade)), c * smoothstep(.01,.14,v.y));
        vec2 cell = floor(v.xz / (v.y + .35) * 160.);
        col += stars * step(.9965, h(cell)) * smoothstep(.04, .3, v.y) * (.5 + .5 * sin(time * 2. + h(cell.yx) * 40.));
        float s = max(dot(v, sun), 0.);
        col += sunColour * (pow(s, 900.) * 6. + pow(s, 12.) * .18);
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Instanced spectators standing at `spots` [x, y, z], all facing the table. */
function makeCrowd(group, spots, shirts) {
  const count = spots.length;
  const chest = new THREE.CapsuleGeometry(0.62, 1.1, 5, 14).scale(1.15, 1, 0.8);
  const arm = (side) => new THREE.CapsuleGeometry(0.2, 1.25, 3, 8).rotateZ(side * 0.3).translate(side * 0.95, 0.05, 0);
  const neck = new THREE.CylinderGeometry(0.22, 0.26, 0.5, 8).translate(0, 1.25, 0);
  const torso = new THREE.InstancedMesh(mergeGeometries([chest, arm(1), arm(-1), neck]), pbr({ roughness: 0.85 }), count);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.58, 12, 10), pbr({ roughness: 0.6 }), count);
  const hairs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.62, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), pbr({ roughness: 0.7 }), count);
  const m = new THREE.Matrix4(), col = new THREE.Color(), q = new THREE.Quaternion(), up = new V(0, 1, 0), one = new V(1, 1, 1);
  const skin = [0xf1c7a3, 0xd9a577, 0xa9744f, 0x7a4e33, 0xf6d5bd];
  const people = spots.map((p) => ({ p, phase: rnd() * 7 }));
  people.forEach(({ p }, k) => {
    q.setFromAxisAngle(up, Math.atan2(-p[0], -p[2]));
    torso.setMatrixAt(k, m.compose(new V(p[0], p[1] + 1.3, p[2]), q, one));
    head.setMatrixAt(k, m.makeTranslation(p[0], p[1] + 3.1, p[2]));
    hairs.setMatrixAt(k, m.makeTranslation(p[0], p[1] + 3.18, p[2]));
    torso.setColorAt(k, col.set(shirts[(rnd() * shirts.length) | 0]));
    head.setColorAt(k, col.set(skin[(rnd() * skin.length) | 0]));
    hairs.setColorAt(k, col.set([0x2a1b12, 0x5a3a20, 0xc99a4b, 0x111114, 0x8a4a2a][(rnd() * 5) | 0]));
  });
  group.add(torso, head, hairs);
  return { people, fans: [torso, head, hairs] };
}

function release(group) {
  group.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [o.material].flat()) {
      if (!m) continue;
      for (const key of ['map', 'normalMap', 'emissiveMap']) m[key]?.dispose();
      m.dispose();
    }
    if (o.isInstancedMesh) o.dispose();
  });
  group.removeFromParent();
}

export function buildEnvironment(scene, renderer) {
  const env = {};

  // ---- sky, image-based lighting and sun ----
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 24), skyMaterial());
  scene.add(sky);
  env.sky = sky;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 0.5);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true;
  const c = sun.shadow.camera;
  c.left = c.bottom = -30; c.right = c.top = 30; c.near = 10; c.far = 140;
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.05;
  scene.add(sun);
  env.sun = sun;
  const fill = new THREE.DirectionalLight(0xbfd8ff, 0.5);
  fill.position.set(-30, 18, -20);
  scene.add(fill);
  scene.fog = new THREE.Fog(0xffffff, 150, 520);

  /** Reflections and ambient colour are captured from each venue's own sky. */
  let envMap = null;
  function reflect(floorColour) {
    const s = new THREE.Scene();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), sky.material);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(100, 32), new THREE.MeshBasicMaterial({ color: floorColour }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -12;
    s.add(dome, floor);
    const pmrem = new THREE.PMREMGenerator(renderer);
    envMap?.dispose();
    envMap = pmrem.fromScene(s, 0.02);
    scene.environment = envMap.texture;
    pmrem.dispose();
    dome.geometry.dispose(); floor.geometry.dispose(); floor.material.dispose();
  }

  let current = null, group = null, crowd = null, animated = [], size = 900, tick = 0;

  function table(venue) {
  // ---- the table ----
    const wood = canvasTex(1024, 1024, (g, w, h) => {
      for (let x = 0; x < w; x += 128) {
        const l = rnd() * 16;
        g.fillStyle = `rgb(${186 + l},${134 + l},${82 + l * 0.6})`; g.fillRect(x, 0, 128, h);
        for (let i = 0; i < 46; i++) {
          g.strokeStyle = `rgba(${90 + rnd() * 40},${52 + rnd() * 25},20,${0.08 + rnd() * 0.22})`;
          g.lineWidth = 0.6 + rnd() * 2.4;
          const bx = x + rnd() * 128, amp = rnd() * 9, ph = rnd() * 6;
          g.beginPath();
          for (let y = 0; y <= h; y += 32) g.lineTo(bx + Math.sin(y / 170 + ph) * amp, y);
          g.stroke();
        }
        g.fillStyle = 'rgba(40,20,5,.35)'; g.fillRect(x, 0, 2, h);
      }
    }, { repeat: [2, 2] });
    const woodMat = pbr({ map: wood, color: venue.table.top, roughness: venue.table.rough, normalMap: noiseNormal(256, 0.7, 2, [8, 8]) });
    add(group, new THREE.CylinderGeometry(TABLE_R, TABLE_R - 0.15, 0.55, 96), [pbr({ color: venue.table.edge, roughness: 0.5 }), woodMat, woodMat], 0, TABLE_Y - 0.275, 0, { cast: true });
    const steel = pbr({ color: 0xd9dee6, metalness: 1, roughness: 0.22 });
    const trim = venue.table.glow ? pbr({ color: venue.table.glow, emissive: venue.table.glow, emissiveIntensity: 1.6 }) : steel;
    const rim = add(group, new THREE.TorusGeometry(TABLE_R, 0.16, 16, 128), trim, 0, TABLE_Y - 0.18, 0);
    rim.rotation.x = Math.PI / 2;
    const emblem = canvasTex(512, 512, (g) => {
      g.translate(256, 256);
      g.fillStyle = '#22327a'; g.beginPath(); g.arc(0, 0, 250, 0, 7); g.fill();
      g.strokeStyle = '#ffd84d'; g.lineWidth = 16; g.beginPath(); g.arc(0, 0, 226, 0, 7); g.stroke();
      g.fillStyle = '#ffd84d'; g.beginPath();
      for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5, r = i % 2 ? 40 : 100; g.lineTo(Math.sin(a) * r, -Math.cos(a) * r - 20); }
      g.fill();
      g.fillStyle = '#fff'; g.font = '900 54px system-ui, sans-serif'; g.textAlign = 'center';
      g.fillText('MONDO FLIP', 0, 150);
    });
    add(group, new THREE.CircleGeometry(3.3, 64), pbr({ map: emblem, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -2 }), 0, TABLE_Y + 0.008, 0).rotation.x = -Math.PI / 2;
    add(group, new THREE.CylinderGeometry(1.5, 2.2, 6.9, 40), steel, 0, TABLE_Y - 4, 0, { cast: true });
    add(group, new THREE.CylinderGeometry(5.6, 6, 0.45, 56), pbr({ color: 0x2b3148, metalness: 0.6, roughness: 0.35 }), 0, GROUND_Y + 0.22, 0, { cast: true });

  }

  /** Swap in a venue. Returns the exposure the renderer should use. */
  env.setVenue = (id) => {
    const venue = VENUES[id] || VENUES.stadium;
    if (current === venue) return venue.exposure;
    current = venue;
    if (group) release(group);
    group = new THREE.Group();
    scene.add(group);
    seed = 7;                                   // the same scenery every visit
    const u = sky.material.uniforms, S = venue.sky;
    u.zenith.value.set(S.zenith); u.horizon.value.set(S.horizon); u.sunColour.value.set(S.sunColour);
    u.sun.value.set(...venue.sun.from).normalize();
    u.clouds.value = S.clouds; u.stars.value = S.stars;
    sun.color.set(venue.sun.colour); sun.intensity = venue.sun.power;
    sun.position.set(...venue.sun.from).multiplyScalar(62);
    hemi.color.set(venue.ambient.sky); hemi.groundColor.set(venue.ambient.ground); hemi.intensity = venue.ambient.power;
    fill.intensity = venue.ambient.fill;
    scene.fog.color.set(venue.fog[0]); scene.fog.near = venue.fog[1]; scene.fog.far = venue.fog[2];
    reflect(venue.bounce);
    table(venue);
    animated = [];
    const spots = [];
    venue.build({
      THREE, group, rnd, pbr, add, speckle, canvasTex, noiseNormal, GROUND_Y, TABLE_Y,
      animate: (fn) => animated.push(fn),
      spot: (x, y, z) => spots.push([x, y, z]),
    });
    // shuffled, so lower graphics settings thin the crowd evenly
    for (let i = spots.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [spots[i], spots[j]] = [spots[j], spots[i]]; }
    crowd = makeCrowd(group, spots, venue.shirts);
    env.setCrowd(size);
    return venue.exposure;
  };

  env.setCrowd = (n) => {
    size = n;
    if (crowd) crowd.fans.forEach((x) => { x.count = Math.round(crowd.people.length * Math.min(1, n / 900)); });
  };

  env.update = (dt, time, excitement) => {
    sky.material.uniforms.time.value = time;
    for (const fn of animated) fn(dt, time);
    if (!crowd || ++tick % 3) return;
    const m = new THREE.Matrix4(), [torso, head, hairs] = crowd.fans;
    crowd.people.forEach(({ p, phase }, k) => {
      const hop = Math.max(0, Math.sin(time * (excitement ? 9 : 2.2) + phase)) * (excitement ? 1.2 : 0.18);
      torso.getMatrixAt(k, m);
      m.setPosition(p[0], p[1] + 1.3 + hop, p[2]);
      torso.setMatrixAt(k, m);
      head.setMatrixAt(k, m.makeTranslation(p[0], p[1] + 3.1 + hop, p[2]));
      hairs.setMatrixAt(k, m.makeTranslation(p[0], p[1] + 3.18 + hop, p[2]));
    });
    crowd.fans.forEach((x) => { x.instanceMatrix.needsUpdate = true; });
  };

  env.setVenue('stadium');
  return env;
}
