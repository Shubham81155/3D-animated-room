# Animated Room

A glowing orb transforms a voxel room between themed worlds (Minecraft → Medieval → Cyberpunk → Ocean → loop) through a vortex of cubes. The cubes are one instanced Three.js mesh animated on the GPU. When they settle, they lock into a detailed world with PBR materials, light baked in Blender, and things you can use.

![The room mid-transformation: cubes swirling from Minecraft into the medieval world](docs/screenshots/vortex.jpg)

## Screenshots

| Minecraft | Medieval |
| --- | --- |
| ![Minecraft world: wooden room with a stone fireplace and a pink orb](docs/screenshots/minecraft.jpg) | ![Medieval world: candlelit stone hall with timber beams, a tapestry and a glass orb](docs/screenshots/medieval.jpg) |
| **Cyberpunk** | **Ocean** |
| ![Cyberpunk world: rainy neon city behind a glowing cat, mirrored in a wet floor](docs/screenshots/cyberpunk.jpg) | ![Ocean world: rolling reflective water, a buoy and a setting sun](docs/screenshots/ocean.jpg) |

### Things you can do

| The cubes hand over to the detailed room | Open the treasure chest |
| --- | --- |
| ![Half-metre blocks giving way to the finished medieval hall](docs/screenshots/reveal.jpg) | ![Open treasure chest in the medieval hall with the orb beside it](docs/screenshots/chest.jpg) |
| **Put out the candles: moonlight remains** | **Turn day into night in the cabin** |
| ![Medieval hall with the candles out, lit by moonlight from the windows](docs/screenshots/candles-out.jpg) | ![Minecraft cabin at night, lit by torches, with a dark window](docs/screenshots/night.jpg) |
| **Change the picture on the screens** | **Rock the buoy: it flashes and sends out ripples** |
| ![Two monitors showing a neon sunset in front of the city window](docs/screenshots/screens.jpg) | ![Buoy with a glowing lamp in the sea at sunset, ripples around it](docs/screenshots/buoy.jpg) |

Click them, or ask the orb for the lights and the chest: see [Controls](#controls).

## Run

No build step. Serve the folder and open it in a browser:

```
python serve.py
```

Then visit http://localhost:8000/ (`serve.py` listens on this computer only). It needs Python 3.8+; on Windows use `py serve.py` if `python` opens the Microsoft Store.

Three.js (0.170.0) is loaded from the jsdelivr CDN via an importmap, so you need network access on first load.

## Controls

You play the room; nothing advances on its own.

- Desktop: `WASD` / arrow keys move; hold the mouse button and drag to look. Click a thing to use it (table below). Click the orb or press `E` for the next world; `Q` goes back. `F` toggles pointer lock for continuous mouse-look (aim with the middle of the screen; a click on nothing casts; `Esc` releases).
- Touch: drag on the left half to move, on the right half to look; tap things to use them; tap the orb or the round button for the next world.
- Voice: press **Talk to the orb** (or `V`), allow the microphone, and wait for it to say it is ready. Start with "orb": "orb, take me to the ocean", "orb, next", "orb, back", "orb, lights off", "orb, light the candles", "orb, open the chest", "orb, where am I?", "orb, what can you do?". A world's name alone ("ocean") works too.
- The orb answers aloud with a voice installed on your computer, and does not listen while it speaks. It swells with your voice, so you can see that it hears you. If it is busy it does what you last asked as soon as it is free.
- Speech is recognised on your computer and never uploaded. It needs the voice model: `python scripts/get_models.py` once.
- Casting by key or click is ignored while the cubes are flying.

| World | Things to use |
| --- | --- |
| Minecraft | chest, fireplace and lantern (light on/off), window or bed (day/night) |
| Medieval | treasure chest, any candles (light on/off), tapestry and banners |
| Cyberpunk | neon sign (light on/off), screens (next picture), the cat |
| Ocean | the water, the buoy |

- Movement is clamped to the room walls (the ocean allows a larger area). Furniture has no collision.

## Tweaking

`VOXEL_COUNT` (default `12000`) is exported from `src/voxels.js`. Every theme is padded or trimmed to this count so morphing is 1:1. Change it there; lower values run faster on weak GPUs.

The picture resolution steps down by itself when frames run slow, and comes back up once if they recover.

### Detailed rooms

The finished rooms are in `assets/worlds/` (sources and licences: `assets/CREDITS.md`), so running the page needs nothing extra. If one cannot be loaded, its cube world stays. Each room has two baked lightmaps, one for fire or neon and one for moon, day or city light, so its lights can really be switched off. To rebuild one you need Blender 5.3:

```
python scripts/get_assets.py                                        # CC0 sources into blender/cache/
blender -b --factory-startup -P blender/medieval.py                 # or minecraft, cyberpunk, ocean; "-- draft" bakes quickly
```

Each world must stay under 60,000 triangles, 60 draw calls and 5 MB; `tests/assets.test.mjs` checks this.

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

Without voice, keys `1`–`4` pick minecraft, medieval, cyberpunk and ocean, and `0` returns to reality.

A command spoken or keyed during mapping, a transformation or a glide home is ignored and shown as `BUSY`.

### Walking

You can walk **only while a themed world is shown**. In reality, and while mapping, you stay where the webcam is, because the live picture is only true from there.

| Input | Effect |
| --- | --- |
| `W` `A` `S` `D` / arrow keys | walk (1.2 m/s, relative to where you look) |
| mouse drag | look around (a click without dragging does nothing) |
| `F` | toggle pointer lock for continuous mouse-look (`Esc` releases) |
| `H` | glide home to the webcam's viewpoint |
| `1`–`4`, `0` | worlds, reality |

Once you leave the webcam's viewpoint, the live picture fades into the world's sky colour and fog; the parts the camera never saw are empty. You can walk as far as the mapped voxels reach, and about a metre back from where you started. Stopping right next to the viewpoint settles you exactly on it. Changing from world to world keeps your position. `orb reality` and `orb remap` glide home first. There are no walking keys on touch devices; dragging looks around.

**Privacy:** camera and microphone data are processed in your browser and are never uploaded. The network is used only to download libraries from the jsdelivr CDN and the depth model from the Hugging Face hub (cached by the browser afterwards). `scripts/get_models.py` downloads the voice model once from alphacephei.com.

**Options:** `?fov=55` sets the assumed vertical field of view in degrees (default 45 on desktop; it changes the 3D shape of the swirl, not where voxels sit on the picture). `?debug` adds keys: `R` remap, `N`/`B` next/back.

**Limits**
- One viewpoint: the room is mapped from a single picture, so walking shows only the surfaces the camera saw, and things have no backs. Keep the camera still and say `orb remap` after moving it.
- Depth is estimated from a single picture, so the shape is soft and approximate.
- A dark or blank picture cannot be mapped.
- WebGPU is used when available; otherwise depth runs on WASM and mapping is slower.
- Phones without ARCore use the same mode with the rear camera (no gyro look-around). Phones need a secure context, e.g. `adb reverse tcp:8000 tcp:8000` and then `http://localhost:8000/ar.html`.
