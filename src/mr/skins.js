const UP = 0, WALL = 1;

const PAL = {
  minecraft: [[0x5fae3a, 0x4f9a2f, 0x6dbd45], [0xb98a4e, 0xa8793f, 0xc79a5c], [0x7a5233, 0x6a4529, 0x8a5e3b]],
  medieval: [[0x6e6a64, 0x7c7771, 0x5f5b55], [0x6b4a2b, 0x5a3d22, 0x7a5532], [0x8a2f2f, 0x9c3a2e, 0x6e2230]],
  cyberpunk: [[0x15162a, 0x1b1d38, 0x101120], [0x0e0f1c, 0x14152a, 0x1a1030], [0x0a0b14, 0x12131f, 0x0e0f1c]],
  ocean: [[0x1c6fb5, 0x2a86c9, 0x1a5c9e], [0xe0c48a, 0xf0d59b, 0xd8896a], [0xe8765f, 0xd8896a, 0xe0c48a]],
};
const NEON = [0x00e5ff, 0xff2bd6, 0x00ffa3];

function hash(x, y, z, seed) {
  let h = (Math.floor(x * 10) * 374761393) ^ (Math.floor(y * 10) * 668265263) ^
    (Math.floor(z * 10) * 2147483647) ^ (Math.floor(seed) * 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Deterministic colour (0xRRGGBB) for a voxel of `kind` (0 up, 1 wall, 2 down) in `theme`. */
export function skinColor(theme, kind, x, y, z, seed) {
  const pal = PAL[theme] || PAL.minecraft;
  const k = kind === 0 || kind === 1 || kind === 2 ? kind : WALL;
  const r = hash(x, y, z, seed);
  const choices = pal[k];
  let c = choices[Math.min(choices.length - 1, Math.floor(r * choices.length))];
  if (theme === 'cyberpunk' && k !== UP && hash(y, z, x, seed + 7) > 0.93) c = NEON[Math.floor(r * NEON.length) % NEON.length];
  else if (theme === 'cyberpunk' && k === UP && r > 0.96) c = NEON[0];
  return c & 0xffffff;
}
