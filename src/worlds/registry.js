// Pure data (no three import, runs under node). Worlds listed here get a detailed room behind the cubes.
// lights: small live lights on top of the baked ones, for sparkle and flicker. [x, y, z, colour, candela]
export const WORLDS = {
  medieval: {
    glb: 'assets/worlds/medieval.glb',
    lightmap: 'assets/worlds/medieval_light.webp',
    brightness: 1.8, // multiplies the baked light
    flicker: 0.07,
    edge: 0xffa040, // glow of the reveal front
    probe: [0, 0.4, 0.5], // where reflections are captured
    lights: [[0, 2.3, 0, 0xff9a4a, 5], [-3.3, -0.9, 0.7, 0xff9a4a, 2]],
  },
};
