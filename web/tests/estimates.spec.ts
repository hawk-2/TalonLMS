import { expect, test } from "@playwright/test";
import { spawn } from "node:child_process";
import path from "node:path";

const PORT = 4187;
const URL = `http://127.0.0.1:${PORT}/estimate`;
const assignment = {
  title: "Titration reading",
  course: "Chemistry",
  type: "reading",
  instructions:
    "Read the chapter on titration and answer the six questions at the end. Show the calculation for each one.",
};

// The estimate server, started without a key so every answer is the fallback.
async function startServer() {
  const root = path.resolve(import.meta.dirname, "../..");
  const child = spawn("bun", ["run", "server/estimates/main.ts"], {
    cwd: root,
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", PORT: String(PORT) },
    stdio: "pipe",
  });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const deadline = performance.now() + 15_000;
  while (performance.now() < deadline) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORT}/healthz`)).ok) return child;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  child.kill();
  throw new Error(`Estimate server did not start:\n${output}`);
}

test("a browser page reaches the estimate server and gets the fallback with no key", async ({
  page,
}) => {
  const child = await startServer();
  try {
    await page.goto("/");
    const ask = (body: unknown) =>
      page.evaluate(
        async ({ url, body }) => {
          const response = await fetch(url, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          });
          return { status: response.status, body: await response.json() };
        },
        { url: URL, body },
      );
    // With no key the model is never asked, so the answer says so and the browser uses the fixed estimate.
    expect(await ask(assignment)).toEqual({ status: 200, body: { ok: false } });
    expect(await ask({ title: "Only a title" })).toEqual({
      status: 400,
      body: { ok: false, error: "Send an assignment with a title and instructions." },
    });
  } finally {
    child.kill();
  }
});
