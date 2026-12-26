import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createRoom, warm } from './transition.js';
import { createOrb } from './orb.js';
import { PALETTES, nextTheme, prevTheme } from './themes.js';
import { BOUNDS, stepPlayer, clampToBounds } from './player.js';
import { createSilhouette } from './silhouette.js';
import { CAPTIONS, wordAt } from './captions.js';
import { createGovernor } from './quality.js';

const app = document.getElementById('app');
const captionEl = document.getElementById('caption');

/** Registry: later tasks push (dt, t) => void functions here. */
const updaters = [];

// Eye heights (world y). Room floor surface is y=-2.5 (voxels.js FLOOR_Y -3, floor cell top), so 1.6 above = -0.9.
// Ocean surface peaks near y -0.3 (base -2.6 + terrace up to ~1.75 + wave 0.32), so stand higher there.
const EYE = { room: -0.9, ocean: 1.0 };
const SPEED = 3.0, LOOK = 0.0022, TOUCH_LOOK = 0.005;
// Resolution scale per quality level; the governor steps down when frames run slow.
const SCALES = [1, 0.85, 0.7, 0.55];
const player = { x: 0, z: 0, yaw: 0, pitch: 0 };
window.__player = player;

let renderer, composer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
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
  camera.position.set(0, EYE.room, 0);
  camera.rotation.order = 'YXZ';

  app.appendChild(renderer.domElement);

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.35, 0.85);
  const bloomSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSize(w / 2, h / 2); // a blur needs no full resolution
  composer.addPass(bloom);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  composer.addPass(new OutputPass());

  // Lighting + voxel room
  scene.add(new THREE.HemisphereLight(0xbcc8ff, 0x403020, 0.6));
  const warmLight = new THREE.PointLight(0xffc890, 25, 0, 2);
  warmLight.position.set(0, 3.2, -1);
  scene.add(warmLight);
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

  // Per-scene clock: reset to 0 whenever a transition arrives at a theme.
  let sceneTime = 0;
  Object.defineProperty(window, '__sceneTime', { get: () => sceneTime });

  const hintEl = document.getElementById('hint');
  let hinted = true, activity = false, activeTime = 0;
  function cast(next) {
    if (room.busy) return;
    if (hinted && hintEl) { hinted = false; hintEl.style.opacity = '0'; }
    orb.setColor(PALETTES[next].orb);
    silhouette.show(false);
    room.transitionTo(next, () => {
      sceneTime = 0;
      clampToBounds(player, BOUNDS[next]);
      if (next === 'cyberpunk') silhouette.show(true, 0xff2bd6);
    });
  }
  const castNext = () => cast(nextTheme(room.current));
  const castPrev = () => cast(prevTheme(room.current));

  // ---- input ----
  const touch = matchMedia('(pointer: coarse)').matches;
  if (hintEl) hintEl.textContent = touch
    ? 'Drag to look and move \u00b7 tap the orb button'
    : 'Drag to look \u00b7 WASD move \u00b7 Click or E cast orb \u00b7 Q go back \u00b7 F mouse-lock';
  const canvas = renderer.domElement;
  const keys = Object.create(null);
  const input = { fx: 0, fz: 0 };
  const stick = { id: -1, x0: 0, y0: 0, x: 0, y: 0 }; // left-half drag
  const look = { id: -1, x: 0, y: 0 }; // right-half drag
  const locked = () => document.pointerLockElement === canvas;

  function turn(dx, dy, k) {
    activity = true;
    player.yaw -= dx * k;
    player.pitch = Math.max(-1.2, Math.min(1.2, player.pitch - dy * k));
  }
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.repeat) return;
    if (e.code === 'KeyE') castNext();
    else if (e.code === 'KeyQ') castPrev();
    else if (e.code === 'KeyF' && !touch) {
      if (locked()) document.exitPointerLock();
      else { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (err) { /* ignore */ } }
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  document.addEventListener('mousemove', (e) => { if (locked()) { turn(e.movementX, e.movementY, LOOK); activity = true; } });

  const drag = { id: -1, x0: 0, y0: 0, x: 0, y: 0, moved: false }; // mouse drag-look
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') {
      if (locked()) { castNext(); return; }
      drag.id = e.pointerId; drag.x0 = drag.x = e.clientX; drag.y0 = drag.y = e.clientY; drag.moved = false;
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (e.clientX < window.innerWidth / 2) {
      if (stick.id < 0) { stick.id = e.pointerId; stick.x0 = stick.x = e.clientX; stick.y0 = stick.y = e.clientY; }
    } else if (look.id < 0) { look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; }
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId === drag.id) {
      if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 5) drag.moved = true;
      if (drag.moved) { turn(e.clientX - drag.x, e.clientY - drag.y, LOOK); activity = true; }
      drag.x = e.clientX; drag.y = e.clientY;
      return;
    }
    if (e.pointerId === stick.id) { stick.x = e.clientX; stick.y = e.clientY; }
    else if (e.pointerId === look.id) {
      turn(e.clientX - look.x, e.clientY - look.y, TOUCH_LOOK);
      look.x = e.clientX; look.y = e.clientY;
    }
  });
  const endPointer = (e) => {
    if (e.pointerId === drag.id) {
      drag.id = -1;
      if (e.type === 'pointerup' && !drag.moved) castNext();
      return;
    }
    if (e.pointerId === stick.id) stick.id = -1;
    if (e.pointerId === look.id) look.id = -1;
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  const castBtn = document.getElementById('castBtn');
  if (castBtn) {
    castBtn.style.display = touch ? 'block' : 'none';
    castBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); castNext(); });
  }

  function readInput() {
    let fx = 0, fz = 0;
    if (keys.KeyW || keys.ArrowUp) fz += 1;
    if (keys.KeyS || keys.ArrowDown) fz -= 1;
    if (keys.KeyD || keys.ArrowRight) fx += 1;
    if (keys.KeyA || keys.ArrowLeft) fx -= 1;
    if (stick.id >= 0) {
      fx += Math.max(-1, Math.min(1, (stick.x - stick.x0) / 60));
      fz -= Math.max(-1, Math.min(1, (stick.y - stick.y0) / 60));
    }
    input.fx = Math.max(-1, Math.min(1, fx));
    input.fz = Math.max(-1, Math.min(1, fz));
  }

  const quality = createGovernor({ levels: SCALES.length });
  Object.defineProperty(window, '__quality', { get: () => quality.level });

  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    const portrait = w / h < 1;
    camera.aspect = w / h;
    camera.fov = portrait ? 85 : 70;
    if (portrait) orb.setOffset(0.4, -0.5, -3.0); else orb.setOffset(0.75, -0.35, -2.2);
    camera.updateProjectionMatrix();
    const ratio = Math.min(window.devicePixelRatio, 2) * SCALES[quality.level];
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h);
    composer.setPixelRatio(ratio);
    composer.setSize(w, h);
  }
  window.addEventListener('resize', onResize);
  onResize();
  setTimeout(warm, 500);

  const clock = new THREE.Clock();
  let t = 0;
  const renderLoop = () => {
    requestAnimationFrame(renderLoop);
    const raw = clock.getDelta(), dt = Math.min(raw, 0.1);
    if (quality.tick(raw * 1000)) onResize();
    t += dt;
    sceneTime += dt;
    readInput();
    if (hinted && hintEl) {
      if (activity || input.fx || input.fz) activeTime += dt;
      activity = false;
      if (activeTime > 12) { hinted = false; hintEl.style.opacity = '0'; }
    }
    stepPlayer(player, input, dt, SPEED, BOUNDS[room.current]);
    const eyeTarget = room.current === 'ocean' ? EYE.ocean : EYE.room;
    camera.position.y += (eyeTarget - camera.position.y) * Math.min(1, dt * 3);
    camera.position.x = player.x;
    camera.position.z = player.z;
    camera.rotation.y = player.yaw;
    camera.rotation.x = player.pitch;
    for (const fn of updaters) fn(dt, t);
    const word = wordAt(CAPTIONS[room.current], sceneTime);
    if (captionEl.textContent !== word) captionEl.textContent = word;
    composer.render(dt);
  };
  renderLoop();
}
