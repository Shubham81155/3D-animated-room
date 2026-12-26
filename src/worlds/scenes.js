import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { shared } from './materials.js';
import { createOcean } from './ocean.js';

/** A hinged lid: a `prop_lid` node in the world file, its origin on the hinge. */
function lid(group, angle = -1.75) {
  const node = group.getObjectByName('prop_lid');
  let open = false, k = 0, v = 0;
  return {
    set(on) { open = on; },
    toggle() { open = !open; },
    update(dt) { // a damped spring, so it drops shut and bounces a little when it opens
      v += ((open ? 1 : 0) - k) * 60 * dt - v * 9 * dt;
      k = Math.max(0, k + v * dt);
      if (k === 0 && v < 0) v *= -0.25;
      if (node) node.rotation.x = angle * k;
    },
  };
}

const lidAct = (l) => (id) => {
  if (id === 'lid') l.toggle();
  else if (id === 'open' || id === 'close') l.set(id === 'open');
  else return false;
  return true;
};

function cabin(world) {
  const l = lid(world.group);
  return { act: lidAct(l), update: (dt) => l.update(dt) };
}

function hall(world) {
  const l = lid(world.group), open = lidAct(l);
  let gust = 0;
  return {
    act(id) {
      if (id === 'cloth') { gust = 1; return true; }
      return open(id);
    },
    update(dt) {
      l.update(dt);
      gust = Math.max(0, gust - dt * 0.35);
      world.uniforms.uGust.value = gust;
    },
  };
}

// ---------------------------------------------------------------- neon apartment
const QUAD_VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

/** Puddles: a mirror image of the room, added onto the baked floor where it is wet. */
function wetFloor(world, renderer) {
  const floor = world.meshes.find((m) => m.material.name === 'floor');
  const mirror = new Reflector(new THREE.PlaneGeometry(13, 13), {
    textureWidth: 768, textureHeight: 432, multisample: 0, clipBias: 0.002,
    shader: {
      name: 'WetFloor',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uBump: { value: null }, uTime: { value: 0 }, uReveal: { value: 0 } },
      vertexShader: /* glsl */`
        uniform mat4 textureMatrix; varying vec4 vProj; varying vec3 vWorldAt;
        void main() { vProj = textureMatrix * vec4(position, 1.0); vWorldAt = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse, uBump; uniform float uTime, uReveal; varying vec4 vProj; varying vec3 vWorldAt;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec2 p = vWorldAt.xz;
          float n = noise(p * 0.55) * 0.65 + noise(p * 1.7 + 9.0) * 0.35;
          float wet = smoothstep(0.40, 0.58, n);
          vec3 b = texture2D(uBump, p / 3.2).xyz * 2.0 - 1.0;
          vec2 uv = vProj.xy / vProj.w + b.xy * mix(0.035, 0.004, wet);
          float r = mix(0.016, 0.0022, wet); // damp concrete blurs, puddles are sharp
          // four samples scattered differently at every pixel: a smooth smear instead of repeated outlines
          vec3 c = vec3(0.0);
          for (int i = 0; i < 4; i++) {
            float a = hash(gl_FragCoord.xy + float(i) * 17.0), s = (float(i) + a) * 0.5 - 1.0;
            c += min(texture2D(tDiffuse, uv + vec2((a - 0.5) * r, s * r * 2.6)).rgb, 4.0) * 0.25;
          }
          vec3 v = normalize(cameraPosition - vWorldAt);
          float fresnel = 0.06 + 0.94 * pow(1.0 - max(v.y, 0.0), 3.0);
          float shown = step(length(vWorldAt - vec3(0.0, 1.0, 0.0)), uReveal - 1.0);
          gl_FragColor = vec4(min(c, 6.0) * fresnel * mix(0.30, 0.95, wet) * shown, 1.0);
        }`,
    },
  });
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.y = -2.492;
  const m = mirror.material;
  m.transparent = true; m.blending = THREE.AdditiveBlending; m.depthWrite = false;
  m.uniforms.uBump.value = floor.material.normalMap;
  m.uniforms.uReveal = shared.uReveal;
  return mirror;
}

/** Rain: falling streaks outside, and drops running down the glass. */
function rain() {
  const N = 700, geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const seed = new Float32Array(N * 4);
  for (let i = 0; i < N * 4; i++) seed[i] = Math.random();
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  geo.instanceCount = N;
  const opts = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
  const fall = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...opts, uniforms: { uTime: shared.uTime, uReveal: shared.uReveal },
    vertexShader: /* glsl */`
      attribute vec4 aSeed; uniform float uTime, uReveal; varying float vA;
      void main() {
        float z = -7.4 - aSeed.z * 7.0, sp = 11.0 + aSeed.w * 5.0;
        float y = 9.0 - mod(uTime * sp + aSeed.y * 20.0, 20.0);
        vec3 p = vec3((aSeed.x - 0.5) * 22.0 + y * 0.04, y, z);
        p.x += position.x * 0.007; p.y += position.y * 0.55;
        vA = position.y * step(9.0, uReveal);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: 'varying float vA; void main() { gl_FragColor = vec4(vec3(0.35, 0.42, 0.60) * 0.5 * vA, 1.0); }' }));
  fall.frustumCulled = false;
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(11, 5), new THREE.ShaderMaterial({ ...opts,
    uniforms: { uTime: shared.uTime, uReveal: shared.uReveal }, vertexShader: QUAD_VERTEX,
    fragmentShader: /* glsl */`
      uniform float uTime, uReveal; varying vec2 vUv;
      vec3 h3(vec2 p) { return fract(sin(vec3(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)), dot(p, vec2(419.2, 371.9)))) * 43758.5); }
      float layer(vec2 p, float t, out vec2 tilt) {
        vec2 g = vec2(1.0, 0.22); vec2 id0 = floor(p / g);
        p.y += t * (0.25 + 0.5 * h3(vec2(id0.x, 3.0)).x);
        vec2 id = floor(p / g), f = (fract(p / g) - 0.5) * vec2(1.0, 4.5);
        vec3 r = h3(id);
        float x = (r.x - 0.5) * 0.7 + sin(p.y * 6.0 + r.y * 6.0) * 0.06;
        vec2 d = f - vec2(x, (r.z - 0.5) * 2.0);
        float drop = smoothstep(0.13, 0.05, length(d)) * step(0.45, r.y);
        float trail = smoothstep(0.05, 0.01, abs(d.x)) * smoothstep(0.0, 0.3, d.y) * smoothstep(2.4, 0.3, d.y) * step(0.45, r.y) * 0.35;
        tilt = d * 8.0;
        return drop + trail;
      }
      void main() {
        vec2 p = vUv * vec2(11.0, 5.0), t1, t2;
        float a = layer(p * 3.2, uTime, t1), b = layer(p * 6.5 + 40.0, uTime * 0.7, t2) * 0.6;
        float lit = 0.35 + 0.65 * smoothstep(-0.6, 0.9, -(t1.y * a + t2.y * b));
        vec3 c = mix(vec3(1.0, 0.25, 0.6), vec3(0.2, 0.8, 1.0), vUv.x);
        gl_FragColor = vec4(c * (a + b) * lit * 0.55 * step(9.0, uReveal), 1.0);
      }` }));
  pane.position.set(0, 1.5, -6.66);
  return [fall, pane];
}

function apartment(world, { renderer }) {
  let glitch = 0;
  return {
    extras: [wetFloor(world, renderer), ...rain()],
    act(id) {
      if (id !== 'screen') return false;
      world.uniforms.uChannel.value++;
      glitch = 0.35;
      return true;
    },
    update(dt, t) {
      glitch = Math.max(0, glitch - dt);
      // the odd electrical dropout
      const buzz = Math.sin(t * 2.3) * Math.sin(t * 9.1) * Math.sin(t * 0.7) > 0.86 ? 0.55 : 1;
      world.uniforms.uMain.value *= glitch > 0 && Math.sin(t * 90) > 0 ? 0.7 : buzz;
    },
  };
}

export const SCENES = { minecraft: cabin, medieval: hall, cyberpunk: apartment, ocean: createOcean };
