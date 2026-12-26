// Pure state machine (no three import) for the hand-over between cubes and the detailed room.
// A sphere of `radius` around the room centre is "room"; outside it is "cubes".
export const REVEAL_S = 1.6;
export const COVER_S = 0.5;

export function createReveal() {
  let phase = 'cubes', k = 0, onCubes = null, full = 13; // k: 0 cubes .. 1 room
  return {
    get phase() { return phase; },
    /** Radius that covers the whole world: a room's farthest corner (10.7) plus the cube shrink band, or a horizon. */
    set full(v) { full = v; },
    get radius() { return phase === 'room' ? Infinity : full * k * k; },
    begin() {
      if (phase !== 'cubes') return false;
      phase = 'revealing';
      return true;
    },
    /** Back to cubes, then `done()`. Immediate when only cubes are showing. */
    cover(done) {
      if (phase === 'cubes') { done(); return; }
      phase = 'covering';
      onCubes = done;
    },
    tick(dt) {
      if (phase === 'revealing') {
        k = Math.min(1, k + dt / REVEAL_S);
        if (k > 1 - 1e-6) { k = 1; phase = 'room'; }
      } else if (phase === 'covering') {
        k = Math.max(0, k - dt / COVER_S);
        if (k < 1e-6) {
          k = 0; phase = 'cubes';
          const f = onCubes; onCubes = null; f();
        }
      }
    },
  };
}
