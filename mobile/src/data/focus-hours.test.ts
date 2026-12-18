import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sessionResult } from './focus-formulas.ts';
import { bestHours, describeHours, hourProfile, hourQualityFor, MIN_SESSIONS, PRIOR_SESSIONS, sessionQuality } from './focus-hours.ts';
import type { FocusSession } from './focus-types.ts';

let n = 0;
/** A session on a local day at h:m for `minutes`, with `unlocks` soft unlocks (more unlocks, lower quality). */
function session(day: number, h: number, m: number, minutes: number, unlocks = 0, planned = minutes): FocusSession {
  const startedAt = new Date(2026, 11, day, h, m).getTime();
  n += 1;
  return {
    id: `s${n}`,
    assignmentId: `a${n}`,
    title: 't',
    course: 'c',
    difficulty: 5,
    startedAt,
    endedAt: startedAt + minutes * 60_000,
    endReason: 'done',
    unlocks: Array.from({ length: unlocks }, (_, i) => ({ id: `u${n}${i}`, startedAt, minutes: 1, source: 'talon' as const })),
    pauses: [],
    plannedMinutes: planned,
  };
}

const quality = (s: FocusSession, all: FocusSession[]) => {
  const r = sessionResult(s, all)!;
  return r.score / r.expectedMinutes;
};

test('a session quality is its score over its scoring t0', () => {
  const all = [session(10, 19, 0, 60)];
  assert.ok(Math.abs(sessionQuality(all[0], all)! - quality(all[0], all)) < 1e-12);
  const open = { ...all[0], endedAt: undefined };
  assert.equal(sessionQuality(open, [open]), null);
  const unscored = { ...all[0], plannedMinutes: undefined };
  assert.equal(sessionQuality(unscored, [unscored]), null);
});

test('covers 3 pm to 11 pm and is empty without sessions', () => {
  const p = hourProfile([]);
  assert.deepEqual(p.hours.map((h) => h.hour), [15, 16, 17, 18, 19, 20, 21, 22]);
  assert.equal(p.mean, null);
  assert.equal(p.ready, false);
  assert.deepEqual(bestHours(p), []);
  assert.equal(hourQualityFor(p), undefined);
});

test('spreads a session over the hours it covered, weighted by minutes', () => {
  const s = session(10, 18, 30, 90); // 18:30 to 20:00
  const p = hourProfile([s]);
  const at = (hour: number) => p.hours.find((h) => h.hour === hour)!;
  assert.equal(at(18).minutes, 30);
  assert.equal(at(19).minutes, 60);
  assert.equal(at(20).minutes, 0);
  assert.equal(at(17).minutes, 0);
  assert.equal(at(18).sessions, 1);
  assert.ok(Math.abs(at(19).rawQuality! - quality(s, [s])) < 1e-9);
});

test('an hour mixes sessions by minutes', () => {
  const a = session(10, 19, 0, 40, 0);
  const b = session(11, 19, 40, 20, 4);
  const all = [a, b];
  const raw = hourProfile(all).hours.find((h) => h.hour === 19)!.rawQuality!;
  const expected = (quality(a, all) * 40 + quality(b, all) * 20) / 60;
  assert.ok(Math.abs(raw - expected) < 1e-9);
});

test('shrinks each hour toward the mean with a prior of three sessions', () => {
  const clean = session(10, 16, 0, 60, 0);
  const messy = session(11, 20, 0, 60, 5);
  const filler = [session(12, 9, 0, 60, 0), session(13, 9, 0, 60, 0)];
  const all = [clean, messy, ...filler];
  const p = hourProfile(all);
  const mean = p.mean!;
  const q16 = p.hours.find((h) => h.hour === 16)!;
  const prior = (PRIOR_SESSIONS * 240) / 4;
  assert.ok(Math.abs(q16.quality - (q16.rawQuality! * 60 + prior * mean) / (60 + prior)) < 1e-9);
  // Pulled toward the mean from both sides, but the order survives.
  assert.ok(q16.quality < q16.rawQuality! && q16.quality > mean);
  const q20 = p.hours.find((h) => h.hour === 20)!;
  assert.ok(q20.quality > q20.rawQuality! && q20.quality < mean);
  // An hour with no data sits at the mean.
  assert.ok(Math.abs(p.hours.find((h) => h.hour === 22)!.quality - mean) < 1e-12);
});

test('one session cannot decide an hour', () => {
  const steady = [0, 1, 2, 3].map((d) => session(10 + d, 17, 0, 60, 1));
  const fluke = session(20, 21, 0, 30, 0);
  const p = hourProfile([...steady, fluke]);
  const get = (h: number) => p.hours.find((x) => x.hour === h)!;
  assert.ok(get(21).rawQuality! > get(21).quality);
  assert.ok(get(21).quality - p.mean! < (get(21).rawQuality! - p.mean!) / 2);
});

test('best hours are ready after three sessions and ranked by shrunk quality', () => {
  const sessions = [
    session(10, 19, 0, 60, 0),
    session(11, 19, 0, 60, 0),
    session(12, 16, 0, 60, 3),
  ];
  assert.equal(hourProfile(sessions.slice(0, MIN_SESSIONS - 1)).ready, false);
  assert.deepEqual(bestHours(hourProfile(sessions.slice(0, 2))), []);
  const p = hourProfile(sessions);
  assert.equal(p.ready, true);
  assert.deepEqual(bestHours(p, 2), [19, 16]);
  assert.deepEqual(bestHours(p, 1), [19]);
  const map = hourQualityFor(p)!;
  assert.ok(map[19] > map[16]);
});

test('hours outside 3 pm to 11 pm count toward the mean only', () => {
  const morning = session(10, 9, 0, 60, 0);
  const p = hourProfile([morning]);
  assert.ok(p.hours.every((h) => h.minutes === 0));
  assert.equal(p.sessionCount, 1);
  assert.ok(Math.abs(p.mean! - quality(morning, [morning])) < 1e-9);
});

test('describes hours as ranges', () => {
  assert.equal(describeHours([19, 20]), '7 to 9 pm');
  assert.equal(describeHours([16, 19]), '4 to 5 pm and 7 to 8 pm');
  assert.equal(describeHours([22]), '10 to 11 pm');
});
