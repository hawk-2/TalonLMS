import assert from 'node:assert/strict';
import { test } from 'node:test';

import { runConnectionCheck, verdict, type Probe } from './connection-check.ts';

const answer = (status: number) => new Response('', { status });
const net = (outcomes: Record<string, number | 'down' | 'hang'>) => async (url: string, init?: RequestInit) => {
  const key = Object.keys(outcomes).find((k) => url.startsWith(k));
  const outcome = key ? outcomes[key] : 'down';
  if (outcome === 'down') throw new TypeError('Network request failed');
  if (outcome === 'hang') {
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    });
  }
  return answer(outcome);
};

test('all three reachable: the service is fine and the problem is elsewhere', async () => {
  const probes = await runConnectionCheck(net({ 'https://s.example': 200, 'https://u.expo.dev': 200, 'https://www.apple.com': 200 }), 'https://s.example');
  assert.deepEqual(probes.map((p) => [p.id, p.ok]), [['service', true], ['expo', true], ['internet', true]]);
  assert.match(verdict(probes), /can reach its service/);
});

test('online but the service is unreachable: the connection is blamed, with what to try', async () => {
  const probes = await runConnectionCheck(net({ 'https://s.example': 'down', 'https://u.expo.dev': 404, 'https://www.apple.com': 200 }), 'https://s.example');
  assert.equal(probes[0].ok, false);
  assert.equal(probes[0].detail, 'could not connect');
  assert.equal(probes[1].ok, true, 'any answer counts as reachable for Expo');
  assert.match(verdict(probes), /online, but Talon can't reach its service/);
  assert.match(verdict(probes), /1\.1\.1\.1/);
});

test('a service that answers with an error is not reachable', async () => {
  const probes = await runConnectionCheck(net({ 'https://s.example': 502, 'https://u.expo.dev': 200, 'https://www.apple.com': 200 }), 'https://s.example');
  assert.equal(probes[0].ok, false);
  assert.equal(probes[0].detail, 'answered 502');
});

test('nothing reachable: the phone or the app is offline', async () => {
  const probes = await runConnectionCheck(net({}), 'https://s.example');
  assert.ok(probes.every((p) => !p.ok));
  assert.match(verdict(probes), /can't reach the internet/);
  assert.match(verdict(probes), /Wireless Data/);
});

test('a probe that never answers times out instead of hanging the check', async () => {
  const realSet = globalThis.setTimeout;
  globalThis.setTimeout = ((fn: () => void, ms?: number) => realSet(fn, ms && ms >= 8000 ? 5 : ms)) as typeof setTimeout;
  try {
    const probes = await runConnectionCheck(net({ 'https://s.example': 'hang', 'https://u.expo.dev': 200, 'https://www.apple.com': 200 }), 'https://s.example');
    assert.equal(probes[0].ok, false);
    assert.equal(probes[0].detail, 'no answer in 8 seconds');
  } finally {
    globalThis.setTimeout = realSet;
  }
});

test('the verdict has a fallback when nothing matches', () => {
  const none: Probe[] = [];
  assert.match(verdict(none), /can't tell what is wrong|can't reach the internet/);
});

test('the service answering while a side probe fails does not blame the connection', async () => {
  const probes = await runConnectionCheck(net({ 'https://s.example': 200, 'https://u.expo.dev': 'down', 'https://www.apple.com': 200 }), 'https://s.example');
  assert.match(verdict(probes), /can reach its service/);
  assert.match(verdict(probes), /doesn't stop Talon from working/);
});
