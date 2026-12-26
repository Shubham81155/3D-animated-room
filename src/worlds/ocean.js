import * as THREE from 'three';
import { shared } from './materials.js';

export const WATER_Y = -1.2;
const SKY_SCALE = 16.0; // blender/ocean.py stores the cube root of the sky divided by this
const SUN_U = 0.6037, SUN_V = 0.5127; // where the sun is in the sky picture
const SUN = new THREE.Vector3(6, 0.9, -34).normalize();
// direction x, z; steepness; wavelength (m); speed factor
const WAVES = [[0.25, 1, 0.050, 11, 1], [-0.7, 0.8, 0.045, 6.3, 1.05], [0.9, 0.5, 0.040, 3.7, 1.1], [-0.2, 1, 0.035, 2.1, 1.2], [1, -0.3, 0.03, 1.25, 1.25]]
  .map(([x, z, s, l, f]) => { const n = Math.hypot(x, z), k = Math.PI * 2 / l; return [x / n, z / n, k, s / k * 2.2, Math.sqrt(9.8 * k) * f]; });

export function waveHeight(x, z, t) {
  let y = 0;
  for (const [dx, dz, k, a, w] of WAVES) y += a * Math.sin((dx * x + dz * z) * k - w * t);
  return y;
}

const glslWaves = WAVES.map((w) => `wave(p, vec2(${w[0].toFixed(5)}, ${w[1].toFixed(5)}), ${w[2].toFixed(5)}, ${w[3].toFixed(5)}, ${w[4].toFixed(5)}, h, g);`).join('\n');
const RINGS = 8;

const COMMON = /* glsl */`
uniform sampler2D uSky; uniform vec3 uSun; uniform float uTime, uReveal;
vec3 skyAt(vec3 d) {
  float turn = ${(SUN_U - Math.atan2(SUN.z, SUN.x) / (Math.PI * 2)).toFixed(6)};
  vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + turn, asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5 + ${(SUN_V - 0.5 - Math.asin(SUN.y) / Math.PI).toFixed(6)});
  uv.y = max(uv.y, 0.502);
  vec3 c = pow(textureLod(uSky, uv, 0.0).rgb, vec3(3.0)) * ${SKY_SCALE.toFixed(1)};
  float s = max(dot(d, uSun), 0.0);
  float l = dot(c, vec3(0.3, 0.6, 0.1)), low = exp(-max(d.y, 0.0) * 5.0);
  c = max(mix(vec3(l), c, 1.7), 0.0) * mix(vec3(0.62, 0.60, 0.80), vec3(1.10, 0.62, 0.48), low); // deeper dusk: violet above, ember at the horizon
  c = c * 0.30 / (1.0 + l * 0.22);
  return c + vec3(1.0, 0.34, 0.12) * (pow(s, 24.0) * 0.16 + pow(s, 400.0) * 0.5) + vec3(1.0, 0.62, 0.30) * smoothstep(0.9990, 0.9993, s) * 5.0;
}`;

/** The sea: moving waves with real sky reflections, foam, and rings where it is touched. */
export function createOcean(world, { camera }) {
  world.sky.wrapS = THREE.RepeatWrapping;
  world.sky.generateMipmaps = false;
  world.sky.minFilter = THREE.LinearFilter;
  const rings = Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -100, 0));
  const uniforms = { uSky: { value: world.sky }, uSun: { value: SUN }, uTime: shared.uTime, uReveal: shared.uReveal,
    uRings: { value: rings }, uAt: { value: new THREE.Vector2() } };

  const dome = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 20), new THREE.ShaderMaterial({ uniforms, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: COMMON + 'varying vec3 vD; void main() { gl_FragColor = vec4(skyAt(normalize(vD)) * smoothstep(4.0, 40.0, uReveal), 1.0); }' }));
  dome.frustumCulled = false;
  dome.renderOrder = -1;

  // Fine triangles near you, coarse towards the horizon.
  const plane = new THREE.PlaneGeometry(2, 2, 150, 150);
  const p = plane.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), r = Math.max(Math.abs(x), Math.abs(y)), s = (0.12 * r + 0.88 * r ** 4) * 118 / (r || 1);
    p.setXYZ(i, x * s, 0, -y * s);
  }
  const water = new THREE.Mesh(plane, new THREE.ShaderMaterial({ uniforms,
    vertexShader: /* glsl */`
      uniform float uTime; uniform vec2 uAt; uniform vec4 uRings[${RINGS}]; varying vec3 vWorldAt; varying float vH;
      void wave(vec2 p, vec2 d, float k, float a, float w, inout float h, inout vec2 g) { h += a * sin(dot(d, p) * k - w * uTime); }
      void main() {
        vec2 p = position.xz + uAt; float h = 0.0; vec2 g = vec2(0.0);
        ${glslWaves}
        float far = smoothstep(70.0, 25.0, length(position.xz));
        h *= far;
        for (int i = 0; i < ${RINGS}; i++) {
          float age = uTime - uRings[i].z, d = distance(p, uRings[i].xy);
          h += uRings[i].w * 0.10 * sin(d * 7.0 - age * 11.0) * exp(-abs(d - age * 1.6) * 1.8 - age * 0.9);
        }
        vH = h; vWorldAt = vec3(p.x, ${WATER_Y.toFixed(2)} + h, p.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorldAt, 1.0);
      }`,
    fragmentShader: COMMON + /* glsl */`
      uniform vec4 uRings[${RINGS}]; varying vec3 vWorldAt; varying float vH;
      void wave(vec2 p, vec2 d, float k, float a, float w, inout float h, inout vec2 g) { g += d * k * a * cos(dot(d, p) * k - w * uTime); }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec3 cell = (floor(vWorldAt * 2.0) + 0.5) * 0.5;
        float behind = uReveal - 0.9 + 0.5 * hash(cell.xz) - length(cell.xz);
        if (behind < 0.0) discard;
        vec2 p = vWorldAt.xz; float h = 0.0; vec2 g = vec2(0.0);
        ${glslWaves}
        float dist = distance(cameraPosition, vWorldAt), near = 1.0 / (1.0 + dist * dist * 0.004);
        // small chop, from the slope of drifting noise
        vec2 q = p * 2.6 + vec2(uTime * 0.5, uTime * 0.35), r = p * 6.3 - vec2(uTime * 0.6, -uTime * 0.8);
        float e = 0.12, n0 = noise(q), m0 = noise(r);
        g += (vec2(noise(q + vec2(e, 0.0)), noise(q + vec2(0.0, e))) - n0) / e * 0.10 * near;
        g += (vec2(noise(r + vec2(e, 0.0)), noise(r + vec2(0.0, e))) - m0) / e * 0.06 * near;
        for (int i = 0; i < ${RINGS}; i++) {
          vec2 d = p - uRings[i].xy; float l = length(d) + 1e-3, age = uTime - uRings[i].z;
          g += d / l * uRings[i].w * 0.6 * cos(l * 7.0 - age * 11.0) * exp(-abs(l - age * 1.6) * 1.8 - age * 0.9);
        }
        g *= mix(0.35, 1.0, near);
        vec3 N = normalize(vec3(-g.x, 1.0, -g.y)), V = normalize(cameraPosition - vWorldAt);
        vec3 R = reflect(-V, N); R.y = abs(R.y);
        float F = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 deep = vec3(0.006, 0.028, 0.050), glow = vec3(0.012, 0.11, 0.12);
        float back = pow(max(dot(-V, uSun), 0.0), 3.0);
        vec3 body = deep + glow * (0.18 + max(vH, 0.0) * 0.9) * (0.35 + back);
        vec3 c = mix(body, skyAt(normalize(R)), F);
        float foam = smoothstep(0.30, 0.52, vH + (noise(p * 3.1 + uTime * 0.2) - 0.5) * 0.35) * noise(p * 9.0 - uTime * 0.3) * near;
        c += vec3(0.95, 0.72, 0.66) * foam * 0.5;
        vec3 flatV = normalize(vec3(-V.x, 0.004, -V.z));
        c = mix(c, skyAt(flatV), smoothstep(45.0, 115.0, dist));
        c += vec3(1.0, 0.55, 0.35) * 0.9 * (1.0 - smoothstep(0.0, 0.5, behind));
        gl_FragColor = vec4(c, 1.0);
      }` }));
  water.frustumCulled = false;

  const buoy = world.group.getObjectByName('prop_buoy'), beacon = world.group.getObjectByName('prop_beacon');
  const at = { x: -4.5, z: -9 };
  let next = 0, kick = 0, blink = 1, walked = 0, last = null;
  function ring(x, z, strength) {
    rings[next].set(x, z, shared.uTime.value, strength);
    next = (next + 1) % RINGS;
  }
  return {
    backdrop: dome,
    extras: [water],
    act(id, point) {
      if (id === 'water') { ring(point.x, point.z, 1); return true; }
      if (id === 'buoy') { kick = 1; blink = 3; ring(at.x, at.z, 1.3); return true; }
      return false;
    },
    update(dt, t, player) {
      uniforms.uAt.value.set(player.x, player.z);
      dome.position.set(camera.position.x, 0, camera.position.z);
      if (last) walked += Math.hypot(player.x - last.x, player.z - last.z);
      last = { x: player.x, z: player.z };
      if (walked > 1.1) { walked = 0; ring(player.x, player.z, 0.45); } // your own wake
      kick = Math.max(0, kick - dt * 0.4);
      blink += (1 - blink) * Math.min(1, dt * 0.6);
      const e = 0.8, h = waveHeight(at.x, at.z, t);
      for (const o of [buoy, beacon]) {
        if (!o) continue;
        o.position.set(at.x, WATER_Y - 0.95 + h, at.z);
        o.rotation.z = -(waveHeight(at.x + e, at.z, t) - h) / e * 0.9 + kick * 0.35 * Math.sin(t * 5);
        o.rotation.x = (waveHeight(at.x, at.z + e, t) - h) / e * 0.9 + kick * 0.25 * Math.sin(t * 4.1);
      }
      world.uniforms.uMain.value = (Math.sin(t * 2.6) > 0.55 ? 1.6 : 0.08) * blink;
    },
  };
}
