// One JSON-returning call to an OpenRouter-compatible chat endpoint, with limits and a cache.
// Nothing the model sends back is trusted: the caller's validator decides whether the reply is
// usable, and one that isn't is reported, never thrown.

/** Returns whether the caller identified by `key` may go ahead. */
export type Limiter = (key: string) => boolean;

/** At most `max` calls per key within the window, forgetting keys that have gone quiet. */
export function keyedLimiter({ max, windowMs, now = Date.now }: { max: number; windowMs: number; now?: () => number }): Limiter {
  const seen = new Map<string, { start: number; count: number }>();
  return (key) => {
    const current = now();
    for (const [k, entry] of seen) if (current - entry.start >= windowMs) seen.delete(k);
    const entry = seen.get(key) ?? { start: current, count: 0 };
    entry.count += 1;
    seen.set(key, entry);
    return entry.count <= max;
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The first JSON object in a reply, with or without a code fence around it. */
export function extractJsonObject(content: unknown): Record<string, unknown> | undefined {
  if (typeof content !== 'string') return undefined;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(content);
  const body = fenced ? fenced[1] : content;
  // A reply that is JSON but not an object (a list, a number) is refused, not searched.
  try {
    const whole: unknown = JSON.parse(body);
    return isRecord(whole) ? whole : undefined;
  } catch {
    // Prose around the object is handled below.
  }
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return undefined;
  try {
    const value: unknown = JSON.parse(body.slice(start, end + 1));
    return isRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Text with control characters, angle brackets and runs of whitespace made single spaces, cut to `limit`. */
export function cleanText(value: unknown, limit: number): string {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit) : '';
}

/** Sync or async. `get` answers `undefined` or `null` for a miss, as Redis clients do. */
export interface Cache {
  get(key: string): unknown;
  set(key: string, value: unknown): unknown;
}

/** An in-memory cache that forgets its oldest entry once it holds `max`. */
export function memoryCache({ max }: { max: number }): Cache {
  const entries = new Map<string, unknown>();
  return {
    get: (key) => entries.get(key),
    set: (key, value) => {
      if (max < 1) return;
      entries.delete(key);
      while (entries.size >= max) entries.delete(entries.keys().next().value as string);
      entries.set(key, value);
    },
  };
}

export type Message = { role: string; content: string };
export type Usage = { inputTokens: number; outputTokens: number };
export type FailReason = 'not-configured' | 'limited' | 'timeout' | 'upstream' | 'unusable';
export type CallResult<T> =
  | { ok: true; value: T; cached: boolean; usage: Usage }
  | { ok: false; reason: FailReason };

export interface AiCallOptions {
  apiKey?: string;
  model: string;
  /** Defaults to the OpenRouter chat completions URL. */
  endpoint?: string;
  fetchFn?: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  maxTokens?: number;
  temperature?: number;
  denyDataCollection?: boolean;
  /** `key` scope limits each caller on its own; `all` scope shares one budget. */
  limiters?: { limiter: Limiter; scope: 'key' | 'all' }[];
  /** A fixed label, sent as the request title and put at the start of each log line. */
  title?: string;
  cache?: Cache;
  log?: (line: string) => void;
}

export interface CallInput<T> {
  messages: Message[];
  /** The caller's validator. `null` means the reply is unusable. */
  parse: (object: Record<string, unknown>) => T | null | undefined;
  /** Who is being limited. Anything but a non-empty string counts as one shared caller. */
  key?: string;
  /** Without it the answer is not cached. */
  cacheKey?: string;
  maxTokens?: number;
  timeoutMs?: number;
}

const NO_USAGE: Usage = { inputTokens: 0, outputTokens: 0 };

export function createAiCall(options: AiCallOptions) {
  const {
    apiKey,
    model,
    endpoint = 'https://openrouter.ai/api/v1/chat/completions',
    fetchFn = fetch,
    timeoutMs = 8_000,
    maxTokens = 500,
    temperature = 0.2,
    denyDataCollection = true,
    limiters = [],
    title = 'model call',
    cache,
    log = (line) => console.warn(line),
  } = options;
  const inFlight = new Map<string, Promise<CallResult<unknown>>>();

  const fail = (reason: FailReason): CallResult<never> => {
    log(`${title}: failed (${reason})`);
    return { ok: false, reason };
  };

  const replyOf = (choice: unknown): unknown => (isRecord(choice) && isRecord(choice.message) ? choice.message.content : undefined);

  /** Asks the model and checks its reply. */
  const request = async <T>({ messages, parse, maxTokens: tokens, timeoutMs: wait }: CallInput<T> & { maxTokens: number; timeoutMs: number }): Promise<CallResult<T>> => {
    const signal = AbortSignal.timeout(wait);
    let content: unknown;
    let usage = NO_USAGE;
    try {
      const response = await Promise.race([fetchFn(endpoint, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
          'x-title': title,
        },
        body: JSON.stringify({
          model,
          messages,
          max_tokens: tokens,
          temperature,
          // GLM flash can't switch reasoning off, so keep it short instead.
          reasoning: { effort: 'low' },
          ...(denyDataCollection ? { provider: { data_collection: 'deny' } } : {}),
        }),
        signal,
      }), new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))]);
      if (signal.aborted) return fail('timeout');
      if (!response.ok) throw new Error('upstream');
      const data: unknown = await response.json();
      content = isRecord(data) && Array.isArray(data.choices) ? replyOf(data.choices[0]) : undefined;
      const counts = isRecord(data) ? data.usage : undefined;
      usage = {
        inputTokens: Number(isRecord(counts) ? counts.prompt_tokens : undefined) || 0,
        outputTokens: Number(isRecord(counts) ? counts.completion_tokens : undefined) || 0,
      };
    } catch {
      // Counts and a label only: never what was sent or what the provider said.
      return fail(signal.aborted ? 'timeout' : 'upstream');
    }
    let value: T | null | undefined;
    try {
      const object = extractJsonObject(content);
      value = object ? parse(object) : null;
    } catch {
      value = null;
    }
    if (value === null || value === undefined) return fail('unusable');
    log(`${title}: ok, ${usage.inputTokens}+${usage.outputTokens} tokens`);
    return { ok: true, value, cached: false, usage };
  };

  const call = async <T>(input: CallInput<T>): Promise<CallResult<T>> => {
    if (!apiKey) return fail('not-configured');
    const { cacheKey } = input;
    // A cached answer costs no limiter use.
    if (cache && cacheKey !== undefined) {
      let hit: unknown;
      try {
        hit = await cache.get(cacheKey);
      } catch {
        hit = undefined;
      }
      if (hit !== undefined && hit !== null) return { ok: true, value: hit as T, cached: true, usage: NO_USAGE };
    }
    const who = typeof input.key === 'string' && input.key ? input.key : 'unknown';
    if (!limiters.every(({ limiter, scope }) => limiter(scope === 'key' ? who : 'all'))) return fail('limited');

    // Two identical calls at once share one request. A cache key names the answer, so calls with
    // the same one share; without one, the caller and the request have to match.
    const identity = cacheKey ?? `${who}\u0000${input.maxTokens ?? maxTokens}\u0000${input.timeoutMs ?? timeoutMs}\u0000${JSON.stringify(input.messages)}`;
    const pending = inFlight.get(identity);
    if (pending) return pending as Promise<CallResult<T>>;
    const running = request({ ...input, maxTokens: input.maxTokens ?? maxTokens, timeoutMs: input.timeoutMs ?? timeoutMs }).then(async (result) => {
      if (result.ok && cache && cacheKey !== undefined) {
        // An unusable reply is never cached.
        try {
          await cache.set(cacheKey, result.value);
        } catch {
          // A cache that won't write doesn't fail the call.
        }
      }
      return result;
    });
    inFlight.set(identity, running);
    try {
      return await running;
    } finally {
      inFlight.delete(identity);
    }
  };

  return { call };
}
