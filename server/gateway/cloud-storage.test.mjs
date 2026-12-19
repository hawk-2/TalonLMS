import assert from 'node:assert/strict';
import { test } from 'node:test';
import { redisDailyBoard, rankingDay } from './cloud-storage.mjs';

test('ranking expires at the next local midnight even when the school day is 23 or 25 hours', () => {
  for (const [start, end, day] of [
    ['2026-03-08T05:00:00Z', '2026-03-09T04:00:00Z', '2026-03-08'],
    ['2026-11-01T04:00:00Z', '2026-11-02T05:00:00Z', '2026-11-01'],
  ]) {
    const expiresAt = Date.parse(end) / 1000;
    assert.deepEqual(rankingDay('America/New_York', Temporal.Instant.from(start)), { day, expiresAt });
    assert.notEqual(rankingDay('America/New_York', Temporal.Instant.from(end)).day, day);
  }
});

test('the overnight board expires at the redesigned round close and cannot be recreated', async () => {
  const records = new Map();
  let now = Date.parse('2026-03-08T07:30:00Z');
  const calls = [];
  const board = redisDailyBoard({
    get: async (key) => records.get(key),
    send: async (command, args) => {
      calls.push([command, args[2], args[3]]);
      records.set(args[0], args[1]);
    },
  }, { instance: 'school', timeZone: 'America/New_York', clock: () => now });
  const scope = { group: 'Class', date: '2026-03-07', round: '2026-03-07', formulasPending: false };
  const rank = { group: 'Class', date: scope.date, rows: [{ rank: 1 }] };
  assert.deepEqual(await board(scope, 'v1', () => rank), rank);
  assert.deepEqual(calls, [['SET', 'EXAT', String(Date.parse('2026-03-08T12:00:00Z') / 1000)]]);
  const fail = () => assert.fail('should not recompute the board');
  assert.deepEqual(await board(scope, 'v1', fail), rank);
  const newer = { ...rank, rows: [{ rank: 2 }] };
  assert.deepEqual(await board(scope, 'v2', () => newer), newer);
  now = Date.parse('2026-03-08T12:00:00Z');
  assert.deepEqual((await board(scope, 'v2', fail)).rows, []);
  assert.equal(calls.length, 2);
});
