import { expect, test, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";

// Browsers treat any .localhost name as secure, and Talon treats this one as a website.
const HOME = "http://hosted.localhost:4173/";
const RELAY = 4194;
const CALLBACK = "https://sts.sky.blackbaud.com/azureadb2c/v2/callback/bbid?state=s&code=c";
const homework = {
  sources: [{ id: "corvus", name: "Blackbaud", ok: true }],
  assignments: [
    {
      id: "corvus:1",
      title: "Acids reading",
      course: "Chemistry",
      source: "Blackbaud",
      status: "open",
      due: { date: "2026-12-22", time: "08:00" },
    },
  ],
  announcements: [],
  materials: [],
};

/** The school service, with the address its sign-in opens and the code it accepts. */
async function gateway(page: Page, address: string, relay = `ws://127.0.0.1:${RELAY}/`) {
  const finished: unknown[] = [];
  const context = page.context();
  await context.route("**/signin/config.json", (r) => r.fulfill({ json: { relay } }));
  await context.route("**/api/**", async (route) => {
    const request = route.request();
    // Nobody types a code, so nothing should be sent as one.
    if (request.headers().authorization)
      return route.fulfill({ status: 400, json: { error: "unexpected code" } });
    const step = new URL(request.url()).pathname.split("/").at(-1);
    if (step === "start") return route.fulfill({ json: { url: address, attempt: "a1" } });
    if (step === "finish") {
      finished.push(request.postDataJSON());
      return route.fulfill({ json: { session: "s1", renewal: "r1", instance: "school" } });
    }
    if (step === "snapshot") return route.fulfill({ json: homework });
    return route.fulfill({ status: 401, json: { error: "expired" } });
  });
  return finished;
}
async function start(page: Page) {
  await page.getByLabel("School username or email").fill("student");
  await page.getByRole("button", { name: "Link Blackbaud" }).click();
}

for (const width of [390, 1280]) {
  test(`links Blackbaud from the website at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.clock.install({ time: new Date("2026-12-21T18:00:30-05:00") });
    const finished = await gateway(page, CALLBACK);
    await page.goto(HOME);
    await expect(page.getByText(/Your browser encrypts your password/)).toBeVisible();
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(wide).toBeLessThanOrEqual(width);
    await start(page);
    await page.getByRole("button", { name: "Continue to homework" }).click();
    expect(finished).toEqual([{ attempt: "a1", callback: CALLBACK }]);
    await expect(page.getByRole("checkbox", { name: "Chemistry" })).toBeVisible();

    // The sign-in lasts across visits, and only Settings ends it.
    await page.goto(`${HOME}?mode=demo`);
    await expect(page.getByText("Your homework · America/New_York")).toBeAttached();
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("button", { name: "Turn on mock data" })).toBeDisabled();
    await page.getByRole("button", { name: "Sign out of Blackbaud" }).click();
    await expect(page.getByRole("button", { name: "Turn on mock data" })).toBeEnabled();
    expect(await page.evaluate(() => localStorage.getItem("talon-blackbaud"))).toBeNull();
  });
}

test("a closed sign-in tab says so", async ({ page }) => {
  await gateway(page, "https://app.blackbaud.com/signin/");
  await page.goto(HOME);
  const opened = page.waitForEvent("popup");
  await start(page);
  await (await opened).close();
  await expect(page.getByRole("alert")).toHaveText(
    "The sign-in tab was closed before it finished.",
  );
});

test("the sign-in page only opens Blackbaud", async ({ page }) => {
  await gateway(page, CALLBACK);
  for (const url of [
    "https://example.com/",
    "https://blackbaud.com.example.com/",
    "http://a.blackbaud.com/",
  ]) {
    await page.goto(`${HOME}signin/#${new URLSearchParams({ url, attempt: "a" })}`);
    await expect(page.getByRole("status")).toHaveText(/press Link Blackbaud again/);
    await page.goto("about:blank");
  }
});

test.describe("with a hostile relay", () => {
  let relay: ChildProcess;
  test.beforeAll(async () => {
    relay = spawn("bun", ["web/tests/hosted-fixture.ts"], {
      cwd: path.resolve(import.meta.dirname, "../.."),
      env: { ...process.env, PORT: String(RELAY) },
      stdio: "ignore",
    });
    await expect
      .poll(
        () =>
          fetch(`http://127.0.0.1:${RELAY + 2}/`).then(
            (r) => r.ok,
            () => false,
          ),
        {
          timeout: 15_000,
        },
      )
      .toBe(true);
  });
  test.afterAll(() => void relay.kill());

  test("a fake certificate is refused before anything is sent", async ({ page }) => {
    await gateway(page, "https://app.blackbaud.com/signin/");
    const url = "https://app.blackbaud.com/signin/?secret=hunter2";
    await page.goto(`${HOME}signin/#${new URLSearchParams({ url, attempt: "a" })}`);
    await expect(page.frameLocator("#page").getByText(/InvalidCertificate/)).toBeVisible();
    const seen = await (await fetch(`http://127.0.0.1:${RELAY + 2}/`)).json();
    expect(seen.dialled).toBeGreaterThan(0);
    expect(seen.got).toBe("");
  });
});

test("manual linking inside a cross-origin frame without popups", async ({ page }) => {
  const url = "https://school.example/login";
  const finished = await gateway(page, url);
  await page.goto("http://127.0.0.1:4173/");
  await page.setContent(
    `<iframe sandbox="allow-scripts allow-same-origin allow-forms" src="${HOME}"></iframe>`,
  );
  const frame = page.frameLocator("iframe");
  await frame.getByLabel("School username or email").fill("student");
  await frame.getByText("Copy sign-in link instead").click();
  await expect(frame.getByLabel("Sign-in URL")).toHaveValue(url);
  const input = frame.getByLabel("Blackbaud callback URL");
  await input.fill("https://wrong.example/?code=c&state=s");
  await frame.getByText("Finish sign-in").click();
  await expect(frame.getByText(/Paste the full Blackbaud/)).toBeVisible();
  expect(finished).toEqual([]);
  await input.fill(CALLBACK);
  await frame.getByText("Finish sign-in").click();
  await frame.getByRole("button", { name: "Continue to homework" }).click();
  expect(finished).toEqual([{ attempt: "a1", callback: CALLBACK }]);
  await expect(frame.getByRole("checkbox", { name: "Chemistry" })).toBeVisible();
});
