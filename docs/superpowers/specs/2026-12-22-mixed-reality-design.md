# Mixed-Reality Room Remix: design (2026-12-22)

## Intent and why
The user wants the effect in the original headset video for real: their actual room transforms into other worlds, in mixed reality, driven by spoken commands to an orb. No touch to change scenes, and no faking: transformations are built on the real surfaces the device can perceive, not on a virtual room pasted over the camera image. Primary device: the user's Android phone (Chrome). It must adapt automatically to a Meta Quest 3 and other WebXR devices.

## Goals
- New page `ar.html` (desktop `index.html` stays as is). WebXR `immersive-ar` session with camera/passthrough.
- **Capability tiers**, picked at session start by feature detection, best first:
  1. `mesh-detection` (Quest 3/3S, Android XR): real room mesh (walls, floor, furniture with semantic labels) is voxelised.
  2. `depth-sensing` (ARCore Depth phones, Android XR, Quest 3): surfaces in view are voxelised from depth and accumulated in a world-space voxel grid as the user looks around; virtual content is occluded by real objects.
  3. `plane-detection` (Quest 2/Pro, some others): detected planes (walls/floor/tables) are voxelised.
  4. `hit-test` only (any ARCore phone): a sweep of hit-test rays around the view centre accumulates real surface points into the voxel grid as the user looks around.
  5. No `immersive-ar`: a plain message explaining that the device/browser has no WebXR AR, with a link to the desktop version.
  Tiers combine where available (e.g. mesh for geometry + depth for occlusion). The active tier is shown in a small status line.
- **Real-surface voxels**: one world-space voxel grid (cell ~0.1 m on phones, ~0.08 m on Quest; tune). The real surfaces fill it. Each themed world re-skins those same voxels with its own materials (by surface type where known: floor, wall, ceiling, table/furniture, or by orientation when unlabelled: up-facing = floor/table, vertical = wall, down-facing = ceiling).
- **Worlds**: `reality` (no voxels, pure passthrough), `minecraft`, `medieval`, `cyberpunk`, `ocean`. Cyberpunk keeps the neon figure, placed on the largest wall. Ocean floods the floor voxels with animated water.
- **Transformation**: on command, voxels peel off the real surfaces, swirl in a vortex around the user, and settle back onto the same surfaces in the new world's materials (reuses the existing morph and vortex code adapted to variable voxel sets). `reality` dissolves voxels away.
- **Orb**: floats beside the user (lazy-follows head pose, about 0.6 m in front-right at eye height). It pulses while listening, flashes when a command is recognised, and changes colour per world.
- **Voice (on-device)**: Vosk speech recognition in the browser (WASM), small English model, grammar restricted to the command words. Audio never leaves the device. Commands: "orb" followed by one of `next`, `back`, `reality`, `minecraft`, `medieval`, `cyberpunk`, `ocean`. The wake word "orb" is required to avoid accidental triggers.
- **Captions**: a world-space text panel that follows gaze lazily, showing the existing per-world caption lines plus recognised commands ("ORB: CYBERPUNK").
- **Start flow**: one "Start" button (a user gesture is required by browsers for both XR and mic), which requests mic permission, loads the voice model (with progress), then enters AR. After that, no touch is needed.
- **Performance**: voxel budget scales by device (phone ~6000, Quest ~12000), instanced rendering, no per-frame allocation.

## Non-goals
- iOS/Safari AR (no WebXR there). Desktop page changes. Multiplayer. Audio/music. Hand-gesture commands. Publishing to a public host.

## Anti-goals
- Pasting a virtual room over the camera image and calling it MR.
- Sending microphone audio to any server.
- A page that silently does nothing: every failure (no AR, mic denied, model failed to load, feature unsupported) is shown in plain words.

## Constraints
- Three.js 0.170 via importmap, no build step (as today). WebXR requires a secure context: development runs over `adb reverse tcp:8000 tcp:8000` so the phone opens `http://localhost:8000/ar.html` (localhost counts as secure). The README documents this, plus the Quest equivalent.
- Voice: the `vosk-browser` library and the `vosk-model-small-en-us-0.15` model (~40 MB). The model is downloaded once into a local git-ignored `models/` folder by a documented script and served by the same local server. No CDN at runtime for the model.
- Unknowns to settle on device first: whether the mic keeps working during an AR session, the ARCore Depth availability on the user's phone, and whether WebXR mesh detection needs a Chrome flag or is on by default on Quest 3.

## Approaches considered
- **A. Own three.js code with a capability layer (chosen by user).** Reuses the existing morph, orb, themes and captions. Each tier only provides "real surface voxels". Most control, most reuse; we write the mesh/depth/plane handling ourselves.
- B. Google xrblocks: wraps the sensing features but brings its own framework and moves fast; weaker proven Quest support.
- C. Meta IWSDK: excellent on Quest, weak on the user's Android phone.
- Voice alternative rejected: Chrome's built-in speech recognition (sends audio to Google, not on Quest).

## Decided by the user
Approach A; on-device voice; Android phone first, Quest 3 and others through automatic capability detection; voice commands instead of touch; no faked MR.

## Camera mode (approved 2026-12-22, built first)
The user's phone has no ARCore, so WebXR AR cannot start on it; the user's PC has a webcam. A new last tier, **camera mode**, is built first and is testable today on the PC:
- Webcam feed full-screen (mirrored, like a mirror) is the user's real room.
- **Mapping**: an on-device monocular depth model (Depth Anything V2 small via transformers.js, WebGPU with WASM fallback) estimates depth of the current frame while the user holds still (a few seconds). Depth + the frame's colours are turned into real-surface voxels (orientation from depth gradients: up / vertical / down).
- **Transform** on voice command: voxels appear exactly over the real image (coloured from the camera pixels, so the peel-off starts seamless), fly in the vortex, and settle back in place skinned as the new world. "Reality" dissolves them back to the live feed. "Orb, remap" re-runs mapping.
- Limits (accepted): fixed viewpoint (the webcam doesn't move); estimated, softer depth; depth runs only during mapping so rendering stays smooth.
- On phones without ARCore the same mode applies (rear camera); gyro look-around is deferred.
- The depth model is downloaded from the Hugging Face hub on first use and cached by the browser; nothing from the camera or mic is uploaded anywhere.

## Decisions after the builder check
- User's phone: **vivo T5x**. It does not appear in Google's ARCore certified list in a search, so ARCore Depth support is unknown. The page detects tiers at runtime anyway, and the first task (device spike) reports exactly which features the phone grants. If the phone has no ARCore at all, WebXR AR won't start on it; the spike tells us that first.
- **Build order: phone first.** Spike, then hit-test and depth tiers (testable on the phone), then plane and mesh tiers, which ship as unverified code until a Quest is available.
- **Mic during AR (gated by the spike).** Default fallback if the mic is blocked in-session (proposed, user may override): a small floating mic button that is tapped to start listening; the command itself is still spoken.
- **Mapping phase** (my call): after entering AR, a short "look around to map your room" phase with a coverage meter; transformations then use whatever was mapped. The grid persists for the session through tracking loss; no persistence across sessions.
- **In-session messages** (my call): errors and status go to the world-space caption panel (Quest has no DOM overlay); on phones the DOM overlay is used too when available.
- **Local server** (my call): a tiny Python static server (`serve.py`) that sends COOP/COEP headers in case the voice engine needs SharedArrayBuffer; it replaces `python -m http.server`.
- **Phone classification** (my call): surfaces are classed by orientation (floor/table = up, wall = vertical, ceiling = down); Quest labels are used when present.
- **Neon figure** (my call): on the largest wall found; floats in front of the user if no wall is known.
- **Quest dev path** (my call): `adb reverse` with developer mode, same as the phone; no public tunnel.

## Left to the builder
Voxel cell size and budgets, exact theme palettes per surface type, the depth-sampling stride and accumulation rules, orb follow smoothing, caption panel styling, how command words map to fuzzy matches, and the order of tasks.
