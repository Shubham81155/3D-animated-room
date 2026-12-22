# Animated Room

A glowing orb transforms a voxel room between themed worlds (Minecraft → Medieval → Cyberpunk → Ocean → loop) through a vortex of cubes. The whole room is one Three.js `InstancedMesh`.

## Run

No build step. Serve the folder and open it in a browser:

```
python serve.py
```

Then visit http://localhost:8000/ (`serve.py` listens on this computer only). It needs Python 3.8+; on Windows use `py serve.py` if `python` opens the Microsoft Store.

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

## Camera mode

`ar.html` turns the room your webcam sees into the same worlds, by voice. An on-device AI depth model maps the picture into voxels that lie over the real image; they swirl off, change world and settle back.

```
python scripts/get_models.py   # once: downloads the ~40 MB voice model into models/
python serve.py                # serves the folder on port 8000
```

`serve.py` listens on this computer only (localhost). Add `--lan` to expose it to your network; anyone on that network can then fetch the files in this folder.

Open http://localhost:8000/ar.html in Chrome or Edge, press **Start**, allow camera and microphone, and hold still while the room is mapped.

The first Start downloads the depth model (about 50 MB with WebGPU, about 27 MB on WASM; up to about 100 MB on a GPU without 16-bit float support), so the first mapping can take about a minute.

Say `orb` followed by one of:

| Command | Effect |
| --- | --- |
| `minecraft`, `medieval`, `cyberpunk`, `ocean` | transform into that world |
| `next`, `back` | cycle reality → minecraft → medieval → cyberpunk → ocean → reality |
| `reality` | dissolve back to the live picture |
| `remap` | map the room again (after you or the camera moved) |

A command spoken during mapping or a transformation is ignored and shown as `BUSY`.

**Privacy:** camera and microphone data are processed in your browser and are never uploaded. The network is used only to download libraries from the jsdelivr CDN and the depth model from the Hugging Face hub (cached by the browser afterwards). `scripts/get_models.py` downloads the voice model once from alphacephei.com.

**Options:** `?fov=55` sets the assumed vertical field of view in degrees (default 45 on desktop; it changes the 3D shape of the swirl, not where voxels sit on the picture). `?debug` adds keys: `1`–`4` worlds, `0` reality, `R` remap, `N`/`B` next/back.

**Limits**
- Fixed viewpoint: voxels stay where they were mapped, so keep the camera still and say `orb remap` after moving.
- Depth is estimated from a single picture, so the shape is soft and approximate.
- A dark or blank picture cannot be mapped.
- WebGPU is used when available; otherwise depth runs on WASM and mapping is slower.
- Phones without ARCore use the same mode with the rear camera (no gyro look-around). Phones need a secure context, e.g. `adb reverse tcp:8000 tcp:8000` and then `http://localhost:8000/ar.html`.
