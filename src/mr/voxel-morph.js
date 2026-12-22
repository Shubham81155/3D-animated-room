import * as THREE from 'three';
import { vortexPoint } from './vortex.js';
import { skinColor } from './skins.js';

const MAX_DELAY = 0.8;
const FLIGHT = 2.2;
const TOTAL = MAX_DELAY + FLIGHT;
const TWO_PI = Math.PI * 2;
const easeInOutCubic = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

/**
 * Voxel overlay that morphs the camera view into themed worlds.
 * @param {THREE.Scene} scene
 * @param {number} budget max instances
 * @param {number} cell cube edge length (world units)
 */
export function createVoxelMorph(scene, budget, cell) {
  const geo = new THREE.BoxGeometry(cell * 0.98, cell * 0.98, cell * 0.98);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05 });
  // Colours above 1.0 (neon voxels) also feed the emissive term, as in transition.js.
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
  const mesh = new THREE.InstancedMesh(geo, mat, budget);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(budget * 3), 3);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.visible = false;
  scene.add(mesh);

  const m = mesh.instanceMatrix.array;
  const cols = mesh.instanceColor.array;
  const delays = new Float32Array(budget);
  const camCol = new Float32Array(budget * 3);   // camera colours, linear
  const skinCache = new Map();                    // theme -> Float32Array linear colours
  const fromCol = new Float32Array(budget * 3);   // colours at start of a morph
  const toCol = new Float32Array(budget * 3);     // colours at end of a morph

  let surface = null, count = 0;
  const center = [0, 0, 0];
  const tmpFrom = [0, 0, 0], tmpTo = [0, 0, 0], out = new Float32Array(3);
  const tmpC = new THREE.Color();
  let state = null;

  function recompute() {
    skinCache.clear();
    count = Math.min(surface.count, budget);
    let cx = 0, cy = 0, cz = 0;
    const p = surface.pos;
    for (let i = 0; i < count; i++) { cx += p[i * 3]; cy += p[i * 3 + 1]; cz += p[i * 3 + 2]; }
    const n = Math.max(1, count);
    center[0] = cx / n; center[1] = cy / n; center[2] = cz / n;
    for (let i = 0; i < count; i++) {
      tmpC.setHex(surface.color[i]);
      camCol[i * 3] = tmpC.r; camCol[i * 3 + 1] = tmpC.g; camCol[i * 3 + 2] = tmpC.b;
    }
  }

  function skinColours(theme) {
    let a = skinCache.get(theme);
    if (a) return a;
    a = new Float32Array(budget * 3);
    const p = surface.pos, kind = surface.kind;
    const neon = theme === 'cyberpunk';
    for (let i = 0; i < count; i++) {
      const hex = skinColor(theme, kind[i], p[i * 3], p[i * 3 + 1], p[i * 3 + 2], i);
      tmpC.setHex(hex);
      let k = 1;
      if (neon) {
        const mx = Math.max(tmpC.r, tmpC.g, tmpC.b), mn = Math.min(tmpC.r, tmpC.g, tmpC.b);
        if (mx > 0.6 && mx - mn > 0.5) k = 2.2; // neon accents glow
      }
      a[i * 3] = tmpC.r * k; a[i * 3 + 1] = tmpC.g * k; a[i * 3 + 2] = tmpC.b * k;
    }
    skinCache.set(theme, a);
    return a;
  }

  function writeSettled(colSrc, scale) {
    const p = surface.pos;
    for (let i = 0; i < count; i++) {
      const o = i * 16, i3 = i * 3;
      m[o] = scale; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = scale; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = scale; m[o + 11] = 0;
      m[o + 12] = p[i3]; m[o + 13] = p[i3 + 1]; m[o + 14] = p[i3 + 2]; m[o + 15] = 1;
      cols[i3] = colSrc[i3]; cols[i3 + 1] = colSrc[i3 + 1]; cols[i3 + 2] = colSrc[i3 + 2];
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }

  function start(kind, name, from, to, onDone) {
    for (let i = 0; i < count; i++) {
      delays[i] = Math.random() * MAX_DELAY;
    }
    fromCol.set(from.subarray(0, count * 3));
    toCol.set(to.subarray(0, count * 3));
    mesh.count = count;
    mesh.visible = true;
    mg.busy = true;
    state = { kind, name, t: 0, onDone };
  }

  function finish() {
    const done = state;
    state = null;
    mg.current = done.name;
    mg.busy = false;
    if (done.name === 'reality') { mesh.visible = false; mesh.count = 0; }
    else writeSettled(toCol, 1);
    if (done.onDone) done.onDone();
  }

  const mg = {
    mesh,
    busy: false,
    current: 'reality',
    setSurface(s) {
      if (state) finish(); // a remap mid-flight completes the running morph first
      surface = s;
      recompute();
      if (mg.current !== 'reality') {
        mesh.count = count;
        writeSettled(skinColours(mg.current), 1);
      }
    },
    show(theme, onDone) {
      if (mg.busy || !surface || count === 0) return;
      if (theme === 'reality') { mg.dissolve(onDone); return; }
      if (theme === mg.current) { if (onDone) onDone(); return; }
      const dst = skinColours(theme);
      const src = mg.current === 'reality' ? camCol : skinColours(mg.current);
      start('morph', theme, src, dst, onDone);
    },
    dissolve(onDone) {
      if (mg.busy) return;
      if (mg.current === 'reality' || !surface) { if (onDone) onDone(); return; }
      start('dissolve', 'reality', skinColours(mg.current), camCol, onDone);
    },
    update(dt) {
      if (!state) return;
      state.t += dt;
      const t = state.t, dissolving = state.kind === 'dissolve';
      const pos = surface.pos;
      for (let i = 0; i < count; i++) {
        let p = (t - delays[i]) / FLIGHT;
        p = p < 0 ? 0 : p > 1 ? 1 : p;
        const o = i * 16, i3 = i * 3;
        const e = easeInOutCubic(p);
        let s = 1;
        if (dissolving) {
          s = 1 - e;
          m[o] = s; m[o + 1] = 0; m[o + 2] = 0;
          m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0;
          m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = s;
          m[o + 12] = pos[i3]; m[o + 13] = pos[i3 + 1]; m[o + 14] = pos[i3 + 2];
        } else {
          tmpFrom[0] = tmpTo[0] = pos[i3];
          tmpFrom[1] = tmpTo[1] = pos[i3 + 1];
          tmpFrom[2] = tmpTo[2] = pos[i3 + 2];
          vortexPoint(out, tmpFrom, tmpTo, center, e);
          const ang = (1 - e) * TWO_PI, cs = Math.cos(ang), sn = Math.sin(ang);
          m[o] = cs; m[o + 1] = 0; m[o + 2] = -sn;
          m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0;
          m[o + 8] = sn; m[o + 9] = 0; m[o + 10] = cs;
          m[o + 12] = out[0]; m[o + 13] = out[1]; m[o + 14] = out[2];
        }
        cols[i3] = fromCol[i3] + (toCol[i3] - fromCol[i3]) * e;
        cols[i3 + 1] = fromCol[i3 + 1] + (toCol[i3 + 1] - fromCol[i3 + 1]) * e;
        cols[i3 + 2] = fromCol[i3 + 2] + (toCol[i3 + 2] - fromCol[i3 + 2]) * e;
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      if (t >= TOTAL) finish();
    },
  };
  return mg;
}
