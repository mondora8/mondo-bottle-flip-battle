// Scenery detail shared by the venues: leafy canopies and reflective tower fronts.
import * as THREE from 'three';

const V = THREE.Vector3;

/** Two crossed cards, visible from both sides, lit as if facing the sky. */
function card() {
  const pos = [], uv = [], nor = [], index = [];
  [0, Math.PI / 2].forEach((turn, k) => {
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y]) => {
      pos.push(Math.cos(turn) * x, y, Math.sin(turn) * x);
      uv.push((x + 1) / 2, (y + 1) / 2);
      nor.push(0, 1, 0);
    });
    const a = k * 4;
    index.push(a, a + 1, a + 2, a, a + 2, a + 3, a, a + 2, a + 1, a, a + 3, a + 2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/**
 * Leaf clusters filling each crown. crowns: [{ x, y, z, rx, ry, colour, leaves }].
 * Cards low in a crown are shaded darker, which gives it depth.
 */
export function foliage({ group, rnd, canvasTex }, crowns, { flowers = null, cardSize = 0.42 } = {}) {
  const leaves = canvasTex(256, 256, (g, w, h) => {
    for (let i = 0; i < 260; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 112;
      g.save();
      g.translate(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
      g.rotate(rnd() * 6.283);
      const l = 150 + rnd() * 105;
      g.fillStyle = `rgb(${l * 0.92},${l},${l * 0.82})`;
      g.beginPath(); g.ellipse(0, 0, 13 + rnd() * 6, 6 + rnd() * 3, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(30,60,10,.45)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(-14, 0); g.lineTo(14, 0); g.stroke();
      g.restore();
    }
    for (let i = 0; flowers && i < 16; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 100, x = w / 2 + Math.cos(a) * r, y = h / 2 + Math.sin(a) * r;
      g.fillStyle = flowers;
      for (let p = 0; p < 5; p++) { g.beginPath(); g.arc(x + Math.cos(p * 1.257) * 7, y + Math.sin(p * 1.257) * 7, 6, 0, 7); g.fill(); }
      g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill();
    }
  });
  const total = crowns.reduce((n, c) => n + c.leaves, 0);
  const mesh = new THREE.InstancedMesh(card(), new THREE.MeshStandardMaterial({ map: leaves, alphaTest: 0.5, roughness: 0.85 }), total);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color(), base = new THREE.Color();
  let k = 0;
  for (const c of crowns) {
    for (let i = 0; i < c.leaves; i++, k++) {
      const u = rnd() * 2 - 1, a = rnd() * 6.283, r = Math.cbrt(0.25 + rnd() * 0.75), flat = Math.sqrt(1 - u * u);
      const s = c.rx * cardSize * (0.75 + rnd() * 0.5);
      q.setFromEuler(e.set((rnd() - 0.5) * 1.1, rnd() * 3.14, (rnd() - 0.5) * 1.1));
      mesh.setMatrixAt(k, m.compose(new V(c.x + Math.cos(a) * flat * r * c.rx, c.y + u * r * c.ry, c.z + Math.sin(a) * flat * r * c.rx), q, new V(s, s, s)));
      mesh.setColorAt(k, col.copy(base.set(c.colour)).multiplyScalar(0.72 + (u * r + 1) * 0.3 + (rnd() - 0.5) * 0.15));
    }
  }
  mesh.userData.noAO = true;
  group.add(mesh);
  return mesh;
}

/** A glazed tower front: mullions, floor slabs and glass that picks up the sky. */
export function facade({ canvasTex, rnd }, wall, glass) {
  const W = 512, H = 1024, cols = 8, floors = 22, cw = W / cols, fh = H / floors;
  const lit = [];
  const map = canvasTex(W, H, (g) => {
    g.fillStyle = wall; g.fillRect(0, 0, W, H);
    for (let y = 0; y < floors; y++) {
      for (let x = 0; x < cols; x++) {
        const px = x * cw + 6, py = y * fh + 8, w = cw - 12, h = fh - 14;
        const sky = g.createLinearGradient(px, py, px + w * 0.6, py + h);
        const l = rnd() * 30 - 15;
        sky.addColorStop(0, `rgb(${glass[0] + 70 + l},${glass[1] + 70 + l},${glass[2] + 60 + l})`);
        sky.addColorStop(1, `rgb(${glass[0] + l},${glass[1] + l},${glass[2] + l})`);
        g.fillStyle = sky; g.fillRect(px, py, w, h);
        const blind = rnd();
        if (blind < 0.3) { g.fillStyle = 'rgba(240,232,214,.75)'; g.fillRect(px, py, w, h * blind * 2); }
        g.fillStyle = 'rgba(30,40,60,.5)'; g.fillRect(px + w / 2 - 1.5, py, 3, h);
        lit.push([px, py, w, h]);
      }
      g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(0, y * fh, W, 5);
      g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(0, y * fh + 5, W, 3);
    }
  });
  // green channel = roughness, blue = metalness: glass mirrors, the wall does not
  const finish = canvasTex(W, H, (g) => {
    g.fillStyle = 'rgb(0,230,0)'; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgb(0,22,200)';
    for (const [x, y, w, h] of lit) g.fillRect(x, y, w, h);
  }, { srgb: false });
  return new THREE.MeshStandardMaterial({ map, roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1, envMapIntensity: 1.3 });
}
