// Spectators made from the playable characters: each is photographed once in a few poses into
// an atlas, then drawn as an upright card that turns to the camera. Hundreds cost one draw call.
import * as THREE from 'three';
import { Human } from './human.js';

const V = THREE.Vector3;
const CELL_W = 160, CELL_H = 320, COLS = 8;
const FRAME_W = 11, FRAME_H = 22;          // world units seen by one cell; a person is about 17.5 tall

const open = ['sh', 1.6, 4.0, 1.6];
const POSES = [
  { turn: 0, pose: { mood: 'smile' } },
  { turn: 0.6, pose: { mood: 'smile' } },
  { turn: -0.25, pose: { R: ['sh', 2.6, -1.4, -0.7], L: ['sh', 2.6, -1.4, -0.7], mood: 'smile' } },   // clapping
  { turn: 0.15, pose: { R: open, L: open, fr: 'fist', fl: 'fist', mood: 'smile', jaw: 0.25 } },        // cheering
];

/** Renders the atlas for the loaded characters. Call again when more have loaded. */
export function buildAtlas(renderer, assets) {
  const chars = [...assets.chars.values()].slice(0, COLS);
  const target = new THREE.WebGLRenderTarget(CELL_W * COLS, CELL_H * POSES.length, {
    type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  });
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x776655, 1.6));
  const key = new THREE.DirectionalLight(0xfff2e0, 2.2);
  key.position.set(3, 4, 2);
  const rim = new THREE.DirectionalLight(0xcfe2ff, 1);
  rim.position.set(-2, 2, -3);
  scene.add(key, rim);
  const camera = new THREE.OrthographicCamera(-FRAME_W / 2, FRAME_W / 2, FRAME_H / 2, -FRAME_H / 2, 1, 200);
  camera.position.set(60, FRAME_H / 2 + 9, 0);       // a little above, as the arena sees the stands
  camera.lookAt(0, FRAME_H / 2, 0);

  const before = { target: renderer.getRenderTarget(), colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), shadows: renderer.shadowMap.enabled };
  renderer.shadowMap.enabled = false;
  renderer.setClearColor(0x4a3c34, 0);
  renderer.setRenderTarget(target);
  renderer.clear();
  target.scissorTest = true;
  chars.forEach((asset, column) => {
    POSES.forEach(({ turn, pose }, row) => {
      const human = new Human(asset, assets.anims, column % 3);
      scene.add(human.group);
      human.group.rotation.y = turn;
      human.perform({ frames: [[0, pose], [99, pose]] });
      for (let i = 0; i < 24; i++) human.update(0.05, column * 1.3 + i * 0.05);
      target.viewport.set(column * CELL_W, row * CELL_H, CELL_W, CELL_H);
      target.scissor.copy(target.viewport);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      scene.remove(human.group);
      for (const m of Object.values(human.materials)) m?.dispose();
    });
  });
  renderer.setRenderTarget(before.target);
  renderer.setClearColor(before.colour, before.alpha);
  renderer.shadowMap.enabled = before.shadows;
  return { target, count: chars.length };
}

/** One card per spot [x, y, z]. `light` tints the whole crowd to match the venue. */
export function makeCrowd(atlas, spots, shirts, light, rnd) {
  const n = spots.length;
  const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  geo.setAttribute('uv', quad.attributes.uv);
  const at = new Float32Array(n * 3), who = new Float32Array(n * 4), tint = new Float32Array(n * 3);
  const col = new THREE.Color();
  spots.forEach((p, i) => {
    at.set(p, i * 3);
    // column, resting pose, phase, size (negative mirrors the card)
    who.set([(rnd() * atlas.count) | 0, [0, 1, 0, 1, 2][(rnd() * 5) | 0], rnd() * 6.283, (0.92 + rnd() * 0.16) * (rnd() < 0.5 ? -1 : 1)], i * 4);
    col.set(shirts[(rnd() * shirts.length) | 0]).lerp(new THREE.Color(0xffffff), 0.45 + rnd() * 0.4);
    tint.set([col.r, col.g, col.b], i * 3);
  });
  geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 3));
  geo.setAttribute('aWho', new THREE.InstancedBufferAttribute(who, 4));
  geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
  geo.instanceCount = n;
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 }, uExcite: { value: 0 }, uLight: { value: new THREE.Color(light) },
  }]);
  uniforms.uAtlas = { value: atlas.target.texture };
  const material = new THREE.ShaderMaterial({
    uniforms, fog: true,
    vertexShader: `
      attribute vec3 aAt, aTint; attribute vec4 aWho; uniform float uTime, uExcite;
      varying vec2 vUv; varying float vBody; varying vec3 vTint;
      #include <fog_pars_vertex>
      void main(){
        float cheer = uExcite * step(-0.35, sin(uTime * 2.3 + aWho.z * 3.0));
        float row = mix(aWho.y, 3.0, cheer);
        // resting spectators now and then break into applause
        row = mix(row, 2.0, (1.0 - uExcite) * step(0.93, sin(uTime * 0.45 + aWho.z * 5.0)));
        float size = abs(aWho.w);
        float hop = max(0.0, sin(uTime * 9.0 + aWho.z)) * 0.7 * uExcite;
        float sway = sin(uTime * 1.3 + aWho.z) * 0.09 * position.y;
        vec3 toCam = cameraPosition - aAt;
        vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x));
        float height = ${(FRAME_H * 0.46).toFixed(2)} * size;
        vec3 world = aAt + right * (position.x * height * 0.5 + sway) + vec3(0.0, position.y * height + hop, 0.0);
        float u = aWho.w < 0.0 ? 1.0 - uv.x : uv.x;
        vUv = vec2((aWho.x + u) / ${COLS}.0, (row + uv.y) / ${POSES.length}.0);
        vBody = uv.y; vTint = aTint;
        vec4 mvPosition = viewMatrix * vec4(world, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D uAtlas; uniform vec3 uLight; varying vec2 vUv; varying float vBody; varying vec3 vTint;
      #include <fog_pars_fragment>
      void main(){
        vec4 t = texture2D(uAtlas, vUv);
        if (t.a < 0.45) discard;
        vec3 c = t.rgb / max(t.a, 0.001);
        // below the neck, vary the clothing from seat to seat
        c *= mix(vTint * 1.35, vec3(1.0), smoothstep(0.66, 0.70, vBody));
        gl_FragColor = vec4(c * uLight, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.userData.noAO = true;
  return { mesh, total: n };
}
