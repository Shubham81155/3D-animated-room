import test from "node:test";
import assert from "node:assert/strict";
import { BOUNDS, stepPlayer, clampToBounds } from "../src/player.js";
import { prevTheme } from "../src/themes.js";

const B = { x: 6.3, z: 6.3 };
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test("forward at yaw 0 decreases z", () => {
  const s = { x: 0, z: 0, yaw: 0 };
  stepPlayer(s, { fx: 0, fz: 1 }, 1, 2, B);
  near(s.x, 0); near(s.z, -2);
});
test("forward at yaw pi/2 moves along -x", () => {
  const s = { x: 0, z: 0, yaw: Math.PI / 2 };
  stepPlayer(s, { fx: 0, fz: 1 }, 1, 2, B);
  near(s.x, -2); near(s.z, 0);
});
test("strafe right at yaw 0 increases x", () => {
  const s = { x: 0, z: 0, yaw: 0 };
  stepPlayer(s, { fx: 1, fz: 0 }, 1, 2, B);
  near(s.x, 2); near(s.z, 0);
});
test("diagonal speed equals single-axis speed", () => {
  const s = { x: 0, z: 0, yaw: 0.7 };
  stepPlayer(s, { fx: 1, fz: 1 }, 1, 2, B);
  near(Math.hypot(s.x, s.z), 2);
});
test("clamped at bounds in all four directions", () => {
  for (const [yaw, fx, fz] of [[0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]) {
    const s = { x: 0, z: 0, yaw };
    stepPlayer(s, { fx, fz }, 100, 5, B);
    near(Math.abs(fx ? s.x : s.z), 6.3);
  }
  const s = { x: 99, z: -99, yaw: 0 };
  clampToBounds(s, B);
  assert.deepEqual([s.x, s.z], [6.3, -6.3]);
});
test("zero input does not move", () => {
  const s = { x: 1, z: 2, yaw: 1 };
  stepPlayer(s, { fx: 0, fz: 0 }, 1, 5, B);
  assert.deepEqual([s.x, s.z], [1, 2]);
});
test("BOUNDS per theme", () => {
  assert.equal(BOUNDS.minecraft.x, 6.3);
  assert.equal(BOUNDS.cyberpunk.z, 6.3);
  assert.ok(BOUNDS.ocean.x > 6.3);
});
test("prevTheme", () => {
  assert.equal(prevTheme("minecraft"), "ocean");
  assert.equal(prevTheme("medieval"), "minecraft");
  assert.equal(prevTheme("bogus"), "minecraft");
});
