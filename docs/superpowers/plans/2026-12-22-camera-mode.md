# Camera Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `ar.html` camera mode: the webcam's real room is mapped with on-device AI depth into voxels that transform between worlds on spoken "orb ..." commands.

**Architecture:** Plain ES modules under `src/mr/`, three.js scene whose camera matches the webcam, video as background. Pure, three-free modules (commands, surface, skins, vortex path) are unit-tested under node. Depth via transformers.js, voice via vosk-browser, both in the browser, on-device.

**Tech Stack:** three@0.170.0 (importmap, existing), `@huggingface/transformers` (pinned ESM from jsdelivr) with `onnx-community/depth-anything-v2-small`, `vosk-browser` (pinned from jsdelivr) with `vosk-model-small-en-us-0.15` served locally from `models/`, Python stdlib server, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-22-mixed-reality-design.md` (sections "Camera mode" and "Decisions after the builder check" bind this plan).

## Global Constraints
- No build step; ES modules + importmap; pin every CDN version.
- Nothing from the camera or mic leaves the machine. Model downloads are the only network use.
- Desktop `index.html` keeps working; existing 31 tests stay green.
- Commands: wake word `orb` + one of `next`, `back`, `reality`, `minecraft`, `medieval`, `cyberpunk`, `ocean`, `remap`.
- Every failure (camera denied, mic denied, model load failed, WebGPU missing → WASM fallback note) is shown in plain words on screen.
- No per-frame allocation in render updaters; voxel budget ≤ 12000 on desktop, ≤ 6000 on phones (`matchMedia('(pointer: coarse)')`).
- Only stop processes you started; never touch the user's server (python on port 8000).

## Review Focus
- Camera or mic permission denied, or no camera present: a clear message, no exception loop.
- A command spoken while a transformation runs: ignored (no double trigger), shown as "busy".
- "orb" alone, unknown words, or a command without "orb": ignored.
- Mapping while the image is nearly uniform (dark room, lens covered): produces few voxels and says "couldn't map, add light and say 'orb remap'".
- Window resize: video, canvas and the voxel overlay stay aligned.

---

### Task 1: Device bench (gate for the rest)
**Files:** Create `serve.py`, `scripts/get_models.py`, `bench.html`, `src/mr/bench.js`; modify `.gitignore` (add `models/`).
- `serve.py [--port N] [--isolate]`: stdlib static server rooted at the repo; `.wasm` → `application/wasm`; `--isolate` adds `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`; `Cache-Control: no-store`.
- `scripts/get_models.py`: downloads `https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip`, repacks it as `models/vosk-model-small-en-us-0.15.tar.gz` (the format vosk-browser's `createModel` expects), idempotent.
- `bench.html` + `bench.js`: one Start button; then reports in a list: camera ok + resolution; mic ok; WebGPU available; depth model load time and one inference time on a webcam frame (+ a small depth preview canvas); vosk model load time and live recognised text from the mic using a grammar of the command words + `[unk]`; `navigator.xr` immersive-ar support (expected false on PC).
- Verify: run the bench in headless Edge with `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream --use-file-for-fake-video-capture=<scratch .mjpeg of a room image> --use-file-for-fake-audio-capture=<scratch .wav of TTS "orb cyberpunk">` and report what each line says (recognised text must contain "orb cyberpunk"). Record whether `--isolate` is needed. Then the controller asks the user to run it on the real webcam.

### Task 2: Pure logic + tests
**Files:** Create `src/mr/commands.js`, `src/mr/surface.js`, `src/mr/skins.js`, `src/mr/vortex.js`, `tests/mr.test.mjs`.
- `parseCommand(text: string): {cmd: string} | null` — lowercase, finds `orb` followed (within 2 words) by a known command; also accepts "or b"/"orbit" mis-hearings? No: grammar-restricted recognition makes that unnecessary; exact words only. Tests: "orb cyberpunk" → cyberpunk; "the orb next please" → next; "cyberpunk" → null; "orb" → null; "orb banana" → null; "ORB Reality" → reality.
- `depthToVoxels(depth: Float32Array, w, h, rgba: Uint8ClampedArray, opts: {fovY:number, aspect:number, near:number, far:number, cell:number, budget:number, mirror:boolean}): {pos: Float32Array, color: Uint32Array(0xRRGGBB), kind: Uint8Array(0 up,1 wall,2 down), count}` — depth is relative inverse depth (bigger = nearer) normalised to [0,1]; distance = near + (1-d)*(far-near); unproject through a pinhole with the given fovY/aspect (camera at origin looking -z); sample on a pixel stride chosen so the count ≤ budget; normals from neighbouring unprojected points; kind from normal.y (> 0.6 up, < -0.6 down, else wall). Tests: a flat constant-depth plane → all `wall`, all z equal; a synthetic floor gradient (depth increasing toward the bottom rows) → mostly `up`; count ≤ budget; colours copied from rgba; mirror flips x sign.
- `skinColor(theme: string, kind: number, x, y, z, seed): number` — deterministic per voxel; palettes per theme × kind (minecraft: grass/plank/dirt; medieval: stone/wood/tapestry; cyberpunk: dark panels with cyan/magenta neon accents; ocean: water blues on up-facing, coral/sand elsewhere). Tests: deterministic; ocean+up is blue-dominant; every theme × kind returns an int in [0, 0xffffff].
- `vortexPoint(out: Float32Array(3), from:[x,y,z], to:[x,y,z], center:[x,y,z], p:number /*0..1 eased*/): void` — rotate about the Y axis through `center` by `(1-p)*2π` with radius swell `sin(πp)` (same feel as src/transition.js), lerp between from and to. Tests: p=0 → from, p=1 → to, no NaN, no allocation inside (out reused).

### Task 3: Camera-mode scene
**Files:** Create `ar.html`, `src/mr/main.js`, `src/mr/camera-mode.js`, `src/mr/depth.js`, `src/mr/voxel-morph.js`; modify `src/orb.js` only to add `setListening(on:boolean)` and `flash()`.
- `ar.html`: importmap (three, three/addons, @huggingface/transformers, vosk-browser), Start button, status line, caption element, message area.
- `depth.js`: `loadDepth(onProgress): Promise<{estimate(video|canvas): Promise<{data:Float32Array,w,h}>}>` (WebGPU if available, else WASM, reported in status).
- `voxel-morph.js`: `createVoxelMorph(scene, budget) → {setSurface(surface), show(theme, onDone), dissolve(onDone), busy, update(dt)}` — InstancedMesh of `budget` cubes sized to the cell; `show` from "reality" starts with camera colours at surface positions then vortexes to the same positions with `skinColor`; between worlds vortex with colour lerp; `dissolve` shrinks into the surface; per-instance delay 0–0.8 s, flight 2.2 s, like `src/transition.js`.
- `camera-mode.js`: webcam (`facingMode: 'user'` on desktop, `'environment'` on phones), mirrored video background plane/texture filling the view with the same FOV assumption as the unprojection (`fovY` 45° desktop default; tune), resize keeps alignment; mapping phase ("Hold still — mapping your room" with progress) runs `estimate` on a frame and builds the surface; orb (reuse `createOrb`) and captions (reuse `CAPTIONS`, plus command echo "ORB: CYBERPUNK"); dev-only keyboard (keys 1–5, R) when the URL has `?debug` for tests.
- `main.js`: Start → camera mode (WebXR tiers come later; if `navigator.xr` supports immersive-ar, show "Full AR mode for this device is coming next — using camera mode").
- Verify in headless Edge with the fake room video using `?debug` keys: screenshots of reality, minecraft, cyberpunk, ocean; voxels line up with the image.

### Task 4: Voice control
**Files:** Create `src/mr/voice.js`; modify `src/mr/camera-mode.js`, `ar.html`.
- `startVoice({modelUrl, words, onText, onState}): Promise<{stop()}>` — vosk-browser `createModel`, `KaldiRecognizer` with grammar `[...words, '[unk]']`, mic via getUserMedia mono 16 kHz AudioWorklet/ScriptProcessor feed; states: loading, listening, heard, error.
- Wire: `parseCommand` → next/back/named theme/reality/remap; ignored while `busy` with caption "BUSY"; orb `setListening(true)` while listening and `flash()` on a recognised command; errors shown in plain words.
- Verify in headless Edge with a fake mic `.wav` containing "orb minecraft … orb cyberpunk … orb reality" (Windows TTS via System.Speech into the scratchpad) and the fake room video: screenshots after each command, caption log.

### Task 5: README + real-webcam check
- README section "Camera mode": `python scripts/get_models.py`, `python serve.py`, open `http://localhost:8000/ar.html`, commands list, privacy note, limits.
- Controller runs the page on the user's real browser and asks the user to try the voice commands.
