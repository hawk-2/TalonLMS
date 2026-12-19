import { test, expect, type Page } from "@playwright/test";
import type { SessionSummary } from "../../mobile/src/data/focus-types";

// Friday 5 pm in New York: the round that opened at 3 pm is running.
test.use({ timezoneId: "America/New_York" });
const FRIDAY_5PM = new Date("2026-12-18T22:00:00Z");
const FRIDAY_NOON = new Date("2026-12-18T17:00:00Z");
const MINUTE = 60_000;

const history = {
  id: "corvus:1",
  title: "Causes of the war essay",
  course: "History",
  status: "open",
  source: "Blackbaud",
  due: { date: "2026-12-19" },
};
const algebra = {
  id: "corvus:2",
  title: "Chapter 6 problem set",
  course: "Algebra II",
  status: "open",
  source: "Blackbaud",
  due: { date: "2026-12-21" },
};
const row = (rank: number, name: string, rating: number | null, rest: object = {}) => ({
  rank,
  name,
  rating,
  focusPercent: 90,
  minutesWorked: 60,
  streak: 1,
  qualifies: rating !== null,
  ...rest,
});

type Gateway = {
  summaries: { summary: SessionSummary; displayName: string; group: string }[];
  failPosts: boolean;
  assignments: object[];
  failBoard: boolean;
  students: Set<string>;
};

/** A signed-in student and a gateway that answers from memory. */
async function open(page: Page, at: Date, saved?: object) {
  const gateway: Gateway = {
    summaries: [],
    failPosts: false,
    failBoard: false,
    assignments: [history, algebra],
    students: new Set(),
  };
  await page.clock.install({ time: at });
  await page.addInitScript((saved) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const origin = "https://talon-hawk2.fly.dev";
    const account = {
      teamCode: "test-team",
      historyOwner: "user:student",
      blackbaud: { session: "s", renewal: "r", instance: "school" },
    };
    localStorage.setItem(`talon.blackbaud.v1:${origin}`, JSON.stringify(account));
    if (saved)
      localStorage.setItem(
        `talon.focus.v1:${JSON.stringify([`talon.blackbaud.v1:${origin}`, "school", "user:student"])}`,
        JSON.stringify(saved),
      );
  }, saved);
  await page.route("**/api/snapshot", (route) =>
    route.fulfill({
      json: {
        sources: [{ id: "corvus", ok: true, capabilities: {} }],
        assignments: gateway.assignments,
        announcements: [],
        materials: [],
      },
    }),
  );
  await page.route("**/v1/**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    expect(request.headers().authorization).toBe("Bearer test-team");
    gateway.students.add(request.headers()["x-talon-student"]);
    if (pathname === "/v1/difficulty") {
      const { id } = request.postDataJSON().assignment ?? request.postDataJSON();
      return route.fulfill({
        json: {
          version: 2,
          assignmentId: id,
          difficulty: 5,
          minutes: 27,
          complexity: 5,
          volume: 5,
          reason: "A short essay with sources.",
          fallback: false,
        },
      });
    }
    if (pathname === "/v1/focus/sessions") {
      if (gateway.failPosts) return route.fulfill({ status: 503, json: { error: "Down for a moment." } });
      gateway.summaries.push(request.postDataJSON());
      return route.fulfill({ status: 204 });
    }
    if (pathname === "/v1/focus/current")
      return route.fulfill(request.method() === "PUT" ? { status: 204 } : { json: { session: null } });
    if (pathname === "/v1/leaderboard") {
      if (gateway.failBoard) return route.fulfill({ status: 500, json: { error: "Broken." } });
      const round = new URL(request.url()).searchParams.get("round");
      return route.fulfill({
        json: {
          group: "mock",
          date: round,
          round,
          final: false,
          formulasPending: false,
          rows: [
            row(1, "Maya", 912),
            row(2, "Student 1a2b", 865, { isMe: true, bonus: true }),
            row(3, "Leo", null, { minutesWorked: 12 }),
          ],
        },
      });
    }
    if (pathname === "/v1/report")
      return route.fulfill({
        json: { win: "{A} went well.", experiment: null, tonight: null, source: "model" },
      });
    return route.fulfill({ status: 204 });
  });
  await page.goto("/");
  return gateway;
}

const nav = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name, exact: true });

test("runs a focus session from tonight's plan and posts it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const gateway = await open(page, FRIDAY_5PM);
  await expect(nav(page, "Tonight")).toBeVisible();
  await expect(nav(page, "Chat")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: history.title })).toBeVisible();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByText(/without an unlock|Just took off|Just started/)).toBeVisible();
  await page.clock.runFor(12 * MINUTE);
  await expect(page.getByText(/^12:0\d$/).first()).toBeVisible();

  await page.getByRole("button", { name: /^Unlock/ }).click();
  await page.locator("al-dialog").getByRole("button", { name: /5/ }).first().click();
  await expect(page.getByText(/Unlocked, /)).toBeVisible();
  await page.clock.runFor(6 * MINUTE);
  await page.getByRole("button", { name: /^Pause/ }).click();
  await expect(page.getByText(/Paused, resumes in/)).toBeVisible();
  await page.clock.runFor(4 * MINUTE);
  await page.getByRole("button", { name: /^Resume/ }).click();
  await page.clock.runFor(10 * MINUTE);

  // The clock keeps running on other pages and survives a reload.
  await nav(page, "Classes").click();
  await expect(page.getByRole("button", { name: /Back to timer/ })).toBeVisible();
  await expect(page).toHaveTitle(/23:\d\d.*History.*Talon/);
  await page.reload();
  await expect(page.getByRole("button", { name: "Finish", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page.locator("al-dialog").getByRole("button", { name: "Finish", exact: true }).click();
  await expect.poll(() => gateway.summaries.length).toBe(1);
  const { summary, group } = gateway.summaries[0];
  expect(group).toBe("mock");
  expect(summary).toMatchObject({
    assignmentId: history.id,
    unlockCount: 1,
    unlockMinutes: 5,
    endReason: "done",
    round: "2026-12-18",
  });
  expect(summary.focusedMinutes).toBe(23);
  await expect(page.getByText(/1 unlock/).first()).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page).toHaveTitle("Talon");
  expect(gateway.students.size).toBe(1);
  expect(errors).toEqual([]);
});

test("keeps a finished session when the service is down and sends it later", async ({ page }) => {
  const gateway = await open(page, FRIDAY_5PM);
  gateway.failPosts = true;
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.clock.runFor(20 * MINUTE);
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page.locator("al-dialog").getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByText(/1 session hasn.t been sent yet/)).toBeVisible();
  gateway.failPosts = false;
  await page.reload();
  await expect.poll(() => gateway.summaries.length).toBe(1);
  await expect(page.getByText(/hasn.t been sent yet/)).toHaveCount(0);
});

test("ends the session by itself once the assignment is turned in", async ({ page }) => {
  const gateway = await open(page, FRIDAY_5PM);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.clock.runFor(2 * MINUTE);
  gateway.assignments = [{ ...history, status: "submitted" }, algebra];
  await page.clock.runFor(5 * MINUTE);
  await expect(page.getByText("Blackbaud shows you turned it in.")).toBeVisible();
  await expect.poll(() => gateway.summaries[0]?.summary.endReason).toBe("submitted");
});

test("shows the leaderboard, keeps it through a failed refresh, and closes it between rounds", async ({
  page,
}) => {
  const gateway = await open(page, FRIDAY_5PM);
  await nav(page, "Flock").click();
  const table = page.getByRole("table");
  await expect(table.getByRole("row", { name: /Maya/ })).toContainText("912");
  await expect(table.getByRole("row", { name: /\(you\)/ })).toContainText("865");
  await expect(page.getByText(/47 to catch Maya/)).toBeVisible();
  gateway.failBoard = true;
  await page.clock.runFor(61_000);
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(table.getByRole("row", { name: /Maya/ })).toBeVisible();
});

test("says the leaderboard is closed before the round opens", async ({ page }) => {
  await open(page, FRIDAY_NOON);
  await expect(page.getByRole("heading", { name: "Starts at 3 PM" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start", exact: true })).toHaveCount(0);
  await nav(page, "Flock").click();
  await expect(page.getByText("Leaderboard closed")).toBeVisible();
});

test("writes last night's report from the saved sessions", async ({ page }) => {
  const at = (time: string) => new Date(`2026-12-18T${time}:00Z`).getTime(); // 7 pm to 8 pm on Thursday in New York
  const session = (id: string, course: string, start: string, end: string, unlocks: object[] = []) => ({
    id,
    assignmentId: id,
    title: `${course} work`,
    course,
    difficulty: 5,
    startedAt: at(start),
    endedAt: at(end),
    endReason: "done",
    unlocks,
    pauses: [],
    plannedMinutes: 30,
  });
  await open(page, FRIDAY_NOON, {
    installId: "11111111-2222-3333-4444-555555555555",
    displayName: "Sam",
    sessions: [
      session("a", "Physics", "00:00", "00:30"),
      session("b", "English", "00:40", "01:20", [
        { id: "u", startedAt: at("00:50"), minutes: 5, source: "talon" },
      ]),
    ],
  });
  await page.getByRole("button", { name: "Last night", exact: true }).click();
  await expect(page.getByText(/went well/)).toBeVisible();
  const table = page.getByRole("table");
  await expect(table.getByRole("row", { name: /Physics work/ })).toContainText("30");
  await expect(table.getByRole("row", { name: /English work/ })).toBeVisible();
});

test("sets a name and takes the phone's ID", async ({ page }) => {
  const gateway = await open(page, FRIDAY_5PM);
  await nav(page, "Settings").click();
  await page.getByLabel("Display name").fill("Sam");
  await page.getByRole("button", { name: "Save name" }).click();
  const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  await page.getByLabel("Install ID from phone").fill("not an id");
  await page.getByRole("button", { name: "Save ID" }).click();
  await expect(page.getByText("That ID isn't valid, or a session is running.")).toBeVisible();
  await page.getByLabel("Install ID from phone").fill(id);
  await page.getByRole("button", { name: "Save ID" }).click();
  await expect(page.getByText("Install ID saved.")).toBeVisible();
  await expect.poll(() => gateway.students.has(id)).toBe(true);
  await page.reload();
  await nav(page, "Settings").click();
  await expect(page.getByLabel("Display name")).toHaveValue("Sam");
});

test("opens with no assignments and with damaged saved data", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const gateway = await open(page, FRIDAY_5PM, {
    sessions: [null, { id: 4 }],
    planner: "x",
    blocks: [{ id: "b" }],
    reports: { "2026-12-17": { win: "Kept.", tonight: null } },
    difficulty: [],
    pending: [{}],
    splits: { a: "b" },
  });
  await expect(page.getByRole("heading", { name: history.title })).toBeVisible();
  for (const name of ["Classes", "Plan", "Flock", "Settings", "Tonight"]) await nav(page, name).click();
  gateway.assignments = [];
  await page.reload();
  await expect(page.getByRole("heading", { name: "No open assignments" })).toBeVisible();
  await expect(page.getByText("Nothing is coming up.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("wraps long and right-to-left names on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const gateway = await open(page, FRIDAY_5PM);
  gateway.assignments = [
    { ...history, title: "Donaudampfschifffahrtsgesellschaftskapitän".repeat(3), course: "W".repeat(60) },
    { ...algebra, title: "واجب الرياضيات 📐 الفصل السادس" },
  ];
  await page.reload();
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByRole("button", { name: "Finish", exact: true })).toBeVisible();
  for (const name of ["Tonight", "Classes", "Plan"]) {
    await nav(page, name).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(320);
  }
});

for (const width of [320, 375, 768, 1280]) {
  test(`fits ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, FRIDAY_5PM);
    for (const name of ["Tonight", "Classes", "Plan", "Flock", "Search", "Settings"]) {
      await nav(page, name).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(
        width,
      );
    }
    await nav(page, "Tonight").click();
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page.getByRole("button", { name: "Finish", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), "timer").toBeLessThanOrEqual(
      width,
    );
  });
}

test("draws the sky down to the end of the first section, and flies the hawk with the timer", async ({
  page,
}) => {
  await open(page, FRIDAY_5PM);
  const ends = () =>
    page.evaluate(() => {
      const bottom = (selector: string) =>
        Math.ceil(document.querySelector(selector)!.getBoundingClientRect().bottom);
      return bottom(".scene-box") - bottom("main .hero");
    });
  const scene = page.locator("talon-scene .scene-root");
  for (const name of ["Plan", "Flock", "Classes", "Search", "Settings", "Tonight"]) {
    await nav(page, name).click();
    await expect.poll(ends, name).toBe(0);
  }
  await expect(scene).toHaveAttribute("data-mode", "still");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(scene).toHaveAttribute("data-mode", "focus");
  await expect.poll(ends, "timer").toBe(0);
  await page.getByRole("button", { name: /^Pause/ }).click();
  await expect(scene).toHaveAttribute("data-mode", "paused");
  await nav(page, "Flock").click();
  await expect(page.locator(".scene-bird")).toHaveCount(3);
  await expect(page.locator(".scene-hawk")).toHaveCount(0);
});

test("a failed refresh during a session moves the hawk down, clear of the error", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, FRIDAY_5PM);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.route("**/api/snapshot", (route) =>
    route.fulfill({ status: 502, json: { error: "Bad gateway" } }),
  );
  await page.clock.runFor(6 * 60_000);
  const alert = page.locator(".notice al-alert");
  await expect(alert).toContainText("Couldn't refresh your classes");
  await expect
    .poll(async () => {
      const panel = (await alert.boundingBox())!;
      const hawk = (await page.locator(".scene-hawk").boundingBox())!;
      return hawk.y - (panel.y + panel.height);
    })
    .toBeGreaterThanOrEqual(0);
});

test("the page has no style tag of its own, which would turn off the app's styles on desktop", async ({
  page,
}) => {
  const source = (await (await page.request.get("/")).text()).replace(/<!--[\s\S]*?-->/g, "");
  expect(source).toContain("<talon-app>");
  expect(source).not.toContain("<style");
});
