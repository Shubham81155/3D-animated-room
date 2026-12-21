import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createRoom, warm } from './transition.js';
import { createOrb } from './orb.js';
import { PALETTES, nextTheme } from './themes.js';
import { createSilhouette } from './silhouette.js';
import { createIdleTimer } from './idle.js';
import { CAPTIONS, wordAt } from './captions.js';

const app = document.getElementById('app');
const captionEl = document.getElementById('caption');

/** Registry: later tasks push (dt, t) => void functions here. */
const updaters = [];

let renderer, composer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (err) {
  console.error(err);
  app.textContent = 'WebGL is not available in this browser.';
  app.style.display = 'flex';
  app.style.alignItems = 'center';
  app.style.justifyContent = 'center';
}

if (renderer) {
  try {
    start();
  } catch (err) {
    console.error(err);
    app.textContent = 'WebGL is not available in this browser.';
    app.style.display = 'flex';
    app.style.alignItems = 'center';
    app.style.justifyContent = 'center';
  }
}

function start() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05050a);
  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 200);
  camera.position.set(0, 0, 0);
  camera.rotation.order = 'YXZ';

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  app.appendChild(renderer.domElement);

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight), 0.55, 0.35, 0.85));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  composer.addPass(new OutputPass());

  // Lighting + voxel room
  scene.add(new THREE.HemisphereLight(0xbcc8ff, 0x403020, 0.6));
  const warm = new THREE.PointLight(0xffc890, 25, 0, 2);
  warm.position.set(0, 3.2, -1);
  scene.add(warm);
  const fill = new THREE.PointLight(0x9fb4ff, 8, 0, 2);
  fill.position.set(0, 1, 5);
  scene.add(fill);

  const room = createRoom(scene, 'minecraft');
  updaters.push((dt) => room.update(dt));
  window.__room = room; // console verification: __room.transitionTo('medieval')

  const orb = createOrb(scene, camera);
  orb.setColor(PALETTES[room.current].orb);
  updaters.push((dt, t) => orb.update(dt, t));

  const silhouette = createSilhouette(scene);
  updaters.push((dt, t) => silhouette.update(dt, t));
  const loopTimer = createIdleTimer(6);
  const autoTimer = createIdleTimer(4.5);

  // Per-scene clock: reset to 0 whenever a transition arrives at a theme.
  let sceneTime = 0;
  Object.defineProperty(window, '__sceneTime', { get: () => sceneTime });

  function trigger() {
    if (room.busy) return;
    const next = nextTheme(room.current);
    orb.setColor(PALETTES[next].orb);
    silhouette.show(false);
    room.transitionTo(next, () => {
      sceneTime = 0;
      if (next === 'cyberpunk') silhouette.show(true, 0xff2bd6);
    });
  }
  // Orb hit and tap-anywhere share one guarded trigger, so a tap on the orb fires exactly once.
  // (orb.hit(raycaster) is available for a future orb-only mode.)
  renderer.domElement.addEventListener('pointerdown', trigger);
  // Finale: 6s after the ocean completes (and no transition/tap in between), loop back via the same guarded trigger.
  updaters.push((dt) => {
    if (loopTimer.tick(dt, !room.busy && room.current === 'ocean')) trigger();
  });
  // Auto-advance through the non-ocean scenes; a click triggers early (room.busy guards double-fire).
  updaters.push((dt) => {
    if (autoTimer.tick(dt, !room.busy && room.current !== 'ocean')) trigger();
  });

  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    const portrait = w / h < 1;
    camera.aspect = w / h;
    camera.fov = portrait ? 85 : 70;
    camera.position.z = portrait ? 2.5 : 0;
    orb.setOffsetX(portrait ? 0.55 : 0.9);
    orb.setOffsetY(portrait ? 0.65 : 0.15);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    composer.setSize(w, h);
  }
  window.addEventListener('resize', onResize);
  onResize();
  setTimeout(warm, 500);

  const clock = new THREE.Clock();
  let t = 0;
  const renderLoop = () => {
    requestAnimationFrame(renderLoop);
    const dt = Math.min(clock.getDelta(), 0.1);
    t += dt;
    sceneTime += dt;
    // slow sinusoidal look-around drift
    camera.rotation.y = Math.sin(t * 0.15) * (camera.aspect < 1 ? 0.25 : 0.35);
    camera.rotation.x = Math.sin(t * 0.11 + 1.3) * 0.12;
    for (const fn of updaters) fn(dt, t);
    const word = wordAt(CAPTIONS[room.current], sceneTime);
    if (captionEl.textContent !== word) captionEl.textContent = word;
    composer.render(dt);
  };
  renderLoop();
}
