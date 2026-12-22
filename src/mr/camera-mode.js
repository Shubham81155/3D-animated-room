// Camera mode: the webcam picture is the room. On-device depth maps it into voxels that lie exactly
// over the image, and spoken "orb ..." commands turn them into other worlds.
import * as THREE from 'three';
import { depthToVoxels, KIND } from './surface.js';
import { createVoxelMorph } from './voxel-morph.js';
import { startVoice } from './voice.js';
import { parseCommand } from './commands.js';
import { createWalk } from './walk.js';
import { isAway } from './nav.js';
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
const HELP = "Say 'orb' + minecraft, medieval, cyberpunk, ocean, reality, next, back or remap (keys 1–4, 0 reality)";
const WALK_HINT = "Say 'orb minecraft' (or press 1–4) to walk";
// What shows behind the voxels once the user has walked away from the webcam's pose.
const SKY = { minecraft: 0x87b5ff, medieval: 0x3b2a45, cyberpunk: 0x160b38, ocean: 0x062a4f };
const FOG_NEAR = 3, FOG_FAR = 10; // beyond the orb, which floats ~2.2 m ahead
const FADE_S = 0.3;
const walkHelp = (coarse) => (coarse ? 'Drag to look around' : 'WASD to walk · drag to look · H home · F mouse lock');
const WORLD_KEYS = { Digit1: 'minecraft', Digit2: 'medieval', Digit3: 'cyberpunk', Digit4: 'ocean', Digit0: 'reality' };
const DEBUG_KEYS = { KeyR: 'remap', KeyN: 'next', KeyB: 'back' };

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
  const STEP = [1, -1, 1024, -1024, 1048576, -1048576]; // neighbouring grid cells in the packed key
  const cells = new Map(); // packed grid cell -> [sum x, sum y, sum z, voxels]
  for (let i = 0; i < count; i++) {
    if (kind[i] !== KIND.WALL) continue;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const key = (Math.floor(x / CELL) + 512) + 1024 * (Math.floor(y / CELL) + 512) + 1048576 * (Math.floor(z / CELL) + 512);
    let c = cells.get(key);
    if (!c) cells.set(key, (c = [0, 0, 0, 0]));
    c[0] += x; c[1] += y; c[2] += z; c[3]++;
  }
  let best = null;
  for (const [first, cell] of cells) {
    cells.delete(first);
    const stack = [[first, cell]], sum = [0, 0, 0, 0];
    while (stack.length) {
      const [key, c] = stack.pop();
      for (let a = 0; a < 4; a++) sum[a] += c[a];
      for (const step of STEP) {
        const next = cells.get(key + step);
        if (next) { cells.delete(key + step); stack.push([key + step, next]); }
      }
    }
    if (!best || sum[3] > best[3]) best = sum;
  }
  return best && new THREE.Vector3(best[0], best[1], best[2]).divideScalar(best[3]);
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
  let videoAspect = 4 / 3, fovY = Math.PI / 4;
  let mappedAspect = 0, mappedFov = 0; // what the voxels on screen were unprojected with
  let wallAt = null;      // where the cyberpunk figure stands, found once per mapping
  let helped = false;
  let echo = '', echoLeft = 0, sceneTime = 0;
  let walker = null;
  let leaving = false;    // dissolving back to reality
  let away = false, fade = 0; // fade: 0 = live video, 1 = themed background
  let walkHinted = false, hintTimer = 0, blockedTimer = 0;
  const skyColor = new THREE.Color();

  // ---- walking ----
  const canWalk = () => !!surface && !mapping && !leaving && morph.current !== 'reality';

  function setSky(theme) {
    if (theme === 'reality') return; // keep the old colour while the video fades back in
    skyColor.setHex(SKY[theme]);
    stage.style.backgroundColor = `#${skyColor.getHexString()}`;
  }

  function showWalkHelp() {
    if (walkHinted) return;
    walkHinted = true;
    note('walk', walkHelp(coarse));
    hintTimer = setTimeout(fadeWalkHelp, 10000);
  }
  function fadeWalkHelp() {
    const p = notes.get('walk');
    if (!p || p.style.opacity === '0') return;
    clearTimeout(hintTimer);
    p.style.opacity = '0';
    setTimeout(() => say('walk', ''), 500);
  }

  /** Explains why walking does nothing in reality. */
  function showBlockedHint() {
    if (!surface || mapping || morph.busy || walker.gliding || morph.current !== 'reality') return;
    note('blocked', WALK_HINT);
    clearTimeout(blockedTimer);
    blockedTimer = setTimeout(() => say('blocked', ''), 5000);
  }

  /** Swaps the video for the themed background and fog when away from home, and back. */
  function updateBackground(dt) {
    const now = isAway(walker.state, away);
    if (now !== away) {
      away = now;
      video.style.opacity = away ? '0' : '';
    }
    fade = THREE.MathUtils.clamp(fade + (away ? dt : -dt) / FADE_S, 0, 1);
    // No fog at home; it closes in as the video fades out.
    const k = Math.max(fade, 1e-4);
    scene.fog.near = FOG_NEAR / k;
    scene.fog.far = FOG_FAR / k;
    scene.fog.color.lerp(skyColor, fade < 0.1 ? 1 : Math.min(1, dt / FADE_S * 2));
  }

  function echoText(text) { echo = text; echoLeft = ECHO_S; console.log(`[camera] caption ${text}`); }

  // ---- layout: the three.js camera sees exactly what object-fit: cover shows of the video ----
  function layout() {
    if (!renderer) return;
    const w = stage.clientWidth || 1, h = stage.clientHeight || 1;
    const view = w / h;
    // The overlay was unprojected with the aspect of the mapped frame; the video has the same one.
    const src = mappedAspect || videoAspect;
    const ty = Math.tan((mappedFov || fovY) / 2) * Math.min(1, src / view); // wider view than video: top and bottom are cropped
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
    // Vertical field of view: ~45° for a desktop webcam. A phone sees ~65° along its long side, however it is held.
    const phone = videoAspect < 1 ? 65 : THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(32.5)) / videoAspect));
    const deg = forced >= 20 && forced <= 120 ? forced : coarse ? phone : 45;
    fovY = THREE.MathUtils.degToRad(deg);
    // A rotated phone delivers a differently shaped picture: the old voxels no longer fit it.
    if (mappedAspect && Math.abs(videoAspect - mappedAspect) > 0.01) {
      if (morph.busy || mapping || walker.gliding) setTimeout(videoChanged, 500);
      else walker.homeThen(remap);
    }
    layout();
  }

  // ---- figure for cyberpunk ----
  function placeFigure() {
    const at = wallAt;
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
  /** After a failed remap: drop voxels mapped from a differently shaped picture (the phone was rotated). */
  function clearIfReshaped() {
    if (!mappedAspect || Math.abs(videoAspect - mappedAspect) <= 0.01) return false;
    surface = wallAt = null;
    walker.snapHome();
    mappedAspect = mappedFov = 0;
    morph.clear();
    showFigure(false);
    orb.setColor(0xffffff);
    layout();
    return true;
  }

  async function remap() {
    if (mapping || !depth) return;
    mapping = true;
    say('map', '');
    note('mapping', 'Hold still — mapping your room');
    try {
      await sleep(SETTLE_MS);
      await painted();
      const fov = fovY;
      const t0 = performance.now();
      const r = await depth.estimate(video);
      fails = 0;
      const aspect = r.w / r.h; // of the frame actually analysed, so videoChanged notices a rotation since then
      const vox = depthToVoxels(r.data, r.w, r.h, r.rgba, {
        fovY: fov, aspect, near: NEAR, far: FAR, cell: 0.05, budget, mirror: video.classList.contains('mirror'),
      });
      const { lumaMean, lumaStd } = r.stats;
      console.log(`[camera] mapped ${vox.count} voxels in ${Math.round(performance.now() - t0)} ms, ` +
        `depth ${r.w}x${r.h}, luma ${lumaMean.toFixed(0)}±${lumaStd.toFixed(0)}, ${depth.backend}/${depth.dtype}`);
      setStatus('depth', `Depth: ${depth.backend === 'webgpu' ? 'WebGPU' : 'WASM'}`);
      if (depth.backend === 'wasm') note('wasm', 'WebGPU is not available here — depth runs on WASM, so mapping is slower.');
      if (vox.count < 100 || lumaStd < 8 || lumaMean < 25) {
        clearIfReshaped();
        error('map', MAP_FAILED);
      } else {
        surface = vox;
        walker.setSurface(vox);
        mappedAspect = aspect;
        mappedFov = fov;
        const wall = largestWall(vox);
        wallAt = wall ? wall.multiplyScalar(0.9) : new THREE.Vector3(0, 0, -(NEAR + FAR) / 2);
        morph.setSurface(vox);
        layout();
        if (morph.current === 'cyberpunk') showFigure(true);
        if (!helped) {
          helped = true;
          note('help', HELP);
          setTimeout(() => say('help', ''), 15000);
        }
      }
    } catch (e) {
      console.error(e);
      fails++;
      const cleared = clearIfReshaped();
      error('map', fails > 1 ? 'Mapping failed again. Reload the page.'
        : cleared ? MAP_FAILED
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
    say('blocked', '');
    setSky(theme);
    leaving = theme === 'reality'; // no walking while the voxels dissolve into the video
    const arrived = () => {
      sceneTime = 0;
      leaving = false;
      if (theme === 'reality') fadeWalkHelp();
      else showWalkHelp();
      if (theme === 'cyberpunk') showFigure(true);
      console.log(`[camera] arrived ${theme}`);
    };
    if (theme === 'reality') morph.dissolve(arrived);
    else morph.show(theme, arrived);
  }

  function command(cmd) {
    if (!renderer || document.hidden) return; // nothing is drawn while hidden
    orb.flash();
    if (noDepth) { echoText('NO DEPTH — RELOAD'); return; }
    // A glide home counts as busy, like mapping and morphing: nothing is queued behind it.
    if (!ready || mapping || morph.busy || walker.gliding) { echoText('BUSY'); return; }
    echoText(`ORB: ${cmd.toUpperCase()}`);
    // Remapping and reality need the webcam's pose: go home first. Other worlds change where you stand.
    if (cmd === 'remap') { walker.homeThen(remap); return; }
    const i = ORDER.indexOf(morph.current);
    const theme = cmd === 'next' ? ORDER[(i + 1) % ORDER.length]
      : cmd === 'back' ? ORDER[(i - 1 + ORDER.length) % ORDER.length]
        : cmd;
    if (theme === 'reality') walker.homeThen(() => change(theme));
    else change(theme);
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
    scene.fog = new THREE.Fog(0x000000, 1e5, 2e5); // always present, so shaders are compiled with it once
    camera = new THREE.PerspectiveCamera(45, 1, 0.05, 100);
    // Balanced so a face turned to the camera keeps about its own colour: the peel-off starts seamless.
    scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(0.3, 0.6, 1);
    scene.add(sun);
    morph = createVoxelMorph(scene, budget, 0.05, { near: NEAR, far: FAR });
    orb = createOrb(scene, camera);
    orb.group.visible = false; // until there is a picture to float in
    figure = new THREE.Group();
    scene.add(figure);
    silhouette = createSilhouette(figure);
    figure.visible = false;

    walker = createWalk({ camera, canvas: renderer.domElement, allowed: canWalk, onMove: fadeWalkHelp, onBlocked: showBlockedHint });
    addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const cmd = WORLD_KEYS[e.code] || (debug && DEBUG_KEYS[e.code]);
      if (cmd) command(cmd);
    });
    addEventListener('resize', layout);
    video.addEventListener('resize', videoChanged);
    if (debug) {
      window.__camera = { command, morph, camera, get surface() { return surface; }, get busy() { return !ready || mapping || morph.busy || walker.gliding; } };
      window.__nav = {
        get x() { return camera.position.x; }, get y() { return camera.position.y; }, get z() { return camera.position.z; },
        get yaw() { return walker.state.yaw; }, get pitch() { return walker.state.pitch; },
        get home() { return !away; },
      };
    }

    let last = performance.now(), t = 0;
    document.addEventListener('visibilitychange', () => { if (!document.hidden) last = performance.now(); });
    // Release the microphone and camera when the page goes away.
    addEventListener('pagehide', () => {
      voice?.stop();
      stream?.getTracks().forEach((tr) => tr.stop());
    });
    // Back from the back/forward cache both are gone: start over.
    addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
    renderer.setAnimationLoop((now) => {
      const dt = Math.max(0, Math.min((now - last) / 1000, 0.1));
      last = now;
      t += dt;
      sceneTime += dt;
      if (echoLeft > 0) echoLeft -= dt;
      morph.update(dt);
      walker.update(dt); // before the orb, which follows the camera
      updateBackground(dt);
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
