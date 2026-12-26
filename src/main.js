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
import { createGovernor } from './quality.js';
import { createWorlds } from './worlds/loader.js';
import { startVoice } from './mr/voice.js';
import { ASK_WORDS, parseAsk, worldFor } from './ask.js';
import { createReveal } from './worlds/reveal.js';
import { WORLDS } from './worlds/registry.js';

const app = document.getElementById('app');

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

  // Lighting + voxel room. Two live lights serve both the cubes and the detailed rooms: their number must
  // stay constant (changing it recompiles every material), so they glide between the two settings instead.
  const CUBE_LIGHTS = [[0, 3.2, -1, 0xffc890, 25], [0, 1, 5, 0x9fb4ff, 8]];
  const sky = new THREE.HemisphereLight(0xbcc8ff, 0x403020, 0.6);
  scene.add(sky);
  const lamps = CUBE_LIGHTS.map(() => { const l = new THREE.PointLight(0xffffff, 0, 0, 2); scene.add(l); return l; });

  const room = createRoom(scene, 'minecraft');
  updaters.push((dt) => room.update(dt));
  window.__room = room;

  const worlds = createWorlds(scene, camera, renderer);
  const reveal = createReveal();
  const lampColor = new THREE.Color();
  updaters.push((dt, t) => {
    // A room that is ready (or arrives late) takes over whenever its cubes are at rest.
    if (reveal.phase === 'cubes' && !room.busy && worlds.get(room.current)) {
      worlds.show(room.current);
      orb.setEnvironment(worlds.get(room.current).envMap);
      reveal.begin();
    }
    reveal.tick(dt);
    const k = Math.min(1, reveal.radius / 10);
    const to = (WORLDS[room.current] || {}).lights || CUBE_LIGHTS;
    sky.intensity = 0.6 * (1 - k);
    lamps.forEach((l, i) => {
      const a = CUBE_LIGHTS[i], b = to[i], near = k < 0.5 ? a : b;
      l.position.set(near[0], near[1], near[2]);
      l.color.setHex(a[3]).lerp(lampColor.setHex(b[3]), k);
      const flicker = 1 + 0.12 * k * Math.sin(t * (8 + i * 2.3) + i);
      l.intensity = near[4] * Math.abs(1 - 2 * k) * flicker; // dips to nothing while it changes place
    });
    room.setReveal(reveal.radius);
    worlds.update(reveal.radius, t);
  });
  // A room that is still appearing may be left at once; only the cube flight and the cover-up must finish.
  const casting = () => room.busy || reveal.phase === 'covering';
  const busy = () => room.busy || reveal.phase === 'revealing' || reveal.phase === 'covering';

  const orb = createOrb(scene, camera, { glass: true, light: true });
  orb.setColor(PALETTES[room.current].orb);
  updaters.push((dt, t) => orb.update(dt, t));

  const silhouette = createSilhouette(scene);
  updaters.push((dt, t) => silhouette.update(dt, t));

  const hintEl = document.getElementById('hint');
  let hinted = true, activity = false, activeTime = 0;
  function cast(next) {
    if (casting()) return;
    if (hinted && hintEl) { hinted = false; hintEl.style.opacity = '0'; }
    orb.setColor(PALETTES[next].orb);
    silhouette.show(false);
    reveal.cover(() => {
      worlds.hide();
      room.transitionTo(next, () => {
        clampToBounds(player, BOUNDS[next]);
        if (next === 'cyberpunk') silhouette.show(true, 0xff2bd6);
      });
    });
  }
  window.__cast = cast; // console and test hooks
  window.__view = { scene, camera, renderer, composer, orb, lamps };
  Object.defineProperty(window, '__busy', { get: busy });
  const castNext = () => cast(nextTheme(room.current));
  const castPrev = () => cast(prevTheme(room.current));

  // ---- asking the orb by voice (recognised on this computer; nothing is uploaded) ----
  const micBtn = document.getElementById('micBtn'), voiceStatus = document.getElementById('voiceStatus');
  const REMEMBER = 'orb-voice';
  const IDLE = 'Say \u201corb, ocean\u201d, \u201corb, next\u201d\u2026';
  let voice = null, asked = null, saidUntil = 0, quietSince = 0;
  const remember = (on) => { try { if (on) localStorage.setItem(REMEMBER, '1'); else localStorage.removeItem(REMEMBER); } catch (e) { /* storage blocked */ } };
  const tell = (text, hold = 0) => { voiceStatus.textContent = text; saidUntil = hold && performance.now() + hold; };
  function voiceOff(text = '') {
    if (voice) voice.stop();
    voice = null; asked = null; quietSince = 0;
    orb.setVoice(0);
    orb.setListening(false);
    micBtn.textContent = 'Talk to the orb';
    micBtn.setAttribute('aria-pressed', 'false');
    tell(text);
  }
  function voiceOn() {
    micBtn.textContent = 'Stop listening';
    micBtn.setAttribute('aria-pressed', 'true');
    voice = startVoice({
      modelUrl: 'models/vosk-model-small-en-us-0.15.tar.gz',
      words: ASK_WORDS,
      onText(text) {
        console.log(`[orb] heard "${text}"`);
        const request = parseAsk(text);
        if (!request) { unclear(); return; }
        orb.flash();
        asked = request; // carried out below, as soon as the orb is free
        tell(`Heard: orb, ${request}`, 2500);
      },
      onUnclear: unclear,
      onLevel(v) {
        const now = performance.now();
        orb.setVoice(Math.min(1, v * 12));
        if (v > 0.002) quietSince = now;
        else if (now - quietSince > 8000 && now > saidUntil) {
          tell('No sound from the microphone. Is the right one selected, and not muted?', 4000);
        }
      },
      onState(s, message) {
        if (s === 'loading') tell('Waking the orb\u2026 one moment before you speak');
        else if (s === 'listening') { remember(true); orb.setListening(true); if (!quietSince) quietSince = performance.now(); if (performance.now() > saidUntil) tell(IDLE); }
        else if (s === 'error') voiceOff(message);
      },
    });
  }
  const unclear = () => tell('I heard you, but not a world. Try \u201corb, ocean\u201d', 3000);
  function toggleVoice() {
    if (voice) { remember(false); voiceOff(); } else voiceOn();
  }
  micBtn.addEventListener('click', () => { micBtn.blur(); toggleVoice(); });
  window.addEventListener('pagehide', () => { if (voice) voiceOff(); });
  updaters.push(() => {
    if (voice && saidUntil && performance.now() > saidUntil) tell(IDLE);
    if (!asked || casting()) return;
    const next = worldFor(asked, room.current);
    asked = null;
    if (next !== room.current) cast(next);
    else tell(`You are already in ${next}`, 2500);
  });
  // Listening last time and the microphone still allowed: carry on without asking again.
  try {
    if (localStorage.getItem(REMEMBER) && navigator.permissions) {
      navigator.permissions.query({ name: 'microphone' }).then((p) => { if (p.state === 'granted' && !voice) voiceOn(); }, () => {});
    }
  } catch (e) { /* storage blocked */ }

  // ---- input ----
  const touch = matchMedia('(pointer: coarse)').matches;
  if (hintEl) hintEl.textContent = touch
    ? 'Drag to look and move \u00b7 tap the orb button'
    : 'Drag to look \u00b7 WASD move \u00b7 Click or E cast orb \u00b7 Q go back \u00b7 V talk to the orb \u00b7 F mouse-lock';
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
    if (e.code === 'KeyV') toggleVoice();
    else if (e.code === 'KeyE') castNext();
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
  let loading = true; // frames run slow while worlds load; that says nothing about the picture's cost
  Object.defineProperty(window, '__loading', { get: () => loading });
  setTimeout(async () => {
    warm();
    // The room you are in first, then the ones ahead of you, one at a time.
    for (let n = room.current, i = 0; i < 4; i++, n = nextTheme(n)) {
      const w = await worlds.load(n);
      if (w && (i === 0 || !worlds.get(room.current))) orb.setEnvironment(w.envMap);
    }
    loading = false;
  }, 500);

  const clock = new THREE.Clock();
  let t = 0;
  const renderLoop = () => {
    requestAnimationFrame(renderLoop);
    const raw = clock.getDelta(), dt = Math.min(raw, 0.1);
    if (!loading && quality.tick(raw * 1000)) onResize();
    t += dt;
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
    composer.render(dt);
  };
  renderLoop();
}
