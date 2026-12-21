import { createGatewayServer, createHandler, limiter, type Route } from "@hawk/gateway-kit";
import type { AddressInfo } from "node:net";
import type { GenerateQuestions } from "../../web/src/core/learning/index.ts";
import { wikipediaSource } from "./wikipedia.ts";

export function quizRoute(generate: GenerateQuestions): Route {
  const allow = limiter({ max: 60, windowMs: 60_000 });
  return {
    method: "POST",
    path: "/quiz",
    bodyLimit: 64000,
    limiter: () => allow(),
    handler: async ({ body }) => {
      try {
        const value: unknown = JSON.parse(body ?? "");
        if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
        const v = value as Record<string, unknown>;
        const a = v.assignment as Record<string, unknown> | undefined;
        const s = v.source as Record<string, unknown> | undefined;
        if (
          !a ||
          !s ||
          typeof a.id !== "string" ||
          typeof a.instructions !== "string" ||
          typeof a.course !== "string" ||
          typeof a.type !== "string" ||
          typeof a.title !== "string" ||
          typeof s.id !== "string" ||
          typeof s.text !== "string" ||
          s.assignmentId !== a.id ||
          !["assignment", "pasted", "wikipedia"].includes(s.kind as string) ||
          !Array.isArray(v.avoid) ||
          !v.avoid.every((x) => typeof x === "string") ||
          !Array.isArray(v.previous) ||
          !Number.isInteger(v.count) ||
          (v.count as number) < 1 ||
          (v.count as number) > 3
        )
          throw new Error();
        const questions = await generate(value as Parameters<GenerateQuestions>[0]).catch(() => []);
        return { status: 200, body: { questions } };
      } catch {
        return { status: 400, body: { error: "Invalid quiz request" } };
      }
    },
  };
}
export function wikipediaRoute(lookup = wikipediaSource): Route {
  const allow = limiter({ max: 60, windowMs: 60_000 });
  return {
    method: "POST",
    path: "/quiz/wikipedia",
    bodyLimit: 1000,
    limiter: () => allow(),
    handler: async ({ body }) => {
      try {
        const value: unknown = JSON.parse(body ?? "");
        if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
        const { assignmentId, title } = value as Record<string, unknown>;
        if (
          typeof assignmentId !== "string" ||
          !assignmentId.trim() ||
          assignmentId.length > 200 ||
          typeof title !== "string" ||
          !title.trim() ||
          title.length > 200
        )
          throw new Error();
        const source = await lookup(assignmentId, title).catch(() => undefined);
        return { status: 200, body: { source: source ?? null } };
      } catch {
        return { status: 400, body: { error: "Invalid article request" } };
      }
    },
  };
}
export function quizHandler(generate: GenerateQuestions) {
  return createHandler({
    webOrigins: [],
    routes: [quizRoute(generate), wikipediaRoute()],
    healthCheck: true,
  });
}
export async function startQuizServer(options: { generate: GenerateQuestions; port?: number }) {
  const server = createGatewayServer(quizHandler(options.generate));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 4188, "127.0.0.1", () => resolve());
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
