// Asking the orb by voice: pure logic (no three import, runs under node).
import { THEME_ORDER, nextTheme, prevTheme } from './themes.js';

const TRAVEL = ['next', 'back', ...THEME_ORDER];
// Everyday words around a request. Without them the recogniser mistakes a whole sentence for noise.
const FILLER = ('hey please can you i want take bring me us show to into the a go turn change make it this room world now ' +
  'light lights candles fire neon torches on off out put open close shut chest box hello hi who are what do help where am thank thanks').split(' ');
export const ASK_WORDS = ['orb', ...TRAVEL, ...FILLER];

/** What a run of words asks for, or null. */
function meaning(words) {
  const has = (...any) => any.some((w) => words.includes(w));
  if (has('where')) return 'where';
  // "take me back to the ocean" means the ocean
  const travel = words.find((w) => THEME_ORDER.includes(w)) || words.find((w) => TRAVEL.includes(w));
  if (travel) return travel;
  if (has('light', 'lights', 'candles', 'fire', 'neon', 'torches')) {
    if (has('off', 'out')) return 'off';
    if (has('on', 'light')) return 'on';
  }
  if (has('open')) return 'open';
  if (has('close', 'shut')) return 'close';
  if (has('help') || (has('what') && has('do'))) return 'help';
  if (has('thank', 'thanks')) return 'thanks';
  if (has('hello', 'hi', 'who')) return 'hello';
  return null;
}

/** "orb ... <request>" with any words between, or a very short request on its own ("ocean", "lights off"),
 *  since "orb" is easily misheard. Returns the request or null. */
export function parseAsk(text) {
  if (typeof text !== 'string') return null;
  const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const wake = words.lastIndexOf('orb');
  if (wake >= 0) {
    const m = meaning(words.slice(wake + 1)) || (words.indexOf('orb') < wake ? meaning(words) : null);
    if (m) return m;
    return wake === words.length - 1 && words.every((w) => ['orb', 'hey', 'hello', 'hi'].includes(w)) ? 'hello' : null;
  }
  const at = words.findIndex((w) => TRAVEL.includes(w));
  if (at >= 0) return at <= 1 && at === words.length - 1 ? words[at] : null;
  return words.length === 2 ? meaning(words) : null;
}

export function worldFor(request, current) {
  if (request === 'next') return nextTheme(current);
  if (request === 'back') return prevTheme(current);
  return request;
}

export const isTravel = (request) => TRAVEL.includes(request);
