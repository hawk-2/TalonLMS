# @hawk2/myna

Makes one JSON-returning model call to an OpenRouter-compatible chat completions endpoint, with per-caller limits, a timeout and a cache.

Nothing the model sends back is trusted. The caller supplies a validator that turns the parsed reply into a value, and a reply that fails it is reported as `unusable`. A failed call never throws.

## Exports

- `createAiCall(options)` returns `{ call }`. `call({ messages, parse, key, cacheKey, maxTokens, timeoutMs })` resolves to `{ ok: true, value, cached, usage }` or `{ ok: false, reason }`, with reason one of `not-configured`, `limited`, `timeout`, `upstream`, `unusable`.
- `keyedLimiter({ max, windowMs, now })` returns a function that takes a key and allows at most `max` calls per key within the window. Quiet keys are forgotten.
- `extractJsonObject(content)` returns the first JSON object in a reply, with or without a code fence or around it in prose. A reply that is JSON but not an object (a list, a number) is refused, not searched. Anything else gives `undefined`.
- `cleanText(value, limit)` replaces control characters, angle brackets and runs of whitespace with single spaces, trims, and cuts to `limit`. A non-string gives an empty string.
- `memoryCache({ max })` is an in-memory cache that forgets its oldest entry once it holds `max`.
- Types: `Limiter`, `Cache`, `Message`, `Usage`, `FailReason`, `CallResult`, `AiCallOptions`, `CallInput`.

## Example

```ts
import { createAiCall, keyedLimiter, memoryCache } from '@hawk2/myna';

const { call } = createAiCall({
  apiKey: process.env.MODEL_KEY,
  model: 'some/model',
  timeoutMs: 8_000,
  maxTokens: 500,
  denyDataCollection: true,
  limiters: [
    { limiter: keyedLimiter({ max: 20, windowMs: 10 * 60_000 }), scope: 'key' },
    { limiter: keyedLimiter({ max: 300, windowMs: 60 * 60_000 }), scope: 'all' },
  ],
  title: 'Ratings',
  cache: memoryCache({ max: 500 }),
  log: (line) => console.warn(line),
});

const result = await call({
  messages: [{ role: 'user', content: 'Rate this: ...' }],
  parse: (object) => (typeof object.score === 'number' ? object.score : null),
  key: userId,
  cacheKey: `score:${itemId}`,
});
if (result.ok) use(result.value);
else if (result.reason === 'unusable') skip();
```

## How it behaves

- `parse` gets the parsed object and returns a value or `null`. `null` (or `undefined`, or a thrown error) means `unusable`, and that reply is not cached.
- `key` identifies who is being limited. Each entry in `limiters` is `{ limiter, scope }`: `key` passes the caller's key, `all` passes the fixed string `'all'` so every caller shares one budget. All limiters have to allow the call. A missing or empty key counts as one shared caller.
- A cache is any object with `get` and `set`, sync or async. `get` answering `undefined` or `null` is a miss. A cached answer costs no request and no limiter use. Nothing is cached without a `cacheKey`. A cache that throws is treated as absent.
- Two calls with the same `cacheKey` that are in flight at once share one request. Without a `cacheKey`, calls share when the key, messages, token cap and timeout all match. Every caller that joins gets the shared result, including a failure.
- The API key is sent only in the `authorization` header. `title` is sent as the `x-title` header and starts each log line.
- Logs hold counts and the reason label only: `Ratings: ok, 100+20 tokens` or `Ratings: failed (timeout)`. Never a prompt, a reply, a key or an upstream message. `log` defaults to `console.warn`.
- The request body carries `model`, `messages`, `max_tokens`, `temperature` (default 0.2), `reasoning: { effort: 'low' }` (GLM flash cannot switch reasoning off, so it is kept short instead) and, unless `denyDataCollection` is false, `provider: { data_collection: 'deny' }`. `endpoint` defaults to the OpenRouter chat completions URL.
- A call is `timeout` when its own `AbortSignal.timeout` fired before the reply arrived. Any other failure of the request, including a non-2xx status or a body that is not JSON, is `upstream`.
- `usage` on a fresh answer is `{ inputTokens, outputTokens }` read from the reply; on a cached answer both are 0.

## Not included

- Prompts, tool calling and multi-round conversations, reply-block parsing, citations, and the request parsing of a chat route.
- Everything product-specific: ratings, plan events, reports, their fallback values and messages, and the fixed list of allowed models. Any model string is sent as given.
- Status codes and the fixed user-facing error texts of the gateway routes. Callers map the reason to their own response.

## Development

Run `bun install` and `bun run test` from this repository. The entry point is `src/index.ts`.
