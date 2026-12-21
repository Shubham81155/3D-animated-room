export const THEME_ORDER = ["minecraft", "medieval", "cyberpunk", "ocean"];

export const PALETTES = {
  minecraft: { orb: 0xff4fd8, accent: 0x7ec850 },
  medieval: { orb: 0xffb347, accent: 0xb5651d },
  cyberpunk: { orb: 0x35ffa8, accent: 0xff2a6d },
  ocean: { orb: 0x4fc3ff, accent: 0x1b6ca8 },
};

export function nextTheme(name) {
  const i = THEME_ORDER.indexOf(name);
  if (i < 0) return THEME_ORDER[0];
  return THEME_ORDER[(i + 1) % THEME_ORDER.length];
}

export function prevTheme(name) {
  const i = THEME_ORDER.indexOf(name);
  if (i < 0) return THEME_ORDER[0];
  return THEME_ORDER[(i - 1 + THEME_ORDER.length) % THEME_ORDER.length];
}
