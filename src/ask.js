// Asking the orb by voice: pure logic (no three import, runs under node).
import { THEME_ORDER, nextTheme, prevTheme } from './themes.js';

const REQUESTS = ['next', 'back', ...THEME_ORDER];
// Everyday words around a request. Without them the recogniser mistakes a whole sentence for noise.
const FILLER = 'hey please can you i want take bring me us show to into the a go turn change make it this room world now'.split(' ');
export const ASK_WORDS = ['orb', ...REQUESTS, ...FILLER];

/** "orb ... <request>" with any words between, or just "<request>" with at most one word before it
 *  (often a misheard "orb"). Returns the request or null. */
export function parseAsk(text) {
  if (typeof text !== 'string') return null;
  const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  for (let i = words.length - 1; i >= 0; i--) {
    if (words[i] !== 'orb') continue;
    const found = words.slice(i + 1).find((w) => REQUESTS.includes(w));
    if (found) return found;
  }
  const at = words.findIndex((w) => REQUESTS.includes(w));
  return at >= 0 && at <= 1 && at === words.length - 1 ? words[at] : null;
}

export function worldFor(request, current) {
  if (request === 'next') return nextTheme(current);
  if (request === 'back') return prevTheme(current);
  return request;
}
