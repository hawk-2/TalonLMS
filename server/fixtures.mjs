// Manual integration check with both Rust adapters running in fixture mode.
import strict from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createTalon } from "./service.mjs";
import { readWork } from "./adapters.mjs";
import { authorization } from "../mobile/lmspec/direct.mjs";
const tokens = Array.from({ length: 4 }, () => randomBytes(32).toString("hex"));
const accounts = tokens.map((t) => ({
  tokenHash: createHash("sha256").update(t).digest("hex"),
  expiresAt: new Date(Date.now() + 60000).toISOString(),
}));
const service = createTalon({
  accounts,
  read: readWork,
  provider: {
    name: "fixture",
    answer: ({ work }) => work.map((w) => w.course).join(","),
  },
});
service.listen(0, "127.0.0.1");
await once(service, "listening");
try {
  await Promise.all(
    tokens.map(async (token, i) => {
      const id = i < 2 ? "corvus" : "merlin";
      const subject = i % 2 ? "Bob" : "Alice";
      const response = await fetch(
        "http://127.0.0.1:" + service.address().port + "/v1/assist",
        {
          method: "POST",
          headers: {
            authorization: "Bearer " + token,
            "x-lmspec-authorization": authorization(
              id,
              subject,
              undefined,
              true,
            ),
            "x-talon-adapter": id,
          },
          body: JSON.stringify({ question: "Workload", includeWork: true }),
        },
      );
      const result = await response.json();
      console.log(id, subject, response.status, result.count, result.answer);
      strict.equal(response.status, 200);
      strict.ok(result.answer.includes(subject));
      strict.ok(!result.answer.includes(i % 2 ? "Alice" : "Bob"));
    }),
  );
} finally {
  service.close();
}
