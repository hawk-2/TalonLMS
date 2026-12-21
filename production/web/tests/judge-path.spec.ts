import { expect, test, type Page } from "@playwright/test";

async function openSampleControls(page: Page) {
  const panel = page.locator('aside[aria-label="Sample controls"] details');
  if (!(await panel.evaluate((el: HTMLDetailsElement) => el.open)))
    await panel.locator("summary").click();
}

async function setClock(page: Page, value: string) {
  await openSampleControls(page);
  await page.getByLabel("Set sample clock").fill(value);
  await page.getByLabel("Set sample clock").dispatchEvent("change");
}

/** "Hold to finish" only counts after a hold: keep Enter down for longer than the 1.2 second fill. */
async function holdToFinish(page: Page) {
  await page.getByRole("button", { name: "Hold to finish" }).focus();
  await page.keyboard.down("Enter");
  await page.waitForTimeout(1500);
  await page.keyboard.up("Enter");
}

/** Opens one assignment's slider and sets its minutes. */
async function setMinutes(page: Page, title: string, minutes: number) {
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await page.getByRole("slider", { name: `Minutes for ${title}` }).fill(String(minutes));
  await page.getByRole("button", { name: new RegExp(title) }).click();
}
const work = [
  "Titration reading",
  "The Marrowick river fees",
  "Quadratic methods",
  "Character and setting",
  "A weekend account",
];

for (const width of [390, 1280]) {
  test.describe(`judge path at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 }, timezoneId: "America/New_York" });
    test("plans, returns to work, answers a quiz, and reviews a topic", async ({ page }) => {
      await page.goto("/");
      await page.getByRole("button", { name: "Turn on mock data" }).click();
      await expect(page.getByText("Sample student · America/New_York")).toBeVisible();
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      // Every estimate is there at once, and Talon's number stands unless it's changed.
      await expect(page.getByText("rough estimate")).toHaveCount(5);
      for (const [i, title] of work.entries()) await setMinutes(page, title, i < 2 ? 15 : 20);
      await expect(page.getByText(/^Talon said \d+$/)).toHaveCount(5);
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Plan your Flight" })).toBeVisible();
      // Going back keeps the times.
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await expect(page.getByRole("button", { name: /Titration reading/ })).toContainText("15 min");
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      const offsets = [12, 15, 18, 22, 26];
      for (let i = 0; i < work.length; i++) {
        await page.getByRole("button", { name: new RegExp(`${work[i]}.*unplaced`) }).focus();
        await page.keyboard.press("Enter");
        for (let j = 0; j <= offsets[i]!; j++) await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Enter");
      }
      await page.getByRole("button", { name: "Confirm Flight" }).click();
      await expect(page.getByRole("heading", { name: "Flight in progress" })).toBeVisible();
      await setClock(page, "2026-12-20T15:15");
      await page.getByRole("button", { name: "Go back to Chemistry, I need more time" }).click();
      await page.getByLabel("How many more minutes?").fill("10");
      await page.getByRole("button", { name: "Update plan" }).click();
      await expect(page.getByRole("heading", { name: "Titration reading" })).toBeVisible();
      await holdToFinish(page);
      await page.getByRole("button", { name: "End Flight" }).click();
      await page.getByRole("button", { name: "Take quiz" }).click();
      await expect(page.getByText("What defines the equivalence point?")).toBeVisible();
      await page.getByRole("button", { name: "The flask becomes empty" }).click();
      await page
        .getByRole("button", { name: "Subtract the initial reading from the final reading" })
        .click();
      await page.getByRole("button", { name: "An extra drop can change the result" }).click();
      await expect(page.getByRole("heading", { name: "Quiz review" })).toBeVisible();
      await expect(
        page.getByText("The equivalence point occurs when the reacting amounts match that ratio."),
      ).toBeVisible();
      await page.getByRole("button", { name: "Next day", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Next-day report" })).toBeVisible();
      await expect(page.getByText("Chemistry: titration").first()).toBeVisible();
      await expect(page.getByText("Avery: 1375")).toBeVisible();
      await page.getByRole("button", { name: "Open titration review · 10 minutes" }).click();
      await page.getByRole("button", { name: "Reacting amounts match the required ratio" }).click();
      await expect(page.getByText("Correct.", { exact: true })).toBeVisible();
    });
    for (const [scene, heading] of [
      ["planning", "Hard classes"],
      ["block-ending", "Flight in progress"],
      ["quiz", "End of Flight"],
      ["next-day", "Next-day report"],
    ]) {
      test(`opens the ${scene} scene`, async ({ page }) => {
        await page.goto(`/?scene=${scene}`);
        await expect(page.getByRole("heading", { name: heading })).toBeVisible();
        if (scene === "block-ending") {
          await expect(page.getByRole("heading", { name: "Titration reading" })).toBeVisible();
          await setClock(page, "2026-12-20T16:45");
          await page.getByRole("button", { name: "Move it" }).click();
          await page.getByLabel("Move no earlier than").fill("2026-12-20T16:45");
          await page.getByRole("button", { name: "Update plan" }).click();
          await expect(page.getByText(/Titration reading:.*6:30 PM.*planned/)).toBeVisible();
        }
        if (scene === "quiz") {
          await page.getByRole("button", { name: "Take quiz" }).click();
          await expect(page.getByText("What defines the equivalence point?")).toBeVisible();
        }
        if (scene === "next-day") {
          await expect(
            page.getByRole("button", { name: "Open titration review · 10 minutes" }),
          ).toBeVisible();
          await expect(page.getByText(/^\s*Combined rating:\s*\d+\s*$/)).toBeVisible();
          for (const assignment of [
            "Titration reading",
            "The Marrowick river fees",
            "Quadratic methods",
            "Character and setting",
            "A weekend account",
          ]) {
            await expect(
              page.getByText(
                new RegExp(`${assignment}: planned \\d+ minutes; actual \\d+ minutes`),
              ),
            ).toBeVisible();
          }
          await expect(page.getByText(/^Sample student \(You\): \d+$/)).toBeVisible();
        }
      });
    }
  });
}
