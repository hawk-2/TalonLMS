import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dailyRating, sessionResult } from './focus-formulas.ts';
import type { EndReason, FocusSession } from './focus-types.ts';
import { currentNight, durationText, nightReport, recentNights, summarizeNight } from './night.ts';
import { lastClosedRound, roundAt, type Round } from './rounds.ts';

const MS = 60_000;

type Spec = {
  id: string;
  course: string;
  /** Local time the session started. */
  start: Date;
  /** Task minutes. */
  task: number;
  /** Length of each unlock, in minutes. */
  unlocks?: number[];
  /** Length of each pause, in minutes. */
  pauses?: number[];
  planned?: number;
  reason?: EndReason;
};

/** A finished session: pauses, then half the task, the unlocks, then the rest of the task. */
function make(spec: Spec): FocusSession {
  const start = spec.start.getTime();
  const pauses = (spec.pauses ?? []).map((minutes, i) => ({
    startedAt: start + ((spec.pauses ?? []).slice(0, i).reduce((sum, m) => sum + m, 0)) * MS,
    endedAt: start + ((spec.pauses ?? []).slice(0, i + 1).reduce((sum, m) => sum + m, 0)) * MS,
  }));
  const pauseTotal = (spec.pauses ?? []).reduce((sum, m) => sum + m, 0);
  const first = Math.floor(spec.task / 2);
  const unlocks = (spec.unlocks ?? []).map((minutes, i) => ({
    id: `${spec.id}-unlock-${i}`,
    startedAt: start + (pauseTotal + first + (spec.unlocks ?? []).slice(0, i).reduce((sum, m) => sum + m, 0)) * MS,
    minutes,
    source: 'talon' as const,
  }));
  const unlockTotal = (spec.unlocks ?? []).reduce((sum, m) => sum + m, 0);
  const end = start + (pauseTotal + spec.task + unlockTotal) * MS;
  return {
    id: spec.id,
    assignmentId: `${spec.id}-assignment`,
    title: spec.course,
    course: spec.course,
    difficulty: 5,
    startedAt: start,
    endedAt: end,
    endReason: spec.reason ?? 'done',
    unlocks,
    pauses,
    ...(spec.planned === undefined ? {} : { plannedMinutes: spec.planned }),
  };
}

const evening = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute);
// December 16, 2026 is a Wednesday.
const wednesday = roundAt(evening(16, 16).getTime()) as Round;
const now = evening(17, 9).getTime();

/** The four sessions of the design's last night. */
const lastNight: FocusSession[] = [
  make({ id: 'chem', course: 'Chemistry', start: evening(16, 16, 10), task: 42, unlocks: [5], planned: 45 }),
  make({ id: 'history', course: 'World History', start: evening(16, 17, 5), task: 45, unlocks: [10, 5, 5], planned: 35 }),
  make({ id: 'algebra', course: 'Algebra II', start: evening(16, 20, 20), task: 55, planned: 60 }),
  make({ id: 'spanish', course: 'Spanish', start: evening(16, 21, 30), task: 34, unlocks: [5], planned: 30 }),
];

test('a night adds up its sessions and scores them with the shared formulas', () => {
  const night = summarizeNight(wednesday, lastNight, now);
  assert.ok(night);
  assert.equal(night.round, wednesday);
  assert.deepEqual(
    night.sessions.map((s) => [s.course, s.minutes, s.unlocks, s.plannedMinutes]),
    [
      ['Chemistry', 42, 1, 45],
      ['World History', 45, 3, 35],
      ['Algebra II', 55, 0, 60],
      ['Spanish', 34, 1, 30],
    ],
  );
  assert.equal(night.minutes, 176);
  assert.equal(night.unlocks, 5);
  // 176 task minutes inside 206 active minutes.
  assert.equal(night.focusPercent, 85);
  const expected = dailyRating(
    lastNight.map((s) => ({ score: sessionResult(s, lastNight)?.score ?? 0, expectedMinutes: s.plannedMinutes ?? 0 })),
  );
  assert.deepEqual(night.rating, expected);
  assert.ok(night.rating !== null && night.rating > 0);
  assert.ok(night.sessions.every((s) => s.score !== null));
  assert.equal(night.streak, 1);
});

test('splits show where each unlock falls, leaving pauses out', () => {
  const split = make({ id: 's', course: 'English', start: evening(16, 18), task: 40, unlocks: [5], pauses: [10] });
  const [session] = summarizeNight(wednesday, [split], now)?.sessions ?? [];
  assert.ok(session);
  // Half the task comes first: 20 of 45 active minutes.
  assert.equal(session.splits.length, 1);
  assert.ok(Math.abs(session.splits[0] - 20 / 45) < 1e-9);
  assert.equal(session.minutes, 40);
  // Without a plan there is no score.
  assert.equal(session.score, null);
  assert.equal(summarizeNight(wednesday, [split], now)?.rating, null);
});

test('sessions outside the round, and abandoned slips, do not count', () => {
  const slip = { ...make({ id: 'slip', course: 'English', start: evening(16, 19), task: 0 }), endReason: 'abandoned' as const };
  const quit = { ...make({ id: 'quit', course: 'English', start: evening(16, 19, 5), task: 20 }), endReason: 'abandoned' as const };
  const tuesdayNoon = make({ id: 'noon', course: 'English', start: evening(17, 12), task: 30 });
  const night = summarizeNight(wednesday, [slip, quit, tuesdayNoon], now);
  assert.deepEqual(night?.sessions.map((s) => s.id), ['quit']);
  assert.equal(summarizeNight(wednesday, [slip, tuesdayNoon], now), null);
  assert.equal(summarizeNight(wednesday, [], now), null);
});

test('the current night includes a running session up to now', () => {
  const running = make({ id: 'live', course: 'Chemistry', start: evening(16, 16, 30), task: 90, planned: 40 });
  delete running.endedAt;
  delete running.endReason;
  const liveNow = evening(16, 17).getTime();
  const night = currentNight(wednesday, [...lastNight, running], liveNow);
  const live = night.sessions.find((s) => s.id === 'live');
  assert.ok(live);
  assert.equal(live.minutes, 30);
  assert.equal(live.endedAt, liveNow);
  assert.equal(live.score, null);
  assert.equal(night.minutes, 176 + 30);
  assert.equal(currentNight(wednesday, [], now).minutes, 0);
  assert.deepEqual(currentNight(wednesday, [], now).sessions, []);
});

test('the streak counts rounds in a row, and a weekend without work breaks it', () => {
  const friday = make({ id: 'fri', course: 'English', start: evening(18, 18), task: 30 });
  const saturday = make({ id: 'sat', course: 'English', start: evening(19, 10), task: 30 });
  const sunday = make({ id: 'sun', course: 'English', start: evening(20, 16), task: 30 });
  const monday = make({ id: 'mon', course: 'English', start: evening(21, 16), task: 30 });
  const tuesday = evening(22, 9).getTime();
  const last = lastClosedRound(tuesday);
  assert.equal(last.id, '2026-12-21');
  assert.equal(summarizeNight(last, [friday, sunday, monday], tuesday)?.streak, 2);
  assert.equal(summarizeNight(last, [friday, saturday, sunday, monday], tuesday)?.streak, 4);
  assert.equal(summarizeNight(last, [sunday, monday], tuesday)?.streak, 2);
  assert.equal(summarizeNight(last, [monday], tuesday)?.streak, 1);
});

test('recent nights are newest first and skip rounds without work', () => {
  const friday = make({ id: 'fri', course: 'English', start: evening(18, 18), task: 30 });
  const sunday = make({ id: 'sun', course: 'English', start: evening(20, 16), task: 30 });
  const monday = make({ id: 'mon', course: 'English', start: evening(21, 16), task: 30 });
  const sessions = [monday, friday, sunday];
  assert.deepEqual(recentNights(sessions, evening(22, 9).getTime(), 2).map((n) => n.round.id), ['2026-12-21', '2026-12-20']);
  assert.deepEqual(recentNights(sessions, evening(22, 9).getTime(), 10).map((n) => n.round.id), ['2026-12-21', '2026-12-20', '2026-12-18']);
  assert.deepEqual(recentNights([], now, 3), []);
});

test('the report names the cleanest block and the class to guard', () => {
  const night = summarizeNight(wednesday, lastNight, now);
  assert.ok(night);
  assert.deepEqual(nightReport(night), {
    headline: 'Algebra II was your cleanest block',
    win: 'Algebra II ran 55 minutes without an unlock, and you finished 5 minutes early.',
    tonight: 'Leave your phone in another room during World History. It had 3 of your 5 unlocks.',
  });
});

test('the headline is the time put in when every session had an unlock', () => {
  const night = summarizeNight(wednesday, lastNight.slice(0, 2).concat(lastNight.slice(3)), now);
  assert.ok(night);
  const report = nightReport(night);
  assert.equal(report.headline, 'You put in 2 h 1 min');
  assert.equal(report.tonight, 'Leave your phone in another room during World History. It had 3 of your 5 unlocks.');
  assert.equal(report.win, 'Chemistry had 1 unlock in 42 minutes, and you finished 3 minutes early.');
});

test('a plan that was too short gets more time tonight', () => {
  const long = make({ id: 'long', course: 'Chemistry', start: evening(16, 16), task: 52, planned: 40 });
  const clean = make({ id: 'clean', course: 'English', start: evening(16, 18), task: 61, planned: 60 });
  const night = summarizeNight(wednesday, [clean, long], now);
  assert.ok(night);
  assert.deepEqual(nightReport(night), {
    // 61 against a plan of 60 is within 3 minutes, so the plan isn't mentioned.
    win: 'English ran 61 minutes without an unlock.',
    headline: 'English was your cleanest block',
    tonight: 'Give Chemistry 12 more minutes tonight.',
  });
});

test('a short night says so and suggests nothing', () => {
  const night = summarizeNight(wednesday, [make({ id: 'short', course: 'Chemistry', start: evening(16, 16), task: 10 })], now);
  assert.ok(night);
  assert.deepEqual(nightReport(night), {
    headline: 'A short night',
    win: 'Chemistry ran 10 minutes without an unlock.',
    tonight: null,
  });
});

test('singular and plural are right, and nothing is suggested without a cause', () => {
  const one = summarizeNight(
    wednesday,
    [make({ id: 'one', course: 'Chemistry', start: evening(16, 16), task: 44, planned: 45, unlocks: [1] })],
    now,
  );
  assert.ok(one);
  assert.deepEqual(nightReport(one), {
    headline: 'You put in 44 min',
    win: 'Chemistry had 1 unlock in 44 minutes.',
    tonight: null,
  });
  // Two classes share the most unlocks, so neither is singled out.
  const tied = summarizeNight(
    wednesday,
    [
      make({ id: 'a', course: 'Chemistry', start: evening(16, 16), task: 30, planned: 30, unlocks: [5, 5] }),
      make({ id: 'b', course: 'English', start: evening(16, 18), task: 30, planned: 30, unlocks: [5, 5] }),
    ],
    now,
  );
  assert.ok(tied);
  assert.equal(nightReport(tied).tonight, null);
  const empty = nightReport(currentNight(wednesday, [], now));
  assert.equal(empty.tonight, null);
});

test('durationText', () => {
  assert.equal(durationText(176), '2 h 56 min');
  assert.equal(durationText(45), '45 min');
  assert.equal(durationText(60), '1 h');
  assert.equal(durationText(120), '2 h');
  assert.equal(durationText(0), '0 min');
  assert.equal(durationText(44.6), '45 min');
});
