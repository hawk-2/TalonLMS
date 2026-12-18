import { test } from 'node:test';
import { strict as assert } from 'node:assert';

import type { Night, NightSession } from '../../data/night.ts';

import { DAWN_START, flightPath, sample } from './flight-path.ts';

const MINUTE = 60_000;
const opensAt = new Date(2026, 11, 17, 15).getTime();
const closesAt = new Date(2026, 11, 18, 8).getTime();

function session(id: number, start: number, minutes: number, splits: number[] = []): NightSession {
  return {
    id: String(id),
    title: 'Work',
    course: 'Class',
    startedAt: opensAt + start * MINUTE,
    endedAt: opensAt + (start + minutes) * MINUTE,
    minutes,
    plannedMinutes: minutes,
    unlocks: splits.length,
    splits,
    score: null,
  };
}

function night(sessions: NightSession[]): Night {
  return {
    round: { id: '2026-12-17', opensAt, closesAt },
    sessions,
    minutes: sessions.reduce((sum, item) => sum + item.minutes, 0),
    unlocks: sessions.reduce((sum, item) => sum + item.unlocks, 0),
    focusPercent: null,
    rating: null,
    streak: 1,
  };
}

test('a single five minute session gets three quarters of playback and climbs visibly', () => {
  const work = session(1, 60, 5);
  const path = flightPath(night([work]));
  const focus = path.captions.find((caption) => caption.text === 'Class, climbing');
  assert.ok(focus);
  assert.ok(Math.abs(focus.to - focus.from - 0.75) < 1e-9);
  assert.ok(Math.abs(path.timeAt(focus.from) - work.startedAt) < 1);
  assert.ok(Math.abs(path.timeAt(focus.to) - work.endedAt) < 1);
  assert.ok(sample(path.altitudes, focus.to) - sample(path.altitudes, focus.from) > 0.35);
  assert.equal(path.timeAt(0), opensAt);
  assert.equal(path.timeAt(DAWN_START), new Date(2026, 11, 18, 5, 30).getTime());
  assert.equal(path.timeAt(1), closesAt);
  assert.equal(path.minutes.at(-1), 1920);
});

test('eight adjacent sessions keep the clock monotone and see each unlock', () => {
  const sessions = Array.from({ length: 8 }, (_, i) => session(i, 60 + i * 5, 5, [0.5]));
  const path = flightPath(night(sessions));
  assert.equal(path.times.length, 241);
  assert.equal(path.times.at(-1), closesAt);
  assert.ok(path.times.every((time, i) => i === 0 || time >= path.times[i - 1]));
  assert.ok(path.altitudes.every((value) => value >= 0 && value <= 1));
  assert.equal(path.unlocks.length, sessions.length);
  for (const [index, unlock] of path.unlocks.entries()) {
    assert.ok(Math.abs(path.timeAt(unlock) - (sessions[index].startedAt + 2.5 * MINUTE)) < 1);
    assert.ok(sample(path.altitudes, unlock) - sample(path.altitudes, unlock + 0.021) > 0.1);
    assert.ok(sample(path.pitches, unlock + 0.011) > 0);
  }
});

test('the hawk settles between sessions and starts climbing again', () => {
  const path = flightPath(night([session(1, 60, 30), session(2, 200, 40)]));
  const breaks = path.captions.find((caption) => caption.text === 'Taking a break');
  assert.ok(breaks);
  assert.ok(sample(path.altitudes, breaks.from) - sample(path.altitudes, breaks.to) > 0.2);
  assert.ok(sample(path.altitudes, breaks.to + 0.2) - sample(path.altitudes, breaks.to) > 0.2);
});

test('overlapping work and a session ending after the round closes never reverse the clock', () => {
  const path = flightPath(night([session(1, 60, 45), session(2, 80, 45), session(3, 1019, 15)]));
  assert.equal(path.timeAt(1), closesAt);
  assert.ok(path.times.every((time, i) => i === 0 || time >= path.times[i - 1]));
  assert.ok(path.altitudes.every(Number.isFinite));
});
