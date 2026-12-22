import test from 'node:test';
import assert from 'node:assert/strict';
import { voxelBounds, walk, isAway, createGlide, startGlide, stepGlide, GLIDE_S, SPEED } from '../src/mr/nav.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
// two voxels: x from -2 to 3, z from -5 to -1.2 (the origin is in front of the box)
const POS = [-2, 0, -5, 3, 1, -1.2];
const edges = (b) => [b.cx - b.x, b.cx + b.x, b.cz - b.z, b.cz + b.z];

test('bounds shrink by the margin, include the origin and reach 1 m behind it', () => {
  const [x0, x1, z0, z1] = edges(voxelBounds(POS, 2));
  near(x0, -1.85); near(x1, 2.85); near(z0, -4.85); near(z1, 1);
});
test('bounds of nothing or a sliver stay usable', () => {
  assert.deepEqual(edges(voxelBounds([], 0)), [0, 0, 0, 1]);
  const [x0, x1] = edges(voxelBounds([1, 0, -2, 1.1, 0, -2], 2));
  near(x0, 0); near(x1, 1.05);
});
test('walking is relative to yaw and clamped to the box', () => {
  const box = voxelBounds(POS, 2);
  const s = { x: 0, z: 0, yaw: 0, pitch: 0 };
  walk(s, { fx: 0, fz: 1 }, 1, box);
  near(s.x, 0); near(s.z, -SPEED);
  for (let i = 0; i < 100; i++) walk(s, { fx: 1, fz: 1 }, 0.1, box);
  near(s.x, 2.85); near(s.z, -4.85);
  s.yaw = Math.PI; // turned round: forward is +z, up to 1 m behind home
  for (let i = 0; i < 100; i++) walk(s, { fx: 0, fz: 1 }, 0.1, box);
  near(s.z, 1);
});
test('away past ~2 cm or ~1 degree', () => {
  const home = { x: 0, z: 0, yaw: 0, pitch: 0 };
  assert.equal(isAway(home), false);
  assert.equal(isAway({ ...home, x: 0.01, yaw: 2 * Math.PI }), false);
  assert.equal(isAway({ ...home, z: -0.03 }), true);
  assert.equal(isAway({ ...home, yaw: 0.02 }), true);
  assert.equal(isAway({ ...home, pitch: -0.02 }), true);
});
test('once away, home needs half the distance', () => {
  const home = { x: 0, z: 0, yaw: 0, pitch: 0 };
  assert.equal(isAway({ ...home, z: 0.015 }), false);
  assert.equal(isAway({ ...home, z: 0.015 }, true), true);
  assert.equal(isAway({ ...home, yaw: 0.012 }, true), true);
  assert.equal(isAway({ ...home, x: 0.008, pitch: 0.008 }, true), false);
});
test('glide turns the short way and ends exactly at home', () => {
  const s = { x: 1, z: -2, yaw: 2 * Math.PI - 0.4, pitch: 0.5 };
  const g = createGlide();
  startGlide(g, s);
  assert.equal(stepGlide(g, s, GLIDE_S / 2), false);
  near(s.x, 0.5); near(s.z, -1); near(s.yaw, -0.2); near(s.pitch, 0.25);
  assert.equal(stepGlide(g, s, GLIDE_S), true);
  assert.deepEqual(s, { x: 0, z: 0, yaw: 0, pitch: 0 });
});
