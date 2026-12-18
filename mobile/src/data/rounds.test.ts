import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lastClosedRound, minuteOf, nextRound, roundAt, type Round } from './rounds.ts';

const at = (time: string, date = '2026-12-16') => new Date(`${date}T${time}:00`).getTime();
// December 16, 2026 is a Wednesday.
const TUESDAY = '2026-12-15';
const WEDNESDAY = '2026-12-16';
const THURSDAY = '2026-12-17';
const FRIDAY = '2026-12-18';
const SATURDAY = '2026-12-19';
const SUNDAY = '2026-12-20';
const MONDAY = '2026-12-21';

const weekday = (id: string, next: string): Round => ({
  id,
  opensAt: at('15:00', id),
  closesAt: at('08:00', next),
});

const weekend = (id: string, next: string): Round => ({
  id,
  opensAt: at('09:00', id),
  closesAt: at('08:00', next),
});

test('weekdays open at 3 pm and close at 8 am the next day', () => {
  assert.deepEqual(roundAt(at('15:00')), weekday(WEDNESDAY, THURSDAY));
  assert.deepEqual(roundAt(at('23:59')), weekday(WEDNESDAY, THURSDAY));
  assert.deepEqual(roundAt(at('02:00', THURSDAY)), weekday(WEDNESDAY, THURSDAY));
  assert.deepEqual(roundAt(at('07:59', THURSDAY)), weekday(WEDNESDAY, THURSDAY));
  assert.equal(roundAt(at('08:00', THURSDAY)), null);
  assert.equal(roundAt(at('14:59', THURSDAY)), null);
});

test('weekends open at 9 am', () => {
  assert.equal(roundAt(at('08:59', SATURDAY)), null);
  assert.deepEqual(roundAt(at('09:00', SATURDAY)), weekend(SATURDAY, SUNDAY));
  assert.deepEqual(roundAt(at('13:00', SUNDAY)), weekend(SUNDAY, MONDAY));
});

test('the last closed round and the next one', () => {
  assert.deepEqual(lastClosedRound(at('09:00', THURSDAY)), weekday(WEDNESDAY, THURSDAY));
  assert.deepEqual(lastClosedRound(at('07:59', THURSDAY)), weekday(TUESDAY, WEDNESDAY));
  assert.deepEqual(lastClosedRound(at('09:00', MONDAY)), weekend(SUNDAY, MONDAY));
  assert.deepEqual(lastClosedRound(at('07:00', MONDAY)), weekend(SATURDAY, SUNDAY));
  assert.deepEqual(nextRound(at('09:00', THURSDAY)), weekday(THURSDAY, FRIDAY));
  assert.deepEqual(nextRound(at('16:00', THURSDAY)), weekday(THURSDAY, FRIDAY));
  assert.deepEqual(nextRound(at('08:00', SUNDAY)), weekend(SUNDAY, MONDAY));
});

test('daylight saving changes are reflected in rounds crossing them', () => {
  const previous = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    const spring = roundAt(new Date(2027, 2, 13, 12).getTime());
    const autumn = roundAt(new Date(2026, 9, 31, 12).getTime());
    assert.ok(spring && autumn);
    assert.equal((spring.closesAt - spring.opensAt) / 3_600_000, 22);
    assert.equal((autumn.closesAt - autumn.opensAt) / 3_600_000, 24);
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test('minuteOf counts from local midnight', () => {
  assert.equal(minuteOf(at('00:00')), 0);
  assert.equal(minuteOf(at('15:07')), 907);
  assert.equal(minuteOf(at('23:59')), 1439);
});
