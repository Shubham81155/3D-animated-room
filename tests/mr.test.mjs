import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand } from '../src/mr/commands.js';
import { depthToVoxels, KIND } from '../src/mr/surface.js';
import { skinColor } from '../src/mr/skins.js';
import { vortexPoint } from '../src/mr/vortex.js';

test('parseCommand accepts wake word + command', () => {
  assert.deepEqual(parseCommand('orb cyberpunk'), { cmd: 'cyberpunk' });
  assert.deepEqual(parseCommand('the orb next please'), { cmd: 'next' });
  assert.deepEqual(parseCommand('ORB Reality'), { cmd: 'reality' });
  for (const c of ['next', 'back', 'reality', 'minecraft', 'medieval', 'cyberpunk', 'ocean', 'remap'])
    assert.deepEqual(parseCommand('orb ' + c), { cmd: c });
});

test('parseCommand ignores everything else', () => {
  assert.equal(parseCommand('cyberpunk'), null);
  assert.equal(parseCommand('orb'), null);
  assert.equal(parseCommand('orb banana'), null);
  assert.equal(parseCommand('orb one two three next'), null);
  assert.equal(parseCommand('next orb'), null);
  assert.equal(parseCommand(''), null);
  assert.equal(parseCommand(null), null);
});

const W = 64, H = 64;
const base = { fovY: Math.PI / 4, aspect: 1, near: 0.5, far: 5, cell: 0.1, budget: 1000, mirror: false };
function rgba(fn) {
  const a = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [r, g, b] = fn(x, y), o = (y * W + x) * 4;
    a[o] = r; a[o + 1] = g; a[o + 2] = b; a[o + 3] = 255;
  }
  return a;
}

test('KIND constants', () => assert.deepEqual(KIND, { UP: 0, WALL: 1, DOWN: 2 }));

test('flat constant-depth plane is all wall with equal z', () => {
  const d = new Float32Array(W * H).fill(0.5);
  const s = depthToVoxels(d, W, H, rgba(() => [1, 2, 3]), base);
  assert.ok(s.count > 100);
  for (let i = 0; i < s.count; i++) {
    assert.equal(s.kind[i], KIND.WALL);
    assert.ok(Math.abs(s.pos[i * 3 + 2] - s.pos[2]) < 1e-5);
  }
  assert.ok(s.pos[2] < 0);
});

/** Inverse depth, as the model gives it, of a level floor `height` below a level camera (far wall above it). */
function floorDepth(height) {
  const ty = Math.tan(base.fovY / 2), invFar = 1 / base.far, invRange = 1 / base.near - invFar;
  const d = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const v = 1 - 2 * y / (H - 1); // +1 top row, -1 bottom row
    const inv = Math.max(invFar, -v * ty / height); // 1 / distance along -z to the floor, capped at the far wall
    for (let x = 0; x < W; x++) d[y * W + x] = (inv - invFar) / invRange;
  }
  return d;
}

test('a real floor plane in inverse depth is flat and up-facing', () => {
  const height = 0.3;
  const s = depthToVoxels(floorDepth(height), W, H, rgba(() => [0, 0, 0]), base);
  let floor = 0, up = 0, level = 0;
  for (let i = 0; i < s.count; i++) {
    if (-s.pos[i * 3 + 2] > base.far * 0.8) continue; // the far wall and the seam with it
    floor++;
    if (s.kind[i] === KIND.UP) up++;
    if (Math.abs(s.pos[i * 3 + 1] + height) < 0.02) level++;
  }
  assert.ok(floor > s.count * 0.3, `floor ${floor}/${s.count}`);
  assert.ok(up / floor >= 0.7, `up ${up}/${floor}`);
  assert.ok(level / floor >= 0.9, `level ${level}/${floor}`);
});

test('normals are unit length and face the camera', () => {
  const s = depthToVoxels(floorDepth(0.3), W, H, rgba(() => [0, 0, 0]), base);
  assert.equal(s.normal.length, s.count * 3);
  for (let i = 0; i < s.count; i++) {
    const n = s.normal.subarray(i * 3, i * 3 + 3), p = s.pos.subarray(i * 3, i * 3 + 3);
    assert.ok(Math.abs(Math.hypot(n[0], n[1], n[2]) - 1) < 1e-5);
    assert.ok(n[0] * p[0] + n[1] * p[1] + n[2] * p[2] <= 1e-6);
  }
});

test('edges flag a depth step and nothing else', () => {
  const d = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[y * W + x] = x < W / 2 ? 0.2 : 0.8;
  const s = depthToVoxels(d, W, H, rgba(() => [0, 0, 0]), { ...base, budget: W * H });
  assert.equal(s.edge.length, s.count);
  for (let i = 0; i < s.count; i++) {
    const x = i % W;
    assert.equal(s.edge[i], x === W / 2 - 1 || x === W / 2 ? 1 : 0, `column ${x}`);
  }
  const flat = depthToVoxels(new Float32Array(W * H).fill(0.5), W, H, rgba(() => [0, 0, 0]), base);
  assert.ok(flat.edge.every((v) => v === 0));
});

test('count respects budget, colours copied, mirror flips x', () => {
  const d = new Float32Array(W * H).fill(0.5);
  const img = rgba((x, y) => [x * 3, y * 3, 7]);
  const small = depthToVoxels(d, W, H, img, { ...base, budget: 200 });
  assert.ok(small.count <= 200 && small.count > 50);
  assert.equal(small.pos.length >= small.count * 3, true);
  const s = depthToVoxels(d, W, H, img, base);
  assert.equal(s.color[0], (img[0] << 16) | (img[1] << 8) | img[2]);
  const m = depthToVoxels(d, W, H, img, { ...base, mirror: true });
  assert.equal(m.count, s.count);
  for (let i = 0; i < s.count; i++) {
    assert.ok(Math.abs(m.pos[i * 3] + s.pos[i * 3]) < 1e-6);
    assert.equal(m.pos[i * 3 + 1], s.pos[i * 3 + 1]);
    assert.equal(m.color[i], s.color[i]);
  }
});

test('depthToVoxels is fast on 518x518', () => {
  const n = 518;
  const d = new Float32Array(n * n);
  for (let i = 0; i < d.length; i++) d[i] = (i % n) / n;
  const img = new Uint8ClampedArray(n * n * 4);
  const t = performance.now();
  const s = depthToVoxels(d, n, n, img, { ...base, budget: 12000 });
  const ms = performance.now() - t;
  console.log('depthToVoxels 518x518 ms:', ms.toFixed(1));
  assert.ok(s.count <= 12000 && ms < 100);
});

test('skinColor deterministic, ocean up is blue, all in range', () => {
  assert.equal(skinColor('ocean', 0, 1, 2, 3, 9), skinColor('ocean', 0, 1, 2, 3, 9));
  const c = skinColor('ocean', KIND.UP, 1, 2, 3, 4);
  assert.ok((c & 255) > ((c >> 16) & 255) && (c & 255) > ((c >> 8) & 255) * 0.9);
  for (const t of ['minecraft', 'medieval', 'cyberpunk', 'ocean'])
    for (let k = 0; k < 3; k++)
      for (let i = 0; i < 50; i++) {
        const v = skinColor(t, k, i * 0.37, i * 1.3 - 5, -i * 0.5, i);
        assert.ok(Number.isInteger(v) && v >= 0 && v <= 0xffffff, `${t} ${k} ${v}`);
      }
});

test('vortexPoint endpoints, no NaN, reuses out', () => {
  const out = new Float32Array(3), from = [1, 2, 3], to = [-4, 0, 5], center = [0, 0, -2];
  const ref = out;
  vortexPoint(out, from, to, center, 0);
  assert.ok(out.every((v, i) => Math.abs(v - from[i]) < 1e-5));
  vortexPoint(out, from, to, center, 1);
  assert.ok(out.every((v, i) => Math.abs(v - to[i]) < 1e-5));
  for (let p = 0; p <= 1; p += 0.05) {
    vortexPoint(out, from, to, center, p);
    assert.ok(out.every(Number.isFinite));
  }
  assert.equal(out, ref);
});

test('budget 0 or fractional does not hang', () => {
  const d = new Float32Array(W * H).fill(0.5);
  const img = rgba(() => [0, 0, 0]);
  assert.ok(depthToVoxels(d, W, H, img, { ...base, budget: 0 }).count <= 1);
  assert.ok(depthToVoxels(d, W, H, img, { ...base, budget: -5 }).count <= 1);
  assert.ok(depthToVoxels(d, W, H, img, { ...base, budget: 99.7 }).count <= 99);
});

test('NaN and out-of-range depth stay finite and within near..far', () => {
  const d = new Float32Array(W * H);
  for (let i = 0; i < d.length; i++) d[i] = i % 3 === 0 ? NaN : i % 3 === 1 ? 1.5 : -0.5;
  const s = depthToVoxels(d, W, H, rgba(() => [0, 0, 0]), base);
  for (let i = 0; i < s.count; i++) {
    assert.ok(Number.isFinite(s.pos[i * 3]) && Number.isFinite(s.pos[i * 3 + 1]) && Number.isFinite(s.pos[i * 3 + 2]));
    const z = -s.pos[i * 3 + 2];
    assert.ok(z >= base.near - 1e-6 && z <= base.far + 1e-6, `z ${z}`);
  }
});

test('axes: top-left is x<0,y>0; centre is on the axis at the expected distance', () => {
  const n = 65, dd = 0.25;
  const d = new Float32Array(n * n).fill(dd);
  const img = new Uint8ClampedArray(n * n * 4);
  const opts = { ...base, budget: n * n };
  const s = depthToVoxels(d, n, n, img, opts);
  assert.equal(s.count, n * n);
  const dist = 1 / (1 / base.far + dd * (1 / base.near - 1 / base.far));
  assert.ok(s.pos[0] < 0 && s.pos[1] > 0);
  const c = ((n - 1) / 2 * n + (n - 1) / 2) * 3;
  assert.ok(Math.abs(s.pos[c]) < 1e-5 && Math.abs(s.pos[c + 1]) < 1e-5);
  assert.ok(Math.abs(s.pos[c + 2] + dist) < 1e-5);
});

test('ceiling-like gradient is mostly down', () => {
  const d = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[y * W + x] = 1 - y / (H - 1);
  const s = depthToVoxels(d, W, H, rgba(() => [0, 0, 0]), base);
  let down = 0;
  for (let i = 0; i < s.count; i++) if (s.kind[i] === KIND.DOWN) down++;
  assert.ok(down / s.count > 0.5, `down ${down}/${s.count}`);
});

test('medieval: tapestry on walls, wood on ceiling, stone on floor', () => {
  assert.ok(new Set([0x8a2f2f, 0x9c3a2e, 0x6e2230]).has(skinColor('medieval', KIND.WALL, 1, 2, 3, 1)));
  assert.ok(new Set([0x6b4a2b, 0x5a3d22, 0x7a5532]).has(skinColor('medieval', KIND.DOWN, 1, 2, 3, 1)));
  assert.ok(new Set([0x6e6a64, 0x7c7771, 0x5f5b55]).has(skinColor('medieval', KIND.UP, 1, 2, 3, 1)));
});

test('size is the sample pixel footprint at each depth', () => {
  const near = base.near, far = base.far;
  const run = (v, budget) => depthToVoxels(new Float32Array(W * H).fill(v), W, H, rgba(() => [0, 0, 0]), { ...base, budget });
  for (const [budget, stride] of [[W * H, 1], [1000, 3]]) {
    const s = run(0.5, budget);
    const expected = (1 / (1 / far + 0.5 * (1 / near - 1 / far))) * 2 * Math.tan(base.fovY / 2) * stride / (H - 1);
    assert.equal(s.size.length, s.count);
    for (let i = 0; i < s.count; i++) assert.ok(Math.abs(s.size[i] - expected) < 1e-6, `size ${s.size[i]} != ${expected}`);
  }
  assert.ok(run(0.2, 1000).size[0] > run(0.8, 1000).size[0]); // smaller d = farther = bigger
});

