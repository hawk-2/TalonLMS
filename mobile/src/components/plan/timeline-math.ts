export type Span = { start: number; end: number };

export const MIDNIGHT = 1440;
export const MORNING = 480;
export const MIN_LENGTH = 15;
export const STEP = 5;
export const SCALE = 96;

export function snap(minutes: number) {
  'worklet';
  return Math.round(minutes / STEP) * STEP;
}

export function minutesToPoints(minutes: number, scale: number) {
  'worklet';
  return minutes * scale / 60;
}

export function pointsToMinutes(points: number, scale: number) {
  'worklet';
  return points * 60 / scale;
}

export function clamp(value: number, min: number, max: number) {
  'worklet';
  return Math.max(min, Math.min(max, value));
}

// Worklets compile to constants, so a worklet must come before the ones that call it.
function fits(start: number, end: number, busy: readonly Span[]) {
  'worklet';
  if (start < MIDNIGHT && end > MIDNIGHT) return false;
  for (const block of busy) {
    if (start < block.end && end > block.start) return false;
  }
  return true;
}

export function resolveDrop(start: number, length: number, window: Span, busy: readonly Span[]): Span | null {
  'worklet';
  if (!Number.isFinite(start) || !Number.isFinite(length)) return null;
  const duration = Math.max(MIN_LENGTH, Math.round(length));
  const first = Math.ceil(window.start / STEP) * STEP;
  const last = Math.floor((window.end - duration) / STEP) * STEP;
  if (first > last) return null;

  const wanted = clamp(snap(start), first, last);
  const reaches = Math.max(wanted - first, last - wanted);
  for (let away = 0; away <= reaches; away += STEP) {
    const before = wanted - away;
    const after = wanted + away;
    if (before >= first && fits(before, before + duration, busy)) {
      return { start: before, end: before + duration };
    }
    if (away && after <= last && fits(after, after + duration, busy)) {
      return { start: after, end: after + duration };
    }
  }
  return null;
}

export function resolveResize(block: Span, delta: number, window: Span, busy: readonly Span[]): Span | null {
  'worklet';
  const ceiling = Math.min(window.end, block.start < MIDNIGHT ? MIDNIGHT : MIDNIGHT + MORNING);
  let limit = ceiling;
  for (const other of busy) {
    if (other.end > block.start) limit = Math.min(limit, other.start);
  }
  const shortest = block.start + MIN_LENGTH;
  if (limit < shortest || block.start < window.start) return null;
  const longest = block.end + Math.floor((limit - block.end) / STEP) * STEP;
  const end = clamp(block.end + snap(delta), shortest, Math.max(shortest, longest));
  return { start: block.start, end };
}

export function timeMinutes(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

export function timeValue(minutes: number) {
  const clock = ((minutes % MIDNIGHT) + MIDNIGHT) % MIDNIGHT;
  return `${String(Math.floor(clock / 60)).padStart(2, '0')}:${String(clock % 60).padStart(2, '0')}`;
}

export function timeLabel(minutes: number) {
  const clock = ((minutes % MIDNIGHT) + MIDNIGHT) % MIDNIGHT;
  const hour = Math.floor(clock / 60);
  return `${hour % 12 || 12}:${String(clock % 60).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`;
}

export function rangeLabel({ start, end }: Span) {
  const from = timeLabel(start);
  const to = timeLabel(end);
  return `${from.slice(-2) === to.slice(-2) ? from.slice(0, -3) : from} to ${to}`;
}

export function nextDate(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

export function eveningOffset(date: string, evening: string, time: string) {
  return timeMinutes(time) + (date === evening ? 0 : MIDNIGHT);
}

export function belongsToEvening(date: string, start: string, evening: string) {
  return timeMinutes(start) < MORNING ? date === nextDate(evening) : date === evening;
}

export function slotTimes(date: string, slot: Span) {
  return {
    date: slot.start >= MIDNIGHT ? nextDate(date) : date,
    start: timeValue(slot.start),
    end: timeValue(slot.end),
  };
}
