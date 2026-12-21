# Playable Room report

## Task 1 (commit 75b32e5)
RED: `node --test tests/` -> 1 failing file (tests/player.test.mjs, module ../src/player.js missing), 23 old passing.
GREEN: 31 tests pass (23 old + 8 new). BOUNDS ocean = 24 (not the plan's 30): the ocean voxel grid spans only +/-24.75 (voxels.js ocean N=100, step .5), so 30 would walk off the water.

## Task 2
- Floor surface y=-2.5 (voxels.js FLOOR_Y=-3, floor cell j=0 top) -> room eye y=-0.9 (1.6 above). Ocean surface peaks ~ -0.3 (base -2.6 + terrace ~1.75 + wave 0.32) -> ocean eye y=1.0, eased per frame.
- Walls' inner faces are at +/-6.5; clamp is 6.3.
- Orb offset (camera space) right .75 / up -.35 / forward -2.2 (landscape); portrait .4/-.5/-3.0 (portrait value changed AFTER the last screenshot, not re-verified). No per-frame allocation (OFFSET + tmp vector).
- autoTimer/loopTimer/drift removed; idle.js kept. Pointer lock: first click captures, later click or E casts, Q back, all gated on !room.busy; E/Q ignored on desktop when not locked. Touch: left-half stick, right-half look, round cast button. `window.__player` is the live state object.

## Verification (headless Edge, swiftshader, CDP driver in scratchpad drive.py, http.server on a random port, stopped afterwards)
Headless cannot pointer-lock, so the driver overrode `document.pointerLockElement` (test side only) to enable E/Q.
- Start: orb visible lower-right, hint shown, caption.
- W 3s: z 0 -> -2.1/-3; D: x -> 1.5/2.1 (limited by ~1fps dt cap). yaw set to pi/2: view rotated, orb stayed at same screen spot in front of the camera (1440x900 and 720x1280 screenshots).
- Teleported to (-50,-50): clamped to (-6.3,-6.3).
- E: busy true, then medieval; E again -> cyberpunk, orb turned green, neon silhouette visible in front of the camera at start. Q: starts transition back (busy true).
- Console: no errors from the app. Two harness-origin exceptions only: a SyntaxError at line 0 of the page root (from an evaluated expression, appears with no app script URL) and the DOMException from the driver's requestPointerLock in headless.
- Not verified: real pointer lock/mouse look, touch input, ocean eye height visually, medieval/ocean screenshots, portrait after final orb tweak, real framerate.
Screenshots: scratchpad d_/e_/p_ *.png.

## Follow-up: input friction fix
Changes: E/Q work unlocked; mouse drag looks (pointer capture), click without >5px movement casts; F toggles optional pointer lock (click casts when locked); touch mode only via `matchMedia('(pointer: coarse)')`; hint bigger with dark backing, fades after first cast or 12s of input activity; orb is drawn on top (depthTest off, renderOrder) and scaled 0.7.
Verification (headless Edge, CDP, NO faked pointer lock): W: z 0 -> -1.2; drag 120px left: yaw 0 -> 0.264 with no cast; plain click: minecraft -> medieval; E: -> cyberpunk; Q starts a transition back. Screenshot f_01_start.png (1440x900): orb overlaid on the red bed block, no clipping, hint visible bottom-left.
Not verified: real mouse/touch hardware, pointer-lock via F in a real browser, portrait after the change. A harness-origin SyntaxError (line 0 of page) still appears in the CDP log, no app errors.
