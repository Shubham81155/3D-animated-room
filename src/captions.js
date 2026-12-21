export const LAST_LINGER = 1.5;

export const CAPTION_LINES = [
  { t: 0.6, text: "HE WAS STILL" },
  { t: 1.8, text: "AETHER, LOOK OUT" },
  { t: 3.0, text: "THE ROOM BEGAN TO HUM" },
  { t: 4.2, text: "BLOCKS LOST THEIR WEIGHT" },
  { t: 5.4, text: "NOW BACK TO" },
  { t: 6.6, text: "STONE AND TORCHLIGHT" },
  { t: 7.8, text: "THEN THE NEON CAME" },
  { t: 9.0, text: "NIGHT CITY FADES." },
  { t: 10.2, text: "AND THE TIDE TOOK EVERYTHING" },
];

// Each entry shows from its t until the next entry's t (or its explicit end).
// The last entry lingers LAST_LINGER seconds. "" outside any entry.
export function wordAt(timeline, time) {
  if (!Array.isArray(timeline) || !Number.isFinite(time)) return "";
  let idx = -1;
  for (let i = 0; i < timeline.length; i++) {
    if (timeline[i].t <= time) idx = i;
    else break;
  }
  if (idx < 0) return "";
  const e = timeline[idx];
  let end;
  if (typeof e.end === "number") end = e.end;
  else if (idx + 1 < timeline.length) end = timeline[idx + 1].t;
  else end = e.t + LAST_LINGER;
  return time < end ? e.text : "";
}
