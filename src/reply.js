// What the orb answers (pure). It must never say its own name: that is the word it listens for.
const PLACE = {
  minecraft: 'a cabin made of blocks', medieval: 'the great stone hall of a castle',
  cyberpunk: 'an apartment high above the neon city', ocean: 'the open sea, at sunset',
};
const GOING = {
  minecraft: 'Back to the blocks.', medieval: 'To the great hall.', cyberpunk: 'To the neon city.', ocean: 'To the sea. Hold on.',
};
const LIGHT = { minecraft: 'the fire', medieval: 'the candles', cyberpunk: 'the neon' };

export function replyFor(request, { world, to = request, done = true } = {}) {
  switch (request) {
    case 'hello': return 'Yes? I am listening.';
    case 'help': return 'I can take you to another world, light the room or darken it, and open the chest.';
    case 'where': return `You are in ${PLACE[world]}.`;
    case 'thanks': return 'My pleasure.';
    case 'unclear': return 'Sorry, say that again?';
    case 'already': return `We are already there.`;
    case 'on': return done ? `There. I lit ${LIGHT[world]}.` : 'There is nothing to light here.';
    case 'off': return done ? `I put out ${LIGHT[world]}.` : 'There is nothing to put out here.';
    case 'open': return done ? 'Open. Have a look inside.' : 'There is nothing to open here.';
    case 'close': return done ? 'Closed.' : 'There is nothing to close here.';
    default: return GOING[to] || 'As you wish.';
  }
}
