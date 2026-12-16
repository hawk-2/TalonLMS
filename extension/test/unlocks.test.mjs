import test from 'node:test';
import assert from 'node:assert/strict';
import { makeUnlock, unlockBody, enqueue, pruneQueue, classify, flushQueue, postUnlock, GIVE_UP_MS } from '../lib/unlocks.js';
import { allowanceLeft, mergeUnlocks } from '../lib/allowance.js';

const NOW = new Date(2026, 11, 15, 12).getTime();
const entry = (id, over = {}) => ({ id, sessionId: 's1', minutes: 5, startedAt: NOW - 1000, ...over });

test('each unlock gets a distinct stable id', () => {
  const a = makeUnlock('s1', 5, NOW), b = makeUnlock('s1', 5, NOW);
  assert.notEqual(a.id, b.id);
  assert.equal(a.sessionId, 's1');
  assert.equal(makeUnlock('s1', 5, NOW, 'fixed').id, 'fixed');
});
test('request body clamps to whole minutes 1-60', () => {
  assert.deepEqual(unlockBody(entry('a', { minutes: 5 })), { sessionId: 's1', id: 'a', minutes: 5, startedAt: NOW - 1000 });
  assert.equal(unlockBody(entry('a', { minutes: 0.2 })).minutes, 1);
  assert.equal(unlockBody(entry('a', { minutes: 99 })).minutes, 60);
  assert.equal(unlockBody(entry('a', { minutes: 7.6 })).minutes, 8);
});
test('enqueue dedupes by id', () => {
  const q = enqueue(enqueue([], entry('a')), entry('a'));
  assert.equal(q.length, 1);
  assert.equal(enqueue(q, entry('b')).length, 2);
  assert.equal(enqueue(undefined, entry('a')).length, 1);
});
test('prune gives up after 24 h, drops repeats and ids the gateway already has', () => {
  const q = [entry('old', { startedAt: NOW - GIVE_UP_MS - 1 }), entry('edge', { startedAt: NOW - GIVE_UP_MS }), entry('dup'), entry('dup'), entry('known'), entry('new')];
  assert.deepEqual(pruneQueue(q, NOW, ['known']).map(x => x.id), ['edge', 'dup', 'new']);
});
test('classify separates stored, permanent failures and retries', () => {
  for (const s of [200, 201, 204]) assert.equal(classify(s), 'done');
  for (const s of [404, 409, 400, 422]) assert.equal(classify(s), 'drop');
  for (const s of [401, 408, 429, 500, 502, 503]) assert.equal(classify(s), 'retry');
});
test('flush removes sent and rejected entries and keeps retryable ones', async () => {
  const statuses = { a: 201, b: 503, c: 409, d: 404, e: 429 };
  const calls = [];
  const left = await flushQueue(['a', 'b', 'c', 'd', 'e'].map(id => entry(id)), async x => { calls.push(x.id); return statuses[x.id]; }, NOW);
  assert.deepEqual(calls, ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(left.map(x => x.id), ['b', 'e']);
});
test('a network failure stops the pass and keeps the unsent entries', async () => {
  const calls = [];
  const left = await flushQueue([entry('a'), entry('b'), entry('c')], async x => { calls.push(x.id); if (x.id === 'b') throw new TypeError('offline'); return 200; }, NOW);
  assert.deepEqual(calls, ['a', 'b']);
  assert.deepEqual(left.map(x => x.id), ['b', 'c']);
});
test('retrying the same queue sends an id again but never twice once accepted', async () => {
  const sent = [];
  let up = false;
  const send = async x => { if (!up) throw new Error('offline'); sent.push(x.id); return 200; };
  let q = enqueue([], entry('a'));
  q = await flushQueue(q, send, NOW);
  assert.equal(q.length, 1);
  up = true;
  q = await flushQueue(q, send, NOW + 30000);
  q = await flushQueue(q, send, NOW + 60000);
  assert.deepEqual(sent, ['a']);
  assert.equal(q.length, 0);
});
test('entries past 24 h are discarded without sending', async () => {
  const calls = [];
  const left = await flushQueue([entry('a')], async x => { calls.push(x.id); return 500; }, NOW - 1000 + GIVE_UP_MS);
  assert.deepEqual(calls, ['a']);
  assert.equal(left.length, 1);
  const gone = await flushQueue([entry('a')], async x => { calls.push(x.id); return 500; }, NOW - 1000 + GIVE_UP_MS + 1);
  assert.deepEqual(gone, []);
  assert.equal(calls.length, 1);
});
test('postUnlock sends the route, headers and body', async () => {
  let seen;
  const status = await postUnlock(async (url, init) => { seen = { url, init }; return { status: 201 }; }, { gateway: 'https://g.example', teamCode: 'team', studentId: 'dev1' }, entry('a'));
  assert.equal(status, 201);
  assert.equal(seen.url, 'https://g.example/v1/focus/current/unlocks');
  assert.equal(seen.init.method, 'POST');
  assert.equal(seen.init.headers.Authorization, 'Bearer team');
  assert.equal(seen.init.headers['X-Talon-Student'], 'dev1');
  assert.deepEqual(JSON.parse(seen.init.body), { sessionId: 's1', id: 'a', minutes: 5, startedAt: NOW - 1000 });
});
test('allowance subtracts the session unlocks and counts shared ids once', () => {
  const local = [entry('a', { minutes: 5 })];
  const session = { extensionUnlocks: [{ id: 'a', minutes: 5, startedAt: NOW - 1000 }], unlocks: [{ id: 'p1', minutes: 10, startedAt: NOW - 2000 }, { minutes: 5 }] };
  assert.equal(mergeUnlocks(local, session, NOW).length, 3);
  assert.equal(allowanceLeft(local, NOW, session), 30 - 5 - 10 - 5);
  assert.equal(allowanceLeft(local, NOW), 25);
  assert.equal(allowanceLeft([], NOW, { unlocks: [{ id: 'x', minutes: 40 }] }), 0);
  assert.equal(allowanceLeft(local, NOW, { extensionUnlocks: 3 }), 25);
});
