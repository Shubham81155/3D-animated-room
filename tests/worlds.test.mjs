import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLDS } from '../src/worlds/registry.js';
import { createReveal } from '../src/worlds/reveal.js';
import { THEME_ORDER } from '../src/themes.js';

const run = (r, s) => { for (let i = 0; i < Math.round(s * 60); i++) r.tick(1 / 60); };

test('every registered world is a theme and names its files', () => {
  for (const [name, w] of Object.entries(WORLDS)) {
    assert.ok(THEME_ORDER.includes(name), name);
    assert.match(w.glb, /\.glb$/);
    assert.ok(w.sky || (w.main && w.amb), name);
    assert.equal(w.lights.length, 2, 'a constant number of live lights, or every material recompiles');
  }
});

test('reveal grows from cubes to the full room in 1.6 s', () => {
  const r = createReveal();
  assert.equal(r.phase, 'cubes');
  assert.equal(r.radius, 0);
  assert.equal(r.begin(), true);
  run(r, 0.8);
  assert.equal(r.phase, 'revealing');
  assert.ok(r.radius > 0 && r.radius < Infinity);
  run(r, 0.9);
  assert.equal(r.phase, 'room');
  assert.equal(r.radius, Infinity);
});

test('covering returns to cubes in 0.5 s and then calls back once', () => {
  const r = createReveal();
  let calls = 0;
  r.begin(); run(r, 2);
  r.cover(() => calls++);
  assert.equal(r.phase, 'covering');
  run(r, 0.4);
  assert.equal(calls, 0);
  run(r, 1);
  assert.equal(calls, 1);
  assert.equal(r.phase, 'cubes');
  assert.equal(r.radius, 0);
});

test('begin is ignored while covering (a world that loads late cannot interrupt a cast)', () => {
  const r = createReveal();
  r.begin(); run(r, 2);
  r.cover(() => {});
  assert.equal(r.begin(), false);
  assert.equal(r.phase, 'covering');
});

test('covering plain cubes calls back at once (world without a room, or not loaded)', () => {
  const r = createReveal();
  let calls = 0;
  r.cover(() => calls++);
  assert.equal(calls, 1);
  assert.equal(r.phase, 'cubes');
});

test('covering part-way through a reveal shrinks from where it was', () => {
  const r = createReveal();
  r.begin(); run(r, 0.8);
  const at = r.radius;
  r.cover(() => {});
  r.tick(1 / 60);
  assert.ok(r.radius <= at && r.radius > 0);
});

test('a wide world is revealed all the way to its own radius', () => {
  const r = createReveal();
  r.full = 50;
  r.begin();
  let widest = 0;
  for (let i = 0; i < 300 && r.phase === 'revealing'; i++) { widest = r.radius; r.tick(0.01); }
  assert.ok(widest > 45 && widest <= 50, `reached ${widest}`);
  assert.equal(r.radius, Infinity);
});
