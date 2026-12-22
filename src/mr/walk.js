// First-person controls for the themed worlds: WASD / arrows walk, mouse drag looks,
// F toggles pointer lock, H glides home. Moves the three.js camera; the maths is in nav.js.
import { voxelBounds, walk, wrapAngle, isAway, createGlide, startGlide, stepGlide, PITCH_MAX } from './nav.js';

const LOOK = 0.004;   // rad per dragged pixel
const DRAG_PX = 5;    // a smaller movement is a click, which does nothing
const SNAP_S = 0.3;   // idle this long next to home: settle exactly on it
const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']);

const typing = () => {
  const el = document.activeElement;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
};

/**
 * @param {{camera, canvas: HTMLCanvasElement, allowed: () => boolean, onMove: () => void, onBlocked: () => void}} o
 *   allowed: whether the user may leave home right now (a themed world is shown, nothing is mapping).
 *   onBlocked: the user tried to walk or look while not allowed to.
 */
export function createWalk({ camera, canvas, allowed, onMove, onBlocked }) {
  const state = { x: 0, z: 0, yaw: 0, pitch: 0 };
  const input = { fx: 0, fz: 0 };
  const held = new Set();
  const glide = createGlide();
  const drag = { id: -1, x0: 0, y0: 0, x: 0, y: 0, moved: false };
  let box = voxelBounds([], 0);
  let gliding = false, arrive = null;
  let idle = 0; // seconds without input

  camera.rotation.order = 'YXZ';
  canvas.style.touchAction = 'none';

  const locked = () => document.pointerLockElement === canvas;
  const unlock = () => { if (locked()) document.exitPointerLock(); };
  const place = () => {
    camera.position.set(state.x, 0, state.z);
    camera.rotation.set(state.pitch, state.yaw, 0);
  };
  function turn(dx, dy) {
    if (gliding || (!dx && !dy)) return;
    if (!allowed()) { onBlocked(); return; }
    idle = 0;
    state.yaw = wrapAngle(state.yaw - dx * LOOK);
    state.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, state.pitch - dy * LOOK));
    onMove();
  }

  /** Puts the camera exactly at the webcam's pose. */
  function snapHome() {
    gliding = false;
    arrive = null;
    state.x = state.z = state.yaw = state.pitch = 0;
    place();
  }

  /** Runs `then` with the camera at home, gliding there first if it is away. */
  function homeThen(then) {
    if (!isAway(state)) { snapHome(); then?.(); return; }
    startGlide(glide, state);
    gliding = true;
    arrive = then || null;
  }

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || typing()) return;
    if (MOVE_KEYS.has(e.code)) held.add(e.code);
    if (e.repeat) return;
    if ((MOVE_KEYS.has(e.code) || e.code === 'KeyF') && !allowed()) onBlocked();
    if (e.code === 'KeyH') {
      if (!gliding && allowed()) homeThen();
    } else if (e.code === 'KeyF') {
      if (locked()) unlock();
      else if (allowed()) {
        try { canvas.requestPointerLock()?.catch?.(() => {}); } catch (err) { console.warn(err); }
      }
    }
  });
  // A context menu or the Meta key can swallow the keyup of a held key.
  addEventListener('keyup', (e) => {
    if (e.key === 'Meta') held.clear();
    else held.delete(e.code);
  });
  addEventListener('contextmenu', () => held.clear());
  addEventListener('blur', () => held.clear());
  // Under pointer lock only mousemove turns the view.
  document.addEventListener('pointerlockchange', () => { if (locked()) drag.id = -1; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) held.clear(); });
  document.addEventListener('mousemove', (e) => { if (locked()) turn(e.movementX, e.movementY); });

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag.id >= 0 || locked()) return;
    drag.id = e.pointerId;
    drag.x0 = drag.x = e.clientX;
    drag.y0 = drag.y = e.clientY;
    drag.moved = false;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) <= DRAG_PX) return;
    drag.moved = true;
    turn(e.clientX - drag.x, e.clientY - drag.y);
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  const end = (e) => { if (e.pointerId === drag.id) drag.id = -1; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('lostpointercapture', end);

  const down = (a, b) => (held.has(a) || held.has(b) ? 1 : 0);

  return {
    state,
    get gliding() { return gliding; },
    homeThen,
    snapHome,
    /** Sets the walkable area; call once per mapping. */
    setSurface(s) { box = voxelBounds(s.pos, s.count); },
    update(dt) {
      if (!allowed()) unlock();
      if (gliding) {
        if (stepGlide(glide, state, dt)) {
          const then = arrive;
          snapHome();
          then?.();
        }
      } else if (allowed()) {
        input.fx = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
        input.fz = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown');
        if (input.fx || input.fz) {
          walk(state, input, dt, box);
          onMove();
        }
        idle = held.size ? 0 : idle + dt;
        if (idle >= SNAP_S && !isAway(state, true)) snapHome();
      }
      place();
    },
  };
}
