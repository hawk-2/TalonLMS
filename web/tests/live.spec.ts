import { expect, test, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";

const PORT = 4191;
const HOME = `http://127.0.0.1:${PORT}/`;
let helper: ChildProcess;

test.beforeEach(async () => {
  helper = spawn("bun", ["web/tests/live-fixture.ts"], {
    cwd: path.resolve(import.meta.dirname, "../.."),
    env: { ...process.env, PORT: String(PORT) },
    stdio: "pipe",
  });
  let output = "";
  helper.stderr!.on("data", (chunk) => (output += chunk));
  await expect
    .poll(
      async () => {
        const ok = await fetch(`http://127.0.0.1:${PORT}/live/status`).then(
          (r) => r.ok,
          () => false,
        );
        return ok || output;
      },
      { timeout: 15_000 },
    )
    .toBe(true);
});
test.afterEach(async () => {
  const gone = new Promise((resolve) => helper.once("exit", resolve));
  helper.kill();
  await gone;
});

/** Links one account from the linking screen. */
async function link(page: Page, name: "Blackbaud" | "Google Classroom") {
  if (name === "Blackbaud") await page.getByLabel("School username or email").fill("student");
  await page.getByRole("button", { name: `Link ${name}` }).click();
  await expect(page.getByRole("button", { name: `Cancel ${name} sign-in` })).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: name }).getByText("Linked"),
  ).toBeVisible();
}
async function fits(page: Page, width: number) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(wide).toBeLessThanOrEqual(width);
}
async function setGoal(page: Page, course: string) {
  await expect(page.getByText("Tick any classes you've found difficult recently")).toBeVisible();
  await page.getByRole("checkbox", { name: course }).check();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}
/** Sets every assignment's minutes on the time screen, then goes on to the planner. */
async function setTimes(page: Page, titles: string[], minutes: number) {
  for (const title of titles) {
    await page.getByRole("button", { name: new RegExp(title) }).click();
    await page.getByRole("slider", { name: `Minutes for ${title}` }).fill(String(minutes));
  }
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}
/** Moves a waiting block onto the calendar, `steps` places below the first one. */
async function place(page: Page, title: string, steps: number) {
  await page.getByRole("button", { name: new RegExp(`${title}.*unplaced`) }).focus();
  await page.keyboard.press("Enter");
  for (let i = 0; i <= steps; i++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
}
async function holdToFinish(page: Page) {
  await page.getByRole("button", { name: "Hold to finish" }).focus();
  await page.keyboard.down("Enter");
  await page.waitForTimeout(1500);
  await page.keyboard.up("Enter");
}

for (const width of [390, 1280]) {
  test.describe(`live mode at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 }, timezoneId: "America/New_York" });

    test("runs two evenings on imported homework", async ({ page }) => {
      const problems: string[] = [];
      page.on("pageerror", (e) => problems.push(e.message));
      await page.clock.install({ time: new Date("2026-12-21T18:00:30-05:00") });
      await page.goto(HOME);
      await link(page, "Blackbaud");
      await page.getByRole("button", { name: "Continue to homework" }).click();
      // The class question waits for the homework, then lists every class, even one with no work.
      await expect(page.getByRole("checkbox")).toHaveCount(4);
      await expect(page.getByRole("checkbox", { name: "Studio Art" })).toBeVisible();
      await setGoal(page, "Chemistry");
      await expect(page.getByLabel(/Acids reading/).first()).toBeVisible();
      await expect(page.getByText("Late", { exact: true })).toBeVisible();

      // The first night: two assignments, one of them already late.
      // Work due today starts ticked, and unticking it sticks after the homework refreshes.
      const today = page.getByRole("checkbox", { name: /Goggles form/ });
      await expect(today).toBeChecked();
      await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(1);
      await page.getByRole("checkbox", { name: "Select all (4)" }).check();
      await expect(page.getByRole("button", { name: "Plan 4 assignments" })).toBeVisible();
      await page.getByRole("checkbox", { name: "Select all (4)" }).uncheck();
      await page.reload();
      await expect(today).not.toBeChecked();
      await page.getByRole("checkbox", { name: /Acids reading/ }).check();
      await page.getByRole("checkbox", { name: /Map quiz practice/ }).check();
      await page.getByRole("checkbox", { name: /Late worksheet/ }).check();
      await page.getByRole("button", { name: "Plan 3 assignments" }).click();
      // Picking the wrong assignment can be undone from the time screen and from the planner.
      await expect(page.getByRole("button", { name: /Map quiz practice/ })).toBeVisible();
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await expect(page.getByRole("button", { name: /Map quiz.*unplaced/ })).toBeVisible();
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await page.getByRole("checkbox", { name: /Map quiz practice/ }).uncheck();
      await page.getByRole("button", { name: "Plan 2 assignments" }).click();
      await setTimes(page, ["Acids reading", "Late worksheet"], 20);
      await expect(page.getByRole("button", { name: /Map quiz/ })).toHaveCount(0);
      await place(page, "Acids reading", 1);
      await place(page, "Late worksheet", 6);
      await page.getByRole("button", { name: "Confirm Flight" }).click();
      await expect(page.getByRole("heading", { name: "Flight in progress" })).toBeVisible();

      // Closing the tab loses nothing, and the real clock keeps running.
      await page.reload();
      await expect(page.getByRole("heading", { name: "Flight in progress" })).toBeVisible();
      await page.clock.fastForward("20:00");
      await expect(page.getByRole("heading", { name: "Acids reading", exact: true })).toBeVisible();
      await holdToFinish(page);
      await page.getByRole("button", { name: "End Flight" }).click();
      await page.getByRole("button", { name: "Take quiz" }).click();
      await page.getByRole("button", { name: "A neutron" }).click();
      await expect(page.getByRole("heading", { name: "Quiz review" })).toBeVisible();
      await page.getByRole("button", { name: "See report" }).click();
      await expect(page.getByRole("heading", { name: "Next-day report" })).toBeVisible();
      await expect(page.getByText("Chemistry: acids").first()).toBeVisible();
      await expect(page.getByText("Avery")).toHaveCount(0);

      // The second night: the first night's estimates must not block the plan.
      await page.clock.fastForward("24:00:00");
      await page.getByRole("button", { name: "Plan more homework" }).click();
      await expect(page.getByRole("checkbox", { name: /Acids reading/ })).toHaveCount(0);
      await page.getByRole("checkbox", { name: /Map quiz practice/ }).check();
      await page.getByRole("button", { name: "Plan 1 assignment", exact: true }).click();
      await setTimes(page, ["Map quiz practice"], 20);
      await place(page, "Map quiz practice", 3);
      const review = page.getByRole("button", { name: /acids.*unplaced/ });
      if (await review.count()) await place(page, "acids", 9);
      await page.getByRole("button", { name: "Confirm Flight" }).click();
      await expect(page.getByRole("heading", { name: "Flight in progress" })).toBeVisible();
      expect(problems).toEqual([]);
    });

    test("asks for a school first, and only Settings signs out", async ({ page }) => {
      await page.clock.install({ time: new Date("2026-12-21T18:00:30-05:00") });
      await page.goto(HOME);
      await expect(page.getByRole("heading", { name: "Link your school" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Turn on mock data" })).toBeEnabled();
      await fits(page, width);
      await link(page, "Blackbaud");
      // Once a school is linked, this screen offers neither mock data nor a way to sign out.
      await expect(page.getByRole("button", { name: "Turn on mock data" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Sign out/ })).toHaveCount(0);
      await link(page, "Google Classroom");
      await page.getByRole("button", { name: "Continue to homework" }).click();
      await setGoal(page, "Latin");
      await expect(page.getByRole("checkbox", { name: /Vocabulary list/ })).toBeVisible();
      await expect(page.getByRole("checkbox", { name: /Acids reading/ })).toBeVisible();

      // Asking for mock data by address doesn't get past a linked school.
      await page.goto(`${HOME}?mode=demo`);
      await expect(page.getByText("Your homework · America/New_York")).toBeAttached();
      await page.getByRole("button", { name: "Settings" }).click();
      await expect(page.getByRole("button", { name: "Turn on mock data" })).toBeDisabled();
      await expect(
        page.getByText("Sign out of Blackbaud and Google Classroom to use mock data."),
      ).toBeVisible();
      await fits(page, width);
      await page.getByRole("button", { name: "Sign out of Blackbaud" }).click();
      await expect(page.getByText("Sign out of Google Classroom to use mock data.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Turn on mock data" })).toBeDisabled();
      await page.getByRole("button", { name: "Sign out of Google Classroom" }).click();
      await page.getByRole("button", { name: "Turn on mock data" }).click();
      await expect(page.getByText("Sample student · America/New_York")).toBeAttached();
      await page.reload();
      await expect(page.getByText("Sample student · America/New_York")).toBeAttached();

      // Turning mock data off goes back to linking.
      await page.getByRole("button", { name: "Settings" }).click();
      await page.getByRole("button", { name: "Turn off mock data" }).click();
      await expect(page.getByRole("heading", { name: "Link your school" })).toBeVisible();
    });

    test("a school linked elsewhere takes over from mock data", async ({ page }) => {
      await page.goto(`${HOME}?mode=demo`);
      await expect(page.getByText("Sample student · America/New_York")).toBeAttached();
      await page.request.post(`${HOME}live/sign-in`, { data: { account: "google" } });
      await expect(async () => {
        await page.reload();
        await expect(page.getByText("Your homework · America/New_York")).toBeAttached({
          timeout: 1000,
        });
      }).toPass();
    });

    test("a helper that stops says so and keeps mock data locked", async ({ page }) => {
      await page.goto(HOME);
      await link(page, "Google Classroom");
      await page.getByRole("button", { name: "Continue to homework" }).click();
      await expect(page.getByRole("checkbox", { name: "Latin" })).toBeVisible();
      await page.route("**/live/**", (route) => route.abort());
      await page.getByRole("button", { name: "Settings" }).click();
      await expect(page.getByRole("alert")).toHaveText(/Talon's helper stopped/);
      await expect(page.getByRole("button", { name: "Turn on mock data" })).toBeDisabled();
      await page.getByRole("button", { name: "Sign out of Google Classroom" }).click();
      await expect(page.getByRole("button", { name: "Turn on mock data" })).toBeDisabled();
    });

    test("works by hand without a helper, and the demo stays separate", async ({ page }) => {
      await page.route("**/live/**", (route) => route.fulfill({ status: 404, body: "no" }));
      await page.clock.install({ time: new Date("2026-12-21T18:00:30-05:00") });
      await page.goto(HOME);
      await expect(page.getByText("Can't be linked on this site yet.")).toHaveCount(2);
      await fits(page, width);
      await page.getByRole("button", { name: "Add my homework by hand" }).click();
      await page.getByLabel("Title").fill("Essay draft");
      const course = page.getByLabel("Class", { exact: true });
      await expect(course.locator("option:not([disabled])").first()).toHaveText(/^External/);
      await course.selectOption("Another class…");
      await page.getByLabel("Class name").fill("English");
      await page.getByRole("button", { name: "Add work" }).click();
      await expect(page.getByRole("checkbox", { name: /Essay draft/ })).toBeChecked();
      await page.getByText("Add other work").click();
      await page.getByLabel("Title").fill("Club poster");
      await course.selectOption("External (not for a class)");
      await page.getByRole("button", { name: "Add work" }).click();
      await expect(page.getByRole("checkbox", { name: /Club poster/ })).toBeChecked();
      await page.getByRole("checkbox", { name: /Club poster/ }).uncheck();
      await page.getByText("Busy times").click();
      await page.getByLabel("What", { exact: true }).fill("Dinner");
      await page.getByLabel("Minutes", { exact: true }).fill("45");
      await page.getByRole("button", { name: "Add busy time" }).click();
      await expect(page.getByText(/Dinner:/)).toBeVisible();
      await fits(page, width);
      // By hand, the class question comes when planning starts, and planning then carries on.
      await page.getByRole("button", { name: "Plan 1 assignment", exact: true }).click();
      // External work isn't a class.
      await expect(page.getByRole("checkbox")).toHaveCount(1);
      await setGoal(page, "English");
      await expect(page.getByRole("button", { name: /Essay draft/ })).toBeVisible();
      await page.reload();
      await expect(page.getByRole("button", { name: /Essay draft/ })).toBeVisible();
      await page.getByRole("button", { name: "Settings" }).click();
      await page.getByRole("button", { name: "Turn on mock data" }).click();
      await expect(page.getByText("Sample student · America/New_York")).toBeVisible();
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await expect(page.getByText("Titration reading").first()).toBeVisible();
      // It lasts through a reload, but the next visit opens the student's own homework.
      await page.reload();
      await expect(page.getByText("Sample student · America/New_York")).toBeAttached();
      const later = await page.context().newPage();
      await later.goto(HOME);
      await expect(later.getByRole("button", { name: /Essay draft/ })).toBeVisible();
      await later.close();
      await page.getByRole("button", { name: "Settings" }).click();
      await page.getByRole("button", { name: "Turn off mock data" }).click();
      await page.getByRole("button", { name: "Add my homework by hand" }).click();
      await expect(page.getByRole("button", { name: /Essay draft/ })).toBeVisible();
    });
  });
}
