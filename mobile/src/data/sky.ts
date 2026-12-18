// The sky over the city at any minute of the day. Pure math: the screens animate between these.

export type Sky = {
  top: string;
  middle: string;
  bottom: string;
  /** 0 to 1: how much the stars show and the windows are lit. */
  night: number;
  /** 0 low to 1 high, or null while the sun is down. */
  sun: number | null;
  /** 0 low to 1 high, or null while the sun is up. */
  moon: number | null;
};

export type Rgb = [number, number, number];

export type SkyKey = { minute: number; top: Rgb; bottom: Rgb };

export const MINUTES_PER_DAY = 1440;

/** New York in December: the sun rises at 7:15 am and sets at 4:30 pm. */
export const SUNRISE_MINUTE = 7 * 60 + 15;
export const SUNSET_MINUTE = 16 * 60 + 30;

/** How far the middle band sits from the top color toward the bottom one. */
const MIDDLE_SHARE = 0.38;
const TWILIGHT_MINUTES = 90;

/** Keyframes across a day, in order. The first is also how the day ends. */
export const SKY_KEYS: readonly SkyKey[] = [
  { minute: 60, top: [7, 13, 32], bottom: [20, 34, 66] },
  { minute: 340, top: [24, 42, 84], bottom: [142, 112, 130] },
  { minute: 410, top: [94, 140, 186], bottom: [255, 190, 130] },
  { minute: 480, top: [142, 190, 220], bottom: [255, 228, 184] },
  { minute: 720, top: [104, 156, 204], bottom: [214, 226, 228] },
  { minute: 900, top: [104, 156, 204], bottom: [214, 226, 228] },
  { minute: 985, top: [66, 98, 150], bottom: [248, 186, 116] },
  { minute: 1030, top: [34, 50, 96], bottom: [226, 118, 74] },
  { minute: 1100, top: [15, 26, 56], bottom: [92, 66, 98] },
  { minute: 1230, top: [8, 15, 36], bottom: [28, 46, 84] },
];

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Minutes after local midnight, folded into one day. */
export function wrapMinute(minute: number): number {
  return ((minute % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

function mix(from: Rgb, to: Rgb, share: number): Rgb {
  return [
    Math.round(from[0] + (to[0] - from[0]) * share),
    Math.round(from[1] + (to[1] - from[1]) * share),
    Math.round(from[2] + (to[2] - from[2]) * share),
  ];
}

const hex = ([r, g, b]: Rgb) =>
  `#${[r, g, b].map((channel) => clamp(channel, 0, 255).toString(16).padStart(2, '0')).join('')}`;

export function skyAt(minute: number): Sky {
  const m = wrapMinute(minute);
  let index = SKY_KEYS.length - 1;
  for (let i = 0; i < SKY_KEYS.length - 1; i += 1) {
    if (m >= SKY_KEYS[i].minute && m < SKY_KEYS[i + 1].minute) {
      index = i;
      break;
    }
  }
  const from = SKY_KEYS[index];
  // The last keyframe runs to midnight, where the first one begins again.
  const to = SKY_KEYS[(index + 1) % SKY_KEYS.length];
  const span = (to.minute - from.minute + MINUTES_PER_DAY) % MINUTES_PER_DAY || MINUTES_PER_DAY;
  const share = (m - from.minute + MINUTES_PER_DAY) % MINUTES_PER_DAY / span;
  const top = mix(from.top, to.top, share);
  const bottom = mix(from.bottom, to.bottom, share);

  // Elevation follows a half sine from sunrise to sunset.
  const dayLength = SUNSET_MINUTE - SUNRISE_MINUTE;
  const up = m > SUNRISE_MINUTE && m < SUNSET_MINUTE;
  const sun = up ? Math.sin((Math.PI * (m - SUNRISE_MINUTE)) / dayLength) : null;
  // Stars and lit windows come in over the hour and a half after sunset, and go before sunrise.
  const fade = up ? 0 : Math.min((m - SUNSET_MINUTE + MINUTES_PER_DAY) % MINUTES_PER_DAY, (SUNRISE_MINUTE - m + MINUTES_PER_DAY) % MINUTES_PER_DAY);
  const night = clamp(fade / TWILIGHT_MINUTES, 0, 1);

  // The moon is up whenever the sun is down, highest in the middle of the dark.
  const darkLength = MINUTES_PER_DAY - dayLength;
  const intoDark = (m - SUNSET_MINUTE + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const moon = sun === null ? (m === SUNRISE_MINUTE ? 0 : Math.sin((Math.PI * intoDark) / darkLength)) : null;

  return {
    top: hex(top),
    middle: hex(mix(top, bottom, MIDDLE_SHARE)),
    bottom: hex(bottom),
    night,
    sun,
    moon,
  };
}

export const SKY_STOPS: { minute: number; sky: Sky }[] = SKY_KEYS.map((key) => ({
  minute: key.minute,
  sky: skyAt(key.minute),
}));

// The scene darkens behind text by day. These match the theme's background and text.
const VEIL: Rgb = [11, 20, 40];
const TEXT: Rgb = [245, 239, 227];
const READABLE = 4.5;
/** Text on the sky sits above this line, as a share of the gradient. */
const TEXT_LINE = 0.6;

const rgb = (color: string): Rgb => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as Rgb;

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** How strong a veil, 0 to 1, keeps the app's text readable over the sky at this minute. 0 at night. */
export function veilFor(minute: number): number {
  const sky = skyAt(minute);
  const middle = rgb(sky.middle);
  const line = mix(middle, rgb(sky.bottom), (TEXT_LINE - 0.45) / 0.55);
  const behind = luminance(middle) > luminance(line) ? middle : line;
  const text = luminance(TEXT) + 0.05;
  for (let veil = 0; veil < 1; veil += 0.01) {
    if (text / (luminance(mix(behind, VEIL, veil)) + 0.05) >= READABLE) return Math.round(veil * 100) / 100;
  }
  return 1;
}
