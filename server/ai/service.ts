// The model routes the hosted site uses: estimates, quizzes and test dates, behind one key.
// The site reaches them through its own address, so a browser never talks to this server directly.
import { randomUUID } from "node:crypto";
import { createHandler, limiter, type GatewayHandler, type Route } from "@hawk/gateway-kit";
import type { GenerateQuestions } from "../../web/src/core/learning/index.ts";
import type { Proposer } from "../../web/src/core/test-dates/index.ts";
import { estimateRoute } from "../estimates/server.ts";
import type { Rater } from "../estimates/rating.ts";
import { quizRoute } from "../quiz/server.ts";
import { testDatesRoute } from "../test-dates/server.ts";

export interface AiServices {
  rater: Rater;
  generate: GenerateQuestions;
  propose: Proposer;
}

/** Every route is open to anyone who can reach it, so all of them share one daily budget. */
export function aiRoutes(ai: AiServices, perDay = 1500, now = Date.now): Route[] {
  const today = limiter({ max: perDay, windowMs: 86_400_000, now });
  return [estimateRoute(ai.rater), quizRoute(ai.generate), testDatesRoute(ai.propose)].map(
    (route) => ({
      ...route,
      public: true,
      limiter: (context) => (route.limiter ? route.limiter(context) : true) && today(),
    }),
  );
}

export function aiHandler(ai: AiServices, webOrigins: readonly string[]): GatewayHandler {
  // Hosted mode skips the localhost-only checks. The routes are public, so this token is never asked for.
  return createHandler({
    teamToken: randomUUID(),
    webOrigins,
    routes: aiRoutes(ai),
    healthCheck: true,
  });
}
