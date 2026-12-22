import * as THREE from 'three';
import { vortexPoint } from './vortex.js';
import { skinColor, neonColor } from './skins.js';

const MAX_DELAY = 0.8;
const FLIGHT = 2.2;
const TOTAL = MAX_DELAY + FLIGHT;
const TWO_PI = Math.PI * 2;
const LIGHT = new THREE.Vector3(0.3, 0.6, 1).normalize(); // for the baked surface shading
const FOG = 0.4;            // how much the farthest surface is dimmed
const OUTLINE = 0.55;       // brightness of outline voxels outside cyberpunk
const NEON_GAIN = 2.2;
const easeInOutCubic = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

/**
 * Voxel overlay that morphs the camera view into themed worlds.
 * @param {THREE.Scene} scene
 * @param {number} budget max instances
 * @param {number} cell cube edge length (world units), used when the surface has no per-voxel `size`
 * @param {{near:number, far:number}} [range] distances over which the worlds dim with depth
 */
export function createVoxelMorph(scene, budget, cell, { near = 1, far = 6 } = {}) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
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
  const edges = new Float32Array(budget);        // cube edge length per instance
  const camCol = new Float32Array(budget * 3);   // camera colours, linear
  const basis = new Float32Array(budget * 9);    // rotation turning each cube to face the camera: right, up, front
  const tone = new Float32Array(budget);         // picture brightness relative to its mean
  const shade = new Float32Array(budget);        // surface direction and distance shading
  const skinCache = new Map();                    // theme -> Float32Array linear colours
  const fromCol = new Float32Array(budget * 3);   // colours at start of a morph
  const toCol = new Float32Array(budget * 3);     // colours at end of a morph

  let surface = null, count = 0;
  const center = [0, 0, 0];
  const tmpFrom = [0, 0, 0], tmpTo = [0, 0, 0], out = new Float32Array(3);
  const tmpC = new THREE.Color();
  let state = null, disposed = false;

  function recompute() {
    skinCache.clear();
    count = Math.min(surface.count, budget);
    let cx = 0, cy = 0, cz = 0;
    const p = surface.pos;
    for (let i = 0; i < count; i++) { cx += p[i * 3]; cy += p[i * 3 + 1]; cz += p[i * 3 + 2]; }
    const n = Math.max(1, count);
    center[0] = cx / n; center[1] = cy / n; center[2] = cz / n;
    let mean = 0;
    for (let i = 0; i < count; i++) {
      tmpC.setHex(surface.color[i]); // converts to linear light
      camCol[i * 3] = tmpC.r; camCol[i * 3 + 1] = tmpC.g; camCol[i * 3 + 2] = tmpC.b;
      mean += luminance(i);
    }
    mean = mean / n || 1;
    const nr = surface.normal;
    for (let i = 0; i < count; i++) {
      faceCamera(i, p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      tone[i] = THREE.MathUtils.clamp(0.25 + 1.5 * luminance(i) / mean, 0.25, 1.8);
      const lit = nr ? Math.max(0, nr[i * 3] * LIGHT.x + nr[i * 3 + 1] * LIGHT.y + nr[i * 3 + 2] * LIGHT.z) : 1;
      const depth = THREE.MathUtils.clamp((-p[i * 3 + 2] - near) / (far - near || 1), 0, 1);
      shade[i] = (0.55 + 0.45 * lit) * (1 - FOG * depth);
      edges[i] = surface.size ? surface.size[i] * 1.1 : cell;
    }
  }

  const luminance = (i) => 0.2126 * camCol[i * 3] + 0.7152 * camCol[i * 3 + 1] + 0.0722 * camCol[i * 3 + 2];

  /** Basis of a cube whose front face looks back at the camera (the origin), so no side faces show as seams. */
  function faceCamera(i, x, y, z) {
    const len = Math.hypot(x, y, z);
    const fx = len ? -x / len : 0, fy = len ? -y / len : 0, fz = len ? -z / len : 1;
    const rl = Math.hypot(fz, fx) || 1;
    const rx = fz / rl, rz = -fx / rl; // right = world up × front
    basis.set([rx, 0, rz, fy * rz, fz * rx - fx * rz, -fy * rx, fx, fy, fz], i * 9);
  }

  function skinColours(theme) {
    let a = skinCache.get(theme);
    if (a) return a;
    a = new Float32Array(budget * 3);
    const p = surface.pos, kind = surface.kind;
    const neon = theme === 'cyberpunk';
    for (let i = 0; i < count; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
      const outline = surface.edge ? surface.edge[i] : 0;
      let k;
      if (neon && outline) {
        tmpC.setHex(neonColor(x, y, z));
        k = NEON_GAIN; // above 1: glows
      } else {
        // seed 0: colours come in coherent ~10 cm patches, so the picture's own tones carry the shapes
        tmpC.setHex(skinColor(theme, kind[i], x, y, z, 0));
        k = tone[i] * shade[i] * (outline ? OUTLINE : 1);
        const mx = Math.max(tmpC.r, tmpC.g, tmpC.b);
        if (mx * k > 1) k = 1 / mx; // only neon may exceed 1, which would make it glow
      }
      a[i * 3] = tmpC.r * k; a[i * 3 + 1] = tmpC.g * k; a[i * 3 + 2] = tmpC.b * k;
    }
    skinCache.set(theme, a);
    return a;
  }

  /** Writes the rotation and size of instance i: its camera-facing basis, spun by (cs, sn) about its own up axis. */
  function orient(i, size, cs, sn) {
    const o = i * 16, b = i * 9;
    for (let a = 0; a < 3; a++) {
      const r = basis[b + a], f = basis[b + 6 + a];
      m[o + a] = (cs * r - sn * f) * size;
      m[o + 4 + a] = basis[b + 3 + a] * size;
      m[o + 8 + a] = (sn * r + cs * f) * size;
    }
  }

  function writeSettled(colSrc, scale) {
    const p = surface.pos;
    for (let i = 0; i < count; i++) {
      const o = i * 16, i3 = i * 3;
      orient(i, edges[i] * scale, 1, 0);
      m[o + 3] = 0; m[o + 7] = 0; m[o + 11] = 0;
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

  function hide() {
    mesh.visible = false;
    mesh.count = 0;
  }

  /** Ends the running morph's bookkeeping and returns it; the caller draws and then calls onDone. */
  function end() {
    const done = state;
    state = null;
    mg.current = done.name;
    mg.busy = false;
    return done;
  }

  const mg = {
    mesh,
    busy: false,
    current: 'reality',
    setSurface(s) {
      if (disposed) return;
      const done = state ? end() : null; // a remap mid-flight completes the running morph first
      surface = s;
      recompute();
      if (mg.current === 'reality') hide();
      else {
        mesh.count = count;
        mesh.visible = true;
        writeSettled(skinColours(mg.current), 1);
      }
      // last, so a show() from this callback already sees the new surface
      if (done && done.onDone) done.onDone();
    },
    show(theme, onDone) {
      if (mg.busy) return;
      if (theme === 'reality') { mg.dissolve(onDone); return; }
      if (!surface || count === 0 || theme === mg.current) { if (onDone) onDone(); return; }
      const dst = skinColours(theme);
      const src = mg.current === 'reality' ? camCol : skinColours(mg.current);
      start('morph', theme, src, dst, onDone);
    },
    dissolve(onDone) {
      if (mg.busy) return;
      if (mg.current === 'reality' || !surface || count === 0) {
        mg.current = 'reality';
        hide();
        if (onDone) onDone();
        return;
      }
      start('dissolve', 'reality', skinColours(mg.current), camCol, onDone);
    },
    /** Forgets the surface and hides the voxels; a running morph is abandoned without its callback. */
    clear() {
      if (disposed) return;
      state = null;
      surface = null;
      count = 0;
      skinCache.clear();
      mg.busy = false;
      mg.current = 'reality';
      hide();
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
        const edge = edges[i];
        if (dissolving) {
          orient(i, edge * (1 - e), 1, 0);
          m[o + 12] = pos[i3]; m[o + 13] = pos[i3 + 1]; m[o + 14] = pos[i3 + 2];
        } else {
          tmpFrom[0] = tmpTo[0] = pos[i3];
          tmpFrom[1] = tmpTo[1] = pos[i3 + 1];
          tmpFrom[2] = tmpTo[2] = pos[i3 + 2];
          vortexPoint(out, tmpFrom, tmpTo, center, e);
          const ang = (1 - e) * TWO_PI, cs = Math.cos(ang), sn = Math.sin(ang);
          orient(i, edge, cs, sn);
          m[o + 12] = out[0]; m[o + 13] = out[1]; m[o + 14] = out[2];
        }
        cols[i3] = fromCol[i3] + (toCol[i3] - fromCol[i3]) * e;
        cols[i3 + 1] = fromCol[i3 + 1] + (toCol[i3 + 1] - fromCol[i3 + 1]) * e;
        cols[i3 + 2] = fromCol[i3 + 2] + (toCol[i3 + 2] - fromCol[i3 + 2]) * e;
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      if (t >= TOTAL) {
        const done = end();
        if (done.name === 'reality') hide();
        else writeSettled(toCol, 1);
        if (done.onDone) done.onDone();
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      state = null;
      surface = null;
      count = 0;
      skinCache.clear();
      mg.busy = false;
      mg.current = 'reality';
      hide();
      scene.remove(mesh);
      geo.dispose();
      mat.dispose();
      mesh.dispose();
    },
  };
  return mg;
}
