# Animated Room Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser page where a glowing orb transforms a voxel room between themed worlds via a cube vortex.

**Architecture:** The whole room is one `THREE.InstancedMesh` of cubes. Each theme is a voxel list (position + colour). A transition morphs every instance from the current theme's voxels to the next theme's, through a vortex-shaped path. Orb, neon silhouette, captions and bloom sit on top. No build step; ES modules and an importmap.

**Tech Stack:** Three.js (pinned, CDN importmap, incl. `EffectComposer` + `UnrealBloomPass`), vanilla JS, `node --test` for pure-logic tests, `python -m http.server` to serve.

**Spec:** `docs/superpowers/specs/2026-12-21-animated-room-design.md`

## Global Constraints

- Three.js loaded via importmap from CDN, version pinned (use `0.170.0`).
- No build toolchain, no asset downloads; all geometry procedural.
- Themes cycle in this order: `minecraft`, `medieval`, `cyberpunk`, then finale `ocean`, then loop to `minecraft`.
- Instance count constant: `VOXEL_COUNT = 12000` (themes pad/trim to this so morphing is 1:1).
- Portrait-friendly: canvas fills the window; works at 720x1280 and desktop.
- Target 60fps on a laptop; bloom enabled.

## Review Focus

- Window resize / device pixel ratio change: canvas and composer resize without distortion.
- Click during a transition: ignored (no double-trigger or state corruption).
- Captions with time before first word or after last word: show nothing, never throw.
- Tab hidden then returned (huge delta time): clamp dt so the animation doesn't jump.
- WebGL unavailable: show a plain message instead of a blank page.

---

## File Structure

- `index.html`: importmap, canvas mount, caption element, styles.
- `src/captions.js`: pure caption timeline logic (tested).
- `src/themes.js`: theme order and palettes; pure `nextTheme(name)` (tested).
- `src/voxels.js`: `buildTheme(name): Voxel[]` generators, one per theme, each returning exactly `VOXEL_COUNT` voxels.
- `src/transition.js`: instanced mesh + morph state machine.
- `src/orb.js`: orb mesh with rings, `setColor`.
- `src/silhouette.js`: neon outline figure.
- `src/main.js`: renderer, composer, camera drift, input, loop, wiring.
- `tests/logic.test.mjs`: tests for captions and themes.

### Task 1: Pure logic (captions + theme order)

**Files:**
- Create: `src/captions.js`, `src/themes.js`, `tests/logic.test.mjs`

**Interfaces:**
- Produces: `wordAt(timeline: {t:number, text:string}[], time:number): string` returns the text of the last entry with `t <= time`, or `""` if none or `time` is past `end` (see `lineEnd`); `CAPTION_LINES: {t:number,text:string}[]` ; `THEME_ORDER: string[]`; `nextTheme(name:string): string` (wraps; unknown name returns first); `PALETTES: Record<string,{orb:number, accent:number}>`.

- [ ] **Step 1: Write failing tests** in `tests/logic.test.mjs`: `wordAt([],1)===""`; `wordAt(L,-1)===""`; `wordAt(L, L[1].t)===L[1].text`; `wordAt(L, 9999)===""` (entries carry an optional `end`; last word clears after 1.5s); `nextTheme("minecraft")==="medieval"`; `nextTheme("ocean")==="minecraft"`; `nextTheme("bogus")==="minecraft"`.
- [ ] **Step 2: Run** `node --test tests/` — Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** both modules. `THEME_ORDER = ["minecraft","medieval","cyberpunk","ocean"]`. Palettes: minecraft orb `0xff4fd8`, medieval `0xffb347`, cyberpunk `0x35ffa8`, ocean `0x4fc3ff`. Caption lines tell a short story, e.g. "HE WAS STILL", "AETHER, LOOK OUT", "NOW BACK TO", "NIGHT CITY FADES." (plus 4-6 more of your own, one word-group per ~1.2s).
- [ ] **Step 4: Run** `node --test tests/` — Expected: all PASS.
- [ ] **Step 5:** No git repo here; skip commit.

### Task 2: Scene shell (page, renderer, bloom, drifting camera, WebGL fallback)

**Files:**
- Create: `index.html`, `src/main.js`

**Interfaces:**
- Produces: `main.js` exports nothing; internally holds `scene`, `camera`, `composer`, and a `update(dt)` registry: `const updaters: ((dt:number,t:number)=>void)[]` that later tasks push into.

- [ ] **Step 1:** `index.html` with importmap (three + `three/addons/`), full-window `<div id="app">`, `<div id="caption">` bottom-centre, dark background, `<script type="module" src="src/main.js">`.
- [ ] **Step 2:** `main.js`: renderer (antialias, pixel ratio capped at 2), perspective camera at room centre, slow sinusoidal look-around drift, `EffectComposer` with `RenderPass` + `UnrealBloomPass(strength 0.9, radius 0.6, threshold 0.2)`, resize handler updating renderer, composer and camera aspect, `dt = Math.min(clock.getDelta(), 0.05)`, try/catch around renderer creation that writes "WebGL is not available in this browser." into `#app`.
- [ ] **Step 3: Verify:** run `python -m http.server 8000` in the folder, open `http://localhost:8000`; Expected: empty dark scene, no console errors; resizing the window keeps the aspect correct.

### Task 3: Voxel themes and morphing

**Files:**
- Create: `src/voxels.js`, `src/transition.js`
- Modify: `src/main.js`

**Interfaces:**
- Consumes: `THEME_ORDER`, `nextTheme` from `src/themes.js`.
- Produces: `VOXEL_COUNT = 12000`; `type Voxel = {x:number,y:number,z:number,color:number}`; `buildTheme(name:string): Voxel[]` (length exactly `VOXEL_COUNT`); `createRoom(scene): {mesh: THREE.InstancedMesh, busy: boolean, current: string, transitionTo(name:string, onDone?:()=>void): void, update(dt:number): void}`.

- [ ] **Step 1: Write failing test** in `tests/logic.test.mjs`: for every theme in `THEME_ORDER`, `buildTheme(name).length === VOXEL_COUNT`, all coordinates finite. (`voxels.js` must not import Three so it runs under node.)
- [ ] **Step 2: Run** `node --test tests/` — Expected: FAIL.
- [ ] **Step 3: Implement `buildTheme`:** room shell (floor, walls, ceiling) as voxel grid ~ 14x8x14 units, plus furniture voxels per theme. `minecraft`: oak-brown planks, red bed, torch (emissive yellow), fireplace. `medieval`: dark wood, tapestry on one wall, chest, candelabra. `cyberpunk`: dark teal walls, desk + chair, window wall with a skyline of cyan/magenta emissive voxels. `ocean`: flat grid of blue voxels with a sine height field. Pad with hidden-far-away voxels (or trim) to hit `VOXEL_COUNT`. Use a seeded RNG for deterministic output.
- [ ] **Step 4: Run tests** — Expected: PASS.
- [ ] **Step 5: Implement `createRoom`:** instanced `BoxGeometry` with `MeshStandardMaterial({vertexColors via instanceColor, emissive-boosted})`; `transitionTo` sets `busy=true`, assigns each instance a random delay (0–0.8s), then moves from source to target over 2.2s along a spiral: lerp position plus a rotation of angle `(1-ease)*π*2` around the Y axis through the room centre, with radius swelling mid-flight; colours lerp too. On completion set `current`, `busy=false`, call `onDone`. If `busy`, `transitionTo` returns immediately.
- [ ] **Step 6:** In `main.js` create the room at `minecraft`, push `room.update` into updaters, add hemisphere + point lights. **Verify:** call `room.transitionTo("medieval")` from the console; Expected: cubes swirl and reassemble, no errors; calling it again mid-flight does nothing.

### Task 4: Orb, click trigger, captions

**Files:**
- Create: `src/orb.js`
- Modify: `src/main.js`

**Interfaces:**
- Consumes: `PALETTES`, `nextTheme`, `CAPTION_LINES`, `wordAt`; `room` from Task 3.
- Produces: `createOrb(scene, camera): {group: THREE.Group, setColor(hex:number):void, update(dt:number,t:number):void, hit(raycaster:THREE.Raycaster):boolean}`.

- [ ] **Step 1: Implement orb:** glowing sphere (emissive, additive halo sprite) with 2–3 thin torus rings rotating on different axes, floating at a fixed offset in front of and slightly right of the camera, bobbing gently.
- [ ] **Step 2: Wire input:** pointerdown raycasts against the orb (generous hit radius); on hit and `!room.busy`, call `room.transitionTo(nextTheme(room.current))` and `orb.setColor(PALETTES[next].orb)`. Tapping anywhere also works if the orb is missed (simpler on touch): same guard.
- [ ] **Step 3: Captions:** `story clock` advances only while running; every frame set `#caption.textContent = wordAt(CAPTION_LINES, storyTime)`; story time resets when the loop wraps to `minecraft`. Highlight style: white uppercase bold text with a black outline, accent word colour optional.
- [ ] **Step 4: Verify manually:** click the orb; Expected: transition runs, orb colour changes to the new theme's palette, captions advance; a rapid second click during the transition does nothing.

### Task 5: Cyberpunk silhouette and ocean finale

**Files:**
- Create: `src/silhouette.js`
- Modify: `src/main.js`, `src/voxels.js` (only if the ocean needs height animation)

**Interfaces:**
- Produces: `createSilhouette(scene): {group: THREE.Group, show(visible:boolean, color:number):void, update(dt:number,t:number):void}`.

- [ ] **Step 1: Implement:** a standing humanoid outline (cat-ear head, tail) drawn as a closed tube/line loop with emissive magenta or cyan material, subtle flicker; visible only on `cyberpunk`.
- [ ] **Step 2:** Show it when a transition to `cyberpunk` completes; hide when leaving.
- [ ] **Step 3: Ocean finale:** after `ocean` completes, animate voxel y-offsets with a travelling sine wave (cheap: update instance matrices for the ocean-only band, or a vertex-shader offset); after 6s idle, auto-trigger `transitionTo("minecraft")` to loop.
- [ ] **Step 4: Verify:** run through all four themes; Expected: neon silhouette appears only in cyberpunk, ocean waves move, the loop returns to the cabin, and the frame rate stays smooth (watch for sustained drops below 50fps; if so lower `VOXEL_COUNT` to 8000).

### Task 6: Final verification

- [ ] **Step 1:** `node --test tests/` — Expected: all PASS.
- [ ] **Step 2:** Load the page at a 720x1280 viewport and a desktop viewport; Expected: no console errors, no layout overflow, captions readable.
- [ ] **Step 3:** Switch away from the tab for 10s and back; Expected: no visual jump (dt clamp working).
- [ ] **Step 4:** Add a short `README.md`: how to run (`python -m http.server 8000`), controls (click orb / tap), how to tweak `VOXEL_COUNT`.
