import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { WORLDS } from './registry.js';
import { roomMaterials, shared } from './materials.js';

const DRACO = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/';

/** Loads the detailed rooms and shows one at a time. A world that fails to load simply stays a cube world. */
export function createWorlds(scene, camera, renderer) {
  const draco = new DRACOLoader().setDecoderPath(DRACO);
  const gltf = new GLTFLoader().setDRACOLoader(draco);
  const textures = new THREE.TextureLoader();
  const ready = new Map(), pending = new Map();
  let shown = null;

  /** Reflections: the baked room photographed once from its middle. */
  function capture(group, at) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const s = new THREE.Scene();
    group.position.set(-at[0], -at[1], -at[2]);
    s.add(group);
    const tone = renderer.toneMapping;
    const env = pmrem.fromScene(s, 0.01, 0.05, 60).texture;
    renderer.toneMapping = tone;
    s.remove(group);
    group.position.set(0, 0, 0);
    pmrem.dispose();
    return env;
  }

  async function build(name) {
    const cfg = WORLDS[name];
    const [file, lightMap] = await Promise.all([gltf.loadAsync(cfg.glb), textures.loadAsync(cfg.lightmap)]);
    lightMap.flipY = false;
    lightMap.channel = 1;
    lightMap.colorSpace = THREE.SRGBColorSpace;
    const group = file.scene;
    const light = (group.userData.lightScale || 1) * Math.PI * cfg.brightness;
    const meshes = [];
    group.traverse((o) => { if (o.isMesh) meshes.push(o); });
    const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    for (const m of meshes) {
      m.material.lightMap = m.geometry.attributes.uv1 ? lightMap : null;
      m.material.lightMapIntensity = light;
      for (const k of ['map', 'normalMap', 'roughnessMap']) if (m.material[k]) m.material[k].anisotropy = aniso;
      m.matrixAutoUpdate = false;
    }
    const envMap = capture(group, cfg.probe);
    for (const m of meshes) {
      m.userData = roomMaterials(m.material, { lightMap: m.material.lightMap, envMap });
      m.updateMatrix();
    }
    const world = { name, cfg, group, meshes, light, envMap };
    // Compile both variants and upload textures now, not on the first visible frame.
    for (const v of ['solid', 'cut']) {
      for (const m of meshes) m.material = m.userData[v];
      await renderer.compileAsync(group, camera, scene);
    }
    for (const m of meshes) for (const k of ['map', 'normalMap', 'roughnessMap', 'lightMap'])
      if (m.material[k]) renderer.initTexture(m.material[k]);
    return world;
  }

  return {
    get(name) { return ready.get(name) || null; },
    /** Resolves to the world, or null if it has no detailed room or could not be loaded. Never rejects. */
    load(name) {
      if (!WORLDS[name]) return Promise.resolve(null);
      if (!pending.has(name)) {
        pending.set(name, build(name).then((w) => { ready.set(name, w); return w; }, (err) => {
          console.warn(`World "${name}" could not be loaded; keeping its cubes.`, err);
          return null;
        }));
      }
      return pending.get(name);
    },
    show(name) {
      shown = ready.get(name);
      shared.uEdge.value.setHex(shown.cfg.edge);
      scene.add(shown.group);
    },
    hide() {
      if (shown) scene.remove(shown.group);
      shown = null;
    },
    /** radius: the reveal sphere; Infinity once the whole room is in. */
    update(radius, t) {
      if (!shown) return;
      shared.uReveal.value = radius;
      shared.uTime.value = t;
      const v = radius === Infinity ? 'solid' : 'cut';
      const flicker = 1 + shown.cfg.flicker * (Math.sin(t * 7.3) * 0.5 + Math.sin(t * 12.7 + 1) * 0.3 + Math.sin(t * 3.1) * 0.2);
      for (const m of shown.meshes) {
        m.material = m.userData[v];
        m.material.lightMapIntensity = shown.light * flicker;
      }
    },
  };
}
