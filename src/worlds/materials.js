import * as THREE from 'three';

/** Uniforms shared by every room material. */
export const shared = {
  uReveal: { value: 0 },
  uEdge: { value: new THREE.Color(0xffffff) },
  uTime: { value: 0 },
};

// The baked lightmap already holds all diffuse light, so the environment map adds reflections only,
// dimmed where the bake says the spot is dark (otherwise corners and gaps would shine).
const LIGHT_MAPS = THREE.ShaderChunk.lights_fragment_maps
  .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '')
  .replace(/#endif\s*$/, `
    #ifdef USE_LIGHTMAP
      radiance *= clamp(dot(lightMapIrradiance, vec3(0.3, 0.6, 0.1)) * 1.6, 0.12, 1.0);
    #endif
  #endif
`);

const REVEAL = /* glsl */`
  vec3 cell = (floor(vWorldAt * 2.0) + 0.5) * 0.5; // the same half-metre grid as the cubes
  float frontAt = uReveal - 0.9 + 0.5 * fract(sin(dot(cell, vec3(12.99, 78.23, 37.72))) * 43758.55);
  float behind = frontAt - distance(cell, vec3(0.0, 1.0, 0.0));
  if (behind < 0.0) discard;
`;

/** `revealing`: variant that can be cut away. It is slower (no early depth test), so it is only used meanwhile. */
function patch(mat, revealing) {
  const flame = mat.name === 'flame';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', LIGHT_MAPS);
    if (flame) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vFlame;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float ph = dot(floor(position * 6.0), vec3(1.7, 2.3, 3.1));
          float lick = uv.y * uv.y * 0.022;
          transformed.x += sin(uTime * 7.0 + ph) * lick;
          transformed.z += sin(uTime * 9.3 + ph * 1.7) * lick;
          vFlame = 0.85 + 0.15 * sin(uTime * 11.0 + ph) * sin(uTime * 4.7 + ph * 2.0);`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vFlame;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vFlame;');
    }
    if (revealing) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldAt;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvWorldAt = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldAt;\nuniform float uReveal;\nuniform vec3 uEdge;')
        .replace('#include <clipping_planes_fragment>', REVEAL)
        .replace('#include <opaque_fragment>',
          'outgoingLight += uEdge * 0.9 * (1.0 - smoothstep(0.0, 0.35, behind));\n#include <opaque_fragment>');
    }
  };
  mat.customProgramCacheKey = () => `room:${revealing}:${flame}`;
  return mat;
}

/** Prepares a loaded material; returns its two variants. */
export function roomMaterials(mat, { lightMap, envMap }) {
  mat.lightMap = lightMap;
  mat.envMap = envMap;
  const cut = mat.clone();
  return { solid: patch(mat, false), cut: patch(cut, true) };
}
