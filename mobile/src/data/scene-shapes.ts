/** Blends two hex colors. Anything that is not a hex color comes back unchanged. */
export function mixHex(from: string, to: string, amount: number): string {
  const read = (hex: string) => {
    const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
    if (!match) return null;
    const full = match[1].length === 3 ? match[1].split('').map((c) => c + c).join('') : match[1];
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const a = read(from);
  const b = read(to);
  if (!a || !b) return from;
  const channel = (i: number) => Math.round(a[i] + (b[i] - a[i]) * amount).toString(16).padStart(2, '0');
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

/** The mockup's random generator, so the stars land where they do in the design. */
export function seeded(seed: number): () => number {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

// Stars are drawn in points and cropped to fit, so they stay round and small on any screen.
export function starPaths(width = 430, height = 932, count = 130): [string, string] {
  const random = seeded(41);
  const faint: string[] = [];
  const clear: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = random() * width;
    const y = Math.pow(random(), 1.4) * 0.7 * height;
    const r = 0.4 + random() * 1.1;
    const alpha = 0.35 + random() * 0.65;
    (alpha > 0.675 ? clear : faint).push(
      `M${(x - r).toFixed(2)} ${y.toFixed(2)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0`,
    );
  }
  return [faint.join(''), clear.join('')];
}

// Two skylines from the generator in mockups/results/flight.html, repeated side by side so they can slide forever.
export const WORLD = 2600;
export const BASE = 294;
export const LEVELS = 4;

export type Window = [across: number, down: number, on: number, off: number];
export type Building = { x: number; w: number; h: number; windows: Window[] };
export type Layer = { buildings: Building[]; tower?: Building; speed: number; alpha: number };

export const rect = (x: number, y: number, w: number, h: number) =>
  `M${x.toFixed(1)} ${y.toFixed(1)}h${w.toFixed(1)}v${h.toFixed(1)}h${(-w).toFixed(1)}z`;

export function generate(near: boolean): Building[] {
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

export function outline({ buildings, tower }: Layer, copies: number): string {
  let d = '';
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

export const LAYERS: Layer[] = [false, true].map((near) => {
  const buildings = generate(near);
  // One water tower in the whole city, on a tall far roof, so even a wide window shows only a few.
  const tower = near
    ? undefined
    : buildings.filter((b) => b.x > 500 && b.x < 1000).reduce((tallest, b) => (b.h > tallest.h ? b : tallest));
  return { buildings, tower, speed: near ? 1 : 0.35, alpha: near ? 0.85 : 0.42 };
});

/** Windows are lit for a while after their switch-on time, and go dark again at their switch-off time. */
export function litWindows(buildings: Building[], minute: number, copies: number): string[] {
  const out: string[] = Array.from({ length: LEVELS }, () => '');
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

// The drawing is the hawk in mockups/results/flight.html: a red-tailed hawk seen from above,
// banking right, in a box around its body.
const BOX = 140;

// A wing in its own frame, shoulder at the origin and tip toward the top. Long and broad, with
// the outer feathers spread like fingers.
const WING =
  'M13 -2C18 -10 21 -19 19.5 -28C18 -40 13 -52 7.5 -64L4 -50' +
  'Q5.5 -65.5 -1 -66L-2 -48.5Q-1.5 -64 -8.5 -62.5L-6.8 -46' +
  'Q-8 -59.5 -14.5 -56L-11 -42.5Q-13.5 -53 -19 -48.5L-14.5 -38' +
  'C-19.5 -34 -19 -27 -17.5 -20C-16 -12 -13 -7 -9 -2Z';
// The short feathers over the shoulder, and the bars across the long ones.
const COVERTS = 'M13 -2C18 -10 21 -19 19.5 -28C18.8 -33 17 -38 15 -43C13 -34 4 -27 -5 -21C-9 -17 -9 -8 -7 -2Z';
const BARS = 'M-16.5 -27C-8 -31 -1 -36 5 -44M-15 -17.5C-11 -19 -8.5 -20.5 -6 -22.5';
const TAIL = 'M-10 -3L-37 -13Q-44 0 -37 13L-10 3Z';
const TAIL_BAR = 'M-33.5 -11.6Q-39.5 0 -33.5 11.6';
const BODY =
  'M31 2.4Q30.5 -1.8 26 -3.2Q21.5 -6.6 16.5 -5.4Q3 -8.4 -15 -3L-15 3' +
  'Q3 8.4 16.5 5.4Q21.5 5.8 25 2.8Q28.5 1 31 2.4Z';


const REST_LEAN = 0.2;

export const HAWK = { BOX, WING, COVERTS, BARS, TAIL, TAIL_BAR, BODY, REST_LEAN };
