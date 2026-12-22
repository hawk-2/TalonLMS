// The model features, answered by the hosted model service, for a copy of Talon with no key of its own.
import type { AiServices } from "../ai/service.ts";
import { httpRater } from "../../web/src/core/estimates/rater.ts";
import type { Candidate } from "../../web/src/core/test-dates/index.ts";

export function remoteAi(base: string, send: typeof fetch = fetch): AiServices {
  const root = base.replace(/\/+$/, "");
  const post = async (path: string, body: object, ms: number): Promise<unknown> => {
    const response = await send(`${root}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(ms),
    });
    return response.ok ? response.json() : undefined;
  };
  return {
    rater: httpRater(send, `${root}/estimate`),
    generate: async (input) => {
      const reply = (await post("/quiz", input, 60_000).catch(() => undefined)) as
        { questions?: unknown } | undefined;
      return Array.isArray(reply?.questions) ? reply.questions : [];
    },
    propose: async (source, timeZone) => {
      const reply = (await post("/test-dates", { ...source, timeZone }, 30_000).catch(
        () => undefined,
      )) as { ok?: boolean; candidates?: Candidate[] } | undefined;
      return reply?.ok && Array.isArray(reply.candidates) ? reply.candidates : null;
    },
  };
}
