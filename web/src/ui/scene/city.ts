/*
 * Two skylines from the same generator the mobile app uses, with windows that
 * light up through the evening. Pure shapes: the view turns them into SVG.
 */
import { seeded } from "./sky.ts";

export const WORLD = 2600;
export const BASE = 294;
export const LEVELS = 4;

/** across, down, switch-on minute, switch-off minute */
type Window = [number, number, number, number];
export interface Building {
  x: number;
  w: number;
  h: number;
  windows: Window[];
}
export interface Layer {
  buildings: Building[];
  tower?: Building;
  /** How strongly its windows show. */
  alpha: number;
}

const rect = (x: number, y: number, w: number, h: number) =>
  `M${x.toFixed(1)} ${y.toFixed(1)}h${w.toFixed(1)}v${h.toFixed(1)}h${(-w).toFixed(1)}z`;

function generate(near: boolean): Building[] {
  const random = seeded(near ? 97 : 23);
  const out: Building[] = [];
  let x = -40;
  while (x < WORLD) {
    const w = (near ? 34 : 24) + random() * (near ? 46 : 34);
    const h = (near ? 46 : 110) + Math.pow(random(), 2) * (near ? 120 : 150);
    const windows: Window[] = [];
    for (let a = 7; a < w - 8; a += 9) {
      for (let b = 12; b < h - 6; b += 13) {
        if (random() < 0.5) windows.push([a, b, 960 + random() * 260, 1290 + random() * 260]);
      }
    }
    out.push({ x, w, h, windows });
    random(); // Unused, but it keeps every later building where it was.
    x += w + (random() > 0.8 ? 10 : 0);
  }
  return out;
}

/** Far skyline first, near skyline second. */
export const LAYERS: Layer[] = [false, true].map((near) => {
  const buildings = generate(near);
  const tower = near
    ? undefined
    : buildings
        .filter((b) => b.x > 500 && b.x < 1000)
        .reduce((tallest, b) => (b.h > tallest.h ? b : tallest));
  return { buildings, tower, alpha: near ? 0.85 : 0.42 };
});

/** The silhouette of one layer, repeated side by side `copies` times. */
export function outline({ buildings, tower }: Layer, copies: number): string {
  let d = "";
  for (let copy = 0; copy < copies; copy++) {
    const shift = copy * WORLD;
    for (const b of buildings) d += rect(b.x + shift, BASE - b.h, b.w + 0.6, b.h);
    if (tower) {
      const c = tower.x + shift + tower.w * 0.5;
      const y = BASE - tower.h;
      d += rect(c - 7, y - 19, 14, 12);
      d += `M${(c - 8).toFixed(1)} ${(y - 19).toFixed(1)}L${c.toFixed(1)} ${(y - 26).toFixed(1)}L${(c + 8).toFixed(1)} ${(y - 19).toFixed(1)}z`;
      d += rect(c - 6, y - 8, 1.6, 8) + rect(c + 4.4, y - 8, 1.6, 8);
    }
  }
  return d;
}

/** Windows are lit for a while after their switch-on time and go dark at their switch-off time. */
export function litWindows(buildings: Building[], minute: number, copies: number): string[] {
  const out: string[] = Array.from({ length: LEVELS }, () => "");
  const time = minute < 480 ? minute + 1440 : minute;
  for (let copy = 0; copy < copies; copy++) {
    const shift = copy * WORLD;
    for (const b of buildings) {
      for (const [a, c, on, off] of b.windows) {
        const k = Math.min(1, (time - on) / 25) * Math.min(1, (off - time) / 40);
        if (k <= 0) continue;
        const level = Math.min(LEVELS - 1, Math.floor(k * LEVELS));
        out[level] += rect(b.x + shift + a, BASE - b.h + c, 3.4, 5);
      }
    }
  }
  return out;
}
