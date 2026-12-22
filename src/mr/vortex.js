const TWO_PI = Math.PI * 2;
const SWELL = 0.6;

/** Writes into `out` the point at eased progress p (0..1): lerp from->to, spun about the Y axis through `center`
 *  by (1-p)*2π with a radius swell of sin(πp). No allocation. */
export function vortexPoint(out, from, to, center, p) {
  const x = from[0] + (to[0] - from[0]) * p;
  const y = from[1] + (to[1] - from[1]) * p;
  const z = from[2] + (to[2] - from[2]) * p;
  const r = 1 + SWELL * Math.sin(Math.PI * p);
  const ang = (1 - p) * TWO_PI;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const dx = (x - center[0]) * r, dz = (z - center[2]) * r;
  out[0] = center[0] + dx * cs + dz * sn;
  out[1] = y;
  out[2] = center[2] - dx * sn + dz * cs;
}
