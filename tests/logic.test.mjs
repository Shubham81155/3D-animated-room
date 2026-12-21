import test from "node:test";
import assert from "node:assert/strict";
import { wordAt, CAPTION_LINES } from "../src/captions.js";
import { THEME_ORDER, nextTheme, PALETTES } from "../src/themes.js";

const L = CAPTION_LINES;

test("wordAt empty timeline", () => assert.equal(wordAt([], 1), ""));
test("wordAt before first", () => assert.equal(wordAt(L, -1), ""));
test("wordAt exact entry time", () => assert.equal(wordAt(L, L[1].t), L[1].text));
test("wordAt far past end", () => assert.equal(wordAt(L, 9999), ""));
test("wordAt last entry clears after 1.5s", () => {
  const last = L[L.length - 1];
  assert.equal(wordAt(L, last.t + 1.4), last.text);
  assert.equal(wordAt(L, last.t + 1.5), "");
});
test("wordAt explicit end overrides", () => {
  const T = [{ t: 1, text: "A", end: 1.5 }, { t: 3, text: "B" }];
  assert.equal(wordAt(T, 1.4), "A");
  assert.equal(wordAt(T, 2), "");
  assert.equal(wordAt(T, 3), "B");
});
test("captions are sorted", () => {
  for (let i = 1; i < L.length; i++) assert.ok(L[i].t > L[i - 1].t);
});
test("nextTheme cycle", () => {
  assert.equal(nextTheme("minecraft"), "medieval");
  assert.equal(nextTheme("ocean"), "minecraft");
  assert.equal(nextTheme("bogus"), "minecraft");
});
test("palettes", () => {
  assert.deepEqual(THEME_ORDER, ["minecraft", "medieval", "cyberpunk", "ocean"]);
  assert.equal(PALETTES.minecraft.orb, 0xff4fd8);
  assert.equal(PALETTES.medieval.orb, 0xffb347);
  assert.equal(PALETTES.cyberpunk.orb, 0x35ffa8);
  assert.equal(PALETTES.ocean.orb, 0x4fc3ff);
  for (const n of THEME_ORDER) assert.equal(typeof PALETTES[n].accent, "number");
});

import { buildTheme, VOXEL_COUNT } from "../src/voxels.js";

for (const name of THEME_ORDER) {
  test(`buildTheme(${name}) has exactly VOXEL_COUNT finite voxels`, () => {
    const v = buildTheme(name);
    assert.equal(v.length, VOXEL_COUNT);
    for (const o of v) {
      assert.ok(Number.isFinite(o.x) && Number.isFinite(o.y) && Number.isFinite(o.z));
      assert.ok(Number.isInteger(o.color) && o.color >= 0 && o.color <= 0xffffff);
    }
  });
  test(`buildTheme(${name}) is deterministic`, () => {
    assert.deepEqual(buildTheme(name), buildTheme(name));
  });
}
test("buildTheme rejects unknown theme", () => assert.throws(() => buildTheme("nope")));
