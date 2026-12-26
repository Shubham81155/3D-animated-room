// Pure data (no three import, runs under node). Worlds listed here get a detailed room behind the cubes.
// main / amb: baked light that can be switched off (fire, neon) and light that stays (moon, day, city), with their strengths.
// lights: small live lights on top of the baked ones, for sparkle and flicker. [x, y, z, colour, candela]
// things: what you can use. box: [centre x, y, z, size x, y, z]; acts are in the world's scene file.
const F = 'assets/worlds/';

export const WORLDS = {
  minecraft: {
    glb: F + 'minecraft.glb', main: F + 'minecraft_main.webp', amb: F + 'minecraft_amb.webp', mainLevel: 1.15, ambLevel: 1.9,
    flicker: 0.06, edge: 0xffc060, probe: [0, 0.2, 0.5], full: 13,
    lights: [[0, -1.6, -4.7, 0xff8a3a, 7], [0, 1.9, 0.5, 0xffb060, 4]],
    things: [
      { id: 'lid', box: [2.95, -1.95, -5.75, 1.6, 1.2, 1.1] },
      { id: 'lights', box: [0, -1.6, -5.6, 2.1, 1.7, 1.4] },
      { id: 'lights', box: [0, 2.4, 0.5, 0.6, 1.0, 0.6] },
      { id: 'day', box: [6.4, 1.25, 0, 0.4, 2.8, 2.8] },
      { id: 'day', box: [-4.75, -1.8, -4.8, 2.1, 1.0, 3.5] },
    ],
  },
  medieval: {
    glb: F + 'medieval.glb', main: F + 'medieval_main.webp', amb: F + 'medieval_amb.webp', mainLevel: 1.8, ambLevel: 4.0,
    flicker: 0.07, edge: 0xffa040, probe: [0, 0.4, 0.5], full: 13,
    lights: [[0, 2.3, 0, 0xff9a4a, 5], [-3.3, -0.9, 0.7, 0xff9a4a, 2]],
    things: [
      { id: 'lid', box: [0, -1.95, -5.25, 1.8, 1.2, 1.0] },
      { id: 'lights', box: [0, 1.9, 0, 2.1, 0.7, 2.1] },
      { id: 'lights', box: [-3.28, -1.35, 0.65, 0.6, 0.6, 1.5] },
      { id: 'lights', box: [4.1, -1.1, -5.4, 0.9, 1.0, 0.4] },
      { id: 'lights', box: [-4.25, -1.3, -5.75, 1.0, 2.6, 0.4] },
      { id: 'cloth', box: [0, 1.5, -6.4, 4.7, 4.6, 0.3] },
      { id: 'cloth', box: [6.4, 1.6, 0.6, 0.3, 3.9, 1.5] },
      { id: 'cloth', box: [-6.4, 1.6, 0.6, 0.3, 3.9, 1.5] },
    ],
  },
  cyberpunk: {
    glb: F + 'cyberpunk.glb', main: F + 'cyberpunk_main.webp', amb: F + 'cyberpunk_amb.webp', mainLevel: 2.0, ambLevel: 3.0,
    flicker: 0.015, edge: 0x40e0ff, probe: [0, 0.4, -0.5], full: 13,
    lights: [[3.9, -0.6, -5.0, 0x60d8ff, 2.5], [5.6, 1.0, 0, 0xff3a90, 4]],
    things: [
      { id: 'lights', box: [6.35, 1.0, 0, 0.5, 2.9, 2.5] },
      { id: 'screen', box: [4.0, -0.95, -5.8, 2.6, 0.9, 0.6] },
      { id: 'screen', box: [-5.35, -1.2, -5.7, 1.1, 1.1, 0.9] },
      { id: 'cat', box: [0, -0.4, -6.0, 2.4, 4.2, 0.5] },
    ],
  },
  ocean: {
    glb: F + 'ocean.glb', sky: F + 'ocean_sky.webp',
    flicker: 0, edge: 0xffb090, probe: [0, 1, 0], full: 50,
    lights: [[14, 7, -58, 0xff9a60, 6500], [-10, 12, 10, 0x8090ff, 160]],
    things: [{ id: 'buoy', box: [-4.5, 0.1, -9, 1.6, 3.4, 1.6] }],
  },
};
