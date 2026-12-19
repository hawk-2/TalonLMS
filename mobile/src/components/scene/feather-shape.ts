import { mixHex, seeded } from '../../data/scene-shapes.ts';

export type FeatherBand = {
  id?: string;
  color: string;
  /** Share of the feather's length, in any unit the caller keeps consistent. */
  length: number;
  /** Where this band splits, in the same unit, counted from the start of the band. */
  splits: number[];
};

/** One drawn piece: many barbs that share a band, a growth step and a shade. */
export type BarbPart = {
  d: string;
  color: string;
  /** Index into the bands, or -1 for the loose down at the quill. */
  band: number;
  step: number;
  /** The point on the shaft this piece grows from. */
  ox: number;
  oy: number;
};

/** A wide invisible stroke over one band, for tapping it. Only bands with an id can be tapped. */
export type BandHit = { d: string; id?: string; width: number };

export type FeatherShape = {
  viewWidth: number;
  viewHeight: number;
  parts: BarbPart[];
  hits: BandHit[];
  shaft: string;
  shaftWidth: number;
  barbWidth: number;
  steps: number;
};

export type ShapeOptions = {
  width: number;
  height: number;
  bands: FeatherBand[];
  /** 0 to 1. More detail means more barbs, more shades and more growth steps. */
  detail: number;
  seed: number;
  down: boolean;
  shaftColor: string;
  downColor: string;
};

// The frames from mockups/results/feather.html: the large plume, and the small lying one from the flock.
const TALL = { w: 430, h: 600, p0: [36, 590], p1: [150, 330], p2: [392, 34], vane: 178, stroke: 3.7 };
const FLAT = { w: 200, h: 44, p0: [2, 26], p1: [96, 14], p2: [190, 24], vane: 25, stroke: 2.3 };
const WHITE = '#ffffff';
const BLACK = '#000000';

type Point = [number, number];
const f = (n: number) => n.toFixed(1);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** All the geometry of one feather, as a few merged paths. Pure: same options, same shapes. */
export function featherShape(options: ShapeOptions): FeatherShape {
  const { width, height, bands, detail, seed, down, downColor } = options;
  const flat = height < width / 2;
  const frame = flat ? FLAT : TALL;
  const [p0, p1, p2] = [frame.p0, frame.p1, frame.p2];
  const total = bands.reduce((sum, b) => sum + b.length, 0);
  const list: FeatherBand[] = bands.length ? bands : [{ color: downColor, length: 1, splits: [] }];

  const at = (t: number): Point => [
    (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0],
    (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1],
  ];
  const ang = (t: number) =>
    Math.atan2(
      2 * (1 - t) * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]),
      2 * (1 - t) * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]),
    );
  const start = down ? 0.16 : 0.1;
  const shape = (u: number) => Math.pow(Math.sin(Math.PI * Math.min(1, 0.13 + u * 0.87)), 0.55) * (1 - 0.32 * u);

  const fine = detail >= 0.6;
  const steps = clamp(Math.round(2 + detail * 10), 2, 12);
  const count = Math.round(40 + detail * 150);
  const random = seeded(seed);

  // Keyed by band, step and shade so each group becomes one path.
  const groups = new Map<string, string[]>();
  const add = (key: string, d: string) => {
    const group = groups.get(key);
    if (group) group.push(d);
    else groups.set(key, [d]);
  };
  const hitPaths: string[][] = list.map(() => []);

  if (down) {
    for (let i = 0; i < 34; i++) {
      const t = 0.1 + random() * 0.09;
      const [x, y] = at(t);
      const side = i % 2 ? 1 : -1;
      const a = ang(t) + side * (0.9 + random() * 0.7);
      const L = frame.vane * (0.18 + random() * 0.26);
      const end = a - side * 0.5;
      const d = `M${f(x)} ${f(y)}q${f(Math.cos(a) * L * 0.6)} ${f(Math.sin(a) * L * 0.6)} ${f(Math.cos(end) * L)} ${f(Math.sin(end) * L)}`;
      const step = fine ? clamp(Math.floor(((t - start) / (1 - start)) * steps), 0, steps - 1) : 0;
      add(`-1|${step}|0`, d);
    }
  }

  if (total > 0) {
    for (const side of [1, -1]) {
      for (let i = 0; i < count; i++) {
        const u = i / (count - 1);
        const t = start + u * (1 - start);
        let m = u * total;
        let b = 0;
        while (b < list.length - 1 && m > list[b].length) m -= list[b++].length;
        const band = list[b];
        const [x, y] = at(t);
        let L = frame.vane * shape(u) * (side > 0 ? 1 : 0.46);
        let lean = 0.62 - u * 0.34;
        // Barbs next to a split pull apart, the way a ruffled feather does.
        for (const s of band.splits) {
          const d = m - s * band.length;
          const w = total / 36;
          if (Math.abs(d) < w) {
            const k = 1 - Math.abs(d) / w;
            lean += (d < 0 ? 0.42 : -0.3) * k * (side > 0 ? 1 : 0.7);
            L *= 1 - 0.26 * k * k;
            if (Math.abs(d) < w * 0.16) L *= 0.3;
          }
        }
        L *= 0.965 + random() * 0.07;
        lean += (random() - 0.5) * 0.035;
        const a = ang(t) + side * lean;
        const c = ang(t) + side * (lean + 0.34);
        const ex = x + Math.cos(a) * L;
        const ey = y + Math.sin(a) * L;
        const cx = x + Math.cos(c) * L * 0.55;
        const cy = y + Math.sin(c) * L * 0.55;
        const light = random() > 0.5;
        const amount = random();
        const d = `M${f(x)} ${f(y)}Q${f(cx)} ${f(cy)} ${f(ex)} ${f(ey)}`;
        // Five tones: two lighter, two darker, and the dark bars across the feather.
        let shade: number;
        if (Math.sin(u * 46 + side * 0.4) > 0.72) shade = 4;
        else if (light) shade = fine && amount * 13 >= 6.5 ? 1 : 0;
        else shade = fine && amount * 9 >= 4.5 ? 3 : 2;
        add(`${b}|${Math.min(steps - 1, Math.floor(u * steps))}|${shade}`, d);
        hitPaths[b].push(d);
      }
    }
  }

  const shadeColor = (band: number, shade: number): string => {
    if (band < 0) return downColor;
    const base = list[band].color;
    if (shade === 4) return mixHex(base, BLACK, 0.3);
    if (shade <= 1) return mixHex(base, WHITE, shade === 0 ? 0.06 : 0.12);
    return mixHex(base, BLACK, shade === 2 ? 0.045 : 0.09);
  };

  const parts: BarbPart[] = [];
  for (const [key, paths] of groups) {
    const [band, step, shade] = key.split('|').map(Number);
    const [ox, oy] = at(start + ((step + 0.5) / steps) * (1 - start));
    parts.push({ d: paths.join(''), color: shadeColor(band, shade), band, step, ox, oy });
  }

  return {
    viewWidth: frame.w,
    viewHeight: frame.h,
    parts,
    hits: hitPaths.flatMap((paths, band) =>
      paths.length && list[band].id ? [{ d: paths.join(''), id: list[band].id, width: frame.vane * 0.09 }] : [],
    ),
    shaft: `M${p0[0]} ${p0[1]}Q${p1[0]} ${p1[1]} ${p2[0]} ${p2[1]}`,
    shaftWidth: frame.stroke * 0.95,
    barbWidth: frame.stroke,
    steps,
  };
}
