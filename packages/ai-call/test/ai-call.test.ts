import { expect, test } from 'bun:test';

import { cleanText, createAiCall, extractJsonObject, keyedLimiter, memoryCache, type Cache } from '../src/index.ts';

const KEY = 'test-key-9f3a';
const MESSAGES = [{ role: 'user', content: 'private prompt text' }];
const echo = (object: Record<string, unknown>) => (typeof object.n === 'number' ? object.n : null);

const say = (content: unknown, usage: unknown = { prompt_tokens: 100, completion_tokens: 20 }) => ({ choices: [{ message: { content } }], usage });

/** A model that answers each call from a script and records what it was sent. */
function scripted(...replies: unknown[]) {
  const calls: { url: string; init: RequestInit; body: Record<string, unknown>; text: string }[] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    const text = String(init?.body);
    calls.push({ url: String(url), init: init ?? {}, body: JSON.parse(text), text });
    const next = replies[Math.min(calls.length - 1, replies.length - 1)];
    if (next instanceof Error) throw next;
    if (typeof next === 'function') return (next as () => Response)();
    return new Response(JSON.stringify(next), { status: 200 });
  });
  return { fetchFn, calls };
}

const make = (model: ReturnType<typeof scripted>, extra: Partial<Parameters<typeof createAiCall>[0]> = {}) =>
  createAiCall({ apiKey: KEY, model: 'some/model', fetchFn: model.fetchFn, log: () => {}, ...extra });
const answer = () => say('{"n": 4}');

test('the limiter allows max per key, per window, and forgets quiet keys', () => {
  let time = 0;
  const allow = keyedLimiter({ max: 2, windowMs: 100, now: () => time });
  expect([allow('a'), allow('a'), allow('a')]).toEqual([true, true, false]);
  expect(allow('b')).toBe(true);
  time = 99;
  expect(allow('a')).toBe(false);
  time = 100;
  expect(allow('a')).toBe(true);
  expect(allow('a')).toBe(true);
  expect(allow('a')).toBe(false);
});

test('the JSON object is read from a bare, fenced or prose-wrapped reply', () => {
  expect(extractJsonObject('{"a":1}')).toEqual({ a: 1 });
  expect(extractJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  expect(extractJsonObject('```\n{"a":{"b":[2]}}\n```')).toEqual({ a: { b: [2] } });
  expect(extractJsonObject('Here you go: {"a":1} done')).toEqual({ a: 1 });
});

test('anything that is not one JSON object is refused', () => {
  for (const content of ['[1]', '7', '"text"', 'true', 'null', '```json\n[1]\n```', 'Here: [1]', 'x [1] y', 'seven', '', '   ', '{"a":', '{', '} {', 'no braces', 'a } { b', undefined, null, 5, {}, { a: 1 }]) {
    expect(extractJsonObject(content)).toBeUndefined();
  }
});

test('text is cleaned of control characters, tags and extra whitespace, and cut to the limit', () => {
  expect(cleanText('  a\n\nb\t\u0000c\u007f  ', 100)).toBe('a b c');
  expect(cleanText('<b>Long</b>\n\n' + 'word '.repeat(200), 10)).toBe('b Long /b ');
  expect(cleanText('<b>Long</b>', 200)).toBe('b Long /b');
  expect(cleanText(5, 10)).toBe('');
  expect(cleanText(null, 10)).toBe('');
  expect(cleanText(undefined, 10)).toBe('');
  expect(cleanText(' \u0000 <> ', 10)).toBe('');
});

test('the memory cache evicts the oldest entry and keeps the newest', () => {
  const cache = memoryCache({ max: 2 });
  cache.set('a', 1);
  cache.set('b', 2);
  expect(cache.get('a')).toBe(1);
  cache.set('c', 3);
  expect(cache.get('a')).toBeUndefined();
  expect([cache.get('b'), cache.get('c')]).toEqual([2, 3]);
  cache.set('b', 9);
  expect(cache.get('b')).toBe(9);
  const none = memoryCache({ max: 0 });
  none.set('a', 1);
  expect(none.get('a')).toBeUndefined();
});

test('one call posts to the endpoint with the key in the authorization header only', async () => {
  const model = scripted(answer());
  const lines: string[] = [];
  const ai = createAiCall({ apiKey: KEY, model: 'some/model', fetchFn: model.fetchFn, title: 'Lib', temperature: 0.5, maxTokens: 77, log: (line) => lines.push(line) });
  const result = await ai.call({ messages: MESSAGES, parse: echo });
  expect(result).toEqual({ ok: true, value: 4, cached: false, usage: { inputTokens: 100, outputTokens: 20 } });
  expect(model.calls.length).toBe(1);
  const [call] = model.calls;
  expect(call.url).toBe('https://openrouter.ai/api/v1/chat/completions');
  expect(call.init.method).toBe('POST');
  expect((call.init.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
  expect((call.init.headers as Record<string, string>)['x-title']).toBe('Lib');
  expect(call.body).toEqual({
    model: 'some/model',
    messages: MESSAGES,
    max_tokens: 77,
    temperature: 0.5,
    reasoning: { effort: 'low' },
    provider: { data_collection: 'deny' },
  });
  expect(call.init.signal).toBeInstanceOf(AbortSignal);
  // Only the header carries the key: not the body, the URL, the result or the log.
  expect(call.text.includes(KEY)).toBe(false);
  expect(call.url.includes(KEY)).toBe(false);
  expect(JSON.stringify(result).includes(KEY)).toBe(false);
  expect(lines.join('\n').includes(KEY)).toBe(false);
});

test('the endpoint, the token cap and the timeout can be set, and data collection can be allowed', async () => {
  const model = scripted(answer());
  const ai = createAiCall({ apiKey: KEY, model: 'm', endpoint: 'https://example.test/v1/chat/completions', fetchFn: model.fetchFn, denyDataCollection: false, maxTokens: 300, log: () => {} });
  await ai.call({ messages: MESSAGES, parse: echo });
  await ai.call({ messages: MESSAGES, parse: echo, maxTokens: 900, timeoutMs: 1234 });
  expect(model.calls.map((c) => c.url)).toEqual(['https://example.test/v1/chat/completions', 'https://example.test/v1/chat/completions']);
  expect(model.calls.map((c) => c.body.max_tokens)).toEqual([300, 900]);
  expect(model.calls.every((c) => !('provider' in c.body))).toBe(true);
  expect(model.calls[1].init.signal).toBeInstanceOf(AbortSignal);
});

test('a fenced reply, or one wrapped in prose, still gives the parsed value', async () => {
  for (const content of ['```json\n{"n":8}\n```', 'Sure! {"n":8} hope it helps']) {
    const model = scripted(say(content));
    const result = await make(model).call({ messages: MESSAGES, parse: echo });
    expect(result).toEqual({ ok: true, value: 8, cached: false, usage: { inputTokens: 100, outputTokens: 20 } });
  }
});

test('a reply that is not an object, or that the validator refuses, is unusable and is not cached', async () => {
  const replies = [say(''), say(null), say('I think four.'), say('[4]'), say('4'), say('{"n":"four"}'), say('{"other":1}'), { choices: [] }, {}];
  for (const reply of replies) {
    const cache = memoryCache({ max: 10 });
    const model = scripted(reply);
    const result = await make(model, { cache }).call({ messages: MESSAGES, parse: echo, cacheKey: 'k' });
    expect(result).toEqual({ ok: false, reason: 'unusable' });
    expect(cache.get('k')).toBeUndefined();
  }
  const thrown = scripted(answer());
  const result = await make(thrown).call({ messages: MESSAGES, parse: () => { throw new Error('private validator detail'); } });
  expect(result.ok).toBe(false);
});

test('a validator may answer with false or zero, which are values', async () => {
  const model = scripted(answer(), say('{"n":0}'));
  const ai = make(model);
  expect(await ai.call({ messages: MESSAGES, parse: () => false })).toMatchObject({ ok: true, value: false });
  expect(await ai.call({ messages: MESSAGES, parse: () => 0 })).toMatchObject({ ok: true, value: 0 });
});

test('an upstream error, a bad status, a non-JSON body or a broken reply is upstream', async () => {
  const failures = [
    new Error('provider said: secret provider detail'),
    () => new Response('{"error":{"message":"secret provider detail"}}', { status: 500 }),
    () => new Response('{}', { status: 429 }),
    () => new Response('<html>bad gateway</html>', { status: 200 }),
    () => new Response('', { status: 204 }),
  ];
  for (const failure of failures) {
    const result = await make(scripted(failure)).call({ messages: MESSAGES, parse: echo });
    expect(result).toEqual({ ok: false, reason: 'upstream' });
  }
});

test('a model that hangs is cut off at the timeout', async () => {
  const hang = ((_url: unknown, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))));
  const ai = createAiCall({ apiKey: KEY, model: 'm', fetchFn: hang, log: () => {} });
  const result = await ai.call({ messages: MESSAGES, parse: echo, timeoutMs: 30 });
  expect(result).toEqual({ ok: false, reason: 'timeout' });

  // One that only answers after the signal has fired fails too, instead of being used.
  const late = (async () => new Promise<Response>((resolve) => setTimeout(() => resolve(new Response('{}')), 60)));
  expect((await createAiCall({ apiKey: KEY, model: 'm', fetchFn: late, log: () => {} }).call({ messages: MESSAGES, parse: echo, timeoutMs: 20 })).ok).toBe(false);
});

test('no key means not configured, and nothing is sent or limited', async () => {
  const model = scripted(answer());
  let asked = 0;
  const limiter = () => { asked += 1; return true; };
  for (const apiKey of [undefined, '']) {
    const result = await createAiCall({ apiKey, model: 'm', fetchFn: model.fetchFn, limiters: [{ limiter, scope: 'key' }], log: () => {} }).call({ messages: MESSAGES, parse: echo });
    expect(result).toMatchObject({ ok: false, reason: 'not-configured' });
  }
  expect(model.calls.length).toBe(0);
  expect(asked).toBe(0);
});

test('each key is limited on its own and the all scope is one shared budget', async () => {
  const model = scripted(answer());
  const ai = make(model, {
    limiters: [
      { limiter: keyedLimiter({ max: 2, windowMs: 60_000 }), scope: 'key' },
      { limiter: keyedLimiter({ max: 3, windowMs: 60_000 }), scope: 'all' },
    ],
  });
  const run = (key?: string) => ai.call({ messages: MESSAGES, parse: echo, key });
  expect([(await run('a')).ok, (await run('a')).ok, (await run('a')).ok]).toEqual([true, true, false]);
  expect(await run('a')).toEqual({ ok: false, reason: 'limited' });
  expect((await run('b')).ok).toBe(true);
  expect(await run('c')).toMatchObject({ ok: false, reason: 'limited' });
  expect(model.calls.length).toBe(3);
  // A missing or empty key is one shared caller.
  const other = make(scripted(answer()), { limiters: [{ limiter: keyedLimiter({ max: 1, windowMs: 60_000 }), scope: 'key' }] });
  expect((await other.call({ messages: MESSAGES, parse: echo })).ok).toBe(true);
  expect(await other.call({ messages: MESSAGES, parse: echo, key: '' })).toMatchObject({ ok: false, reason: 'limited' });
});

test('a cache hit costs no request and no limiter use', async () => {
  const model = scripted(answer());
  const cache = memoryCache({ max: 10 });
  let asked = 0;
  const deny = () => { asked += 1; return asked === 1; };
  const ai = make(model, { cache, limiters: [{ limiter: deny, scope: 'key' }] });
  const first = await ai.call({ messages: MESSAGES, parse: echo, key: 'a', cacheKey: 'item-1' });
  expect(first).toMatchObject({ ok: true, value: 4, cached: false });
  const second = await ai.call({ messages: MESSAGES, parse: echo, key: 'b', cacheKey: 'item-1' });
  expect(second).toEqual({ ok: true, value: 4, cached: true, usage: { inputTokens: 0, outputTokens: 0 } });
  expect(model.calls.length).toBe(1);
  // The first call spent the budget; the second did not.
  expect(asked).toBe(1);
  await ai.call({ messages: MESSAGES, parse: echo, key: 'b', cacheKey: 'item-2' });
  expect(asked).toBe(2);
  // Without a cache key nothing is remembered.
  await ai.call({ messages: MESSAGES, parse: echo, key: 'b' });
  expect(model.calls.length).toBe(1);
});

test('an async cache works too', async () => {
  const inner = memoryCache({ max: 5 });
  const events: string[] = [];
  const cache: Cache = {
    get: async (key) => { events.push('get'); return inner.get(key); },
    set: async (key, value) => { events.push('set'); inner.set(key, value); },
  };
  const model = scripted(answer());
  const ai = make(model, { cache });
  const input = { messages: MESSAGES, parse: echo, cacheKey: 'x' };
  expect(await ai.call(input)).toMatchObject({ ok: true, cached: false });
  expect(await ai.call(input)).toMatchObject({ ok: true, cached: true });
  expect(model.calls.length).toBe(1);
  expect(events).toEqual(['get', 'set', 'get']);
});

test('a cache that throws or holds odd values does not fail the call', async () => {
  const model = scripted(answer());
  const broken: Cache = { get: () => { throw new Error('store down'); }, set: () => { throw new Error('store down'); } };
  const ai = make(model, { cache: broken });
  expect(await ai.call({ messages: MESSAGES, parse: echo, cacheKey: 'x' })).toMatchObject({ ok: true, cached: false });

  // Null and undefined entries are misses; false and zero are answers.
  const hits: Record<string, unknown> = { zero: 0, no: false, none: null, empty: undefined };
  const values = make(scripted(answer()), { cache: { get: (key) => hits[key], set: () => {} } });
  expect(await values.call({ messages: MESSAGES, parse: echo, cacheKey: 'zero' })).toMatchObject({ ok: true, value: 0, cached: true });
  expect(await values.call({ messages: MESSAGES, parse: echo, cacheKey: 'no' })).toMatchObject({ ok: true, value: false, cached: true });
  expect(await values.call({ messages: MESSAGES, parse: echo, cacheKey: 'none' })).toMatchObject({ ok: true, value: 4, cached: false });
  expect(await values.call({ messages: MESSAGES, parse: echo, cacheKey: 'empty' })).toMatchObject({ ok: true, value: 4, cached: false });
});

test('two identical calls at once share one request, and the answer is cached after it', async () => {
  let release!: (response: Response) => void;
  const gate = new Promise<Response>((resolve) => { release = resolve; });
  const model = scripted();
  const fetchFn = (async (...args: [string | URL | Request, RequestInit?]) => {
    await model.fetchFn(...args);
    return gate;
  });
  const cache = memoryCache({ max: 5 });
  const ai = createAiCall({ apiKey: KEY, model: 'm', fetchFn, cache, log: () => {} });
  const input = { messages: MESSAGES, parse: echo, key: 'a', cacheKey: 'same' };
  const both = [ai.call(input), ai.call(input)];
  const third = ai.call({ messages: MESSAGES, parse: echo, key: 'b', cacheKey: 'same' });
  // Nothing has been sent until the first answer arrives.
  expect(cache.get('same')).toBeUndefined();
  release(new Response(JSON.stringify(answer()), { status: 200 }));
  const results = await Promise.all([both[0], both[1], third]);
  expect(results).toEqual([
    { ok: true, value: 4, cached: false, usage: { inputTokens: 100, outputTokens: 20 } },
    { ok: true, value: 4, cached: false, usage: { inputTokens: 100, outputTokens: 20 } },
    { ok: true, value: 4, cached: false, usage: { inputTokens: 100, outputTokens: 20 } },
  ]);
  expect(model.calls.length).toBe(1);
  expect(cache.get('same')).toBe(4);
  expect(await ai.call({ messages: MESSAGES, parse: echo, cacheKey: 'same' })).toMatchObject({ ok: true, cached: true });
  expect(model.calls.length).toBe(1);
});

test('calls that differ share nothing', async () => {
  const model = scripted(answer());
  const ai = make(model, { cache: memoryCache({ max: 5 }) });
  const base = { messages: MESSAGES, parse: echo };
  await Promise.all([
    ai.call({ ...base, cacheKey: 'one' }),
    ai.call({ ...base, cacheKey: 'two' }),
    ai.call({ ...base, key: 'a', messages: [{ role: 'user', content: 'other' }] }),
    ai.call({ ...base, key: 'b', messages: [{ role: 'user', content: 'other' }] }),
  ]);
  expect(model.calls.length).toBe(4);
  // Once the first finished, a call with no cache key asks again.
  await ai.call({ ...base });
  await ai.call({ ...base });
  expect(model.calls.length).toBe(6);
});

test('a shared failure is reported to every caller that joined it', async () => {
  let release!: (error: Error) => void;
  const gate = new Promise<Response>((_resolve, reject) => { release = reject; });
  const fetchFn = (async () => gate);
  const ai = createAiCall({ apiKey: KEY, model: 'm', fetchFn, log: () => {} });
  const both = [ai.call({ messages: MESSAGES, parse: echo }), ai.call({ messages: MESSAGES, parse: echo })];
  release(new Error('down'));
  expect(await Promise.all(both)).toEqual([
    { ok: false, reason: 'upstream' },
    { ok: false, reason: 'upstream' },
  ]);
  // Nothing is left in flight afterwards.
  expect(await ai.call({ messages: MESSAGES, parse: echo })).toMatchObject({ ok: false, reason: 'upstream' });
});

test('logs carry counts and the reason label only', async () => {
  const lines: string[] = [];
  const log = (line: string) => lines.push(line);
  const secrets = /private|secret|test-key|four|\bn\b/;
  const model = scripted(
    answer(),
    new Error('provider said: secret provider detail'),
    say('private model output'),
    () => new Response('{"error":{"message":"secret"}}', { status: 502 }),
  );
  const ai = createAiCall({ apiKey: KEY, model: 'private-model', fetchFn: model.fetchFn, title: 'Rating', log });
  const input = { messages: MESSAGES, parse: echo, key: 'private-key' };
  expect((await ai.call(input)).ok).toBe(true);
  await ai.call({ ...input, messages: [{ role: 'user', content: 'private prompt two' }] });
  await ai.call({ ...input, messages: [{ role: 'user', content: 'private prompt three' }] });
  await ai.call({ ...input, messages: [{ role: 'user', content: 'private prompt four' }] });
  expect(lines).toEqual(['Rating: ok, 100+20 tokens', 'Rating: failed (upstream)', 'Rating: failed (unusable)', 'Rating: failed (upstream)']);
  expect(secrets.test(lines.join('\n'))).toBe(false);

  // Every other reason is a label too.
  const quiet = make(scripted(answer()), { log, cache: memoryCache({ max: 2 }) });
  await quiet.call({ ...input, cacheKey: 'hit' });
  await quiet.call({ ...input, cacheKey: 'hit' });
  lines.length = 0;
  await createAiCall({ model: 'm', log }).call(input);
  expect(await quiet.call({ ...input, key: 'private-key', cacheKey: 'miss' })).toMatchObject({ ok: true });
  await createAiCall({ apiKey: KEY, model: 'm', fetchFn: model.fetchFn, log, limiters: [{ limiter: () => false, scope: 'key' }] }).call(input);
  await createAiCall({ apiKey: KEY, model: 'm', fetchFn: (async () => new Promise<Response>(() => {})), log }).call({ ...input, timeoutMs: 5 });
  expect(lines).toEqual(['model call: failed (not-configured)', 'model call: ok, 100+20 tokens', 'model call: failed (limited)', 'model call: failed (timeout)']);
  expect(secrets.test(lines.join('\n'))).toBe(false);
});

test('a call never throws, whatever the fetch, the cache or the validator does', async () => {
  const odd = [
    async () => { throw 'not an error object'; },
    async () => new Response('invalid JSON'),
    async () => {
      const response = new Response('{}');
      response.json = () => Promise.reject(new TypeError('bad body'));
      return response;
    },
  ];
  for (const fetchFn of odd) {
    const result = await createAiCall({ apiKey: KEY, model: 'm', fetchFn, log: () => {} }).call({ messages: MESSAGES, parse: () => { throw new Error('validator'); } });
    expect(result.ok).toBe(false);
  }
  const bomb: Cache = { get: () => undefined, set: () => { throw new Error('no'); } };
  expect((await createAiCall({ apiKey: KEY, model: 'm', fetchFn: odd[0], cache: bomb, log: () => {} }).call({ messages: MESSAGES, parse: echo, cacheKey: 'x' })).ok).toBe(false);
});
