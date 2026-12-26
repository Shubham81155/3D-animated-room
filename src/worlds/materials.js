import * as THREE from 'three';

/** Uniforms shared by every room material. */
export const shared = {
  uReveal: { value: 0 },
  uEdge: { value: new THREE.Color(0xffffff) },
  uTime: { value: 0 },
};

// Glowing materials that go out with the main light, and ones that follow the ambient light.
const SWITCHED = /^(flame|lamp|neon_|beacon)/;
const DAYLIT = /^sky$/;
const CLOTH = /^(tapestry|banner)$/;

// The baked lightmaps already hold all diffuse light, so the environment map adds reflections only,
// dimmed where the bake says the spot is dark (otherwise corners and gaps would shine).
const LIGHT_MAPS = THREE.ShaderChunk.lights_fragment_maps
  .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', `
    #ifndef USE_LIGHTMAP
      iblIrradiance += getIBLIrradiance( geometryNormal );
    #endif`)
  .replace('irradiance += lightMapIrradiance;', `
    lightMapIrradiance += texture2D(uAmbMap, vLightMapUv).rgb * uAmbLevel;
    irradiance += lightMapIrradiance;`)
  .replace(/#endif\s*$/, `
    #ifdef USE_LIGHTMAP
      radiance *= clamp(dot(lightMapIrradiance, vec3(0.3, 0.6, 0.1)) * 1.6, 0.12, 1.0);
    #endif
  #endif
`);

/** GLSL: how far this point is behind the reveal front; negative means not revealed yet. Needs `vWorldAt`. */
export const REVEAL_BEHIND = /* glsl */`
  vec3 cell = (floor(vWorldAt * 2.0) + 0.5) * 0.5; // the same half-metre grid as the cubes
  float frontAt = uReveal - 0.9 + 0.5 * fract(sin(dot(cell, vec3(12.99, 78.23, 37.72))) * 43758.55);
  float behind = frontAt - distance(cell, vec3(0.0, 1.0, 0.0));
`;

const add = (src, chunk, code) => src.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);

/** `revealing`: variant that can be cut away. It is slower (no early depth test), so it is only used meanwhile. */
function patch(mat, uniforms, revealing) {
  const flame = mat.name === 'flame', cloth = CLOTH.test(mat.name), screen = mat.name === 'screen';
  const level = SWITCHED.test(mat.name) ? 'uMain' : DAYLIT.test(mat.name) ? 'uDay' : '';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, uniforms);
    let v = add(shader.vertexShader, 'common', 'uniform float uTime, uGust;\nvarying float vFlame;\nvarying vec2 vPlain;');
    let f = add(shader.fragmentShader, 'common', 'uniform float uTime, uMain, uDay, uChannel, uAmbLevel;\nuniform sampler2D uAmbMap;\nvarying float vFlame;\nvarying vec2 vPlain;');
    v = add(v, 'begin_vertex', 'vFlame = 1.0; vPlain = uv;');
    // glTF turns v upside down: 0 is the tip of a flame and the top edge of a cloth
    if (flame) {
      v = add(v, 'begin_vertex', `
        float ph = dot(floor(position * 6.0), vec3(1.7, 2.3, 3.1));
        float tip = 1.0 - uv.y, lick = tip * tip * 0.024;
        transformed.x += sin(uTime * 7.0 + ph) * lick;
        transformed.z += sin(uTime * 9.3 + ph * 1.7) * lick;
        vFlame = 0.85 + 0.15 * sin(uTime * 11.0 + ph) * sin(uTime * 4.7 + ph * 2.0);`);
    }
    if (cloth) {
      v = add(v, 'begin_vertex', `
        float hang = uv.y * uv.y;
        transformed += objectNormal * hang * (0.015 + 0.10 * uGust) * (1.0 + sin(uTime * (1.1 + 3.0 * uGust) + uv.x * 7.0 + position.x + position.z));`);
    }
    f = f.replace('#include <lights_fragment_maps>', LIGHT_MAPS);
    f = add(f, 'emissivemap_fragment', 'totalEmissiveRadiance *= vFlame;' + (level ? `\ntotalEmissiveRadiance *= ${level};` : ''));
    if (screen) {
      f = add(f, 'emissivemap_fragment', /* glsl */`
        vec2 q = vec2(vPlain.x, 1.0 - vPlain.y);
        float ch = mod(uChannel, 4.0), T = uTime;
        vec3 pic = vec3(0.0);
        if (ch < 0.5) { // scrolling code
          vec2 g = vec2(floor(q.x * 46.0), floor(q.y * 22.0 + floor(T * 3.0)));
          float len = fract(sin(g.y * 91.7) * 437.5) * 34.0 + 6.0;
          float on = step(g.x, len) * step(3.0 + mod(g.y, 3.0) * 2.0, g.x) * step(0.22, fract(sin(dot(g, vec2(12.9, 78.2))) * 4375.5));
          vec2 c = fract(vec2(q.x * 46.0, q.y * 22.0));
          pic = mix(vec3(0.1, 0.9, 1.0), vec3(1.0, 0.25, 0.6), step(0.72, fract(sin(g.y * 17.3) * 91.0))) * on * step(0.25, c.y) * step(c.x, 0.8);
        } else if (ch < 1.5) { // waveform
          float w = 0.5 + 0.28 * sin(q.x * 14.0 + T * 3.0) * sin(q.x * 5.0 - T);
          pic = vec3(0.1, 1.0, 0.6) * smoothstep(0.03, 0.0, abs(q.y - w)) + vec3(0.0, 0.10, 0.09) * (step(0.95, fract(q.x * 12.0)) + step(0.93, fract(q.y * 7.0)));
        } else if (ch < 2.5) { // sunset grid
          float h = 0.42;
          float d = max(h - q.y, 0.002);
          pic = q.y > h ? mix(vec3(0.9, 0.12, 0.5), vec3(0.06, 0.02, 0.2), (q.y - h) * 1.8) : vec3(0.02, 0.0, 0.06)
            + vec3(0.9, 0.1, 0.8) * max(smoothstep(0.93, 1.0, fract(0.09 / d + T * 0.8)), smoothstep(0.93, 1.0, fract((q.x - 0.5) * 0.9 / (d + 0.08))));
          float s = distance(q * vec2(1.8, 1.0), vec2(0.9, 0.55));
          if (s < 0.22 && q.y > h) pic = mix(vec3(1.0, 0.2, 0.4), vec3(1.0, 0.8, 0.3), (q.y - h) * 3.0) * step(0.25, fract(q.y * 22.0));
        } else { // plasma
          float p = sin(q.x * 9.0 + T) + sin(q.y * 7.0 - T * 1.3) + sin((q.x + q.y) * 8.0 + T * 0.7);
          pic = 0.5 + 0.5 * cos(p + vec3(0.0, 2.1, 4.2));
        }
        totalEmissiveRadiance = pic * (0.85 + 0.15 * sin(q.y * 500.0)) * 1.5;`);
    }
    if (revealing) {
      v = add(add(v, 'common', 'varying vec3 vWorldAt;'), 'project_vertex', 'vWorldAt = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      f = add(f, 'common', 'varying vec3 vWorldAt;\nuniform float uReveal;\nuniform vec3 uEdge;')
        .replace('#include <clipping_planes_fragment>', REVEAL_BEHIND + 'if (behind < 0.0) discard;')
        .replace('#include <opaque_fragment>',
          'outgoingLight += uEdge * 0.9 * (1.0 - smoothstep(0.0, 0.35, behind));\n#include <opaque_fragment>');
    }
    shader.vertexShader = v;
    shader.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `room:${revealing}:${flame}:${cloth}:${screen}:${level}`;
  return mat;
}

/** Prepares a loaded material; returns its two variants. */
export function roomMaterials(mat, uniforms, envMap) {
  mat.envMap = envMap;
  const cut = mat.clone();
  return { solid: patch(mat, uniforms, false), cut: patch(cut, uniforms, true) };
}
