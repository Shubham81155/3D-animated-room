// Pure picking (no three import, runs under node). A thing: { id, box: [centre x, y, z, size x, y, z] }.

/** Nearest thing hit by the ray, as { id, dist, point, thing }, or null. */
export function pick(things, from, dir) {
  let best = null;
  for (const thing of things || []) {
    let near = 0, far = Infinity;
    for (let a = 0; a < 3 && near <= far; a++) {
      const lo = thing.box[a] - thing.box[a + 3] / 2, hi = thing.box[a] + thing.box[a + 3] / 2;
      if (Math.abs(dir[a]) < 1e-9) {
        if (from[a] < lo || from[a] > hi) far = -1;
        continue;
      }
      const t1 = (lo - from[a]) / dir[a], t2 = (hi - from[a]) / dir[a];
      near = Math.max(near, Math.min(t1, t2));
      far = Math.min(far, Math.max(t1, t2));
    }
    if (near > far || (best && near >= best.dist)) continue;
    best = { id: thing.id, thing, dist: near, point: from.map((v, a) => v + dir[a] * near) };
  }
  return best;
}
