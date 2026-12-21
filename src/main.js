import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createRoom } from './transition.js';

const app = document.getElementById('app');

/** Registry: later tasks push (dt, t) => void functions here. */
const updaters = [];

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05050a);
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 0, 0);

// Lighting + voxel room
scene.add(new THREE.HemisphereLight(0xbcc8ff, 0x403020, 1.4));
const warm = new THREE.PointLight(0xffc890, 70, 0, 2);
warm.position.set(0, 3.2, -1);
scene.add(warm);
const fill = new THREE.PointLight(0x9fb4ff, 30, 0, 2);
fill.position.set(0, 1, 5);
scene.add(fill);

const room = createRoom(scene, 'minecraft');
updaters.push((dt) => room.update(dt));
window.__room = room; // console verification: __room.transitionTo('medieval')

let renderer, composer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  app.appendChild(renderer.domElement);

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight), 0.9, 0.6, 0.2));
  composer.addPass(new OutputPass());
} catch (err) {
  console.error(err);
  app.textContent = 'WebGL is not available in this browser.';
  app.style.display = 'flex';
  app.style.alignItems = 'center';
  app.style.justifyContent = 'center';
}

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h);
  composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  composer.setSize(w, h);
}

if (renderer) {
  window.addEventListener('resize', onResize);

  const clock = new THREE.Clock();
  let t = 0;
  const renderLoop = () => {
    requestAnimationFrame(renderLoop);
    const dt = Math.min(clock.getDelta(), 0.05);
    t += dt;
    // slow sinusoidal look-around drift
    camera.rotation.order = 'YXZ';
    camera.rotation.y = Math.sin(t * 0.15) * 0.5;
    camera.rotation.x = Math.sin(t * 0.11 + 1.3) * 0.12;
    for (const fn of updaters) fn(dt, t);
    composer.render(dt);
  };
  renderLoop();
}

