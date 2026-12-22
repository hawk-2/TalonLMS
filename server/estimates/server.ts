// One route: POST /estimate with an assignment, answered with its rating or a fallback.
// The route never fails because of the model. A missing key, a refused call or an unusable reply
// all answer `{ ok: false }`, and the browser uses the fixed estimate by kind of work.
import {
  createGatewayServer,
  createHandler,
  limiter,
  type GatewayHandler,
  type Route,
} from "@hawk/gateway-kit";
import type { AddressInfo } from "node:net";
import type { Rater } from "./rating.ts";

/** The largest request body accepted, so a long page of text is refused before it is parsed. */
export const BODY_LIMIT = 32_000;

export interface EstimateRequest {
  title: string;
  course: string;
  type: string;
  instructions: string;
}

export interface EstimateReply {
  ok: boolean;
  rating?: unknown;
  error?: string;
}

/** Reads the request body. Anything that is not four short strings is refused. */
export function readEstimateRequest(body: string | undefined): EstimateRequest | null {
  if (body === undefined) return null;
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const fields = value as Record<string, unknown>;
  const limits: [keyof EstimateRequest, number][] = [
    ["title", 200],
    ["course", 100],
    ["type", 100],
    ["instructions", 20_000],
  ];
  if (
    limits.some(
      ([field, max]) => typeof fields[field] !== "string" || (fields[field] as string).length > max,
    )
  )
    return null;
  const request = Object.fromEntries(
    limits.map(([field]) => [field, fields[field]]),
  ) as unknown as EstimateRequest;
  if (!request.title.trim() && !request.instructions.trim()) return null;
  return request;
}

export const ESTIMATE_PATH = "/estimate";

/** At most `perMinute` calls from everyone, on top of the model's own burst limit. */
export function estimateRoute(rater: Rater, perMinute = 60): Route {
  const allow = limiter({ max: perMinute, windowMs: 60_000 });
  return {
    method: "POST",
    path: ESTIMATE_PATH,
    bodyLimit: BODY_LIMIT,
    limiter: () => allow(),
    handler: async ({ body }) => {
      const input = readEstimateRequest(body);
      if (!input)
        return {
          status: 400,
          body: {
            ok: false,
            error: "Send an assignment with a title and instructions.",
          } satisfies EstimateReply,
        };
      // The rater answers null for every failure, so this never throws and never waits past its timeout.
      let rating = null;
      try {
        rating = await rater(input);
      } catch {
        rating = null;
      }
      return {
        status: 200,
        body: {
          ok: rating !== null,
          ...(rating === null ? {} : { rating }),
        } satisfies EstimateReply,
      };
    },
  };
}

/** The whole handler, on its own, so it can be put behind another server or tested directly. */
export function estimateHandler(rater: Rater): GatewayHandler {
  return createHandler({ webOrigins: [], routes: [estimateRoute(rater)], healthCheck: true });
}

export interface EstimateServer {
  url: string;
  close(): Promise<void>;
}

/** Listens on this computer only. `port` 0 picks a free one. */
export async function startEstimateServer(options: {
  rater: Rater;
  port?: number;
}): Promise<EstimateServer> {
  const server = createGatewayServer(estimateHandler(options.rater));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 4187, "127.0.0.1", () => resolve());
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}${ESTIMATE_PATH}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
