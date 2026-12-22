export const KIND = { UP: 0, WALL: 1, DOWN: 2 };

/**
 * Relative inverse depth (bigger = nearer, [0,1]) + RGBA -> voxel point cloud in camera space
 * (camera at origin looking -z). A pixel stride is chosen so count <= budget.
 */
export function depthToVoxels(depth, w, h, rgba, opts) {
  const { fovY, aspect, near, far, mirror } = opts;
  const budget = Math.max(1, (opts.budget | 0) || 1);
  let s = Math.max(1, Math.ceil(Math.sqrt((w * h) / budget)));
  while (Math.ceil(w / s) * Math.ceil(h / s) > budget) s++;
  const gw = Math.ceil(w / s), gh = Math.ceil(h / s);
  const cap = gw * gh;
  const pos = new Float32Array(cap * 3);
  const color = new Uint32Array(cap);
  const kind = new Uint8Array(cap);
  const size = new Float32Array(cap);

  const ty = Math.tan(fovY / 2), tx = ty * aspect, range = far - near;
  const sx = mirror ? -tx : tx;
  const ix = 2 / (w - 1 || 1), iy = 2 / (h - 1 || 1);
  // Unproject pixel (px,py) into scratch P into the closure vars X,Y,Z (avoids per-point allocation)
  let X = 0, Y = 0, Z = 0;
  const pixel = 2 * ty * s / (h - 1 || 1); // world height of one sample per unit distance
  const proj = (px, py) => {
    let d = depth[py * w + px];
    d = d > 1 ? 1 : d > 0 ? d : 0; // clamps; NaN -> 0
    const dist = near + (1 - d) * range;
    X = (px * ix - 1) * sx * dist;
    Y = -(py * iy - 1) * ty * dist;
    Z = -dist;
  };

  let n = 0;
  for (let py = 0; py < h; py += s) {
    const py2 = py + s < h ? py + s : py - s < 0 ? py : py - s;
    for (let px = 0; px < w; px += s) {
      const px2 = px + s < w ? px + s : px - s < 0 ? px : px - s;
      proj(px, py);
      const x0 = X, y0 = Y, z0 = Z;
      size[n] = -z0 * pixel;
      proj(px2, py); const ax = X - x0, ay = Y - y0, az = Z - z0;
      proj(px, py2); const bx = X - x0, by = Y - y0, bz = Z - z0;
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      if (nx * x0 + ny * y0 + nz * z0 > 0) { nx = -nx; ny = -ny; nz = -nz; } // face the camera
      const len = Math.hypot(nx, ny, nz);
      const nyn = len > 1e-9 ? ny / len : 0;
      const o = (py * w + px) * 4;
      pos[n * 3] = x0; pos[n * 3 + 1] = y0; pos[n * 3 + 2] = z0;
      color[n] = (rgba[o] << 16) | (rgba[o + 1] << 8) | rgba[o + 2];
      kind[n] = nyn > 0.6 ? KIND.UP : nyn < -0.6 ? KIND.DOWN : KIND.WALL;
      n++;
    }
  }
  return { pos: pos.subarray(0, n * 3), color: color.subarray(0, n), kind: kind.subarray(0, n), size: size.subarray(0, n), count: n };
}
