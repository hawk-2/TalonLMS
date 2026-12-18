import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseFacts, parseReportReply } from './report.mjs';
import { createFocus, openFocusStore } from './focus.mjs';
import { createFocusAi } from './focus-ai.mjs';

const facts = { minutes: 40, unlocks: 2, focusPercent: 90, sessions: 1, finishedEarlyMinutes: null, bestClass: '{A}', bestMinutes: 40, hardClass: null, hardUnlocks: null, overClass: null, overMinutes: null, bestHour: null, previous: null, suggestion: null };
const good = JSON.stringify({ win: 'You focused for 40 minutes in {A}.', experiment: null, tonight: null });
test('facts and model output are strictly checked', () => {
  assert.deepEqual(parseFacts(facts), facts);
  assert.throws(() => parseFacts({ ...facts, bestClass: 'Biology' }));
  assert.throws(() => parseFacts({ ...facts, extra: 1 }));
  assert.throws(() => parseFacts({ ...facts, focusPercent: 101 }));
  assert.ok(parseReportReply(good, facts));
  assert.equal(parseReportReply(good.replace('40', '41'), facts), undefined);
  assert.equal(parseReportReply(good.replace('40', 'three'), facts), undefined);
  assert.equal(parseReportReply(good.replace('{A}', '{B}'), facts), undefined);
});
test('report shares in-flight work and persists fallback per student and round', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'report-'));
  try {
    let calls = 0;
    const ai = { async report() { calls++; await new Promise((resolve) => setTimeout(resolve, 10)); throw Error('offline'); } };
    const store = openFocusStore(join(dir, 'data.json'));
    const focus = createFocus({ store, ai });
    const request = { method: 'POST', student: 's', body: JSON.stringify({ round: '2026-12-18', facts }) };
    const [a, b] = await Promise.all([focus('/v1/report', request), focus('/v1/report', request)]);
    assert.deepEqual(a.body, { win: null, experiment: null, tonight: null, source: 'code' });
    assert.deepEqual(a, b);
    assert.deepEqual(await focus('/v1/report', request), a);
    assert.equal(calls, 1);
    const absent = createFocusAi({});
    assert.equal((await absent.report(facts)).body.source, 'code');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
