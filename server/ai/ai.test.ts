import { describe, expect, test } from "bun:test";
import { createGatewayServer } from "@hawk/gateway-kit";
import type { AddressInfo } from "node:net";
import { remoteAi } from "../live/remote.ts";
import { aiHandler, type AiServices } from "./service.ts";

const rating = { complexity: 5, volume: 4, reason: "Six questions at the end of the chapter." };
const assignment = {
  title: "Titration reading",
  course: "Chemistry",
  type: "reading",
  instructions: "Read the chapter on titration and answer the six questions at the end.",
};

const fake = (calls: string[]): AiServices => ({
  rater: async () => (calls.push("rate"), rating),
  generate: async () => (calls.push("quiz"), []),
  propose: async () => (calls.push("dates"), []),
});

async function serve(ai: AiServices, origins: string[] = []) {
  const server = createGatewayServer(aiHandler(ai, origins));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

describe("model service", () => {
  test("answers estimates with no token, from any host name", async () => {
    const calls: string[] = [];
    const s = await serve(fake(calls));
    try {
      const reply = await fetch(`${s.url}/estimate`, {
        method: "POST",
        headers: { "content-type": "application/json", host: "talon-ai.fly.dev" },
        body: JSON.stringify(assignment),
      });
      expect(reply.status).toBe(200);
      expect(await reply.json()).toMatchObject({ ok: true, rating });
      expect((await fetch(`${s.url}/healthz`)).status).toBe(200);
    } finally {
      await s.close();
    }
  });

  test("a local copy with no key reaches it through remoteAi", async () => {
    const calls: string[] = [];
    const s = await serve(fake(calls));
    try {
      const remote = remoteAi(`${s.url}/`);
      expect(await remote.rater(assignment)).toMatchObject(rating);
      expect(
        await remote.propose(
          {
            id: "a",
            course: "Chemistry",
            text: "Test on Friday",
            postedAt: "2026-12-21T15:00:00Z",
            where: "Announcements",
          },
          "America/New_York",
        ),
      ).toEqual([]);
      expect(calls).toEqual(["rate", "dates"]);
    } finally {
      await s.close();
    }
  });

  test("remoteAi answers like a missing model when the service is down", async () => {
    const remote = remoteAi("http://127.0.0.1:1");
    expect(await remote.rater(assignment)).toBeNull();
    expect(await remote.propose({} as never, "UTC")).toBeNull();
    expect(await remote.generate({} as never)).toEqual([]);
  });
});
