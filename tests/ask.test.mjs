import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAsk, worldFor, ASK_WORDS } from '../src/ask.js';

test('understands short and natural requests', () => {
  assert.equal(parseAsk('orb ocean'), 'ocean');
  assert.equal(parseAsk('orb take me to the medieval'), 'medieval');
  assert.equal(parseAsk('orb [unk] [unk] [unk] cyberpunk [unk]'), 'cyberpunk');
  assert.equal(parseAsk('Orb, go back'), 'back');
  assert.equal(parseAsk('orb next'), 'next');
});

test('a request on its own is enough, even if "orb" was misheard', () => {
  assert.equal(parseAsk('ocean'), 'ocean');
  assert.equal(parseAsk('[unk] medieval'), 'medieval');
  assert.equal(parseAsk('go back'), 'back');
});

test('ignores ordinary talk that happens to mention a world', () => {
  for (const t of ['i [unk] the ocean', 'i want to go into the room next', 'orb', 'orb banana', '', null]) assert.equal(parseAsk(t), null, String(t));
});

test('the last "orb" wins when you correct yourself', () => {
  assert.equal(parseAsk('orb ocean orb medieval'), 'medieval');
});

test('turns a request into a world', () => {
  assert.equal(worldFor('ocean', 'minecraft'), 'ocean');
  assert.equal(worldFor('next', 'minecraft'), 'medieval');
  assert.equal(worldFor('back', 'minecraft'), 'ocean');
});

test('the recogniser listens for the wake word and every request', () => {
  for (const w of ['orb', 'next', 'back', 'minecraft', 'medieval', 'cyberpunk', 'ocean']) assert.ok(ASK_WORDS.includes(w), w);
});
