import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { WORLDS } from './registry.js';
import { roomMaterials, shared } from './materials.js';
import { SCENES } from './scenes.js';

const DRACO = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/';
const MAPS = ['map', 'normalMap', 'roughnessMap', 'emissiveMap'];

/** Loads the detailed worlds and shows one at a time. A world that fails to load simply stays a cube world.
 *  `target`: what the page draws into; shaders are built for it in advance. */
export function createWorlds(scene, camera, renderer, target) {
  const gltf = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO));
  const textures = new THREE.TextureLoader();
  const ready = new Map(), pending = new Map(), failed = new Set();
  let shown = null;

  /** Reflections: the baked world photographed once from its middle. */
  function capture(group, at) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const s = new THREE.Scene();
    group.position.set(-at[0], -at[1], -at[2]);
    s.add(group);
    shared.uReveal.value = 1e6;
    const env = pmrem.fromScene(s, 0.01, 0.05, 150).texture;
    s.remove(group);
    group.position.set(0, 0, 0);
    pmrem.dispose();
    return env;
  }

  async function lightmap(url) {
    const t = await textures.loadAsync(url);
    t.flipY = false;
    t.channel = 1;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  async function build(name) {
    const cfg = WORLDS[name];
    const [file, main, amb, sky] = await Promise.all([gltf.loadAsync(cfg.glb), cfg.main && lightmap(cfg.main),
      cfg.amb && lightmap(cfg.amb), cfg.sky && textures.loadAsync(cfg.sky)]);
    const group = file.scene, data = group.userData;
    const level = { main: (data.mainScale || 0) * Math.PI * (cfg.mainLevel || 0), amb: (data.ambScale || 0) * Math.PI * (cfg.ambLevel || 0) };
    const uniforms = { uAmbMap: { value: amb || null }, uAmbLevel: { value: level.amb }, uMain: { value: 1 }, uDay: { value: 1 },
      uGust: { value: 0 }, uChannel: { value: 0 } };
    const meshes = [];
    group.traverse((o) => { if (o.isMesh) meshes.push(o); });
    const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const world = { name, cfg, group, meshes, uniforms, level, sky, envMap: null, light: 1, lightTo: 1, day: 1, dayTo: 1 };
    const make = SCENES[name];
    world.scene = make ? make(world, { renderer, camera }) : {};
    if (world.scene.backdrop) group.add(world.scene.backdrop);

    // First pass with plain lightmaps only, to photograph the reflections; meshes sharing a material share the variants.
    for (const m of meshes) {
      m.material.lightMap = m.geometry.attributes.uv1 ? main : null;
      m.material.lightMapIntensity = level.main;
      for (const k of MAPS) if (m.material[k]) m.material[k].anisotropy = aniso;
    }
    world.envMap = capture(group, cfg.probe);
    const variants = new Map();
    for (const m of meshes) {
      if (!variants.has(m.material)) variants.set(m.material, roomMaterials(m.material, uniforms, world.envMap));
      m.userData = variants.get(m.material);
    }
    world.materials = [...variants.values()].flatMap((v) => [v.solid, v.cut]);
    if (world.scene.extras) group.add(...world.scene.extras);
    // Compile both variants and upload textures now, not on the first visible frame.
    for (const v of ['solid', 'cut']) {
      for (const m of meshes) m.material = m.userData[v];
      // Shaders differ between drawing to the screen and into the effects chain; build the ones really used.
      renderer.setRenderTarget(target);
      const compiled = renderer.compileAsync(group, camera, scene);
      renderer.setRenderTarget(null);
      await compiled;
    }
    for (const mat of world.materials) for (const k of [...MAPS, 'lightMap']) if (mat[k]) renderer.initTexture(mat[k]);
    if (amb) renderer.initTexture(amb);
    return world;
  }

  return {
    get(name) { return ready.get(name) || null; },
    get shown() { return shown; },
    /** True while a detailed world is still on its way (neither ready nor failed). */
    waiting(name) { return !!WORLDS[name] && !ready.has(name) && !failed.has(name); },
    /** Resolves to the world, or null if it has no detailed room or could not be loaded. Never rejects. */
    load(name) {
      if (!WORLDS[name]) return Promise.resolve(null);
      if (!pending.has(name)) {
        pending.set(name, build(name).then((w) => { ready.set(name, w); return w; }, (err) => {
          failed.add(name);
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
    /** Uses a thing or carries out a verb ('on', 'off', 'open', 'close'). Returns false if this world cannot do that. */
    act(id, point) {
      if (!shown) return false;
      const w = shown;
      if (id === 'on' || id === 'off' || id === 'lights') {
        if (!w.cfg.main) return false;
        w.lightTo = id === 'lights' ? 1 - w.lightTo : id === 'on' ? 1 : 0;
        return true;
      }
      if (id === 'day') { w.dayTo = 1 - w.dayTo; return true; }
      return !!(w.scene.act && w.scene.act(id, point));
    },
    /** radius: the reveal sphere; Infinity once the whole room is in. */
    update(radius, dt, t, player) {
      if (!shown) return 1;
      const w = shown, ease = (a, b, s) => a + (b - a) * Math.min(1, dt * s);
      shared.uReveal.value = Math.min(radius, 1e6);
      shared.uTime.value = t;
      w.light = ease(w.light, w.lightTo, w.lightTo ? 5 : 9);
      w.day = ease(w.day, w.dayTo, 1.6);
      const flicker = 1 + w.cfg.flicker * (Math.sin(t * 7.3) * 0.5 + Math.sin(t * 12.7 + 1) * 0.3 + Math.sin(t * 3.1) * 0.2);
      w.uniforms.uMain.value = w.light;
      w.uniforms.uDay.value = 0.03 + 0.97 * w.day;
      w.uniforms.uAmbLevel.value = w.level.amb * (0.2 + 0.8 * w.day) * (1 + 2.4 * (1 - w.light)); // eyes adjust in the dark
      const v = radius === Infinity ? 'solid' : 'cut';
      for (const m of w.meshes) m.material = m.userData[v];
      for (const mat of w.materials) {
        mat.lightMapIntensity = w.level.main * w.light * flicker;
        mat.envMapIntensity = w.cfg.main ? 0.3 + 0.7 * w.light : 1;
      }
      if (w.scene.update) w.scene.update(dt, t, player);
      return w.light;
    },
  };
}
