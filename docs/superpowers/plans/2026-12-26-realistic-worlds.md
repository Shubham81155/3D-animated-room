# Realistic Worlds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When the cubes settle, they lock into a detailed, light-weight PBR room, at 60 fps on integrated graphics.

**Architecture:** Blender scripts build low-poly rooms aligned to the existing cube layout, bake light to one lightmap per world and export GLB. The page loads each GLB in the background; a reveal sphere grows from the room centre, shrinking cubes and uncovering the room behind it. The vortex runs in the vertex shader.

**Tech Stack:** Three.js 0.170.0 (jsdelivr importmap), Blender (Cycles, bpy), Poly Haven CC0 textures/models, node --test.

**Spec:** docs/superpowers/specs/2026-12-26-realistic-worlds-design.md

## Global Constraints
- Per world: at most 60,000 triangles, 60 draw calls, 5 MB (GLB + lightmap). About 20 MB total.
- 60 fps target at 1080p on Intel UHD, automatic quality reduction.
- No build step to run the page. Shipped assets CC0 or made here.
- Controls, captions and ar.html unchanged. `createOrb(scene, camera)` with no options looks as it does today.
- Room space: floor surface y=-2.5, ceiling y=4.5, inner walls x,z = +/-6.5 (three.js axes).
- If a world's files fail to load, its cube world stays playable.

## Review Focus
- World file missing or offline: cubes stay, no error shown, casting still works (Task 2).
- Casting before the next world has loaded: vortex runs, the room is revealed when it arrives (Task 2).
- Casting during a reveal: ignored like any busy cast, never leaves half a room (Task 2).
- Slow frame after a hidden tab or a load hitch: quality must not drop because of one long frame (Task 1).
- Resize or quality change: picture keeps its aspect and resolution scale (Task 1).

### Task 1: GPU vortex and quality governor
**Files:** Create `src/quality.js`; modify `src/transition.js`, `src/main.js`; test `tests/quality.test.mjs`
**Interfaces:** Produces `createGovernor({levels, start}) -> {level, tick(dtMs) -> boolean}` (true when level changed);
`createRoom(scene, initial)` keeps `mesh, busy, current, transitionTo(name, onDone), update(dt)` and gains `setReveal(r)`:
cubes whose centre is within r of (0,1,0) shrink to nothing; `mesh.visible=false` once r covers the room.
- [ ] Tests: 90 frames of 25 ms drop one level; frames over 250 ms are ignored; 16.7 ms frames never drop; never below the last level; recovers at most once. Run, see fail.
- [ ] Implement governor (median of a 60-frame window, 2 s cooldown).
- [ ] Move vortex, waves and colour blend to the vertex shader; per-instance source/target attributes upload once per cast. Bloom at half resolution.
- [ ] `node --test` passes; bench: vortex and settled fps at least the baseline in all worlds. Commit.

### Task 2: World loader and reveal
**Files:** Create `src/worlds/registry.js`, `src/worlds/reveal.js`, `src/worlds/loader.js`, `src/worlds/materials.js`; modify `src/main.js`; test `tests/worlds.test.mjs`
**Interfaces:** `WORLDS[name] = {glb, lightmap, lightScale, lights, exposure}`;
`createReveal() -> {phase, radius, begin(), cover(), tick(dt)}` with phases `cubes|revealing|room|covering`;
`createWorlds(scene, renderer) -> {load(name) -> Promise<Group|null>, get(name), show(name), hide()}`.
- [ ] Tests: reveal goes 0 to full in 1.6 s and covering back in 0.5 s; begin during covering is ignored; every registry name is in THEME_ORDER. Run, see fail.
- [ ] Implement. Materials patch: lightmap supplies diffuse light, environment map supplies reflections only; discard outside the reveal radius with a glowing edge, using a no-discard variant once revealed.
- [ ] Browser check: with GLBs missing, all four cube worlds still cast. Commit.

### Task 3: Medieval world
**Files:** Create `scripts/get_assets.py`, `blender/common.py`, `blender/medieval.py`, `assets/worlds/medieval.glb`, `assets/worlds/medieval_light.webp`, `assets/CREDITS.md`; test `tests/assets.test.mjs`
**Interfaces:** `common.py` provides `pbr(name, slug, scale)`, `box(...)`, `import_model(slug, tris)`, `bake_and_export(world, size, samples)`.
- [ ] Test: each shipped GLB is within triangle, draw-call and byte budgets (parse the GLB JSON chunk in node). Run, see fail.
- [ ] Stone hall, timber beams, carved furniture, cloth tapestry, candles at the cube positions; bake; export.
- [ ] Test passes; screenshots from four directions reviewed; bench settled at 60 fps. Commit.

### Task 4: Glass orb
**Files:** Modify `src/orb.js`, `src/main.js`
**Interfaces:** `createOrb(scene, camera, {glass=false, light=false})`.
- [ ] Fresnel glass shell with inner glow (no transmission pass), one point light. ar.html unchanged. Screenshot, bench, commit.

**Checkpoint: the user judges the Medieval look before Tasks 5 to 7.**

### Task 5: Minecraft world
Blocky room with textured oak, cobblestone and flickering fire, same files and budgets as Task 3 (`blender/minecraft.py`).

### Task 6: Cyberpunk world
Wet reflective floor, neon signs, rain on the window over a city, cat stays (`blender/cyberpunk.py`, `src/worlds/rain.js`).

### Task 7: Ocean world
Animated reflective water shader and a CC0 sunset sky (`src/worlds/ocean.js`); no Blender room.

### Task 8: README, credits, final four-world bench and code review
