import test from 'node:test';
import assert from 'node:assert/strict';
import { createGovernor } from '../src/quality.js';

const run = (g, n, ms) => { let changes = 0; for (let i = 0; i < n; i++) if (g.tick(ms)) changes++; return changes; };

test('steady 60 fps never drops quality', () => {
  const g = createGovernor({ levels: 4 });
  assert.equal(run(g, 2000, 16.7), 0);
  assert.equal(g.level, 0);
});

test('90 slow frames drop exactly one level', () => {
  const g = createGovernor({ levels: 4 });
  assert.equal(run(g, 90, 25), 1);
  assert.equal(g.level, 1);
});

test('single hitches and hidden-tab gaps are ignored', () => {
  const g = createGovernor({ levels: 4 });
  for (let i = 0; i < 20; i++) { run(g, 30, 16.7); g.tick(120); g.tick(5000); }
  assert.equal(g.level, 0);
});

test('stops at the last level', () => {
  const g = createGovernor({ levels: 3 });
  run(g, 5000, 40);
  assert.equal(g.level, 2);
});

test('recovers at most once, so quality does not flicker', () => {
  const g = createGovernor({ levels: 4 });
  run(g, 90, 25);
  assert.equal(g.level, 1);
  run(g, 5000, 16.7);
  assert.equal(g.level, 0);
  run(g, 200, 25);
  const low = g.level;
  assert.ok(low >= 1);
  run(g, 20000, 16.7);
  assert.equal(g.level, low);
});
