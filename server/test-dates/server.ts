import {
  createGatewayServer,
  createHandler,
  limiter,
  type GatewayHandler,
  type Route,
} from "@hawk/gateway-kit";
import type { AddressInfo } from "node:net";
import {
  calendarDay,
  type DateSource,
  type Proposer,
} from "../../web/src/core/test-dates/index.ts";

export const TEST_DATES_PATH = "/test-dates";
export function readRequest(body: string | undefined): (DateSource & { timeZone: string }) | null {
  try {
    const v: unknown = JSON.parse(body ?? "");
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const source = v as Record<string, unknown>;
    for (const [key, max] of [
      ["id", 200],
      ["course", 100],
      ["text", 20000],
      ["postedAt", 50],
      ["where", 500],
      ["timeZone", 100],
    ] as const) {
      if (
        typeof source[key] !== "string" ||
        !(source[key] as string).trim() ||
        (source[key] as string).length > max
      )
        return null;
    }
    if (
      !/(?:Z|[+-]\d{2}:\d{2})$/i.test(source.postedAt as string) ||
      !Number.isFinite(Date.parse(source.postedAt as string))
    )
      return null;
    calendarDay(new Date(source.postedAt as string), source.timeZone as string);
    return {
      id: source.id as string,
      course: source.course as string,
      text: source.text as string,
      postedAt: source.postedAt as string,
      where: source.where as string,
      timeZone: source.timeZone as string,
    };
  } catch {
    return null;
  }
}
export function testDatesRoute(propose: Proposer, perMinute = 60): Route {
  const allow = limiter({ max: perMinute, windowMs: 60_000 });
  return {
    method: "POST",
    path: TEST_DATES_PATH,
    bodyLimit: 32_000,
    limiter: () => allow(),
    handler: async ({ body }) => {
      const source = readRequest(body);
      if (!source) return { status: 400, body: { ok: false } };
      try {
        const candidates = await propose(source, source.timeZone);
        return {
          status: 200,
          body: candidates === null ? { ok: false } : { ok: true, candidates },
        };
      } catch {
        return { status: 200, body: { ok: false } };
      }
    },
  };
}
export function testDatesHandler(propose: Proposer): GatewayHandler {
  return createHandler({ webOrigins: [], routes: [testDatesRoute(propose)], healthCheck: true });
}
export async function startTestDatesServer(options: { propose: Proposer; port?: number }) {
  const server = createGatewayServer(testDatesHandler(options.propose));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 4188, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}${TEST_DATES_PATH}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
