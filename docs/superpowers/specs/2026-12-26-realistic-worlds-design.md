# Realistic worlds: design (approved 2026-12-26)

## Intent
Make the Animated Room (index.html) a browser showpiece: PBR materials, Blender-made models, baked light,
and a steady frame rate. Supersedes the "no photoreal assets / no heavy downloads" lines of the 2026-12-21 design.
The "showpiece" purpose is our reading; the user approved it without comment.

## Goals
- The cube vortex stays as the signature moment; when it settles, the cubes lock into a detailed room.
- Minecraft: stays blocky, textured wood and stone, flickering fire.
- Medieval: stone hall, timber beams, carved furniture, cloth tapestry, candlelight.
- Cyberpunk: wet reflective floor, neon signs, rainy city outside the window; neon cat stays.
- Ocean: moving reflective water under a real sunset sky.
- Orb: glass, lights the room around it.
- 60 fps target at 1080p on the dev laptop (i5-12450H, Intel UHD), automatic quality reduction if it dips.
- Light-weight models (user, 2026-12-26: "keep it light weight modeled"): low-poly shapes, detail from textures and
  baked light. Budget per world: at most 60,000 triangles, 60 draw calls, 5 MB. About 20 MB total (was 40).
- First world loads first, others in the background.
- Medieval is finished first so the look can be judged, then the rest.

## Non-goals
- Any change to controls, captions or webcam mode (ar.html).

## Anti-goals
- Stutter; a build step to run the page; shipping assets without a clear free licence.

## Constraints
- Shipped assets are CC0 (Poly Haven, ambientCG) or made here. Pinterest is for ideas only.
- Blender is installed on the dev machine; its generating scripts live in the repo. Running the page needs no Blender.
- ar.html imports orb.js, silhouette.js, themes.js, captions.js, player.js: those must keep working for it.

## Approaches
1. **Realistic rooms with light baked in Blender (chosen):** most impact, cheap per frame; bigger download, most work.
2. Cube world with PBR materials: lighter, keeps the style, but Blender adds little.
3. Fully live lighting (real-time GI, SSR): rejected, too heavy for integrated graphics.

## Left to the builder
Layouts, asset picks, texture sizes, compression, quality tiers, how cubes hand over to the room.
If a world's assets fail to load, the existing cube world remains playable.

## Addition (user, 2026-12-26: "more interactive and realistic. The orb should respond too")
- Each world bakes two lightmaps, switchable light (fire, neon) and ambient light (moon, day, city), so lights really go on and off.
- Clicking a thing uses it; clicking the orb (or E) changes world. A spark flies from the orb to the thing.
- The orb answers voice requests out loud with the computer's own voice and does not hear itself. No music, no story captions.
- Voice also covers lights on/off, open/close, hello, help, where am I.
