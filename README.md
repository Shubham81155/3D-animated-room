# Animated Room

A glowing orb transforms a voxel room between themed worlds (Minecraft → Medieval → Cyberpunk → Ocean → loop) through a vortex of cubes. The whole room is one Three.js `InstancedMesh`.

## Run

No build step. Serve the folder and open it in a browser:

```
python -m http.server 8000
```

Then visit http://localhost:8000/

Three.js (0.170.0) is loaded from the jsdelivr CDN via an importmap, so you need network access on first load.

## Controls

- Click the orb (or tap on touch screens) to start the transition to the next theme.
- Clicks during a transition are ignored.
- The canvas fills the window; works at portrait (720x1280) and desktop sizes.

## Tweaking

`VOXEL_COUNT` (default `12000`) is exported from `src/voxels.js`. Every theme is padded or trimmed to this count so morphing is 1:1. Change it there; lower values run faster on weak GPUs.

## Tests

```
node --test tests/
```
