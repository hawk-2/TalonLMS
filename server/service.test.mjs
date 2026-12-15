import { createServer } from "node:http";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createTalon } from "./service.mjs";
import { authorization } from "../mobile/lmspec/direct.mjs";
import { providerFromEnv } from "./ai.mjs";

const names = ["Alice", "Bob"];
const creds = names.map((n) => authorization("corvus", n, undefined, true));
const tokens = names.map((n) => n.repeat(15));
const accounts = tokens.map((t) => ({
  tokenHash: createHash("sha256").update(t).digest("hex"),
  expiresAt: "2099-01-01",
}));
async function start(t, read, provider) {
  const service = createTalon({ accounts, read, provider });
  service.listen(0, "127.0.0.1");
  await once(service, "listening");
  t.after(() => service.close());
  return (i, work = true, extra = {}) =>
    fetch("http://127.0.0.1:" + service.address().port + "/v1/assist", {
      method: "POST",
      headers: {
        authorization: "Bearer " + tokens[i],
        ...(work
          ? { "x-talon-adapter": "corvus", "x-lmspec-authorization": creds[i] }
          : {}),
      },
      body: JSON.stringify({
        question: "Help me plan",
        includeWork: work,
        ...extra,
      }),
    });
}
test("concurrent credentials stay request scoped and never reach the provider", async (t) => {
  const call = await start(
    t,
    async (id, header) => {
      assert.equal(id, "corvus");
      const title = names[creds.indexOf(header)];
      await new Promise((resolve) =>
        setTimeout(resolve, title === "Alice" ? 20 : 1),
      );
      return [
        {
          title,
          course: "Physics",
          instructions: "private",
          id: "private",
          status: "open",
        },
      ];
    },
    {
      name: "test",
      async answer(input) {
        assert.deepEqual(Object.keys(input).sort(), ["question", "work"]);
        assert.deepEqual(Object.keys(input.work[0]).sort(), [
          "course",
          "date",
          "status",
          "time",
          "title",
        ]);
        return input.work[0].title;
      },
    },
  );
  const replies = await Promise.all(
    [0, 1].map(async (i) => (await (await call(i)).json()).answer),
  );
  assert.deepEqual(replies, names);
  assert.equal((await call(0)).status, 429);
});
test("unauthorized and unexpected fields are rejected, work requires opt-in", async (t) => {
  const call = await start(t, () => assert.fail(), {
    name: "test",
    answer: ({ work }) => String(work.length),
  });
  assert.equal((await call(2, false)).status, 401);
  assert.equal((await call(0, false, { user: "Bob" })).status, 400);
  assert.equal((await (await call(0, false)).json()).answer, "0");
});
test("provider failures do not expose secrets", async (t) => {
  const call = await start(t, () => [], {
    name: "test",
    answer() {
      throw Error("private");
    },
  });
  const r = await call(0);
  assert.equal(r.status, 502);
  assert.equal(await r.text(), "{}");
  assert.throws(() =>
    providerFromEnv({
      TALON_AI_URL: "http://example.org",
      TALON_AI_MODEL: "m",
    }),
  );
});

test("HTTP provider receives only its own key and opted-in academic context", async (t) => {
  let observed;
  const model = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    observed = { headers: req.headers, body: JSON.parse(body) };
    res.end(
      JSON.stringify({
        choices: [{ message: { content: "Start with the graph." } }],
      }),
    );
  });
  model.listen(0, "127.0.0.1");
  await once(model, "listening");
  t.after(() => model.close());
  const call = await start(
    t,
    async () => [
      {
        course: "Physics",
        title: "Graph",
        status: "open",
        instructions: "private notes",
      },
    ],
    providerFromEnv({
      TALON_AI_URL: "http://127.0.0.1:" + model.address().port,
      TALON_AI_KEY: "provider-only",
      TALON_AI_MODEL: "demo",
    }),
  );
  const reply = await (await call(0)).json();
  assert.equal(reply.answer, "Start with the graph.");
  assert.equal(observed.headers.authorization, "Bearer provider-only");
  for (const secret of [tokens[0], creds[0], "private notes"])
    assert.ok(!JSON.stringify(observed).includes(secret));
  assert.deepEqual(JSON.parse(observed.body.messages[1].content), {
    question: "Help me plan",
    work: [{ title: "Graph", course: "Physics", status: "open" }],
  });
});
