// The places to play. Each one sets its sky and light, dresses the table and builds its scenery around it.
// Venues change only the look: the physics is the same everywhere.
import * as THREE from 'three';
import { foliage, facade } from './scenery.js';

const V = THREE.Vector3;
const flat = (mesh) => { mesh.rotation.x = -Math.PI / 2; return mesh; };

function stadium(kit) {
  const { group, rnd, pbr, add, speckle, canvasTex, noiseNormal, spot, GROUND_Y } = kit;
  const steel = pbr({ color: 0xd9dee6, metalness: 1, roughness: 0.22 });
  // ---- ground and court ----
  const grass = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#5c9443'; g.fillRect(0, 0, w, h); speckle(g, w, h, 5000, ['#4f8538', '#6aa64c', '#77b257', '#47782f']); }, { repeat: [60, 60] });
  add(group, new THREE.CircleGeometry(420, 64), pbr({ map: grass, roughness: 1 }), 0, GROUND_Y - 0.06, 0).rotation.x = -Math.PI / 2;
  const tiles = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#8f8b84'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const l = 172 + rnd() * 24;
      g.fillStyle = `rgb(${l},${l - 5},${l - 14})`; g.fillRect(x * 128 + 2, y * 128 + 2, 124, 124);
    }
    speckle(g, w, h, 7000, ['rgba(60,50,40,.18)', 'rgba(255,255,255,.2)']);
  }, { repeat: [9, 9] });
  const stone = pbr({ map: tiles, roughness: 0.8, normalMap: noiseNormal(256, 2.2, 4, [18, 18]) });
  add(group, new THREE.CircleGeometry(52, 72), stone, 0, GROUND_Y, 0).rotation.x = -Math.PI / 2;
  [[23, 24.2, 0x2f6fd6], [30, 30.6, 0xffffff], [44, 46, 0xe8604c]].forEach(([a, b, col]) => {
    add(group, new THREE.RingGeometry(a, b, 96), pbr({ color: col, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 }), 0, GROUND_Y + 0.02, 0).rotation.x = -Math.PI / 2;
  });

  // ---- barrier with banners ----
  const banner = canvasTex(1024, 128, (g, w, h) => {
    const cols = ['#1fa855', '#dd3b3b', '#2f6fd6', '#f2a81d'];
    for (let i = 0; i < 4; i++) {
      g.fillStyle = cols[i]; g.fillRect(i * 256, 0, 256, h);
      g.fillStyle = '#fff'; g.font = '900 34px system-ui, sans-serif'; g.textAlign = 'center';
      g.fillText(['MONDO FLIP', 'STICK IT!', 'BOTTLE BATTLE', 'FIVE TO SURVIVE'][i], i * 256 + 128, 76, 236);
    }
  }, { repeat: [-7, 1] });          // mirrored back, because the barrier is seen from inside
  add(group, new THREE.CylinderGeometry(52, 52, 3.4, 128, 1, true), pbr({ map: banner, roughness: 0.6, side: THREE.DoubleSide }), 0, GROUND_Y + 1.7, 0);
  const rail = add(group, new THREE.TorusGeometry(52, 0.22, 8, 160), steel, 0, GROUND_Y + 3.5, 0);
  rail.rotation.x = Math.PI / 2;

  // ---- stands and spectators ----
  const concrete = pbr({ color: 0xc9c7c0, roughness: 0.9, side: THREE.DoubleSide });
  const seatCols = [0x2f6fd6, 0x1fa855, 0xdd3b3b, 0xf2a81d];
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const r = 55 + i * 3.6, y = GROUND_Y + 2.2 + i * 2.1;
    add(group, new THREE.CylinderGeometry(r, r, 2.1, 128, 1, true), concrete, 0, y - 1.05, 0);
    add(group, new THREE.RingGeometry(r, r + 3.6, 128), concrete, 0, y, 0).rotation.x = -Math.PI / 2;
  }
  for (let k = 0; k < 900; k++) {
    const tier = k % tiers, a = rnd() * Math.PI * 2, r = 56.6 + tier * 3.6 + rnd();
    spot(Math.cos(a) * r, GROUND_Y + 2.2 + tier * 2.1, Math.sin(a) * r);
  }

  // ---- floodlights and string lights ----
  const poleMat = pbr({ color: 0x8b93a3, metalness: 0.8, roughness: 0.4 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2c4, emissiveIntensity: 2.2 });
  const tops = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2, x = Math.cos(a) * 75, z = Math.sin(a) * 75;
    add(group, new THREE.CylinderGeometry(0.45, 0.8, 34, 10), poleMat, x, GROUND_Y + 17, z);
    const head = add(group, new THREE.BoxGeometry(7, 3.6, 0.8), poleMat, x, GROUND_Y + 35, z);
    head.lookAt(0, 0, 0);
    for (let j = 0; j < 8; j++) add(head, new THREE.CircleGeometry(0.65, 12), lampMat, -2.4 + (j % 4) * 1.6, 0.8 - ((j / 4) | 0) * 1.6, 0.43, { receive: false });
    tops.push(new V(x, GROUND_Y + 30, z));
  }
  {
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshStandardMaterial({ emissive: 0xffd27a, emissiveIntensity: 1.8 }), tops.length * 16);
    const wire = [], m = new THREE.Matrix4();
    let k = 0;
    tops.forEach((a, i) => {
      const b = tops[(i + 1) % tops.length];
      let prev = a;
      for (let j = 1; j <= 16; j++) {
        const t = j / 16, p = a.clone().lerp(b, t);
        p.y -= Math.sin(t * Math.PI) * 6;
        bulbs.setMatrixAt(k++, m.makeTranslation(p.x, p.y - 0.3, p.z));
        wire.push(prev, p); prev = p;
      }
    });
    group.add(bulbs, new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wire), new THREE.LineBasicMaterial({ color: 0x333844 })));
  }

  // ---- landscaping ----
  {
    const count = 150;
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.8, 9, 8), pbr({ color: 0x5f432e, roughness: 1 }), count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), crowns = [];
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2, r = 84 + rnd() * 48, x = Math.cos(a) * r, z = Math.sin(a) * r, s = 0.8 + rnd() * 0.7;
      trunks.setMatrixAt(i, m.compose(new V(x, GROUND_Y + 4.5 * s, z), q, new V(s, s, s)));
      const colour = new THREE.Color().setHSL(0.23 + rnd() * 0.1, 0.55, 0.3 + rnd() * 0.1);
      crowns.push({ x, y: GROUND_Y + 11.5 * s, z, rx: 5 * s, ry: 4.6 * s, colour, leaves: 46 });
    }
    group.add(trunks);
    foliage(kit, crowns, { cardSize: 0.34 });
  }
  {
    const pot = pbr({ color: 0xb4623f, roughness: 0.75 }), soil = pbr({ color: 0x3a2a1c, roughness: 1 });
    const flower = ['#ff6f91', '#ffd23f', '#ffffff', '#b388ff'], beds = flower.map(() => []);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + 0.17, x = Math.cos(a) * 48.5, z = Math.sin(a) * 48.5;
      add(group, new THREE.CylinderGeometry(1.5, 1.1, 2.2, 28), pot, x, GROUND_Y + 1.1, z, { cast: true });
      add(group, new THREE.TorusGeometry(1.5, 0.16, 8, 28), pot, x, GROUND_Y + 2.2, z).rotation.x = Math.PI / 2;
      add(group, new THREE.CircleGeometry(1.45, 28), soil, x, GROUND_Y + 2.22, z).rotation.x = -Math.PI / 2;
      beds[i % 4].push({ x, y: GROUND_Y + 3.2, z, rx: 1.7, ry: 1.3, colour: 0x55a048, leaves: 40 });
    }
    beds.forEach((bed, i) => foliage(kit, bed, { flowers: flower[i], cardSize: 0.5 }));
  }

  // ---- hills and city skyline ----
  const hill = pbr({ color: 0x6f9d68, roughness: 1 });
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2, r = 270 + rnd() * 90;
    const h = add(group, new THREE.SphereGeometry(40 + rnd() * 35, 24, 12), hill, Math.cos(a) * r, GROUND_Y - 14, Math.sin(a) * r, { receive: false });
    h.scale.y = 0.55;
  }
  const fronts = [['#d8dde6', [70, 110, 150]], ['#e7d3bd', [80, 100, 120]], ['#9fb3c8', [50, 105, 140]], ['#c9b4a8', [75, 90, 110]]].map(([w, g]) => facade(kit, w, g));
  const roof = pbr({ color: 0x8b909c, roughness: 0.9 }), plant = pbr({ color: 0x6f7686, metalness: 0.6, roughness: 0.5 });
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + rnd() * 0.08, r = 168 + rnd() * 70;
    const w = 12 + rnd() * 12, h = 28 + rnd() * 55, side = fronts[i % 4];
    const tower = new THREE.Group();
    tower.position.set(Math.cos(a) * r, GROUND_Y, Math.sin(a) * r);
    tower.rotation.y = -a;
    group.add(tower);
    const block = (bw, bh, y) => add(tower, new THREE.BoxGeometry(bw, bh, bw), [side, side, roof, roof, side, side], 0, y + bh / 2, 0, { receive: false });
    block(w, h, 0);
    add(tower, new THREE.BoxGeometry(w + 0.8, 1, w + 0.8), roof, 0, h + 0.5, 0, { receive: false });
    if (i % 3 === 0) block(w * 0.62, h * 0.28, h + 1);
    else add(tower, new THREE.BoxGeometry(w * 0.3, 3, w * 0.25), plant, w * 0.15, h + 2.5, -w * 0.1, { receive: false });
    if (i % 5 === 0) add(tower, new THREE.CylinderGeometry(0.15, 0.3, 16, 6), plant, -w * 0.2, h * (i % 3 === 0 ? 1.28 : 1) + 9, 0, { receive: false });
  }
}

function beach({ group, rnd, pbr, add, speckle, canvasTex, noiseNormal, spot, animate, GROUND_Y }) {
  const sand = canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#e8cf9a'; c.fillRect(0, 0, w, h); speckle(c, w, h, 6000, ['#dcc08a', '#f1dcae', '#cfae78', '#fff0c8']); }, { repeat: [40, 40] });
  flat(add(group, new THREE.CircleGeometry(420, 64), pbr({ map: sand, roughness: 1 }), 0, GROUND_Y - 0.06, 0));
  const planks = canvasTex(512, 512, (c, w, h) => {
    for (let x = 0; x < w; x += 64) {
      const l = rnd() * 22;
      c.fillStyle = `rgb(${150 + l},${110 + l},${72 + l * 0.7})`; c.fillRect(x, 0, 62, h);
      c.fillStyle = 'rgba(50,30,10,.5)'; c.fillRect(x + 62, 0, 2, h); c.fillRect(x, rnd() * h, 62, 3);
    }
  }, { repeat: [5, 5] });
  flat(add(group, new THREE.CircleGeometry(31, 64), pbr({ map: planks, roughness: 0.75 }), 0, GROUND_Y, 0));
  // the sea, with rolling surf
  const ripples = noiseNormal(256, 3, 8, [30, 10]);
  flat(add(group, new THREE.PlaneGeometry(900, 320), pbr({ color: 0x1f8fa8, roughness: 0.12, metalness: 0.35, normalMap: ripples }), 0, GROUND_Y + 0.05, -232));
  const foam = [0, 1, 2].map((i) => flat(add(group, new THREE.PlaneGeometry(900, 2.4 - i * 0.6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 - i * 0.18 }), 0, GROUND_Y + 0.12, -72 - i * 9)));
  animate((dt, t) => {
    ripples.offset.set(t * 0.012, t * 0.03);
    foam.forEach((f, i) => { f.position.z = -73 - i * 9 + Math.sin(t * 0.8 + i * 2) * 2.5; });
  });
  // palms
  const bark = pbr({ color: 0x8a6238, roughness: 1 });
  const leaflets = canvasTex(512, 128, (c, w, h) => {
    c.lineCap = 'round';
    for (let x = 6; x < w - 20; x += 11) for (const side of [-1, 1]) {
      const reach = 60 * Math.sin(Math.min(0.97, x / w + 0.08) * Math.PI);
      c.strokeStyle = `hsl(${95 + rnd() * 30},55%,${30 + rnd() * 18}%)`; c.lineWidth = 7 + rnd() * 3;
      c.beginPath(); c.moveTo(x, h / 2); c.quadraticCurveTo(x + 16, h / 2 + side * reach * 0.6, x + 30 + rnd() * 10, h / 2 + side * reach); c.stroke();
    }
    c.strokeStyle = '#8a8a3a'; c.lineWidth = 6; c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w, h / 2); c.stroke();
  });
  const frond = pbr({ map: leaflets, alphaTest: 0.45, roughness: 0.7, side: THREE.DoubleSide, emissive: 0x0d2a10 });
  const leaf = new THREE.PlaneGeometry(11, 4, 10, 1);
  {
    const p = leaf.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = (p.getX(i) + 5.5) / 11;
      p.setY(i, p.getY(i) * Math.sin(Math.min(0.97, u + 0.08) * Math.PI));
      p.setZ(i, -u * u * 4.5);
    }
    leaf.rotateX(-Math.PI / 2).translate(5.5, 0, 0);
    leaf.computeVertexNormals();
  }
  const palm = (x, z, h) => {
    const lean = (rnd() - 0.5) * 6;
    for (let i = 0; i < 7; i++) {
      const t = (i + 0.5) / 7;
      add(group, new THREE.CylinderGeometry(0.75 - t * 0.3, 0.9 - t * 0.3, h / 7 + 0.2, 9), bark, x + lean * t * t, GROUND_Y + h * t, z, { cast: true });
    }
    for (let i = 0; i < 8; i++) { const f = add(group, leaf.clone(), frond, x + lean, GROUND_Y + h, z); f.rotation.y = (i / 8) * Math.PI * 2 + rnd() * 0.5; f.userData.noAO = true; }
    add(group, new THREE.SphereGeometry(1, 10, 8), bark, x + lean, GROUND_Y + h - 0.8, z);
  };
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + rnd() * 0.2, r = 46 + rnd() * 34;
    if (Math.sin(a) * r > -55) palm(Math.cos(a) * r, Math.sin(a) * r, 15 + rnd() * 9);
  }
  // umbrellas and towels
  [[-38, -28, 0xe8483c], [36, -34, 0x2f86e0], [-46, 12, 0xffb320], [44, 16, 0x8e5cf0], [-20, -48, 0x1fb27a], [18, -50, 0xff6f91]].forEach(([x, z, col]) => {
    add(group, new THREE.CylinderGeometry(0.2, 0.2, 9, 8), pbr({ color: 0xf4f4f4 }), x, GROUND_Y + 4.5, z, { cast: true });
    add(group, new THREE.ConeGeometry(6, 2.4, 10, 1, true), pbr({ color: col, roughness: 0.6, side: THREE.DoubleSide }), x, GROUND_Y + 9, z, { cast: true });
    flat(add(group, new THREE.PlaneGeometry(4, 7), pbr({ color: col, roughness: 1 }), x + 4, GROUND_Y + 0.08, z + 2));
  });
  // tiki torches round the deck
  const flame = pbr({ color: 0xffb347, emissive: 0xff7a18, emissiveIntensity: 2.4 });
  const flames = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.25, x = Math.cos(a) * 31.5, z = Math.sin(a) * 31.5;
    add(group, new THREE.CylinderGeometry(0.18, 0.26, 7, 7), bark, x, GROUND_Y + 3.5, z, { cast: true });
    flames.push(add(group, new THREE.ConeGeometry(0.45, 1.5, 8), flame, x, GROUND_Y + 7.6, z, { receive: false }));
  }
  animate((dt, t) => flames.forEach((f, i) => f.scale.set(1, 0.8 + 0.3 * Math.abs(Math.sin(t * 9 + i * 2.3)), 1)));
  // lifeguard tower
  const white = pbr({ color: 0xf6f1e6, roughness: 0.7 }), red = pbr({ color: 0xd8453a, roughness: 0.6 });
  [[-3, -3], [3, -3], [-3, 3], [3, 3]].forEach(([x, z]) => add(group, new THREE.CylinderGeometry(0.3, 0.3, 10, 8), white, -56 + x, GROUND_Y + 5, -30 + z, { cast: true }));
  add(group, new THREE.BoxGeometry(8, 0.6, 8), white, -56, GROUND_Y + 10, -30, { cast: true });
  add(group, new THREE.BoxGeometry(6, 5, 6), red, -56, GROUND_Y + 12.8, -30, { cast: true });
  add(group, new THREE.ConeGeometry(6, 2.6, 4), white, -56, GROUND_Y + 16.6, -30).rotation.y = Math.PI / 4;
  // islands on the horizon
  const green = pbr({ color: 0x4d7a55, roughness: 1 });
  [[-190, -260, 50], [80, -300, 34], [230, -200, 44]].forEach(([x, z, r]) => { add(group, new THREE.SphereGeometry(r, 24, 12), green, x, GROUND_Y - r * 0.2, z, { receive: false }).scale.y = 0.5; });
  // people on the sand, sitting and standing round the deck
  for (let i = 0; i < 260; i++) {
    const a = rnd() * Math.PI * 2, r = 36 + rnd() * 16;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    spot(x, GROUND_Y - (rnd() < 0.4 ? 1.1 : 0), z);
  }
}

function rooftop({ group, rnd, pbr, add, speckle, canvasTex, noiseNormal, spot, animate, GROUND_Y }) {
  const floor = canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#343846'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, 9000, ['#2b2f3c', '#3d4252', '#484d5e']);
    c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 4;
    for (let i = 0; i <= w; i += 128) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.moveTo(0, i); c.lineTo(w, i); c.stroke(); }
  }, { repeat: [7, 7] });
  flat(add(group, new THREE.CircleGeometry(54, 72), pbr({ map: floor, roughness: 0.7, normalMap: noiseNormal(256, 1.5, 4, [14, 14]) }), 0, GROUND_Y, 0));
  const neon = (colour, power = 1.8) => pbr({ color: colour, emissive: colour, emissiveIntensity: power });
  const pink = neon(0xff2fa0), cyan = neon(0x22e4ff), gold = neon(0xffc22e);
  flat(add(group, new THREE.RingGeometry(23, 23.5, 96), cyan, 0, GROUND_Y + 0.05, 0));
  flat(add(group, new THREE.RingGeometry(31, 31.4, 96), pink, 0, GROUND_Y + 0.05, 0));
  add(group, new THREE.CylinderGeometry(54, 54, 3, 96, 1, true), pbr({ color: 0x565c70, roughness: 0.9, side: THREE.DoubleSide }), 0, GROUND_Y + 1.5, 0);
  flat(add(group, new THREE.TorusGeometry(54, 0.3, 8, 160), pink, 0, GROUND_Y + 3.2, 0));
  add(group, new THREE.CylinderGeometry(54, 54, 90, 72, 1, true), pbr({ color: 0x1b1e2b, roughness: 1 }), 0, GROUND_Y - 45.2, 0);
  flat(add(group, new THREE.CircleGeometry(500, 48), pbr({ color: 0x0b0d16, roughness: 1 }), 0, GROUND_Y - 90, 0));
  // lit towers all round
  const faces = [0, 1, 2, 3].map(() => canvasTex(128, 512, (c, w, h) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
    for (let y = 8; y < h - 8; y += 18) for (let x = 8; x < w - 10; x += 20) {
      if (rnd() < 0.55) continue;
      c.fillStyle = ['#ffd98a', '#fff1c4', '#8fd8ff', '#ff9ac8'][(rnd() * 4) | 0];
      c.fillRect(x, y, 12, 10);
    }
  }));
  const walls = faces.map((t) => pbr({ color: 0x252a3c, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.9, roughness: 0.5 }));
  const lid = pbr({ color: 0x1a1d29, roughness: 1 });
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2 + rnd() * 0.1, r = 100 + rnd() * 150;
    const w = 14 + rnd() * 16, top = -30 + rnd() * (r > 160 ? 95 : 40), h = top + 90;
    const m = walls[i % 4];
    add(group, new THREE.BoxGeometry(w, h, w), [m, m, lid, lid, m, m], Math.cos(a) * r, GROUND_Y - 90 + h / 2, Math.sin(a) * r, { receive: false }).rotation.y = -a;
  }
  // neon signs on the far side
  const sign = (text, colour, x, y, z, width) => {
    const t = canvasTex(512, 128, (c) => {
      c.font = '900 88px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.shadowColor = colour; c.shadowBlur = 26; c.strokeStyle = colour; c.lineWidth = 8;
      c.strokeText(text, 256, 66, 470); c.fillStyle = '#fff'; c.fillText(text, 256, 66, 470);
    });
    const m = add(group, new THREE.PlaneGeometry(width, width / 4), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide }), x, y, z, { receive: false });
    m.lookAt(0, y, 0);
    m.userData.noAO = true;
    [-1, 1].forEach((s) => add(group, new THREE.CylinderGeometry(0.3, 0.3, y - GROUND_Y, 8), lid, x + (s * width) / 2.6 * (-z / Math.hypot(x, z)), (y + GROUND_Y) / 2, z + (s * width) / 2.6 * (x / Math.hypot(x, z))));
  };
  sign('MONDO FLIP', '#ff2fa0', -22, 9, -48, 30);
  sign('STICK IT!', '#22e4ff', 30, 6, -42, 20);
  sign('FIVE LIVES', '#ffc22e', -50, 4, 6, 18);
  // rooftop clutter
  const metal = pbr({ color: 0x8a93a8, metalness: 0.8, roughness: 0.45 });
  [[40, -22], [46, -10], [-42, -26], [38, 30]].forEach(([x, z]) => {
    add(group, new THREE.BoxGeometry(6, 3.6, 4.5), metal, x, GROUND_Y + 1.8, z, { cast: true });
    flat(add(group, new THREE.TorusGeometry(1.4, 0.18, 8, 24), lid, x, GROUND_Y + 3.65, z));
  });
  add(group, new THREE.CylinderGeometry(6, 6, 9, 24), pbr({ color: 0x6b4a34, roughness: 0.9 }), -34, GROUND_Y + 14, -38, { cast: true });
  add(group, new THREE.ConeGeometry(6.6, 3.4, 24), metal, -34, GROUND_Y + 20.2, -38);
  [[-3, -3], [3, -3], [-3, 3], [3, 3]].forEach(([x, z]) => add(group, new THREE.CylinderGeometry(0.35, 0.35, 10, 8), metal, -34 + x, GROUND_Y + 5, -38 + z));
  // moon
  const moon = add(group, new THREE.SphereGeometry(11, 24, 16), new THREE.MeshBasicMaterial({ color: 0xf4f1dc, fog: false }), 150, 130, -330, { receive: false });
  moon.userData.noAO = true;
  // strings of bulbs
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 8, 6), neon(0xffd27a, 2), 12 * 14);
  const m = new THREE.Matrix4();
  for (let i = 0, k = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, b = ((i + 1) / 12) * Math.PI * 2;
    add(group, new THREE.CylinderGeometry(0.2, 0.2, 14, 6), metal, Math.cos(a) * 50, GROUND_Y + 7, Math.sin(a) * 50);
    for (let j = 0; j < 14; j++) {
      const t = (j + 0.5) / 14;
      bulbs.setMatrixAt(k++, m.makeTranslation(Math.cos(a) * 50 * (1 - t) + Math.cos(b) * 50 * t, GROUND_Y + 14 - Math.sin(t * Math.PI) * 3, Math.sin(a) * 50 * (1 - t) + Math.sin(b) * 50 * t));
    }
  }
  group.add(bulbs);
  animate((dt, t) => { pink.emissiveIntensity = 1.7 + Math.sin(t * 3) * 0.4; cyan.emissiveIntensity = 1.7 + Math.sin(t * 3 + 2) * 0.4; });
  for (let i = 0; i < 230; i++) {
    const a = rnd() * Math.PI * 2, r = 36 + rnd() * 13;
    spot(Math.cos(a) * r, GROUND_Y, Math.sin(a) * r);
  }
}

function snow(kit) {
  const { group, rnd, pbr, add, speckle, canvasTex, noiseNormal, spot, animate, GROUND_Y } = kit;
  const drift = canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#d9e3ef'; c.fillRect(0, 0, w, h); speckle(c, w, h, 4000, ['#cfdbea', '#e6eef8', '#c3d1e4']); }, { repeat: [30, 30] });
  flat(add(group, new THREE.CircleGeometry(440, 64), pbr({ map: drift, roughness: 0.85, normalMap: noiseNormal(256, 1.6, 8, [40, 40]) }), 0, GROUND_Y - 0.02, 0));
  const tiles = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#8e9bad'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const l = 130 + rnd() * 40; c.fillStyle = `rgb(${l},${l + 8},${l + 20})`; c.fillRect(x * 64 + 2, y * 64 + 2, 60, 60); }
  }, { repeat: [6, 6] });
  flat(add(group, new THREE.CircleGeometry(30, 64), pbr({ map: tiles, roughness: 0.7 }), 0, GROUND_Y + 0.02, 0));
  // mountains: ridged, snow settling on the high ground
  const rock = pbr({ vertexColors: true, roughness: 0.95 }), cap = pbr({ color: 0xf2f6fc, roughness: 0.8 });
  const stone = new THREE.Color(0x66738a), white = new THREE.Color(0xf4f8ff), shade = new THREE.Color();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + rnd() * 0.2, r = 270 + rnd() * 90, h = 75 + rnd() * 85, w = h * (0.8 + rnd() * 0.3);
    const geo = new THREE.ConeGeometry(w, h, 48, 24, true), pos = geo.attributes.position, colours = [];
    const phase = rnd() * 6;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v), t = y / h + 0.5, turn = Math.atan2(z, x);
      const ridge = Math.sin(turn * 5 + phase + t * 4) * 0.6 + Math.sin(turn * 11 - phase + t * 13) * 0.3 + Math.sin(turn * 23 + t * 31) * 0.15;
      const k = 1 + ridge * 0.22 * (1 - t * 0.6);
      pos.setXYZ(v, x * k, y + Math.sin(turn * 7 + t * 17 + phase) * h * 0.025 * (1 - t), z * k);
      shade.copy(stone).lerp(white, THREE.MathUtils.smoothstep(t + ridge * 0.16, 0.5, 0.66));
      colours.push(shade.r, shade.g, shade.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    geo.computeVertexNormals();
    add(group, geo, rock, Math.cos(a) * r, GROUND_Y + h / 2 - 4, Math.sin(a) * r, { receive: false });
  }
  // pines
  const trees = 170;
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.7, 12, 7), pbr({ color: 0x5a3f2c, roughness: 1 }), trees);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), tiers = [];
  for (let i = 0; i < trees; i++) {
    const a = rnd() * Math.PI * 2, r = 62 + rnd() * 95, x = Math.cos(a) * r, z = Math.sin(a) * r, s = 0.8 + rnd() * 0.8;
    trunks.setMatrixAt(i, m.compose(new V(x, GROUND_Y + 6 * s, z), q, new V(s, s, s)));
    for (let j = 0; j < 5; j++) tiers.push({ x, y: GROUND_Y + (4 + j * 2.5) * s, z, rx: (4.6 - j * 0.85) * s, ry: 1.5 * s, colour: j === 4 ? 0xcfe4e0 : 0x2b6b50, leaves: 16 - j * 2 });
  }
  group.add(trunks);
  foliage(kit, tiers, { cardSize: 0.5 });
  // log cabins with warm windows
  const logs = pbr({ color: 0x7b5233, roughness: 0.9 }), warm = pbr({ color: 0xffd28a, emissive: 0xffa63d, emissiveIntensity: 1.5 });
  [[-44, -38], [46, -34], [-52, 18]].forEach(([x, z]) => {
    const cabin = new THREE.Group();
    cabin.position.set(x, GROUND_Y, z);
    cabin.lookAt(0, GROUND_Y, 0);
    group.add(cabin);
    add(cabin, new THREE.BoxGeometry(13, 7, 9), logs, 0, 3.5, 0, { cast: true });
    const roof = add(cabin, new THREE.CylinderGeometry(6.6, 6.6, 14.4, 3), cap, 0, 9, 0, { cast: true });
    roof.rotation.z = Math.PI / 2; roof.scale.x = 0.62;
    [-3.6, 3.6].forEach((wx) => add(cabin, new THREE.PlaneGeometry(2.6, 2.4), warm, wx, 3.8, 4.52, { receive: false }));
    add(cabin, new THREE.BoxGeometry(2.4, 4.2, 0.2), pbr({ color: 0x3f2a1c }), 0, 2.1, 4.55);
  });
  // snowmen
  const carrot = pbr({ color: 0xff8a1f }), coal = pbr({ color: 0x1b1b22 });
  [[-30, -22], [33, -18], [27, 30]].forEach(([x, z]) => {
    const man = new THREE.Group();
    man.position.set(x, GROUND_Y, z);
    man.lookAt(0, GROUND_Y, 0);
    group.add(man);
    [[2.3, 2], [1.6, 5], [1.1, 7.2]].forEach(([r, y]) => add(man, new THREE.SphereGeometry(r, 18, 14), cap, 0, y, 0, { cast: true }));
    add(man, new THREE.ConeGeometry(0.25, 1.4, 8), carrot, 0, 7.2, 1.6).rotation.x = Math.PI / 2;
    [-0.4, 0.4].forEach((e) => add(man, new THREE.SphereGeometry(0.16, 8, 6), coal, e, 7.6, 1));
    add(man, new THREE.CylinderGeometry(0.8, 0.8, 1.2, 14), coal, 0, 8.7, 0);
  });
  // wooden fence between the crowd and the court
  for (let i = 0; i < 80; i++) {
    const a = (i / 80) * Math.PI * 2;
    add(group, new THREE.CylinderGeometry(0.28, 0.32, 3, 7), logs, Math.cos(a) * 33, GROUND_Y + 1.5, Math.sin(a) * 33, { cast: true });
  }
  flat(add(group, new THREE.TorusGeometry(33, 0.22, 6, 160), logs, 0, GROUND_Y + 2.6, 0));
  // falling snow
  const flakes = 900, pos = new Float32Array(flakes * 3);
  for (let i = 0; i < flakes; i++) pos.set([(rnd() - 0.5) * 150, rnd() * 60 + GROUND_Y, (rnd() - 0.5) * 150], i * 3);
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const snowfall = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.32, transparent: true, opacity: 0.85, depthWrite: false }));
  snowfall.userData.noAO = true;
  snowfall.frustumCulled = false;
  group.add(snowfall);
  animate((dt, t) => {
    for (let i = 0; i < flakes; i++) {
      pos[i * 3] += Math.sin(t + i) * dt * 0.8;
      pos[i * 3 + 1] -= dt * (2.5 + (i % 5) * 0.4);
      if (pos[i * 3 + 1] < GROUND_Y) pos[i * 3 + 1] += 60;
    }
    geo.attributes.position.needsUpdate = true;
  });
  for (let i = 0; i < 300; i++) {
    const a = rnd() * Math.PI * 2, r = 36 + rnd() * 14;
    spot(Math.cos(a) * r, GROUND_Y, Math.sin(a) * r);
  }
}

function gym({ group, rnd, pbr, add, canvasTex, spot, GROUND_Y }) {
  const boards = canvasTex(1024, 1024, (c, w, h) => {
    for (let x = 0; x < w; x += 32) for (let y = (x % 96) * 2 - 192; y < h; y += 192) {
      const l = rnd() * 26;
      c.fillStyle = `rgb(${196 + l},${146 + l},${90 + l * 0.6})`; c.fillRect(x, y, 31, 190);
    }
  }, { repeat: [8, 8] });
  flat(add(group, new THREE.PlaneGeometry(260, 260), pbr({ map: boards, roughness: 0.32 }), 0, GROUND_Y - 0.02, 0));
  const paint = (colour) => pbr({ color: colour, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2 });
  const line = paint(0xffffff), blue = paint(0x2456b8);
  [[21.5, 23, blue], [29, 29.6, line]].forEach(([a, b, mat]) => flat(add(group, new THREE.RingGeometry(a, b, 96), mat, 0, GROUND_Y + 0.02, 0)));
  [[0, -40, 76, 0.5], [0, 40, 76, 0.5], [-38, 0, 0.5, 80], [38, 0, 0.5, 80]].forEach(([x, z, w, d]) => flat(add(group, new THREE.PlaneGeometry(w, d), line, x, GROUND_Y + 0.03, z)));
  // walls face inwards only, so a camera outside the hall still sees in
  const bricks = canvasTex(512, 256, (c, w, h) => {
    c.fillStyle = '#cfc6b4'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) for (let x = (y % 64 ? -32 : 0); x < w; x += 64) { const l = rnd() * 14; c.fillStyle = `rgb(${224 + l},${214 + l},${192 + l})`; c.fillRect(x + 2, y + 2, 60, 28); }
  }, { repeat: [8, 3] });
  const wall = pbr({ map: bricks, roughness: 0.9 }), pad = pbr({ color: 0x1f4f9e, roughness: 0.6 });
  const glass = pbr({ color: 0xcfeaff, emissive: 0x9fd0ff, emissiveIntensity: 0.75 });
  const H = 62, R = 112;
  for (let i = 0; i < 4; i++) {
    const side = new THREE.Group();
    side.rotation.y = (i * Math.PI) / 2;
    group.add(side);
    add(side, new THREE.PlaneGeometry(R * 2, H), wall, 0, GROUND_Y + H / 2, -R);
    add(side, new THREE.PlaneGeometry(R * 2, 9), pad, 0, GROUND_Y + 4.5, -R + 0.3);
    for (let x = -84; x <= 84; x += 28) add(side, new THREE.PlaneGeometry(18, 12), glass, x, GROUND_Y + 42, -R + 0.4, { receive: false });
  }
  const roof = add(group, new THREE.PlaneGeometry(R * 2, R * 2), pbr({ color: 0x8b94a6, roughness: 1 }), 0, GROUND_Y + H, 0, { receive: false });
  roof.rotation.x = Math.PI / 2;
  const lamp = pbr({ color: 0xffffff, emissive: 0xfff6dd, emissiveIntensity: 2 }), beam = pbr({ color: 0x3c4a66, metalness: 0.6, roughness: 0.5 });
  for (let x = -80; x <= 80; x += 40) {
    add(group, new THREE.BoxGeometry(1.4, 1.8, R * 2), beam, x, GROUND_Y + H - 2, 0, { receive: false });
    for (let z = -60; z <= 60; z += 40) add(group, new THREE.CylinderGeometry(2.6, 3.4, 1.4, 16), lamp, x, GROUND_Y + H - 4, z, { receive: false });
  }
  // hoops
  const white = pbr({ color: 0xf5f7fa, roughness: 0.4 }), orange = pbr({ color: 0xff6a1a, roughness: 0.5 });
  [-1, 1].forEach((s) => {
    add(group, new THREE.BoxGeometry(1.4, 26, 1.4), beam, s * 50, GROUND_Y + 13, 0, { cast: true });
    add(group, new THREE.BoxGeometry(0.6, 9, 15), white, s * 48.6, GROUND_Y + 27, 0, { cast: true });
    add(group, new THREE.BoxGeometry(0.1, 3.4, 5), orange, s * 48.2, GROUND_Y + 25.5, 0);
    add(group, new THREE.BoxGeometry(0.1, 2.6, 4.2), white, s * 48.1, GROUND_Y + 25.5, 0);
    flat(add(group, new THREE.TorusGeometry(2.3, 0.2, 8, 32), orange, s * 45.6, GROUND_Y + 23.5, 0));
    add(group, new THREE.CylinderGeometry(2.2, 1.4, 3.4, 16, 3, true), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true }), s * 45.6, GROUND_Y + 21.8, 0);
  });
  // scoreboard and banner
  const board = canvasTex(1024, 320, (c, w, h) => {
    c.fillStyle = '#10142c'; c.fillRect(0, 0, w, h);
    c.textAlign = 'center'; c.fillStyle = '#ffd84d'; c.font = '900 92px system-ui, sans-serif'; c.fillText('MONDO FLIP', w / 2, 120);
    ['#22c55e', '#ef4444', '#3b82f6'].forEach((col, i) => { c.fillStyle = col; c.fillRect(150 + i * 260, 170, 200, 110); c.fillStyle = '#fff'; c.font = '900 80px system-ui, sans-serif'; c.fillText('5', 250 + i * 260, 253); });
  });
  add(group, new THREE.PlaneGeometry(44, 13.75), new THREE.MeshBasicMaterial({ map: board }), 0, GROUND_Y + 27, -R + 1, { receive: false });
  // bleachers along the far side and both ends
  const bench = [pbr({ color: 0x2f6fd6, roughness: 0.6 }), pbr({ color: 0xf2a81d, roughness: 0.6 })];
  [0, Math.PI / 2, -Math.PI / 2].forEach((turn) => {
    const side = new THREE.Group();
    side.rotation.y = turn;
    group.add(side);
    for (let i = 0; i < 5; i++) {
      const z = -(54 + i * 4), y = 1.5 + i * 2.2;
      add(side, new THREE.BoxGeometry(86, y, 4), bench[i % 2], 0, GROUND_Y + y / 2, z, { cast: true });
      for (let k = 0; k < 44; k++) {
        const x = -42 + rnd() * 84;
        const p = new V(x, 0, z).applyAxisAngle(new V(0, 1, 0), turn);
        spot(p.x, GROUND_Y + y, p.z);
      }
    }
  });
}

const CROWD = [0x2f6fd6, 0x1fa855, 0xdd3b3b, 0xf2a81d, 0xffffff, 0x35384a, 0xe86fae, 0x5ac8d8];

export const VENUES = {
  stadium: {
    label: 'City Stadium', crowdLight: 0xf2f2f2, build: stadium, shirts: CROWD, exposure: 0.95,
    sky: { zenith: '#1a57c7', horizon: '#a9d1f2', sunColour: '#ffdb99', clouds: 1, stars: 0 },
    sun: { colour: 0xfff1da, power: 2.4, from: [0.45, 0.72, 0.52] },
    ambient: { sky: 0xdcecff, ground: 0x8d7a64, power: 0.55, fill: 0.5 },
    fog: [0xbcd5ee, 150, 520], bounce: 0x9a8f7c,
    table: { top: 0xffffff, edge: 0x6e4728, rough: 0.38 },
  },
  beach: {
    label: 'Sunset Beach', crowdLight: 0xffd2b0, build: beach, shirts: [0xff6f61, 0x2ec4b6, 0xffd166, 0xffffff, 0xef476f, 0x118ab2], exposure: 0.95,
    sky: { zenith: '#3553a8', horizon: '#ffb377', sunColour: '#ffa552', clouds: 0.8, stars: 0 },
    sun: { colour: 0xffd2a0, power: 2.5, from: [-0.5, 0.42, -0.45] },
    ambient: { sky: 0xffd9c2, ground: 0xb89a70, power: 0.8, fill: 1.1 },
    fog: [0xf3b896, 170, 600], bounce: 0xc9a878,
    table: { top: 0xfff0c8, edge: 0x9a7440, rough: 0.45 },
  },
  rooftop: {
    label: 'Neon Rooftop', crowdLight: 0x8d86c8, build: rooftop, shirts: [0xff2fa0, 0x22e4ff, 0xffc22e, 0xf2f2f8, 0x7c5cff, 0x2a2f45], exposure: 1.05,
    sky: { zenith: '#050718', horizon: '#3a2560', sunColour: '#8fa4ff', clouds: 0.12, stars: 1 },
    sun: { colour: 0xdfe7ff, power: 2.3, from: [0.35, 0.75, 0.55] },
    ambient: { sky: 0xaab6ff, ground: 0x7a4a88, power: 1.35, fill: 1.2 },
    fog: [0x1b1438, 160, 520], bounce: 0x39304e,
    table: { top: 0x8a8fb0, edge: 0x23263a, rough: 0.25, glow: 0x22e4ff },
  },
  snow: {
    label: 'Snow Peak', crowdLight: 0xdfe8f5, build: snow, shirts: [0xc0392b, 0x1f6f8b, 0x2d4059, 0xf0a500, 0x3c8d5a, 0x7b4bb0], exposure: 0.82,
    sky: { zenith: '#2a66b8', horizon: '#cfe0f2', sunColour: '#fff0d0', clouds: 0.7, stars: 0 },
    sun: { colour: 0xfff4e4, power: 2.0, from: [0.55, 0.55, 0.4] },
    ambient: { sky: 0xd6e8ff, ground: 0xa9b8cc, power: 0.6, fill: 0.6 },
    fog: [0xc9dcf0, 130, 560], bounce: 0xc4d2e4,
    table: { top: 0xe9dcc6, edge: 0x54708c, rough: 0.3 },
  },
  gym: {
    label: 'School Gym', crowdLight: 0xf0e6d8, build: gym, shirts: CROWD, exposure: 0.95,
    sky: { zenith: '#59657d', horizon: '#98a2b5', sunColour: '#fff4dc', clouds: 0, stars: 0 },
    sun: { colour: 0xfff6e8, power: 1.7, from: [0.25, 0.9, 0.35] },
    ambient: { sky: 0xffffff, ground: 0xb58a5a, power: 0.9, fill: 0.8 },
    fog: [0x8b94a6, 260, 700], bounce: 0xb08a58,
    table: { top: 0xffffff, edge: 0x1f4f9e, rough: 0.3 },
  },
};
