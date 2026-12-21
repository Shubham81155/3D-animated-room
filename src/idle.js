/** Pure idle timer: fires once after `delay` seconds of continuous `active`; resets whenever inactive. */
export function createIdleTimer(delay) {
  let acc = 0;
  let fired = false;
  return {
    tick(dt, active) {
      if (!active) { acc = 0; fired = false; return false; }
      if (fired) return false;
      acc += dt;
      if (acc >= delay) { fired = true; return true; }
      return false;
    },
  };
}
