/** Pure layout helpers for the calendar: colors, side-by-side lanes and overlaps. */

export const PX_PER_MINUTE = 1.6;
export const MIN_BLOCK_PX = 24;

/** Class colors in the order they are handed out, teal first. */
export const CLASS_COLORS = ["#cdebea", "#d1dafb", "#dde8d1", "#e8f5f9", "#e3e2f6"] as const;

/** One thing on the timeline, in milliseconds. Fixed events cannot be moved by the student. */
export interface Span {
  key: string;
  start: number;
  end: number;
  fixed?: boolean;
}
export interface Lane {
  lane: number;
  lanes: number;
}
export interface OverlapRange {
  start: number;
  end: number;
}
export interface SpanOverlap {
  a: Span;
  b: Span;
  start: number;
  end: number;
  minutes: number;
}

const intersects = (a: Span, b: Span) => a.start < b.end && a.end > b.start;

const HOUR = 60 * 60_000;
export const SHOWN_HOURS = 8;

/**
 * Where the drawn timeline ends: eight hours after opening, or the first full hour that leaves an
 * hour free after the latest item. Never past the stop time.
 */
export function shownEnd(start: number, stop: number, ends: readonly number[]): number {
  const latest = Math.max(start, ...ends.filter(Number.isFinite));
  const needed = Math.ceil((latest - start) / HOUR) + 1;
  return Math.min(stop, start + Math.max(SHOWN_HOURS, needed) * HOUR);
}

/** Distinct courses in a fixed order that does not depend on how assignments are sorted. */
export function courseOrder(courses: Iterable<string>): string[] {
  return [...new Set(courses)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function courseColor(course: string, order: readonly string[]): string {
  const index = order.indexOf(course);
  return CLASS_COLORS[(index < 0 ? order.length : index) % CLASS_COLORS.length]!;
}

/**
 * Put spans that touch each other into equal-width lanes. A group of connected spans shares one
 * lane count, so every span in the group has the same width. Spans that touch nothing get one lane.
 */
export function layoutLanes(spans: readonly Span[]): Map<string, Lane> {
  const result = new Map<string, Lane>();
  const sorted = [...spans].sort(
    (a, b) => a.start - b.start || b.end - a.end || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );
  let group: Span[] = [];
  let groupEnd = -Infinity;
  const flush = () => {
    const laneEnds: number[] = [];
    const placed: [string, number][] = [];
    for (const span of group) {
      let lane = laneEnds.findIndex((end) => end <= span.start);
      if (lane < 0) lane = laneEnds.length;
      laneEnds[lane] = Math.max(span.end, span.start);
      placed.push([span.key, lane]);
    }
    for (const [key, lane] of placed) result.set(key, { lane, lanes: laneEnds.length });
    group = [];
    groupEnd = -Infinity;
  };
  for (const span of sorted) {
    if (group.length && span.start >= groupEnd) flush();
    group.push(span);
    groupEnd = Math.max(groupEnd, span.end);
  }
  if (group.length) flush();
  return result;
}

/** Overlapping pairs the student caused. Two fixed events never count against each other. */
export function findSpanOverlaps(spans: readonly Span[]): SpanOverlap[] {
  const found: SpanOverlap[] = [];
  for (let i = 0; i < spans.length; i++)
    for (let j = i + 1; j < spans.length; j++) {
      const a = spans[i]!,
        b = spans[j]!;
      if ((a.fixed && b.fixed) || !intersects(a, b)) continue;
      const start = Math.max(a.start, b.start),
        end = Math.min(a.end, b.end);
      found.push({ a, b, start, end, minutes: Math.round((end - start) / 60_000) });
    }
  return found;
}

/** The stretches of one span that are shared with other spans, merged and sorted. */
export function overlapRanges(self: Span, spans: readonly Span[]): OverlapRange[] {
  const ranges: OverlapRange[] = [];
  for (const other of spans) {
    if (other.key === self.key || (self.fixed && other.fixed) || !intersects(self, other)) continue;
    ranges.push({ start: Math.max(self.start, other.start), end: Math.min(self.end, other.end) });
  }
  ranges.sort((a, b) => a.start - b.start);
  const merged: OverlapRange[] = [];
  for (const range of ranges) {
    const last = merged.at(-1);
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
  }
  return merged;
}

/** How many text lines fit in a block of this pixel height, never fewer than one. */
export function linesThatFit(heightPx: number, lineHeightPx = 18, paddingPx = 10): number {
  return Math.max(1, Math.floor((heightPx - paddingPx) / lineHeightPx));
}
