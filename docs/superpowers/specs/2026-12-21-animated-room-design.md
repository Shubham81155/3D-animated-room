# Animated Room: design (approved 2026-12-21)

## Intent
A browser recreation of the "room remix" mixed-reality video (vertical 720x1280 clip in this folder). A glowing orb transforms a room into other worlds via a voxel-cube vortex. The user wants something like the video; web is my call (user did not specify a platform).

## Goals
- Single web page, Three.js, runs by opening index.html via a local static server (no build step).
- First-person drifting camera in a low-poly room; vertical/portrait-friendly layout, works on desktop too.
- Glowing orb with orbiting rings; click/tap triggers transformation.
- Transformation: room shatters into thousands of glowing cubes (instanced mesh), vortex swirl, reassembles as next theme.
- Themes (cycle): Minecraft cabin, medieval bedroom, neon cyberpunk room (city window, neon silhouette). Orb colour follows theme.
- Word-by-word captions telling a short story.
- Finale: room dissolves into voxel ocean, then loops.
- Bloom post-processing for the neon/glow look.

## Non-goals
- Real AR/VR passthrough, photoreal assets, audio, the Pico snow-globe video.

## Anti-goals
- Heavy asset downloads or a build toolchain; janky frame rate (target 60fps on a laptop).

## Approaches considered
1. **Procedural geometry + instanced cubes + bloom (chosen):** no assets, fast, matches voxel/neon look.
2. Pre-rendered video/GIF loops: not interactive, defeats the point.
3. Loaded GLTF models: needs asset sourcing, larger, less control over the cube-shatter effect.

## Left to the builder
Exact room layouts, colours, caption wording, particle counts (tune for performance). Three.js loaded via local copy or CDN importmap (my call: CDN importmap, pinned version).
