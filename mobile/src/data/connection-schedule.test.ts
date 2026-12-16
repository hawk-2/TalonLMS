import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Probe } from './connection-check.ts';
import {
  createCheckStore,
  hasProblem,
  needsRecheck,
  RECHECK_AFTER_MS,
  RECHECK_MIN_GAP_MS,
  type CheckState,
} from './connection-schedule.ts';

const probe = (id: Probe['id'], ok: boolean): Probe => ({ id, label: id, ok, ms: 5, detail: ok ? 'answered 200' : 'could not connect' });
const good = [probe('service', true), probe('expo', true), probe('internet', true)];
const bad = [probe('service', false), probe('expo', true), probe('internet', true)];
const state = (probes: Probe[] | null, finishedAt: number | null, running = false): CheckState => ({ probes, running, finishedAt });

test('a problem is any probe that is not ok, and no result is not a problem', () => {
  assert.equal(hasProblem(null), false);
  assert.equal(hasProblem(good), false);
  assert.equal(hasProblem(bad), true);
  assert.equal(hasProblem([probe('service', true), probe('expo', false)]), true);
});

test('the first check always runs', () => {
  assert.equal(needsRecheck(state(null, null), 0), true);
});

test('a recent good result is trusted until ten minutes pass', () => {
  assert.equal(needsRecheck(state(good, 1000), 1000 + RECHECK_AFTER_MS), false);
  assert.equal(needsRecheck(state(good, 1000), 1000 + RECHECK_AFTER_MS + 1), true);
});

test('a failed result reruns on return, but not in a rapid burst', () => {
  assert.equal(needsRecheck(state(bad, 1000), 1000 + RECHECK_MIN_GAP_MS - 1), false);
  assert.equal(needsRecheck(state(bad, 1000), 1000 + RECHECK_MIN_GAP_MS), true);
});

test('a check already running is never doubled up', () => {
  assert.equal(needsRecheck(state(bad, 1000, true), 1_000_000), false);
  assert.equal(needsRecheck(state(null, null, true), 0), false);
});

test('the store keeps the latest result and notifies listeners', async () => {
  let clock = 5000;
  let calls = 0;
  const store = createCheckStore(async () => (++calls === 1 ? bad : good), () => clock);
  let notified = 0;
  const off = store.subscribe(() => notified++);

  const first = store.check();
  assert.equal(store.getState().running, true);
  await first;
  assert.deepEqual(store.getState(), { probes: bad, running: false, finishedAt: 5000 });

  // A failure is retried on the next foreground check, and a pass clears it.
  clock = 5000 + RECHECK_MIN_GAP_MS;
  await store.checkIfStale();
  assert.equal(calls, 2);
  assert.equal(hasProblem(store.getState().probes), false);

  // A fresh pass is left alone.
  clock += 1000;
  await store.checkIfStale();
  assert.equal(calls, 2);
  assert.equal(notified, 4);
  off();
});

test('overlapping checks share one run', async () => {
  let calls = 0;
  const store = createCheckStore(async () => (calls++, good), () => 0);
  await Promise.all([store.check(), store.check()]);
  assert.equal(calls, 1);
});

test('a check that throws becomes a failed service probe instead of an unhandled error', async () => {
  const store = createCheckStore(async () => {
    throw new Error('boom');
  }, () => 0);
  await store.check();
  assert.equal(hasProblem(store.getState().probes), true);
  assert.equal(store.getState().running, false);
});
