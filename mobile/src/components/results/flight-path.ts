import type { Night, NightSession } from '../../data/night.ts';

const SAMPLES = 240;
const MINUTE = 60_000;
const MINUTES_PER_DAY = 1440;
export const DAWN_START = 0.93;

export function unit(value: number): number {
  'worklet';
  return Math.max(0, Math.min(1, value));
}

export function smooth(value: number): number {
  'worklet';
  const t = unit(value);
  return t * t * (3 - 2 * t);
}

export function sample(values: readonly number[], p: number): number {
  'worklet';
  const position = unit(p) * (values.length - 1);
  const i = Math.min(values.length - 2, Math.floor(position));
  return values[i] + (values[i + 1] - values[i]) * (position - i);
}

type Leg = {
  start: number;
  end: number;
  session?: NightSession;
  sleep?: boolean;
  dawn?: boolean;
};

type Segment = Leg & { from: number; to: number; altitude: number; unlocks: number[] };

function legsFor(night: Night): Leg[] {
  const { opensAt, closesAt } = night.round;
  const legs: Leg[] = [];
  let cursor = opensAt;

  for (const session of [...night.sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    const start = Math.max(cursor, session.startedAt);
    const end = Math.min(closesAt, session.endedAt);
    if (end <= start) continue;
    if (start > cursor) legs.push({ start: cursor, end: start });
    legs.push({ start, end, session });
    cursor = end;
  }

  const dawn = new Date(closesAt);
  dawn.setHours(5, 30, 0, 0);
  const dawnAt = Math.max(cursor, Math.min(closesAt, dawn.getTime()));
  if (cursor < dawnAt) legs.push({ start: cursor, end: dawnAt, sleep: true });
  if (dawnAt < closesAt) legs.push({ start: dawnAt, end: closesAt, dawn: true });
  return legs;
}

function altitudeAt(segment: Segment, p: number): number {
  const length = segment.to - segment.from;
  const elapsed = unit((p - segment.from) / length);
  if (!segment.session) {
    const target = segment.sleep || segment.dawn ? 0.44 : Math.min(segment.altitude, 0.23);
    const settle = Math.min(1, length / 0.04);
    return unit(segment.altitude + (target - segment.altitude) * smooth(elapsed) * settle);
  }

  let altitude = segment.altitude;
  let cursor = segment.from;
  const climbing = 0.62 / length;

  for (const unlock of segment.unlocks) {
    const dipLength = Math.min(0.021, length * 0.22);
    const dipStart = Math.max(cursor, Math.min(unlock, segment.to - dipLength));
    const dipEnd = Math.min(segment.to, dipStart + dipLength);
    const climb = (at: number) => 0.94 - (0.94 - altitude) * Math.exp(-climbing * (at - cursor) * 2.3);
    if (p < dipStart) return climb(p);
    altitude = climb(dipStart);
    const bottom = Math.max(0.09, altitude - 0.23);
    if (p < dipEnd) return altitude + (bottom - altitude) * smooth((p - dipStart) / (dipEnd - dipStart));
    altitude = bottom;
    cursor = dipEnd;
  }

  return 0.94 - (0.94 - altitude) * Math.exp(-climbing * (p - cursor) * 2.3);
}

function captionFor({ session, sleep, dawn, start, end }: Leg, index: number, preview: boolean): string {
  if (session) return `${session.course}, climbing`;
  if (dawn) return 'Morning';
  if (sleep) return 'Asleep';
  if (index === 0) return 'The round opens';
  if (preview) {
    const dinner = new Date(start);
    dinner.setHours(19, 0, 0, 0);
    if (start < dinner.getTime() && end > dinner.getTime()) return 'Dinner';
  }
  return 'Taking a break';
}

/** Local minutes advance past midnight so the sky can interpolate across it. */
function skyMinute(time: number, roundClose: number): number {
  const date = new Date(time);
  const day = new Date(roundClose);
  day.setHours(0, 0, 0, 0);
  return date.getHours() * 60 + date.getMinutes() + (date.getSeconds() * 1000 + date.getMilliseconds()) / MINUTE
    + (time >= day.getTime() ? MINUTES_PER_DAY : 0);
}

export function flightPath(night: Night, preview = false) {
  const legs = legsFor(night);
  const hasDawn = legs.some((leg) => leg.dawn);
  const work = legs.reduce((sum, leg) => sum + (leg.session ? leg.end - leg.start : 0), 0);
  const rest = legs.reduce((sum, leg) => sum + (leg.session || leg.dawn ? 0 : Math.sqrt(leg.end - leg.start)), 0);
  const workShare = work > 0 ? (rest > 0 ? 0.75 : hasDawn ? DAWN_START : 1) : 0;
  const restShare = (hasDawn ? DAWN_START : 1) - workShare;
  let progress = 0;
  let altitude = 0.22;

  const segments: Segment[] = legs.map((leg) => {
    const from = progress;
    const duration = leg.end - leg.start;
    progress = leg.dawn ? 1 : from + (leg.session ? workShare * duration / work : restShare * Math.sqrt(duration) / rest);
    const unlocks = (leg.session?.splits ?? []).map((split) => {
      const session = leg.session;
      const at = session ? session.startedAt + unit(split) * (session.endedAt - session.startedAt) : leg.start;
      return from + (progress - from) * unit((at - leg.start) / duration);
    }).sort((a, b) => a - b);
    const segment = { ...leg, from, to: progress, altitude, unlocks };
    altitude = altitudeAt(segment, progress);
    return segment;
  });

  function segmentAt(p: number) {
    return segments.find((segment) => p < segment.to) ?? segments.at(-1);
  }

  function timeAt(p: number): number {
    if (p >= 1) return night.round.closesAt;
    const segment = segmentAt(unit(p));
    if (!segment) return night.round.closesAt;
    return segment.start + (segment.end - segment.start) * unit((p - segment.from) / (segment.to - segment.from));
  }

  const times = Array.from({ length: SAMPLES + 1 }, (_, i) => timeAt(i / SAMPLES));
  const minutes = times.map((time) => skyMinute(time, night.round.closesAt));
  const altitudes = times.map((_, i) => {
    const p = i / SAMPLES;
    const segment = segmentAt(p);
    return segment ? altitudeAt(segment, Math.min(p, segment.to)) : 0.22;
  });
  const pitches = altitudes.map((_, i) => {
    const before = altitudes[Math.max(0, i - 3)];
    const after = altitudes[Math.min(SAMPLES, i + 3)];
    return Math.max(-0.36, Math.min(0.44, (before - after) * 4));
  });

  return {
    timeAt,
    times,
    minutes,
    altitudes,
    pitches,
    unlocks: segments.flatMap((segment) => segment.unlocks),
    captions: segments.map(({ from, to, unlocks }, i) => ({
      from,
      to,
      unlocks,
      text: captionFor(segments[i], i, preview),
    })),
  };
}

export type FlightPath = ReturnType<typeof flightPath>;
