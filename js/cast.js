// The playable characters, and the team colour painted onto their wristbands and shoes.
const F = { idle: 'f_idle', walk: 'f_walk', sad: 'f_sad', cheer: 'f_cheer', win: 'f_win', clap: 'f_clap' };
const M = { idle: 'm_idle', walk: 'm_walk', sad: 'm_sad', cheer: 'm_cheer', win: 'm_win', clap: 'm_clap' };

export const CHARACTERS = [
  { id: 'jade', name: 'Jade', hair: true, clips: F },
  { id: 'rex', name: 'Rex', hair: true, clips: M },
  { id: 'kai', name: 'Kai', hair: false, clips: { ...M, idle: 'm_breathe', cheer: 'm_cheer2', win: 'm_wave' } },
  { id: 'rosa', name: 'Rosa', hair: true, clips: F },
  { id: 'sierra', name: 'Sierra', hair: true, clips: { ...F, idle: 'f_breathe' } },
  { id: 'skye', name: 'Skye', hair: true, clips: F },
  { id: 'milo', name: 'Milo', hair: true, clips: { ...M, cheer: 'm_cheer2' } },
  { id: 'denny', name: 'Denny', hair: false, clips: { ...M, idle: 'm_breathe' } },
];
export const DEFAULT_CAST = ['jade', 'rex', 'kai'];
export const character = (id) => CHARACTERS.find((c) => c.id === id);

const TEAM = [[30, 190, 90], [222, 45, 45], [40, 105, 230]];

/** A canvas of the outfit with the seat's colour on the wristbands and shoes. `mask`: red = band, green = shoe. */
export function paintOutfit(body, mask, seat) {
  const c = document.createElement('canvas');
  const w = c.width = body.width, h = c.height = body.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(mask, 0, 0, w, h);
  const m = g.getImageData(0, 0, w, h).data;
  g.drawImage(body, 0, 0);
  const img = g.getImageData(0, 0, w, h), d = img.data;
  const [r, gr, b] = TEAM[seat], step = 1.9 * (2048 / w);
  for (let i = 0; i < d.length; i += 4) {
    const band = m[i] / 255, shoe = m[i + 1] / 255;
    if (band < 0.02 && shoe < 0.02) continue;
    if (band > 0.02) {                     // towelling weave
      const p = i / 4, weave = 1 + 0.08 * Math.sin((p % w) * step) + 0.08 * Math.sin(((p / w) | 0) * step);
      d[i] += (Math.min(255, r * weave) - d[i]) * band;
      d[i + 1] += (Math.min(255, gr * weave) - d[i + 1]) * band;
      d[i + 2] += (Math.min(255, b * weave) - d[i + 2]) * band;
    }
    if (shoe > 0.02) {                     // keep the shading and stitching; light soles stay light
      const lum = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255;
      if (lum > 0.82) continue;
      const k = 0.88 * shoe, t = 0.45 + lum;
      d[i] += (Math.min(255, r * t) - d[i]) * k;
      d[i + 1] += (Math.min(255, gr * t) - d[i + 1]) * k;
      d[i + 2] += (Math.min(255, b * t) - d[i + 2]) * k;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}
