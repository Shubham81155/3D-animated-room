export const KIND = { UP: 0, WALL: 1, DOWN: 2 };

const EDGE_STEP = 0.04; // depth jump (in the 0..1 range) to a neighbouring sample that counts as an outline

// Blur buffers, reused between calls (grown when a bigger picture arrives).
let clean = new Float32Array(0), rows = new Float32Array(0), smooth = new Float32Array(0);

/** Clamped copy of `depth` in `clean` and its 5×5 box blur (borders repeat) in `smooth`. */
function blur(depth, w, h) {
  const n = w * h;
  if (clean.length < n) { clean = new Float32Array(n); rows = new Float32Array(n); smooth = new Float32Array(n); }
  for (let i = 0; i < n; i++) {
    const d = depth[i];
    clean[i] = d > 1 ? 1 : d > 0 ? d : 0; // NaN -> 0
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -2; k <= 2; k++) sum += clean[row + (x + k < 0 ? 0 : x + k >= w ? w - 1 : x + k)];
      rows[row + x] = sum / 5;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -2; k <= 2; k++) sum += rows[(y + k < 0 ? 0 : y + k >= h ? h - 1 : y + k) * w + x];
      smooth[y * w + x] = sum / 5;
    }
  }
}

/**
 * Relative inverse depth (bigger = nearer, [0,1]) + RGBA -> voxel point cloud in camera space
 * (camera at origin looking -z). A pixel stride is chosen so count <= budget.
 * Per voxel: pos, color, kind, size, unit normal (towards the camera) and edge (1 at a depth step).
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
  const normal = new Float32Array(cap * 3);
  const edge = new Uint8Array(cap);
  blur(depth, w, h);

  const ty = Math.tan(fovY / 2), tx = ty * aspect;
  const invFar = 1 / far, invRange = 1 / near - 1 / far;
  const sx = mirror ? -tx : tx;
  const ix = 2 / (w - 1 || 1), iy = 2 / (h - 1 || 1);
  // Unproject pixel (px,py) into scratch P into the closure vars X,Y,Z (avoids per-point allocation)
  let X = 0, Y = 0, Z = 0;
  const pixel = 2 * ty * s / (h - 1 || 1); // world height of one sample per unit distance
  const proj = (px, py) => {
    // The model gives inverse depth: interpolating 1/distance keeps flat surfaces flat.
    const dist = 1 / (invFar + smooth[py * w + px] * invRange);
    X = (px * ix - 1) * sx * dist;
    Y = -(py * iy - 1) * ty * dist;
    Z = -dist;
  };

  let n = 0;
  for (let py = 0; py < h; py += s) {
    // neighbours one stride each way (a 2-stride baseline), held inside the picture
    const up = py - s < 0 ? py : py - s, down = py + s < h ? py + s : py;
    for (let px = 0; px < w; px += s) {
      const left = px - s < 0 ? px : px - s, right = px + s < w ? px + s : px;
      proj(right, py); let ax = X, ay = Y, az = Z;
      proj(left, py); ax -= X; ay -= Y; az -= Z;
      proj(px, down); let bx = X, by = Y, bz = Z;
      proj(px, up); bx -= X; by -= Y; bz -= Z;
      proj(px, py);
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      if (nx * X + ny * Y + nz * Z > 0) { nx = -nx; ny = -ny; nz = -nz; } // face the camera
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-12) { nx /= len; ny /= len; nz /= len; } else { nx = 0; ny = 0; nz = 1; }
      const i = py * w + px, o = i * 4, d = clean[i];
      pos[n * 3] = X; pos[n * 3 + 1] = Y; pos[n * 3 + 2] = Z;
      size[n] = -Z * pixel;
      normal[n * 3] = nx; normal[n * 3 + 1] = ny; normal[n * 3 + 2] = nz;
      color[n] = (rgba[o] << 16) | (rgba[o + 1] << 8) | rgba[o + 2];
      kind[n] = ny > 0.6 ? KIND.UP : ny < -0.6 ? KIND.DOWN : KIND.WALL;
      edge[n] = Math.abs(clean[py * w + left] - d) > EDGE_STEP || Math.abs(clean[py * w + right] - d) > EDGE_STEP ||
        Math.abs(clean[up * w + px] - d) > EDGE_STEP || Math.abs(clean[down * w + px] - d) > EDGE_STEP ? 1 : 0;
      n++;
    }
  }
  return {
    pos: pos.subarray(0, n * 3), color: color.subarray(0, n), kind: kind.subarray(0, n), size: size.subarray(0, n),
    normal: normal.subarray(0, n * 3), edge: edge.subarray(0, n), count: n,
  };
}
