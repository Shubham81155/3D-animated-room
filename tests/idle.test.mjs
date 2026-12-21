import test from 'node:test';
import assert from 'node:assert/strict';
import { createIdleTimer } from '../src/idle.js';

test('fires once after delay of continuous activity', () => {
  const t = createIdleTimer(6);
  let fires = 0;
  for (let i = 0; i < 100; i++) if (t.tick(0.1, true)) fires++;
  assert.equal(fires, 1);
});

test('does not fire before delay', () => {
  const t = createIdleTimer(6);
  for (let i = 0; i < 59; i++) assert.equal(t.tick(0.1, true), false);
});

test('inactivity resets the timer and re-arms it', () => {
  const t = createIdleTimer(1);
  assert.equal(t.tick(0.9, true), false);
  t.tick(0.1, false);
  assert.equal(t.tick(0.9, true), false);
  assert.equal(t.tick(0.2, true), true);
  t.tick(0.1, false);
  assert.equal(t.tick(1.1, true), true);
});
