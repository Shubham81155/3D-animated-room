// Camera mode: the webcam picture is the room. On-device depth maps it into voxels that lie exactly
// over the image, and spoken "orb ..." commands turn them into other worlds.
import * as THREE from 'three';
import { depthToVoxels, KIND } from './surface.js';
import { createVoxelMorph } from './voxel-morph.js';
import { startVoice } from './voice.js';
import { parseCommand } from './commands.js';
import { createOrb } from '../orb.js';
import { createSilhouette } from '../silhouette.js';
import { PALETTES, THEME_ORDER } from '../themes.js';
import { CAPTIONS, wordAt } from '../captions.js';

const VOICE_MODEL = 'models/vosk-model-small-en-us-0.15.tar.gz';
const WORDS = ['orb', 'next', 'back', 'reality', 'minecraft', 'medieval', 'cyberpunk', 'ocean', 'remap'];
const ORDER = ['reality', ...THEME_ORDER];
const NEAR = 1.2, FAR = 5; // distance of the nearest / farthest mapped surface
const SETTLE_MS = 1500;    // "hold still" before the frame is taken (also lets auto-exposure settle)
const ECHO_S = 1.5;
const MAP_FAILED = "Couldn't map — add light and say 'orb remap'";
const HELP = "Say 'orb' + minecraft, medieval, cyberpunk, ocean, reality, next, back or remap";
const DEBUG_KEYS = {
  Digit1: 'minecraft', Digit2: 'medieval', Digit3: 'cyberpunk', Digit4: 'ocean', Digit0: 'reality',
  KeyR: 'remap', KeyN: 'next', KeyB: 'back',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Resolves after the current DOM changes are on screen (depth inference can block the main thread). */
const painted = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

function cameraProblem(e) {
  switch (e && e.name) {
    case 'NotAllowedError':
    case 'SecurityError': return 'Camera access was denied. Allow the camera for this page, then press Start again.';
    case 'NotFoundError':
    case 'OverconstrainedError': return 'No camera was found. Plug one in, then press Start again.';
    case 'NotReadableError': return 'The camera is busy. Close other apps that use it, then press Start again.';
    default: return `The camera could not be opened (${(e && (e.message || e.name)) || e}).`;
  }
}

/** Centre of the largest connected group of wall voxels, or null. */
function largestWall({ pos, kind, count }) {
  const CELL = 0.3;
  const cells = new Map();
  for (let i = 0; i < count; i++) {
    if (kind[i] !== KIND.WALL) continue;
    const c = [0, 1, 2].map((a) => Math.floor(pos[i * 3 + a] / CELL));
    const key = c.join();
    let cell = cells.get(key);
    if (!cell) cells.set(key, (cell = { c, ids: [] }));
    cell.ids.push(i);
  }
  let best = null;
  for (const [key, start] of cells) {
    cells.delete(key);
    const stack = [start], ids = [];
    while (stack.length) {
      const { c, ids: own } = stack.pop();
      for (const i of own) ids.push(i);
      for (let a = 0; a < 3; a++) {
        for (const d of [-1, 1]) {
          const n = c.slice();
          n[a] += d;
          const k = n.join(), next = cells.get(k);
          if (next) { cells.delete(k); stack.push(next); }
        }
      }
    }
    if (!best || ids.length > best.length) best = ids;
  }
  if (!best) return null;
  const centre = new THREE.Vector3();
  for (const i of best) centre.x += pos[i * 3], centre.y += pos[i * 3 + 1], centre.z += pos[i * 3 + 2];
  return centre.divideScalar(best.length);
}

export function createCameraMode({ stage, video, status, messages, caption }) {
  const params = new URLSearchParams(location.search);
  const debug = params.has('debug');
  const coarse = matchMedia('(pointer: coarse)').matches;
  const budget = coarse ? 6000 : 12000;

  // ---- on-screen text ----
  const notes = new Map();
  function say(key, text, cls = '') {
    let p = notes.get(key);
    if (!text) { p?.remove(); notes.delete(key); return; }
    if (!p) { p = document.createElement('p'); notes.set(key, p); messages.appendChild(p); }
    p.className = cls;
    p.textContent = text;
    console.log(`[camera] message ${key}: ${text}`);
  }
  const note = (key, text) => say(key, text);
  const error = (key, text) => say(key, text, 'error');
  const parts = { depth: '', voice: '' };
  function setStatus(part, text) {
    parts[part] = text;
    status.textContent = [parts.depth, parts.voice].filter(Boolean).join(' · ');
  }

  // ---- state ----
  let renderer, scene, camera, orb, morph, silhouette, figure;
  let depth = null, surface = null, voice = null, stream = null;
  let ready = false;      // depth loaded and first mapping attempted
  let mapping = false;
  let noDepth = false;    // the depth model never loaded
  let fails = 0;          // consecutive estimate() errors
  let videoAspect = 4 / 3, mappedAspect = 0, fovY = Math.PI / 4;
  let echo = '', echoLeft = 0, sceneTime = 0;

  function echoText(text) { echo = text; echoLeft = ECHO_S; console.log(`[camera] caption ${text}`); }

  // ---- layout: the three.js camera sees exactly what object-fit: cover shows of the video ----
  function layout() {
    if (!renderer) return;
    const w = stage.clientWidth || 1, h = stage.clientHeight || 1;
    const view = w / h;
    // The overlay was unprojected with the aspect of the mapped frame; the video has the same one.
    const src = mappedAspect || videoAspect;
    const ty = Math.tan(fovY / 2) * Math.min(1, src / view); // wider view than video: top and bottom are cropped
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(ty));
    camera.aspect = view;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    const halfH = ty * 2.2, halfW = halfH * view;
    orb.setOffset(halfW * 0.72, halfH * 0.45, -2.2);
    orb.group.scale.setScalar(0.3 * Math.min(halfH, halfW));
    if (figure.visible) placeFigure();
  }

  function videoChanged() {
    if (!video.videoWidth) return;
    videoAspect = video.videoWidth / video.videoHeight;
    const forced = Number(params.get('fov'));
    // Vertical field of view: ~45° for a desktop webcam; a phone held upright sees much taller.
    const deg = forced >= 20 && forced <= 120 ? forced : !coarse ? 45 : videoAspect < 1 ? 65 : 50;
    fovY = THREE.MathUtils.degToRad(deg);
    // A rotated phone delivers a differently shaped picture: the old voxels no longer fit it.
    if (mappedAspect && Math.abs(videoAspect - mappedAspect) > 0.01) {
      if (morph.busy || mapping) setTimeout(videoChanged, 500);
      else remap();
    }
    layout();
  }

  // ---- figure for cyberpunk ----
  function placeFigure() {
    const wall = surface && largestWall(surface);
    const at = wall ? wall.multiplyScalar(0.9) : new THREE.Vector3(0, 0, -(NEAR + FAR) / 2);
    // silhouette.js draws a ~4.1 tall figure centred near (0, -0.44, -6); shrink it to ~45% of the visible
    // height and keep it inside the picture (a wide window crops the top and bottom).
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * Math.max(NEAR, -at.z);
    const k = (0.9 * half) / 4.1;
    const y = THREE.MathUtils.clamp(at.y, -0.5 * half, 0.5 * half);
    figure.scale.setScalar(k);
    figure.position.set(at.x, y + 0.44 * k, at.z + 6 * k);
  }
  function showFigure(on) {
    if (on) placeFigure();
    silhouette.show(on, 0xff2bd6);
    figure.visible = on;
  }

  // ---- mapping ----
  async function remap() {
    if (mapping || !depth) return;
    mapping = true;
    say('map', '');
    note('mapping', 'Hold still — mapping your room');
    try {
      await sleep(SETTLE_MS);
      await painted();
      const aspect = video.videoWidth / video.videoHeight;
      const t0 = performance.now();
      const r = await depth.estimate(video);
      fails = 0;
      const vox = depthToVoxels(r.data, r.w, r.h, r.rgba, {
        fovY, aspect, near: NEAR, far: FAR, cell: 0.05, budget, mirror: video.classList.contains('mirror'),
      });
      const { lumaMean, lumaStd } = r.stats;
      console.log(`[camera] mapped ${vox.count} voxels in ${Math.round(performance.now() - t0)} ms, ` +
        `depth ${r.w}x${r.h}, luma ${lumaMean.toFixed(0)}±${lumaStd.toFixed(0)}, ${depth.backend}/${depth.dtype}`);
      setStatus('depth', `Depth: ${depth.backend === 'webgpu' ? 'WebGPU' : 'WASM'}`);
      if (depth.backend === 'wasm') note('wasm', 'WebGPU is not available here — depth runs on WASM, so mapping is slower.');
      if (vox.count < 100 || lumaStd < 8 || lumaMean < 25) {
        error('map', MAP_FAILED);
      } else {
        surface = vox;
        mappedAspect = aspect;
        morph.setSurface(vox);
        layout();
        if (morph.current === 'cyberpunk') showFigure(true);
      }
    } catch (e) {
      console.error(e);
      fails++;
      error('map', fails > 1
        ? 'Mapping failed again. Reload the page.'
        : `Mapping failed (${e.message || e}). Say 'orb remap' to try again.`);
    } finally {
      mapping = false;
      say('mapping', '');
    }
  }

  // ---- commands ----
  function change(theme) {
    if (theme !== 'reality' && !surface) { error('map', MAP_FAILED); return; }
    orb.setColor(theme === 'reality' ? 0xffffff : PALETTES[theme].orb);
    showFigure(false);
    const arrived = () => {
      sceneTime = 0;
      if (theme === 'cyberpunk') showFigure(true);
      console.log(`[camera] arrived ${theme}`);
    };
    if (theme === 'reality') morph.dissolve(arrived);
    else morph.show(theme, arrived);
  }

  function command(cmd) {
    if (!renderer) return;
    orb.flash();
    if (noDepth) { echoText('NO DEPTH — RELOAD'); return; }
    if (!ready || mapping || morph.busy) { echoText('BUSY'); return; }
    echoText(`ORB: ${cmd.toUpperCase()}`);
    if (cmd === 'remap') { remap(); return; }
    const i = ORDER.indexOf(morph.current);
    if (cmd === 'next') change(ORDER[(i + 1) % ORDER.length]);
    else if (cmd === 'back') change(ORDER[(i - 1 + ORDER.length) % ORDER.length]);
    else change(cmd);
  }

  // ---- start-up ----
  function initScene() {
    if (renderer) return true;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch (e) {
      console.error(e);
      error('webgl', 'WebGL is not available in this browser, so the worlds cannot be drawn.');
      return false;
    }
    renderer.setClearColor(0x000000, 0);
    stage.appendChild(renderer.domElement);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(45, 1, 0.05, 100);
    // Balanced so a face turned to the camera keeps about its own colour: the peel-off starts seamless.
    scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(0.3, 0.6, 1);
    scene.add(sun);
    morph = createVoxelMorph(scene, budget, 0.05);
    orb = createOrb(scene, camera);
    orb.group.visible = false; // until there is a picture to float in
    figure = new THREE.Group();
    scene.add(figure);
    silhouette = createSilhouette(figure);
    figure.visible = false;

    addEventListener('resize', layout);
    video.addEventListener('resize', videoChanged);
    if (debug) {
      addEventListener('keydown', (e) => { if (!e.repeat && DEBUG_KEYS[e.code]) command(DEBUG_KEYS[e.code]); });
      window.__camera = { command, morph, camera, get surface() { return surface; }, get busy() { return !ready || mapping || morph.busy; } };
    }

    let last = performance.now(), t = 0;
    renderer.setAnimationLoop((now) => {
      const dt = Math.max(0, Math.min((now - last) / 1000, 0.1));
      last = now;
      t += dt;
      sceneTime += dt;
      if (echoLeft > 0) echoLeft -= dt;
      morph.update(dt);
      orb.update(dt, t);
      silhouette.update(dt, t);
      const text = echoLeft > 0 ? echo : morph.busy ? '' : wordAt(CAPTIONS[morph.current], sceneTime);
      if (caption.textContent !== text) caption.textContent = text;
      renderer.render(scene, camera);
    });
    return true;
  }

  async function openCamera() {
    say('camera', '');
    if (!navigator.mediaDevices?.getUserMedia) {
      error('camera', 'The camera needs a secure page (https or http://localhost) and a browser with camera support.');
      return false;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: coarse ? 'environment' : 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      const track = stream.getVideoTracks()[0];
      const facing = track.getSettings().facingMode;
      // A front camera reads like a mirror; a rear camera must not be flipped.
      video.classList.toggle('mirror', facing ? facing !== 'environment' : !coarse);
      track.addEventListener('ended', () => error('camera', 'The camera was disconnected. Reload the page.'));
      video.srcObject = stream;
      await video.play();
      if (!video.videoWidth) await new Promise((r) => video.addEventListener('loadedmetadata', r, { once: true }));
      return true;
    } catch (e) {
      console.error(e);
      stream?.getTracks().forEach((tr) => tr.stop());
      error('camera', cameraProblem(e));
      return false;
    }
  }

  function listen() {
    say('voice', '');
    return startVoice({
      modelUrl: VOICE_MODEL,
      words: WORDS,
      onText: (text) => {
        console.log(`[camera] heard "${text}"`);
        const c = parseCommand(text);
        if (c) command(c.cmd);
      },
      onState: (s, message) => {
        if (s === 'loading') setStatus('voice', 'Loading voice…');
        else if (s === 'listening') { setStatus('voice', 'Listening'); orb?.setListening(true); }
        else if (s === 'heard') setStatus('voice', `Heard: ${message}`);
        else if (s === 'error') {
          setStatus('voice', 'Voice off');
          error('voice', message);
          orb?.setListening(false);
        }
      },
    });
  }

  async function mapRoom() {
    setStatus('depth', 'Loading depth model…');
    try {
      const { loadDepth } = await import('./depth.js'); // dynamic: a CDN failure lands in this catch
      depth = await loadDepth((p) => {
        if (p.status === 'progress') setStatus('depth', `Loading depth model… ${Math.round(p.progress || 0)}%`);
      });
    } catch (e) {
      console.error(e);
      noDepth = true;
      setStatus('depth', 'Depth unavailable');
      error('depth', `The depth model failed to load (${e.message || e}). Check the network connection and reload.`);
      return;
    }
    setStatus('depth', 'Depth model ready');
    await remap();
    ready = true;
    note('help', HELP);
    setTimeout(() => say('help', ''), 15000);
  }

  /** Call from a user gesture. Resolves false if there is no camera (the caller may offer a retry). */
  async function start() {
    if (!initScene()) return true; // no WebGL: a retry cannot help
    voice = listen();
    if (!(await openCamera())) {
      voice.stop();
      orb.setListening(false);
      setStatus('voice', '');
      return false;
    }
    orb.group.visible = true;
    videoChanged();
    mapRoom();
    return true;
  }

  return { start, note, error };
}
