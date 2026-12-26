// Asking the orb by voice: pure logic (no three import, runs under node).
import { THEME_ORDER, nextTheme, prevTheme } from './themes.js';

const REQUESTS = ['next', 'back', ...THEME_ORDER];
// Everyday words around a request. Without them the recogniser mistakes a whole sentence for noise.
const FILLER = 'hey please can you i want take bring me us show to into the a go turn change make it this room world now'.split(' ');
export const ASK_WORDS = ['orb', ...REQUESTS, ...FILLER];

/** "orb ... <request>": any words may come between. Returns the request or null. */
export function parseAsk(text) {
  if (typeof text !== 'string') return null;
  const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  for (let i = words.length - 1; i >= 0; i--) {
    if (words[i] !== 'orb') continue;
    const found = words.slice(i + 1).find((w) => REQUESTS.includes(w));
    if (found) return found;
  }
  return null;
}

export function worldFor(request, current) {
  if (request === 'next') return nextTheme(current);
  if (request === 'back') return prevTheme(current);
  return request;
}
