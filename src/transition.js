import * as THREE from 'three';
import { THEME_ORDER } from './themes.js';
import { buildTheme, VOXEL_COUNT, VOXEL_SIZE } from './voxels.js';

const MAX_DELAY = 0.8;
const FLIGHT = 2.2;
const TOTAL = MAX_DELAY + FLIGHT;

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
  d = {
    // One GPU buffer per theme, uploaded once; a cast only swaps which buffers are bound.
    pos: new THREE.InstancedBufferAttribute(pos, 3),
    col: new THREE.InstancedBufferAttribute(col, 3),
  };
  dataCache.set(name, d);
  return d;
}

/** Pre-build all theme data (call when idle) so transitions don't hitch. */
export function warm() { for (const n of THEME_ORDER) themeData(n); }

// Runs once per cube vertex. p, e, bulge: progress of this cube's flight; reveal: hand-over to the detailed room.
const VERTEX_HEAD = /* glsl */`
attribute vec3 aSrc, aDst, aSrcCol, aDstCol;
attribute vec2 aRnd; // delay, swell
uniform float uTime, uWaveT, uWaveAmp, uReveal;
varying vec3 vCube;
vec3 cubeAt; float cubeCos, cubeSin, cubeScale;
vec3 cubeSpin(vec3 v) { return vec3(v.x * cubeCos + v.z * cubeSin, v.y, -v.x * cubeSin + v.z * cubeCos); }
void placeCube() {
  float p = clamp((uTime - aRnd.x) / ${FLIGHT.toFixed(3)}, 0.0, 1.0);
  float q = -2.0 * p + 2.0;
  float e = p < 0.5 ? 4.0 * p * p * p : 1.0 - q * q * q * 0.5;
  vec3 src = aSrc;
  if (src.y < 0.0 && src.z > -30.0)
    src.y += (sin(src.x * 0.9 - uWaveT * 1.8) * 0.18 + sin(src.z * 0.7 + uWaveT * 1.3) * 0.14) * uWaveAmp;
  vec3 c = mix(src, aDst, e);
  float bulge = sin(3.14159265 * e);
  c.xz *= 1.0 + aRnd.y * bulge;
  float ang = (1.0 - e) * 6.2831853 * step(1e-6, p);
  cubeCos = cos(ang); cubeSin = sin(ang);
  cubeAt = cubeSpin(c);
  cubeAt.y += bulge * (aRnd.y - 0.8) * 2.0;
  cubeScale = smoothstep(uReveal - 1.2, uReveal, distance(cubeAt, vec3(0.0, 1.0, 0.0)));
  vCube = mix(aSrcCol, aDstCol, e);
}
`;

export function createRoom(scene, initial = 'minecraft') {
  const box = new THREE.BoxGeometry(VOXEL_SIZE * 0.96, VOXEL_SIZE * 0.96, VOXEL_SIZE * 0.96);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = box.index;
  geo.setAttribute('position', box.attributes.position);
  geo.setAttribute('normal', box.attributes.normal);
  geo.instanceCount = VOXEL_COUNT;

  const uniforms = { uTime: { value: 0 }, uWaveT: { value: 0 }, uWaveAmp: { value: 0 }, uReveal: { value: 0 } };
  const mat = new THREE.MeshLambertMaterial() /* matte cubes: about the same look as a rough PBR material, much cheaper */;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERTEX_HEAD)
      .replace('#include <beginnormal_vertex>', 'placeCube();\nvec3 objectNormal = cubeSpin(normal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = cubeAt + cubeSpin(position) * cubeScale;');
    // Colours above 1.0 (glow voxels) also feed the emissive term so they stay bright in shadow and bloom.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCube;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vCube;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float vm = max(vCube.r, max(vCube.g, vCube.b));
        totalEmissiveRadiance += vCube * (clamp(vm - 1.0, 0.0, 6.0) / max(vm, 1.0));`);
  };

  const rnd = new THREE.InstancedBufferAttribute(new Float32Array(VOXEL_COUNT * 2), 2);
  geo.setAttribute('aRnd', rnd);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);

  function bind(from, to) {
    const src = themeData(from), dst = themeData(to);
    geo.setAttribute('aSrc', src.pos); geo.setAttribute('aSrcCol', src.col);
    geo.setAttribute('aDst', dst.pos); geo.setAttribute('aDstCol', dst.col);
    uniforms.uTime.value = 0;
  }
  bind(initial, initial);

  let state = null;
  const room = {
    mesh,
    busy: false,
    current: initial,
    /** Cubes whose centre is within `r` of the room centre shrink to nothing; Infinity hides them all. */
    setReveal(r) {
      mesh.visible = r !== Infinity;
      if (mesh.visible) uniforms.uReveal.value = r;
    },
    transitionTo(name, onDone) {
      if (room.busy) return;
      if (name === room.current) { if (onDone) onDone(); return; }
      for (let i = 0; i < VOXEL_COUNT; i++) {
        rnd.array[i * 2] = Math.random() * MAX_DELAY;
        rnd.array[i * 2 + 1] = 0.3 + Math.random();
      }
      rnd.needsUpdate = true;
      bind(room.current, name);
      room.busy = true;
      state = { name, t: 0, onDone };
    },
    update(dt) {
      if (state) {
        state.t += dt;
        uniforms.uTime.value = state.t;
        if (state.t < TOTAL) return;
        const done = state;
        state = null;
        bind(done.name, done.name);
        uniforms.uWaveT.value = uniforms.uWaveAmp.value = 0;
        room.current = done.name;
        room.busy = false;
        if (done.onDone) done.onDone();
      } else if (room.current === 'ocean') {
        uniforms.uWaveT.value += dt;
        uniforms.uWaveAmp.value = Math.min(1, uniforms.uWaveT.value);
      }
    },
  };
  return room;
}
