import test from "node:test";
import assert from "node:assert/strict";
import { CAPTIONS, wordAt } from "../src/captions.js";
import { THEME_ORDER } from "../src/themes.js";

test("CAPTIONS has a non-empty, time-sorted track for every theme", () => {
  for (const name of THEME_ORDER) {
    const tr = CAPTIONS[name];
    assert.ok(Array.isArray(tr) && tr.length > 0, name);
    for (let i = 1; i < tr.length; i++) assert.ok(tr[i].t > tr[i - 1].t, name);
  }
});

test("per-scene tracks resolve words by scene time", () => {
  assert.equal(wordAt(CAPTIONS.minecraft, 0.5), "HE WAS STILL");
  assert.equal(wordAt(CAPTIONS.medieval, 2), "STONE AND TORCHLIGHT");
  assert.equal(wordAt(CAPTIONS.ocean, 5), "AND THE TIDE TOOK EVERYTHING");
  assert.equal(wordAt(CAPTIONS.ocean, 5.6), "");
});
