import test from 'node:test';
import assert from 'node:assert/strict';
import { askTalon } from '../../lmspec/assist.ts';
test('assistant sends packages in metadata only when selected', async (t) => {
  const headers: Headers[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    headers.push(new Headers(init.headers));
    assert.ok(!String(init.body).includes('secret'));
    return Response.json({ answer: 'ok', provider: 'test', count: 0 });
  });
  await askTalon('https://talon.example', 'secret', 'Plan');
  await askTalon('https://talon.example', 'secret', 'Plan', {
    id: 'merlin',
    authorization: 'LMSpec secret',
  });
  assert.equal(headers[0].has('X-LMSpec-Authorization'), false);
  assert.equal(headers[1].get('X-LMSpec-Authorization'), 'LMSpec secret');
  assert.equal(headers[1].get('X-Talon-Adapter'), 'merlin');
  await assert.rejects(askTalon('http://remote.example', 'secret', 'Plan'));
  assert.equal(headers.length, 2);
});
