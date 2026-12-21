import { splitTask } from "@hawk/scheduler";
import type { Clock } from "../clock/index.ts";
import type { Assignment, Block, Estimate, FixedEvent, Flight } from "../records/index.ts";

const minute = 60_000;
const time = (value: string) => {
  const result = Date.parse(value);
  if (!Number.isFinite(result)) throw new RangeError("Invalid timestamp");
  return result;
};
const iso = (value: number) => new Date(value).toISOString();
const duration = (block: Block) => (time(block.end) - time(block.start)) / minute;
const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }) =>
  time(a.start) < time(b.end) && time(b.start) < time(a.end);

export type Problem =
  | { kind: "overlap"; blockIds: [string, string] }
  | { kind: "fixed-event"; blockId: string; eventId: string }
  | { kind: "deadline"; blockId: string; assignmentId: string }
  | { kind: "stop-time"; blockId: string }
  | { kind: "underplanned"; assignmentId: string; missingMinutes: number };

export function checkPlan(
  flight: Flight,
  assignments: Assignment[],
  estimates: Estimate[],
  fixedEvents: FixedEvent[] = [],
): Problem[] {
  const problems: Problem[] = [];
  const blocks = flight.blocks.filter((b) => b.state !== "moved");
  for (const [i, block] of blocks.entries()) {
    if (duration(block) <= 0) throw new RangeError("Block must have positive duration");
    for (const other of blocks.slice(i + 1))
      if (overlaps(block, other))
        problems.push({ kind: "overlap", blockIds: [block.id, other.id] });
    for (const event of fixedEvents)
      if (overlaps(block, event))
        problems.push({ kind: "fixed-event", blockId: block.id, eventId: event.id });
    const assignment = assignments.find((a) => a.id === block.assignmentId);
    if (assignment && time(block.end) > time(assignment.dueAt))
      problems.push({ kind: "deadline", blockId: block.id, assignmentId: assignment.id });
    if (time(block.end) > time(flight.stopTime))
      problems.push({ kind: "stop-time", blockId: block.id });
  }
  for (const estimate of estimates) {
    if (estimate.finalMinutes === undefined) continue;
    const planned = blocks
      .filter((b) => b.assignmentId === estimate.assignmentId)
      .reduce((n, b) => n + duration(b), 0);
    if (planned < estimate.finalMinutes)
      problems.push({
        kind: "underplanned",
        assignmentId: estimate.assignmentId,
        missingMinutes: estimate.finalMinutes - planned,
      });
  }
  return problems;
}

export interface WorkInterval {
  blockId: string;
  start: string;
  end: string;
}
export interface FlightBreak {
  id: string;
  start: string;
  end: string;
  kind: "planned" | "unplanned";
}
export interface Deferred {
  block: Block;
  minutes: number;
}
export interface FlightState {
  flight: Flight;
  fixedEvents: FixedEvent[];
  assignments: Assignment[];
  estimates: Estimate[];
  intervals: WorkInterval[];
  breaks: FlightBreak[];
  plannedBreaksPerDay: number;
  deferred: Deferred[];
  accountedAt: string;
}
export interface Change {
  kind: string;
  blockId?: string;
  minutes?: number;
  detail?: string;
}
export interface Result {
  state: FlightState;
  changes: Change[];
  undo: FlightState;
}

export function createFlightState(
  flight: Flight,
  fixedEvents: FixedEvent[],
  assignments: Assignment[],
  estimates: Estimate[],
  clock: Clock,
): FlightState {
  return {
    flight: structuredClone(flight),
    fixedEvents: structuredClone(fixedEvents),
    assignments: structuredClone(assignments),
    estimates: structuredClone(estimates),
    intervals: [],
    breaks: flight.breaks.flatMap((item) => {
      const end =
        item.actualEnd ??
        (item.plannedMinutes > 0
          ? iso(time(item.start) + item.plannedMinutes * minute)
          : undefined);
      return end
        ? [
            {
              id: item.id,
              start: item.start,
              end,
              kind: item.plannedMinutes > 0 ? ("planned" as const) : ("unplanned" as const),
            },
          ]
        : [];
    }),
    plannedBreaksPerDay: 2,
    deferred: [],
    accountedAt: clock.now().toISOString(),
  };
}

export function confirm(
  state: FlightState,
  clock: Clock,
): Result & { problems: Problem[]; confirmed: boolean } {
  const problems = checkPlan(state.flight, state.assignments, state.estimates, state.fixedEvents);
  const undo = structuredClone(state);
  const next = structuredClone(state);
  const confirmed = !problems.some((p) => p.kind === "overlap");
  if (confirmed && !next.flight.confirmedAt) {
    next.flight.confirmedAt = clock.now().toISOString();
    next.flight.confirmedPlan = structuredClone({
      blocks: next.flight.blocks,
      breaks: next.flight.breaks,
    });
  }
  return {
    state: next,
    undo,
    changes: confirmed ? [{ kind: "confirmed" }] : [],
    problems,
    confirmed,
  };
}

function worked(state: FlightState, id: string): number {
  return state.intervals
    .filter((i) => i.blockId === id)
    .reduce((n, i) => n + (time(i.end) - time(i.start)) / minute, 0);
}
export function minutesWorked(state: FlightState, id: string): number {
  return worked(state, id);
}
export function timeLeft(state: FlightState, id: string, clock: Clock): number {
  const block = state.flight.blocks.find((b) => b.id === id);
  if (!block) return 0;
  const start = Math.max(clock.now().getTime(), time(block.start));
  const end = time(block.end);
  const paused = state.breaks.reduce(
    (total, pause) =>
      total + Math.max(0, Math.min(end, time(pause.end)) - Math.max(start, time(pause.start))),
    0,
  );
  return Math.max(0, (end - start - paused) / minute);
}
export function openBlocks(state: FlightState): Block[] {
  return state.flight.blocks.filter((b) => b.state !== "done" && b.state !== "moved");
}

// Advance over scheduled boundaries, including a laptop waking after several blocks.
function advance(state: FlightState, now: number, changes: Change[]) {
  const from = time(state.accountedAt);
  if (now < from) throw new RangeError("Clock moved backwards");
  for (const record of state.flight.breaks) {
    const pause = state.breaks.find((item) => item.id === record.id);
    if (pause && !record.actualEnd && time(pause.end) <= now) record.actualEnd = pause.end;
  }
  const blocks = state.flight.blocks
    .filter((b) => b.state !== "done" && b.state !== "moved")
    .sort((a, b) => time(a.start) - time(b.start));
  for (const [index, block] of blocks.entries()) {
    const start = Math.max(from, time(block.start));
    const nextStart = blocks[index + 1]
      ? time(blocks[index + 1]!.start)
      : time(state.flight.stopTime);
    const end = Math.min(now, Math.max(time(block.end), nextStart), time(state.flight.stopTime));
    if (end > start) {
      let segments = [{ start, end }];
      for (const pause of state.breaks) {
        const ps = time(pause.start),
          pe = time(pause.end);
        segments = segments.flatMap((s) =>
          pe <= s.start || ps >= s.end
            ? [s]
            : [
                ...(ps > s.start ? [{ start: s.start, end: Math.min(ps, s.end) }] : []),
                ...(pe < s.end ? [{ start: Math.max(pe, s.start), end: s.end }] : []),
              ],
        );
      }
      for (const segment of segments)
        state.intervals.push({
          blockId: block.id,
          start: iso(segment.start),
          end: iso(segment.end),
        });
    }
    if (now >= time(block.end) && (block.state === "planned" || block.state === "running")) {
      block.state = "unconfirmed";
      changes.push({ kind: "unconfirmed", blockId: block.id });
    } else if (now >= time(block.start) && now < time(block.end) && block.state === "planned") {
      block.state = "running";
      changes.push({ kind: "started", blockId: block.id });
    }
  }
  state.accountedAt = iso(now);
}

export type Action =
  | { type: "tick" }
  | { type: "done"; blockId: string }
  | { type: "more"; blockId: string; minutes: number }
  | { type: "move"; blockId: string; start: string }
  | { type: "go-back"; blockId: string; minutes: number }
  | { type: "break"; id: string; start: string; minutes: number; kind: "planned" | "unplanned" }
  | { type: "planned-break-count"; count: number }
  | { type: "remove-review"; blockId: string }
  | { type: "resize-review"; blockId: string; minutes: number };

function positive(value: number) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError("Minutes must be positive");
}

function continuationId(state: FlightState, id: string): string {
  const ids = new Set([
    ...state.flight.blocks.map((item) => item.id),
    ...state.deferred.map((item) => item.block.id),
  ]);
  let suffix = 1;
  while (ids.has(`${id}~${suffix}`)) suffix++;
  return `${id}~${suffix}`;
}

// Prefer a whole block, then use smaller gaps and explicitly report any remainder.
function place(state: FlightState, candidates: Block[], earliest: number, changes: Change[]) {
  const busy: { start: string; end: string }[] = [
    ...state.fixedEvents,
    ...state.flight.blocks.filter((b) => !candidates.includes(b) && b.state !== "moved"),
    ...state.breaks,
  ];
  const stop = time(state.flight.stopTime);
  const ordered = [...candidates].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "homework" ? -1 : 1;
    const ad = state.assignments.find((x) => x.id === a.assignmentId)?.dueAt;
    const bd = state.assignments.find((x) => x.id === b.assignmentId)?.dueAt;
    return (ad && bd ? time(ad) - time(bd) : ad ? -1 : bd ? 1 : 0) || time(a.start) - time(b.start);
  });
  for (const block of ordered) {
    const wholeMinutes = Math.floor(duration(block));
    const scheduled = splitTask(
      { assignmentId: block.id, title: block.id },
      wholeMinutes,
      1,
      () => ({ logged: 0, done: false }),
    )[0]!.remainingMinutes;
    const length = (scheduled + duration(block) - wholeMinutes) * minute;
    let start = Math.max(earliest, time(block.start));
    for (const item of [...busy].sort((a, b) => time(a.start) - time(b.start))) {
      if (start + length <= time(item.start)) break;
      if (start < time(item.end) && start + length > time(item.start)) start = time(item.end);
    }
    if (start + length > stop) {
      let cursor = Math.max(earliest, time(block.start));
      let left = length;
      let first = true;
      const original = structuredClone(block);
      const gaps: { start: number; end: number }[] = [];
      for (const item of [...busy].sort((a, b) => time(a.start) - time(b.start))) {
        if (time(item.end) <= cursor) continue;
        if (time(item.start) > cursor)
          gaps.push({ start: cursor, end: Math.min(stop, time(item.start)) });
        cursor = Math.max(cursor, time(item.end));
        if (cursor >= stop) break;
      }
      if (cursor < stop) gaps.push({ start: cursor, end: stop });
      for (const gap of gaps) {
        const used = Math.min(left, Math.max(0, gap.end - gap.start));
        if (!used) continue;
        const part = first ? block : structuredClone(original);
        if (!first) {
          part.id = continuationId(state, original.id);
          part.movedFrom = original.id;
          state.flight.blocks.push(part);
          changes.push({
            kind: "continuation",
            blockId: part.id,
            detail: original.id,
            minutes: used / minute,
          });
        }
        part.start = iso(gap.start);
        part.end = iso(gap.start + used);
        busy.push(part);
        changes.push({ kind: "moved", blockId: part.id, detail: part.start });
        first = false;
        left -= used;
        if (!left) break;
      }
      if (first) state.flight.blocks = state.flight.blocks.filter((b) => b !== block);
      if (left > 0) {
        const deferred = structuredClone(original);
        deferred.end = iso(time(deferred.start) + left);
        state.deferred.push({ block: deferred, minutes: left / minute });
        changes.push({ kind: "deferred", blockId: block.id, minutes: left / minute });
      }
    } else {
      const old = block.start;
      block.start = iso(start);
      block.end = iso(start + length);
      busy.push(block);
      if (old !== block.start)
        changes.push({ kind: "moved", blockId: block.id, detail: block.start });
    }
  }
}

/** Preserve the work before an obstacle and schedule a continuation after it. */
function fitActive(state: FlightState, block: Block, now: number, changes: Change[]) {
  const desiredEnd = time(block.end);
  let limit = time(state.flight.stopTime);
  for (const busy of [
    ...state.fixedEvents,
    ...state.flight.blocks.filter((other) => other !== block && other.locked),
  ]) {
    if (time(busy.end) <= now || time(busy.start) >= limit) continue;
    limit = Math.min(limit, Math.max(now, time(busy.start)));
  }
  if (desiredEnd <= limit) return;
  const cutoff = Math.max(now, limit);
  const pause = state.breaks.reduce(
    (total, item) =>
      total +
      Math.max(0, Math.min(desiredEnd, time(item.end)) - Math.max(cutoff, time(item.start))),
    0,
  );
  const lost = Math.max(0, (desiredEnd - cutoff - pause) / minute);
  if (lost) {
    const continuation = structuredClone(block);
    continuation.id = continuationId(state, block.id);
    continuation.movedFrom = block.id;
    continuation.start = iso(cutoff);
    continuation.end = iso(cutoff + lost * minute);
    continuation.state = "planned";
    state.flight.blocks.push(continuation);
    changes.push({
      kind: "continuation",
      blockId: continuation.id,
      minutes: lost,
      detail: block.id,
    });
  }
  if (limit <= time(block.start)) {
    state.flight.blocks = state.flight.blocks.filter((item) => item !== block);
  } else {
    block.end = iso(limit);
  }
}

export function act(input: FlightState, action: Action, clock: Clock): Result {
  const undo = structuredClone(input),
    state = structuredClone(input),
    changes: Change[] = [];
  const now = clock.now().getTime();
  advance(state, now, changes);
  const find = (id: string) => {
    const block = state.flight.blocks.find((b) => b.id === id);
    if (!block) throw new Error("Block not found");
    return block;
  };
  const rearrange = (from: number, exclude?: Block) => {
    const candidates = state.flight.blocks.filter(
      (b) => b !== exclude && !b.locked && b.state === "planned" && time(b.end) > from,
    );
    place(state, candidates, from, changes);
  };
  switch (action.type) {
    case "tick":
      break;
    case "done": {
      const block = find(action.blockId);
      if (block.state === "planned" || block.state === "moved")
        throw new Error("Block has not started");
      block.state = "done";
      changes.push({ kind: "done", blockId: block.id });
      break;
    }
    case "planned-break-count":
      if (!Number.isInteger(action.count) || action.count < 0)
        throw new RangeError("Invalid break count");
      state.plannedBreaksPerDay = action.count;
      changes.push({ kind: "planned-break-count", minutes: action.count });
      break;
    case "remove-review": {
      const block = find(action.blockId);
      if (block.kind !== "review" || block.locked || block.state !== "planned")
        throw new Error("Review cannot be removed");
      state.flight.blocks = state.flight.blocks.filter((b) => b !== block);
      changes.push({ kind: "removed", blockId: block.id, minutes: duration(block) });
      break;
    }
    case "resize-review": {
      positive(action.minutes);
      const block = find(action.blockId);
      if (block.kind !== "review" || block.locked || block.state !== "planned")
        throw new Error("Review cannot be resized");
      block.end = iso(time(block.start) + action.minutes * minute);
      rearrange(now);
      changes.push({ kind: "resized", blockId: block.id, minutes: action.minutes });
      break;
    }
    case "move": {
      const block = find(action.blockId);
      if (block.locked || (block.state !== "planned" && block.state !== "unconfirmed"))
        throw new Error("Block cannot be moved");
      const length = duration(block);
      if (block.state === "unconfirmed") {
        const start = Math.max(now, time(action.start), time(block.end));
        const continuation: Block = {
          ...block,
          id: continuationId(state, block.id),
          movedFrom: block.id,
          start: iso(start),
          end: iso(start + length * minute),
          state: "planned",
        };
        block.state = "moved";
        state.flight.blocks.push(continuation);
        changes.push({
          kind: "continuation",
          blockId: continuation.id,
          detail: block.id,
          minutes: length,
        });
        place(state, [continuation], start, changes);
        break;
      }
      block.start = iso(Math.max(now, time(action.start)));
      block.end = iso(time(block.start) + length * minute);
      rearrange(now);
      break;
    }
    case "more":
    case "go-back": {
      positive(action.minutes);
      const block = find(action.blockId);
      if (block.locked || (block.state !== "running" && block.state !== "unconfirmed"))
        throw new Error("Block cannot be extended");
      const oldEnd = time(block.end);
      const oldStart = time(block.start);
      const wasRunning = block.state === "running";
      const current = state.flight.blocks.find((b) => b.state === "running" && b.id !== block.id);
      if (action.type === "go-back") {
        if (!current || block.state !== "unconfirmed")
          throw new Error("No previous block to reopen");
        const switched = time(current.start);
        const previous = state.flight.blocks
          .filter((b) => b.id !== current.id && time(b.end) <= switched)
          .sort((a, b) => time(b.end) - time(a.end))[0];
        if (previous?.id !== block.id) throw new Error("Cannot reopen this block");
        for (const interval of state.intervals)
          if (interval.blockId === current.id && time(interval.start) >= switched)
            interval.blockId = block.id;
        if (!current.locked) current.state = "planned";
      } else if (current && !current.locked) {
        for (const interval of state.intervals)
          if (interval.blockId === current.id && time(interval.start) >= time(current.start))
            interval.blockId = block.id;
        current.state = "planned";
      }
      const start =
        action.type === "go-back" && current && !current.locked ? time(current.start) : now;
      // A reopened segment retains its identity and work history.
      block.start = iso(start);
      block.end = iso((wasRunning ? Math.max(now, oldEnd) : now) + action.minutes * minute);
      block.state = "running";
      const elapsedBreaks =
        state.breaks.reduce(
          (total, pause) =>
            total +
            Math.max(0, Math.min(now, time(pause.end)) - Math.max(oldStart, time(pause.start))),
          0,
        ) / minute;
      changes.push({
        kind: "resumed",
        blockId: block.id,
        minutes: worked(state, block.id) + elapsedBreaks,
      });
      fitActive(state, block, now, changes);
      rearrange(now, block);
      changes.push({ kind: "extended", blockId: block.id, minutes: action.minutes });
      break;
    }
    case "break": {
      positive(action.minutes);
      const start = time(action.start),
        end = start + action.minutes * minute;
      if (start > now) throw new Error("Break has not started");
      if (state.breaks.some((b) => start < time(b.end) && end > time(b.start)))
        throw new Error("Break overlaps another break");
      const affected = state.flight.blocks.filter(
        (b) => b.state !== "moved" && time(b.start) < end && time(b.end) > start,
      );
      const block =
        state.flight.blocks.find((b) => b.state === "running" && !b.locked) ??
        [...affected].reverse().find((b) => !b.locked && b.state !== "done");
      if (!block && !affected.length) throw new Error("No block to readjust");
      const previousBreaks = state.breaks;
      state.breaks = [
        ...previousBreaks,
        { id: action.id, start: iso(start), end: iso(end), kind: action.kind },
      ];
      state.flight.breaks.push({
        id: action.id,
        start: iso(start),
        plannedMinutes: action.kind === "planned" ? action.minutes : 0,
        ...(end <= now ? { actualEnd: iso(end) } : {}),
      });
      // Remove the break from already-accounted work without discarding other intervals.
      state.intervals = state.intervals.flatMap((i) => {
        if (time(i.end) <= start || time(i.start) >= end) return [i];
        return [
          ...(time(i.start) < start ? [{ ...i, end: iso(start) }] : []),
          ...(time(i.end) > end ? [{ ...i, start: iso(end) }] : []),
        ];
      });
      for (const other of affected) {
        if (other === block) continue;
        const missed =
          Math.max(0, Math.min(end, time(other.end), now) - Math.max(start, time(other.start))) /
          minute;
        if (!missed) continue;
        const continuation = structuredClone(other);
        continuation.id = continuationId(state, other.id);
        continuation.movedFrom = other.id;
        continuation.locked = false;
        continuation.start = iso(now);
        continuation.end = iso(now + missed * minute);
        continuation.state = "planned";
        state.flight.blocks.push(continuation);
        changes.push({
          kind: "continuation",
          blockId: continuation.id,
          minutes: missed,
          detail: other.id,
        });
      }
      if (!block) {
        rearrange(now);
        changes.push({ kind: "break", minutes: action.minutes, detail: action.kind });
        break;
      }
      const oldStart = time(block.start),
        oldEnd = time(block.end);
      const completed = state.intervals
        .filter((interval) => interval.blockId === block.id)
        .reduce(
          (total, interval) =>
            total +
            Math.max(
              0,
              Math.min(now, time(interval.end)) - Math.max(oldStart, time(interval.start)),
            ),
          0,
        );
      const elapsedBreaks = previousBreaks.reduce(
        (total, pause) =>
          total +
          Math.max(
            0,
            Math.min(now, oldEnd, time(pause.end)) - Math.max(oldStart, time(pause.start)),
          ),
        0,
      );
      const remaining = Math.max(0, oldEnd - oldStart - completed - elapsedBreaks);
      const futureBreak = Math.max(0, end - now);
      if (remaining + futureBreak > 0) {
        block.start = iso(now);
        block.end = iso(now + remaining + futureBreak);
        block.state = "running";
        changes.push({
          kind: "resumed",
          blockId: block.id,
          minutes: (completed + elapsedBreaks) / minute,
        });
        fitActive(state, block, now, changes);
        rearrange(now, block);
      } else {
        rearrange(now);
      }
      changes.push({
        kind: "break",
        blockId: block.id,
        minutes: action.minutes,
        detail: action.kind,
      });
      break;
    }
  }
  return { state, changes, undo };
}
