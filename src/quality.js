// Pure quality governor (no three import, runs under node). Level 0 is the best picture.
const WINDOW = 60;       // frames per decision
const SLOW_MS = 20;      // median above this: under ~50 fps, step down
const FAST_MS = 17.5;    // median below this counts towards the single recovery
const COOLDOWN_MS = 2000;
const RECOVER_MS = 20000;
const GAP_MS = 250;      // longer than this is a hidden tab or a load hitch, not a slow GPU

export function createGovernor({ levels, start = 0 }) {
  const buf = new Float32Array(WINDOW);
  let level = start, n = 0, sinceChange = COOLDOWN_MS, fastFor = 0, recovered = false;

  function change(to) { level = to; n = 0; sinceChange = 0; fastFor = 0; return true; }

  return {
    get level() { return level; },
    /** Feed one frame time in ms. Returns true when `level` changed. */
    tick(ms) {
      if (ms > GAP_MS) { n = 0; return false; }
      sinceChange += ms;
      buf[n++] = ms;
      if (n < WINDOW) return false;
      n = 0;
      const median = buf.slice().sort()[WINDOW >> 1];
      if (median > SLOW_MS) {
        fastFor = 0;
        if (level < levels - 1 && sinceChange >= COOLDOWN_MS) return change(level + 1);
        return false;
      }
      fastFor = median < FAST_MS ? fastFor + median * WINDOW : 0;
      if (!recovered && level > start && fastFor >= RECOVER_MS) { recovered = true; return change(level - 1); }
      return false;
    },
  };
}
