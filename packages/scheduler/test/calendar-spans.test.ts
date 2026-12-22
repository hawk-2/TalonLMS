import assert from 'node:assert/strict';
import { test } from 'bun:test';

import { busySpans } from '../src/calendar-spans.ts';

const at = (time: string, date = '2026-12-16') => new Date(`${date}T${time}:00`);

test('events become local HH:MM spans, sorted by start', () => {
  const spans = busySpans(
    [
      { id: '2', title: 'Dinner', startDate: at('18:00'), endDate: at('19:00') },
      { id: '1', title: ' Practice ', startDate: at('15:30').toISOString(), endDate: at('17:00').toISOString() },
    ],
    '2026-12-16',
  );
  assert.deepEqual(spans, [
    { id: '1', title: 'Practice', start: '15:30', end: '17:00' },
    { id: '2', title: 'Dinner', start: '18:00', end: '19:00' },
  ]);
});

test('all-day, free and cancelled events take no time', () => {
  const day = (extra: object) => ({ startDate: at('10:00'), endDate: at('11:00'), ...extra });
  assert.deepEqual(
    busySpans([day({ allDay: true }), day({ availability: 'free' }), day({ status: 'canceled' })], '2026-12-16'),
    [],
  );
});

test('events running past midnight are clipped to the day, and untitled ones read as Busy', () => {
  const spans = busySpans(
    [
      { startDate: at('22:00', '2026-12-15'), endDate: at('01:00') },
      { startDate: at('23:00'), endDate: at('02:00', '2026-12-17') },
      { startDate: at('09:00', '2026-12-17'), endDate: at('10:00', '2026-12-17') },
    ],
    '2026-12-16',
  );
  assert.deepEqual(
    spans.map((s) => [s.title, s.start, s.end]),
    [
      ['Busy', '00:00', '01:00'],
      ['Busy', '23:00', '23:59'],
    ],
  );
});

test('broken dates are skipped instead of throwing', () => {
  assert.deepEqual(busySpans([{ startDate: 'nope', endDate: at('10:00') }, { startDate: at('11:00'), endDate: at('10:00') }], '2026-12-16'), []);
});

