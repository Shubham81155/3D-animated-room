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

You play the room; nothing advances on its own.

- Desktop: `WASD` / arrow keys move; hold the mouse button and drag to look; click (without dragging) or `E` casts the orb (next world); `Q` goes back one world. `F` toggles pointer lock for continuous mouse-look (click then casts; `Esc` releases).
- Touch: drag on the left half to move, drag on the right half to look; the round button (bottom-right) casts the orb.
- Casting is ignored while a transition is running.
- Movement is clamped to the room walls (the ocean allows a larger area). Furniture has no collision.

## Tweaking

`VOXEL_COUNT` (default `12000`) is exported from `src/voxels.js`. Every theme is padded or trimmed to this count so morphing is 1:1. Change it there; lower values run faster on weak GPUs.

## Tests

```
node --test tests/
```
