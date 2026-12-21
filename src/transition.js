import * as THREE from 'three';
import { THEME_ORDER } from './themes.js';
import { buildTheme, VOXEL_COUNT, VOXEL_SIZE } from './voxels.js';

const MAX_DELAY = 0.8;
const FLIGHT = 2.2;
const TOTAL = MAX_DELAY + FLIGHT;
const TWO_PI = Math.PI * 2;

const dataCache = new Map();

/** Positions + HDR linear colours for a theme, ordered so source/target pairs are spatially coherent. */
function themeData(name) {
  let d = dataCache.get(name);
  if (d) return d;
  const vox = buildTheme(name);
  const order = vox.map((_, i) => i).sort((a, b) => {
    const va = vox[a], vb = vox[b];
    const ya = Math.round(va.y * 1.5), yb = Math.round(vb.y * 1.5);
    if (ya !== yb) return ya - yb;
    return Math.atan2(va.z, va.x) - Math.atan2(vb.z, vb.x);
  });
  const pos = new Float32Array(VOXEL_COUNT * 3);
  const col = new Float32Array(VOXEL_COUNT * 3);
  const c = new THREE.Color();
  for (let n = 0; n < VOXEL_COUNT; n++) {
    const v = vox[order[n]];
    pos[n * 3] = v.x; pos[n * 3 + 1] = v.y; pos[n * 3 + 2] = v.z;
    c.setHex(v.color);
    const k = 1 + 0.55 * (v.glow || 0); // glow > 0 pushes colour above 1.0 (picked up as emissive + bloom)
    col[n * 3] = c.r * k; col[n * 3 + 1] = c.g * k; col[n * 3 + 2] = c.b * k;
  }
  d = { pos, col };
  dataCache.set(name, d);
  return d;
}

/** Pre-build all theme data (call when idle) so transitions don't hitch. */
export function warm() { for (const n of THEME_ORDER) themeData(n); }

const easeInOutCubic = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

export function createRoom(scene, initial = 'minecraft') {
  const geo = new THREE.BoxGeometry(VOXEL_SIZE * 0.96, VOXEL_SIZE * 0.96, VOXEL_SIZE * 0.96);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05 });
  // Colours above 1.0 (glow voxels) also feed the emissive term so they stay bright in shadow and bloom.
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      #ifdef USE_COLOR
        float vm = max(vColor.r, max(vColor.g, vColor.b));
        totalEmissiveRadiance += vColor.rgb * (clamp(vm - 1.0, 0.0, 6.0) / max(vm, 1.0));
      #endif`
    );
  };

  const mesh = new THREE.InstancedMesh(geo, mat, VOXEL_COUNT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(VOXEL_COUNT * 3), 3);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const m = mesh.instanceMatrix.array;
  const cols = mesh.instanceColor.array;
  const delays = new Float32Array(VOXEL_COUNT);
  const swell = new Float32Array(VOXEL_COUNT);

  function writeStatic(data) {
    const p = data.pos;
    for (let i = 0; i < VOXEL_COUNT; i++) {
      const o = i * 16;
      m[o] = 1; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = 1; m[o + 11] = 0;
      m[o + 12] = p[i * 3]; m[o + 13] = p[i * 3 + 1]; m[o + 14] = p[i * 3 + 2]; m[o + 15] = 1;
    }
    cols.set(data.col);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }

  writeStatic(themeData(initial));

  // Ocean waves: only the water-surface band (y<0, z>-30; excludes sun/clouds/stars) bobs on y.
  let band = null, bandBase = null, waveT = 0;
  function waves(dt) {
    if (!band) {
      const d = themeData('ocean').pos, idx = [];
      for (let i = 0; i < VOXEL_COUNT; i++) if (d[i * 3 + 1] < 0 && d[i * 3 + 2] > -30) idx.push(i);
      band = Uint16Array.from(idx);
      bandBase = d;
    }
    waveT += dt;
    const amp = Math.min(1, waveT);
    for (let n = 0; n < band.length; n++) {
      const i = band[n], i3 = i * 3;
      const x = bandBase[i3], z = bandBase[i3 + 2];
      m[i * 16 + 13] = bandBase[i3 + 1] +
        (Math.sin(x * 0.9 - waveT * 1.8) * 0.18 + Math.sin(z * 0.7 + waveT * 1.3) * 0.14) * amp;
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  const room = {
    mesh,
    busy: false,
    current: initial,
    transitionTo(name, onDone) {
      if (room.busy) return;
      if (name === room.current) { if (onDone) onDone(); return; }
      const src = themeData(room.current), dst = themeData(name);
      for (let i = 0; i < VOXEL_COUNT; i++) {
        delays[i] = Math.random() * MAX_DELAY;
        swell[i] = 0.3 + Math.random() * 1.0;
      }
      room.busy = true;
      state = { src, dst, name, t: 0, onDone };
    },
    update(dt) {
      if (!state) { if (room.current === 'ocean') waves(dt); return; }
      state.t += dt;
      const { src, dst, t } = state;
      const sp = src.pos, dp = dst.pos, sc = src.col, dc = dst.col;
      for (let i = 0; i < VOXEL_COUNT; i++) {
        let p = (t - delays[i]) / FLIGHT;
        p = p < 0 ? 0 : p > 1 ? 1 : p;
        const o = i * 16, i3 = i * 3;
        if (p === 0 || p === 1) {
          const s = p === 0 ? sp : dp, c = p === 0 ? sc : dc;
          m[o] = 1; m[o + 2] = 0; m[o + 8] = 0; m[o + 10] = 1;
          m[o + 12] = s[i3]; m[o + 13] = s[i3 + 1]; m[o + 14] = s[i3 + 2];
          cols[i3] = c[i3]; cols[i3 + 1] = c[i3 + 1]; cols[i3 + 2] = c[i3 + 2];
          continue;
        }
        const e = easeInOutCubic(p);
        const x0 = sp[i3] + (dp[i3] - sp[i3]) * e;
        const y0 = sp[i3 + 1] + (dp[i3 + 1] - sp[i3 + 1]) * e;
        const z0 = sp[i3 + 2] + (dp[i3 + 2] - sp[i3 + 2]) * e;
        const bulge = Math.sin(Math.PI * e);
        const r = 1 + swell[i] * bulge;
        const ang = (1 - e) * TWO_PI;
        const cs = Math.cos(ang), sn = Math.sin(ang);
        const x1 = x0 * r, z1 = z0 * r;
        m[o] = cs; m[o + 2] = -sn; m[o + 8] = sn; m[o + 10] = cs;
        m[o + 12] = x1 * cs + z1 * sn;
        m[o + 13] = y0 + bulge * (swell[i] - 0.8) * 2.0;
        m[o + 14] = -x1 * sn + z1 * cs;
        cols[i3] = sc[i3] + (dc[i3] - sc[i3]) * e;
        cols[i3 + 1] = sc[i3 + 1] + (dc[i3 + 1] - sc[i3 + 1]) * e;
        cols[i3 + 2] = sc[i3 + 2] + (dc[i3 + 2] - sc[i3 + 2]) * e;
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      if (t >= TOTAL) {
        const done = state;
        state = null;
        room.current = done.name;
        room.busy = false;
        if (done.name === 'ocean') waveT = 0;
        if (done.onDone) done.onDone();
      }
    },
  };
  let state = null;
  return room;
}
