import test from 'node:test';
import assert from 'node:assert/strict';
import { replyFor } from '../src/reply.js';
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
  for (const t of ['i [unk] the ocean', 'i want to go into the room next', 'orb banana', '', null, 'can you turn it off please now']) assert.equal(parseAsk(t), null, String(t));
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

test('understands requests about the room and small talk', () => {
  for (const [said, want] of [['orb', 'hello'], ['hello orb', 'hello'], ['orb turn off the lights', 'off'], ['lights off', 'off'], ['orb light the candles', 'on'],
    ['orb put out the fire', 'off'], ['orb lights on please', 'on'], ['orb open the chest', 'open'], ['close it orb', null], ['orb close the chest', 'close'],
    ['orb what can you do', 'help'], ['orb where am i', 'where'], ['orb thank you', 'thanks'], ['orb take me to the ocean', 'ocean']])
    assert.equal(parseAsk(said), want, said);
});

test('the orb has a short answer for everything it understands', () => {
  for (const r of ['hello', 'help', 'where', 'thanks', 'on', 'off', 'open', 'close', 'next', 'minecraft', 'medieval', 'cyberpunk', 'ocean', 'unclear']) {
    const a = replyFor(r, { world: 'medieval', to: 'ocean', done: true });
    assert.ok(a.length > 1 && a.length < 110, `${r}: ${a}`);
    assert.ok(!/\borb\b/i.test(a), 'it never says its own wake word');
  }
  assert.match(replyFor('where', { world: 'cyberpunk' }), /city/i);
  assert.match(replyFor('open', { world: 'ocean', done: false }), /nothing|no /i);
});

test('a named world beats "back" and "next" in the same sentence', () => {
  assert.equal(parseAsk('orb take me back to the ocean'), 'ocean');
  assert.equal(parseAsk('orb go back to minecraft'), 'minecraft');
  assert.equal(parseAsk('orb change the next room to ocean'), 'ocean');
});
