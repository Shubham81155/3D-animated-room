// Pure walking maths for camera mode (no three, runs under node).
// Home is the webcam's pose: x = z = yaw = pitch = 0, the only place the live video lines up with the voxels.
import { stepPlayer } from '../player.js';

export const SPEED = 1.2;          // m/s
export const GLIDE_S = 0.8;        // duration of the glide home
export const PITCH_MAX = 1.2;      // rad
export const MARGIN = 0.15;        // the walkable area ends this far inside the mapped voxels
export const BACK = 1;             // m one can always step back from home
const AWAY_M = 0.02, AWAY_RAD = Math.PI / 180;

export const wrapAngle = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
export const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

/**
 * Walkable rectangle from the voxel positions (xyz triples), as the centre and half extents
 * {cx, cz, x, z}. It always contains the origin, so the user can walk back, and BACK metres
 * behind it.
 */
export function voxelBounds(pos, count, margin = MARGIN) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = pos[i * 3], z = pos[i * 3 + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const range = (lo, hi) => {
    if (!(lo <= hi)) return [0, 0];
    let a = lo + margin, b = hi - margin;
    if (a > b) a = b = (lo + hi) / 2;
    return [Math.min(a, 0), Math.max(b, 0)];
  };
  const [ax, bx] = range(x0, x1), [az, far] = range(z0, z1);
  const bz = Math.max(far, BACK);
  return { cx: (ax + bx) / 2, cz: (az + bz) / 2, x: (bx - ax) / 2, z: (bz - az) / 2 };
}

/** One walking step relative to the yaw, kept inside `box` (from voxelBounds). Mutates state. */
export function walk(state, input, dt, box) {
  state.x -= box.cx; // stepPlayer clamps around the origin
  state.z -= box.cz;
  stepPlayer(state, input, dt, SPEED, box);
  state.x += box.cx;
  state.z += box.cz;
}

/**
 * Whether the live video no longer matches what is seen: more than ~2 cm or ~1° from home, or,
 * once away (`wasAway`), until back within half of that.
 */
export function isAway({ x, z, yaw, pitch }, wasAway = false) {
  const k = wasAway ? 0.5 : 1;
  return Math.hypot(x, z) > AWAY_M * k || Math.abs(wrapAngle(yaw)) > AWAY_RAD * k || Math.abs(pitch) > AWAY_RAD * k;
}

export function createGlide() {
  return { t: 0, x: 0, z: 0, yaw: 0, pitch: 0 };
}

/** Records where the glide starts (reuses `glide`, turns the short way round). */
export function startGlide(glide, state) {
  glide.t = 0;
  glide.x = state.x;
  glide.z = state.z;
  glide.yaw = wrapAngle(state.yaw);
  glide.pitch = state.pitch;
}

/** Advances the glide; true on arrival, with the state exactly at home. */
export function stepGlide(glide, state, dt) {
  glide.t += dt;
  const done = glide.t >= GLIDE_S;
  const k = done ? 0 : 1 - easeInOut(glide.t / GLIDE_S);
  state.x = glide.x * k + 0; // + 0: no negative zero
  state.z = glide.z * k + 0;
  state.yaw = glide.yaw * k + 0;
  state.pitch = glide.pitch * k + 0;
  return done;
}
