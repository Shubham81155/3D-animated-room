// Procedural voxel themes. Pure data: no Three.js imports so it runs under node.
// Voxel = { x, y, z, color (0xRRGGBB), glow (>= 0, emissive boost) }.

export const VOXEL_COUNT = 12000;
export const VOXEL_SIZE = 0.5;

const S = VOXEL_SIZE;
// Room grid (cell indices). 28 x 16 x 28 cells = 14 x 8 x 14 units.
const I0 = -14, I1 = 13, J0 = 0, J1 = 15, K0 = -14, K1 = 13;
const FLOOR_Y = -3; // camera sits at the origin, 3 units above the floor

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedOf(name) {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return h >>> 0;
}

function shade(c, f) {
  const r = Math.max(0, Math.min(255, Math.round(((c >> 16) & 255) * f)));
  const g = Math.max(0, Math.min(255, Math.round(((c >> 8) & 255) * f)));
  const b = Math.max(0, Math.min(255, Math.round((c & 255) * f)));
  return (r << 16) | (g << 8) | b;
}

function mix(a, b, t) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}

class Grid {
  constructor(rng) { this.m = new Map(); this.rng = rng; }
  static key(i, j, k) { return ((i + 128) * 256 + (j + 128)) * 256 + (k + 128); }
  has(i, j, k) { return this.m.has(Grid.key(i, j, k)); }
  del(i, j, k) { this.m.delete(Grid.key(i, j, k)); }
  set(i, j, k, color, glow = 0) { this.m.set(Grid.key(i, j, k), { i, j, k, color, glow }); }
  box(i0, j0, k0, i1, j1, k1, color, glow = 0, jit = 0) {
    for (let i = Math.min(i0, i1); i <= Math.max(i0, i1); i++)
      for (let j = Math.min(j0, j1); j <= Math.max(j0, j1); j++)
        for (let k = Math.min(k0, k1); k <= Math.max(k0, k1); k++)
          this.set(i, j, k, jit ? shade(color, 1 + (this.rng() - 0.5) * 2 * jit) : color, glow);
  }
  clear(i0, j0, k0, i1, j1, k1) {
    for (let i = Math.min(i0, i1); i <= Math.max(i0, i1); i++)
      for (let j = Math.min(j0, j1); j <= Math.max(j0, j1); j++)
        for (let k = Math.min(k0, k1); k <= Math.max(k0, k1); k++) this.del(i, j, k);
  }
  get size() { return this.m.size; }
}

// Room shell. fn(i, j, k, face, corner) -> color | [color, glow]
function shell(g, fn) {
  for (let i = I0; i <= I1; i++)
    for (let j = J0; j <= J1; j++)
      for (let k = K0; k <= K1; k++) {
        let face = null, walls = 0;
        if (j === J0) face = "floor";
        else if (j === J1) face = "ceil";
        if (i === I0 || i === I1) { walls++; if (!face) face = i === I0 ? "left" : "right"; }
        if (k === K0 || k === K1) { walls++; if (!face) face = k === K0 ? "back" : "front"; }
        if (!face) continue;
        const r = fn(i, j, k, face, walls === 2 && j !== J0 && j !== J1);
        if (Array.isArray(r)) g.set(i, j, k, r[0], r[1]); else g.set(i, j, k, r);
      }
}

// Pad the visible content up to `count` with hidden outer shell layers (never visible from inside).
function fillOuter(g, color, skip) {
  for (let L = 1; L <= 6 && g.size < VOXEL_COUNT; L++) {
    for (let i = I0 - L; i <= I1 + L; i++)
      for (let j = J0 - L; j <= J1 + L; j++)
        for (let k = K0 - L; k <= K1 + L; k++) {
          const edge = i === I0 - L || i === I1 + L || j === J0 - L || j === J1 + L || k === K0 - L || k === K1 + L;
          if (!edge || g.has(i, j, k) || (skip && skip(i, j, k))) continue;
          if (g.size >= VOXEL_COUNT) return;
          g.set(i, j, k, shade(color, 0.8 + g.rng() * 0.3));
        }
  }
}

function cellToVoxel(c) {
  return { x: (c.i + 0.5) * S, y: FLOOR_Y + (c.j + 0.5) * S, z: (c.k + 0.5) * S, color: c.color, glow: c.glow };
}

function finishRoom(g, filler, skip) {
  fillOuter(g, filler, skip);
  const out = [];
  for (const c of g.m.values()) { if (out.length >= VOXEL_COUNT) break; out.push(cellToVoxel(c)); }
  return out;
}

/* ------------------------------ MINECRAFT ------------------------------ */
function minecraft(rng) {
  const g = new Grid(rng);
  const OAK = 0xb8945f, OAK_D = 0x8a6a3c, LOG = 0x5b4326, COBBLE = 0x7d7d7d;
  shell(g, (i, j, k, face, corner) => {
    const jit = 1 + (rng() - 0.5) * 0.14;
    if (face === "floor") {
      let f = (k & 1) ? 0.94 : 1;
      if (((i + (k >> 1) * 3) & 3) === 0) f *= 0.78;
      return shade(OAK, f * jit);
    }
    if (face === "ceil") return shade(0x6e5230, ((i & 7) === 0 ? 0.65 : 1) * jit);
    if (corner) return shade(LOG, jit);
    if (j === 1) return shade(0x4a3820, jit);
    const seam = face === "back" || face === "front" ? i : k;
    return shade(OAK_D, (seam % 3 === 0 ? 0.8 : 1) * jit);
  });
  // fireplace (cobblestone) centred on the back wall
  g.box(-4, 1, -13, 3, 8, -11, COBBLE, 0, 0.14);
  g.box(-2, 9, -13, 1, 14, -12, COBBLE, 0, 0.14);
  g.clear(-2, 1, -13, 1, 3, -11);
  g.box(-2, 1, -13, 1, 3, -13, 0x1a1a1a);
  g.box(-1, 1, -12, 0, 2, -12, 0xff7a18, 2.2);
  g.set(-1, 3, -12, 0xffd23f, 3); g.set(0, 3, -12, 0xff9a2a, 3); g.set(0, 1, -12, 0xffd23f, 3); g.set(-1, 2, -12, 0xffd23f, 3);
  g.box(-2, 1, -11, 1, 1, -11, 0x4a3320, 0.1);
  g.box(-4, 9, -13, 3, 9, -11, 0x5a5a5a); // mantel
  // torches
  const torch = (i, j, k) => { g.box(i, j, k, i, j + 1, k, 0x6b4a26); g.set(i, j + 2, k, 0xffd23f, 3.5); };
  torch(-6, 5, -13); torch(5, 5, -13); torch(-13, 5, -4); torch(-13, 5, 5); torch(12, 5, 4); torch(12, 5, -9);
  // bed (left, headboard against the back wall)
  g.box(-11, 1, -13, -8, 2, -7, 0x6b4a26);
  g.box(-11, 3, -11, -8, 3, -7, 0xc8202a, 0.05, 0.05);
  g.box(-11, 3, -13, -8, 3, -12, 0xf0f0f0);
  g.box(-11, 4, -13, -8, 6, -13, 0x6b4a26);
  g.box(-11, 1, -6, -11, 3, -6, 0x6b4a26); g.box(-8, 1, -6, -8, 3, -6, 0x6b4a26);
  // chest
  g.box(4, 1, -13, 7, 2, -11, 0x8b5a2b, 0, 0.06);
  g.box(4, 3, -13, 7, 3, -11, 0x7a4c22);
  g.set(5, 2, -10, 0xe8c040, 0.4); g.set(6, 2, -10, 0xe8c040, 0.4);
  // crafting table
  g.box(8, 1, -13, 9, 2, -12, 0x9c6b30, 0, 0.06);
  g.box(8, 3, -13, 9, 3, -12, 0xb08040);
  g.set(8, 3, -12, 0x4a4a4a); g.set(9, 3, -13, 0x4a4a4a);
  // bookshelf on the right wall
  g.box(11, 1, -9, 12, 7, -3, OAK_D);
  for (let j = 2; j <= 6; j += 2) for (let k = -9; k <= -3; k++) {
    const pal = [0xa02020, 0x2a5aa0, 0x2a8a3a, 0xc0a020, 0x703080, 0xd0d0d0];
    g.set(11, j, k, pal[Math.floor(rng() * pal.length)]);
    g.set(11, j + 1 > 7 ? j : j - 0, k, pal[Math.floor(rng() * pal.length)]);
  }
  // window on the right wall
  g.box(13, 6, -2, 13, 10, 2, 0x87ceeb, 0.8);
  g.box(13, 5, -3, 13, 5, 3, 0x6b4a26); g.box(13, 11, -3, 13, 11, 3, 0x6b4a26);
  g.box(13, 6, -3, 13, 10, -3, 0x6b4a26); g.box(13, 6, 3, 13, 10, 3, 0x6b4a26);
  g.box(13, 8, -2, 13, 8, 2, 0x6b4a26); g.box(13, 6, 0, 13, 10, 0, 0x6b4a26);
  // painting on the left wall
  g.box(-13, 6, -2, -13, 10, 3, 0x3a2a14);
  g.box(-13, 7, -1, -13, 9, 2, 0x4a9a3a, 0.1);
  g.box(-13, 9, -1, -13, 9, 2, 0x87ceeb, 0.2);
  g.set(-13, 7, 0, 0xc83030); g.set(-13, 7, 1, 0xf0e050);
  // flower pots + carpet
  g.box(-5, 1, -8, 0, 1, -4, 0xa02a2a, 0, 0.05);
  g.box(2, 1, -4, 3, 2, -3, 0x8a4a2a); g.set(2, 3, -4, 0xff4a6a, 0.4); g.set(3, 3, -3, 0xffe040, 0.4);
  return finishRoom(g, 0x4a3820);
}

/* ------------------------------ MEDIEVAL ------------------------------ */
function medieval(rng) {
  const g = new Grid(rng);
  const STONE = 0x6e6a64, MORTAR = 0x4a4742, WOOD_D = 0x4a3020, GOLD = 0xd4a017;
  shell(g, (i, j, k, face, corner) => {
    const jit = 1 + (rng() - 0.5) * 0.18;
    if (face === "floor") return shade(WOOD_D, ((i & 3) === 0 ? 0.7 : 1) * jit);
    if (face === "ceil") return shade(0x3a2616, jit);
    if (corner) return shade(0x55524d, jit);
    const a = face === "back" || face === "front" ? i : k;
    const off = (j & 1) ? 2 : 0;
    const mortar = (j % 2 === 0) || (((a + off) & 3) === 0);
    return mortar ? shade(MORTAR, jit) : shade(STONE, jit);
  });
  // ceiling beams
  for (let k = -12; k <= 12; k += 6) g.box(I0, 14, k, I1, 14, k + 1, 0x2a1a0e, 0, 0.1);
  g.box(-1, 14, K0, 0, 14, K1, 0x2a1a0e, 0, 0.1);
  // tapestry on the back wall
  g.box(-5, 4, -13, 4, 13, -13, 0x8c1c1c, 0, 0.06);
  g.box(-5, 4, -13, 4, 4, -13, GOLD, 0.3); g.box(-5, 13, -13, 4, 13, -13, GOLD, 0.3);
  g.box(-5, 4, -13, -5, 13, -13, GOLD, 0.3); g.box(4, 4, -13, 4, 13, -13, GOLD, 0.3);
  for (let d = 0; d <= 3; d++) { // diamond emblem
    g.box(-1 - d, 8 - (3 - d) + 0, -13, 0 + d, 8 - (3 - d) + 0, -13, GOLD, 0.5);
    g.box(-1 - d, 9 + (3 - d), -13, 0 + d, 9 + (3 - d), -13, GOLD, 0.5);
  }
  g.box(-1, 8, -13, 0, 9, -13, 0x1a1a4a, 0.2);
  g.box(-6, 14, -13, 5, 14, -13, 0x1a0f08);
  // chest
  g.box(-2, 1, -12, 1, 2, -10, 0x5a3a1a, 0, 0.08);
  g.box(-2, 3, -12, 1, 3, -10, 0x4a2e14, 0, 0.08);
  g.box(-2, 1, -9, -2, 3, -9, GOLD, 0.3); // front bands
  g.box(1, 1, -9, 1, 3, -9, GOLD, 0.3);
  g.box(-2, 1, -10, -2, 3, -10, GOLD, 0.3); g.box(1, 1, -10, 1, 3, -10, GOLD, 0.3);
  g.set(-1, 2, -9, GOLD, 0.8); g.set(0, 2, -9, GOLD, 0.8);
  // table + candelabra (right back)
  g.box(5, 3, -13, 10, 3, -9, 0x3a2414, 0, 0.1);
  for (const [i, k] of [[5, -13], [10, -13], [5, -9], [10, -9]]) g.box(i, 1, k, i, 2, k, 0x2a1a0e);
  const candle = (i, j, k) => { g.set(i, j, k, 0xf5e6c0); g.set(i, j + 1, k, 0xffa21f, 3.5); };
  g.box(8, 4, -11, 8, 6, -11, GOLD, 0.3);
  g.box(6, 6, -11, 10, 6, -11, GOLD, 0.3);
  candle(6, 7, -11); candle(8, 7, -11); candle(10, 7, -11); candle(7, 7, -11); candle(9, 7, -11);
  // tall floor candelabra
  g.box(-9, 1, -12, -9, 8, -12, 0x2a2a2a);
  g.box(-11, 8, -12, -7, 8, -12, 0x2a2a2a);
  candle(-11, 9, -12); candle(-9, 9, -12); candle(-7, 9, -12);
  g.box(-10, 8, -12, -10, 8, -12, 0x2a2a2a);
  // wall sconces
  const sconce = (i, j, k) => { g.set(i, j, k, 0x2a2a2a); g.set(i, j + 1, k, 0xffa21f, 3.5); };
  sconce(-7, 6, -13); sconce(6, 6, -13); sconce(-13, 6, -4); sconce(-13, 6, 5); sconce(12, 6, -4); sconce(12, 6, 5);
  // banners on the side walls
  for (const [ii, k0] of [[-13, 0], [12, 0]]) {
    g.box(ii, 6, k0, ii, 12, k0 + 2, 0x1c3a8c, 0, 0.05);
    g.box(ii, 6, k0 + 1, ii, 12, k0 + 1, GOLD, 0.3);
    g.box(ii, 6, k0, ii, 6, k0 + 2, GOLD, 0.3);
  }
  // arrow slits
  g.box(13, 6, -6, 13, 10, -6, 0x9ab8ff, 1.0);
  g.box(-14, 6, -9, -14, 10, -9, 0x9ab8ff, 1.0);
  // barrels (front left)
  for (const [i, k] of [[-12, 6], [-12, 9], [-9, 10]]) {
    g.box(i, 1, k, i + 2, 4, k + 2, 0x6a4423, 0, 0.1);
    g.box(i, 2, k, i + 2, 2, k + 2, 0x2a2a2a); g.box(i, 4, k, i + 2, 4, k + 2, 0x2a2a2a);
  }
  // long table with benches (left)
  g.box(-8, 3, -3, -5, 3, 5, 0x3a2414, 0, 0.1);
  for (const [i, k] of [[-8, -3], [-5, -3], [-8, 5], [-5, 5]]) g.box(i, 1, k, i, 2, k, 0x2a1a0e);
  g.box(-10, 2, -3, -9, 2, 5, 0x4a3020); g.box(-4, 2, -3, -3, 2, 5, 0x4a3020);
  candle(-7, 4, 0); candle(-6, 4, 2);
  // rug
  g.box(-3, 1, -4, 3, 1, 3, 0x7a1820, 0, 0.06);
  g.box(-2, 1, -3, 2, 1, 2, 0x9a2830, 0, 0.06);
  return finishRoom(g, 0x4a4742);
}

/* ------------------------------ CYBERPUNK ------------------------------ */
function cyberpunk(rng) {
  const g = new Grid(rng);
  const CY = 0x00e5ff, MG = 0xff2bd6;
  const WIN = { i0: -11, i1: 10, j0: 4, j1: 13 };
  shell(g, (i, j, k, face, corner) => {
    const jit = 1 + (rng() - 0.5) * 0.12;
    if (face === "floor") {
      if ((i + 14) % 7 === 0 || (k + 14) % 7 === 0) return [CY, 1.3];
      return shade(0x0a1418, jit);
    }
    if (face === "ceil") {
      if (i === -6 || i === 6) return [MG, 2.5];
      return shade(0x071014, jit);
    }
    if (corner) return [0x103a40, 0];
    if (j === 1) return [0x061c20, 0];
    const a = face === "back" || face === "front" ? i : k;
    return shade(((a + 14) & 3) === 0 ? 0x08262b : 0x0b2e33, jit);
  });
  // window in the back wall
  g.clear(WIN.i0, WIN.j0, K0, WIN.i1, WIN.j1, K0);
  g.box(WIN.i0 - 1, WIN.j0 - 1, K0, WIN.i1 + 1, WIN.j0 - 1, K0, CY, 2.2);
  g.box(WIN.i0 - 1, WIN.j1 + 1, K0, WIN.i1 + 1, WIN.j1 + 1, K0, CY, 2.2);
  g.box(WIN.i0 - 1, WIN.j0 - 1, K0, WIN.i0 - 1, WIN.j1 + 1, K0, CY, 2.2);
  g.box(WIN.i1 + 1, WIN.j0 - 1, K0, WIN.i1 + 1, WIN.j1 + 1, K0, CY, 2.2);
  // skyline (three depth layers)
  const litPal = [[CY, 2.4], [MG, 2.4], [0xffe14d, 1.8], [0x35ffa8, 2.0]];
  const layers = [{ k: K0 - 2, dim: 1.0, dens: 0.22 }, { k: K0 - 5, dim: 0.7, dens: 0.18 }, { k: K0 - 9, dim: 0.5, dens: 0.14 }];
  // retro neon sun behind everything
  for (let i = -7; i <= 7; i++) for (let j = 2; j <= 16; j++) {
    const di = i - 3, dj = j - 9;
    if (di * di + dj * dj <= 36) {
      const t = (j - 3) / 12;
      if ((j % 3) === 0 && j < 8) continue; // retro stripes
      g.set(i + 0, j, K0 - 14, mix(0xff2a6d, 0xffb347, t), 1.6);
    }
  }
  for (const L of layers) {
    let i = WIN.i0 - 6;
    while (i <= WIN.i1 + 6) {
      const w = 2 + Math.floor(rng() * 3);
      const h = 4 + Math.floor(rng() * (L.k === K0 - 2 ? 10 : 14));
      const base = mix(0x0d1030, 0x1a1a4a, rng());
      for (let x = i; x < i + w; x++) for (let j = 1; j <= 1 + h; j++) {
        if (g.has(x, j, L.k)) continue;
        if (j > 1 && rng() < L.dens && j < 1 + h) {
          const p = litPal[Math.floor(rng() * litPal.length)];
          g.set(x, j, L.k, shade(p[0], L.dim), p[1] * L.dim);
        } else if (j === 1 + h) g.set(x, j, L.k, mix(CY, MG, rng()), 1.8 * L.dim);
        else g.set(x, j, L.k, shade(base, L.dim * (0.8 + rng() * 0.4)));
      }
      if (rng() < 0.4) g.box(i + (w >> 1), 2 + h, L.k, i + (w >> 1), 4 + h, L.k, 0x303060, 0); // antenna
      i += w + (rng() < 0.3 ? 1 : 0);
    }
  }
  // desk along the back wall (right) + monitors
  g.box(3, 3, -13, 11, 3, -11, 0x14262c, 0, 0.05);
  g.box(3, 3, -11, 11, 3, -11, CY, 1.6); // glowing edge
  for (const i of [3, 11]) g.box(i, 1, -13, i, 2, -11, 0x14262c);
  g.box(5, 4, -12, 7, 7, -12, 0x05080a);
  g.box(6, 5, -11, 7, 6, -11, CY, 2.2); g.box(5, 5, -11, 5, 6, -11, MG, 2.0);
  g.box(9, 4, -12, 10, 6, -12, 0x05080a);
  g.box(9, 5, -11, 10, 6, -11, MG, 2.2);
  g.box(6, 4, -10, 8, 4, -10, 0x35ffa8, 1.4); // keyboard glow
  // chair
  g.box(6, 1, -8, 7, 1, -8, 0x222222); g.box(6, 2, -9, 7, 2, -7, 0x2a2a3a);
  g.box(6, 3, -6, 7, 6, -6, 0x2a2a3a); g.box(6, 6, -6, 7, 6, -6, MG, 1.4);
  // sofa (left)
  g.box(-12, 1, -9, -9, 2, -3, 0x2a1030, 0, 0.06);
  g.box(-12, 3, -9, -12, 5, -3, 0x2a1030, 0, 0.06);
  g.box(-12, 5, -9, -12, 5, -3, MG, 1.3);
  g.box(-9, 1, -9, -9, 1, -3, CY, 1.6);
  // low table
  g.box(-7, 1, -6, -4, 2, -4, 0x14262c); g.box(-7, 3, -6, -4, 3, -4, 0x0a1418); g.box(-7, 3, -6, -4, 3, -6, CY, 1.8);
  // neon sign on the right wall
  g.box(12, 6, -3, 12, 6, 3, MG, 2.6); g.box(12, 11, -3, 12, 11, 3, MG, 2.6);
  g.box(12, 6, -3, 12, 11, -3, MG, 2.6); g.box(12, 6, 3, 12, 11, 3, MG, 2.6);
  g.box(12, 8, -2, 12, 9, 2, CY, 2.4); g.box(12, 7, 0, 12, 10, 0, CY, 2.4);
  // wall light bars
  g.box(-13, 8, -12, -13, 8, -6, CY, 2.0); g.box(-13, 8, 4, -13, 8, 10, MG, 2.0);
  // pipes on the ceiling
  g.box(I0, 14, -2, I1, 14, -2, 0x1b4048, 0, 0.1); g.box(I0, 14, 3, I1, 14, 3, 0x1b4048, 0, 0.1);
  // plant
  g.box(2, 1, -4, 3, 1, -3, 0x1a1a1a); g.box(2, 2, -4, 3, 4, -3, 0x1fa850, 0.4, 0.2);
  // keep the window clear of filler
  const skip = (i, j, k) => k < K0 && i >= WIN.i0 - 6 && i <= WIN.i1 + 6 && j >= 1;
  return finishRoom(g, 0x0b2e33, skip);
}

/* -------------------------------- OCEAN -------------------------------- */
function ocean(rng) {
  const out = [];
  const N = 100, step = S;
  const half = (N - 1) / 2;
  const phase = rng() * 6.28;
  const deep = 0x0a3d7a, mid = 0x1b6ca8, light = 0x4fc3ff, foam = 0xe8f6ff;
  for (let a = 0; a < N; a++)
    for (let b = 0; b < N; b++) {
      const x = (a - half) * step, z = (b - half) * step;
      const hRaw = Math.sin(x * 0.42 + phase) * 0.55 + Math.sin(z * 0.35 + phase * 1.7) * 0.45 +
        Math.sin((x + z) * 0.21 + phase * 0.5) * 0.5 + Math.sin(Math.hypot(x, z) * 0.5) * 0.25;
      const h = Math.round(hRaw / S) * S; // blocky terraces
      const t = (hRaw + 1.7) / 3.4;
      let color, glow = 0;
      if (t > 0.82) { color = shade(foam, 0.92 + rng() * 0.1); glow = 0.35; }
      else if (t > 0.55) color = mix(mid, light, (t - 0.55) / 0.27);
      else color = mix(deep, mid, Math.max(0, t) / 0.55);
      color = shade(color, 0.93 + rng() * 0.14);
      out.push({ x, y: -2.6 + h, z, color, glow });
    }
  // sunset sun low on the horizon (glowing disc made of voxels)
  const sunC = { x: 6, y: 3, z: -34 }, R = 7;
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
    if (i * i + j * j > R * R) continue;
    if (j < -1 && (j & 1)) continue; // retro stripes under the equator
    out.push({ x: sunC.x + i * S * 1.5, y: sunC.y + j * S * 1.5, z: sunC.z, color: mix(0xff5a36, 0xffd15c, (j + R) / (2 * R)), glow: 2.4 });
  }
  // clouds, then stars until full
  while (out.length < VOXEL_COUNT) {
    const cx = (rng() - 0.5) * 70, cz = -8 - rng() * 30, cy = 5 + rng() * 6;
    const nCloud = Math.min(VOXEL_COUNT - out.length, 14 + Math.floor(rng() * 18));
    for (let n = 0; n < nCloud; n++) {
      out.push({
        x: cx + (Math.floor(rng() * 9) - 4) * S * 1.5, y: cy + Math.floor(rng() * 2) * S, z: cz + (Math.floor(rng() * 3) - 1) * S * 1.5,
        color: mix(0xffd0e0, 0xffffff, rng()), glow: 0.25,
      });
    }
    if (out.length < VOXEL_COUNT && rng() < 0.5) {
      const th = rng() * Math.PI * 2, el = 0.4 + rng() * 0.9, r = 38 + rng() * 6;
      out.push({ x: Math.cos(th) * Math.cos(el) * r, y: Math.sin(el) * r, z: Math.sin(th) * Math.cos(el) * r, color: 0xffffff, glow: 1.8 });
    }
  }
  return out.slice(0, VOXEL_COUNT);
}

const BUILDERS = { minecraft, medieval, cyberpunk, ocean };

export function buildTheme(name) {
  const fn = BUILDERS[name];
  if (!fn) throw new Error(`Unknown theme: ${name}`);
  return fn(mulberry32(seedOf(name)));
}
