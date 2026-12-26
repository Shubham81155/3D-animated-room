import test from 'node:test';
import assert from 'node:assert/strict';
import { pick } from '../src/interact.js';
import { WORLDS } from '../src/worlds/registry.js';

const things = [{ id: 'near', box: [0, 0, -3, 1, 1, 1] }, { id: 'far', box: [0, 0, -6, 4, 4, 1] }];

test('picks the nearest thing on the ray', () => {
  assert.equal(pick(things, [0, 0, 0], [0, 0, -1]).id, 'near');
  assert.equal(pick(things, [1.5, 0, 0], [0, 0, -1]).id, 'far');
  assert.ok(Math.abs(pick(things, [0, 0, 0], [0, 0, -1]).point[2] + 2.5) < 1e-9);
});

test('nothing behind you, nothing off to the side, no crash without things', () => {
  assert.equal(pick(things, [0, 0, 0], [0, 0, 1]), null);
  assert.equal(pick(things, [9, 9, 0], [0, 0, -1]), null);
  assert.equal(pick(undefined, [0, 0, 0], [0, 0, -1]), null);
});

test('every world has things to use, all with a size', () => {
  for (const [name, w] of Object.entries(WORLDS)) {
    assert.ok(w.things.length >= 1, name);
    for (const t of w.things) assert.ok(t.id && t.box.length === 6 && t.box.slice(3).every((v) => v > 0), `${name}:${t.id}`);
  }
});
