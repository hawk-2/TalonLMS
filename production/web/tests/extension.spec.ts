import { expect, test, type Page } from "@playwright/test";
import { openScene } from "../src/sample/index.ts";

const now = openScene("block-ending").clock.now().getTime();
const visit = { id: "visit-1", blockId: "block-chem", ago: 12 * 60_000, minutes: 12 };
const scene = "/?mode=demo&scene=block-ending";
const offer = "You were on a break for 12 minutes.";

async function sendVisit(page: Page, override: Record<string, unknown> = {}) {
  await page.evaluate(
    ({ ago, ...rest }) =>
      new Promise<void>((resolve) => {
        // The extension sends real time, and Talon moves it onto the mock clock.
        const visit = { ...rest, start: Date.now() - ago };
        const receive = (event: MessageEvent) => {
          if (event.data?.source !== "talon-extension" || event.data.visit?.id !== visit.id) return;
          window.removeEventListener("message", receive);
          resolve();
        };
        window.addEventListener("message", receive);
        window.postMessage({ source: "talon-extension", type: "visit", visit }, location.origin);
      }),
    { ...visit, ...override },
  );
}

async function savedPlan(page: Page) {
  return page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("talon-sample-ui") ?? "{}");
    return { runner: saved.runner, flights: saved.state?.flights, breaks: saved.breakAssignments };
  });
}

for (const width of [390, 1280]) {
  test.describe(`extension at ${width}px`, () => {
    test.use({ viewport: { width, height: 850 } });

    test.beforeEach(async ({ page }) => {
      await page.goto(scene);
      await expect(page.getByRole("heading", { name: "Flight schedule" })).toBeVisible();
    });

    test("readjusts, acknowledges repeats, and undoes the calendar change", async ({ page }) => {
      const schedule = page.locator(".schedule").first();
      const original = await schedule.innerText();
      await sendVisit(page);
      await expect(page.getByText(offer)).toBeVisible();
      await sendVisit(page);
      await expect(page.getByText(offer)).toHaveCount(1);
      await page.getByRole("button", { name: "Readjust my calendar" }).click();
      await expect(page.getByText("Calendar readjusted.")).toBeVisible();
      await expect(schedule).not.toHaveText(original);
      const adjusted = await savedPlan(page);
      const [pause] = adjusted.runner.breaks;
      expect(pause).toMatchObject({ id: "extension-visit-1", kind: "unplanned" });
      expect(Math.abs(Date.parse(pause.start) - (now - 12 * 60_000))).toBeLessThan(5000);
      expect(Math.abs(Date.parse(pause.end) - now)).toBeLessThan(5000);
      expect(adjusted.breaks["extension-visit-1"]).toBe("chem-reading");
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      await expect.poll(() => schedule.innerText()).toEqual(original);
      const restored = await savedPlan(page);
      expect(restored.runner.breaks).toEqual([]);
      expect(restored.flights[0].blocks).toEqual(restored.runner.flight.blocks);
      expect(restored.breaks).toEqual({});
      await sendVisit(page);
      await expect(page.getByText(offer)).toHaveCount(0);
    });

    test("dismisses and remembers the visit across a reload", async ({ page }) => {
      await sendVisit(page);
      await page.getByRole("button", { name: "Dismiss", exact: true }).click();
      await expect(page.getByText(offer)).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole("heading", { name: "Flight schedule" })).toBeVisible();
      const seen = page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            window.addEventListener("message", (event) => {
              if (
                event.data?.source === "talon-page" &&
                event.data.type === "visit-seen" &&
                event.data.id === "visit-1"
              )
                resolve();
            });
            window.postMessage(
              {
                source: "talon-extension",
                type: "visit",
                visit: {
                  id: "visit-1",
                  blockId: "block-chem",
                  start: 0,
                  minutes: 12,
                },
              },
              location.origin,
            );
          }),
      );
      await seen;
      await expect(page.getByText(offer)).toHaveCount(0);
    });

    test("ignores a bad message and a visit that is ahead of the sample clock", async ({
      page,
    }) => {
      await sendVisit(page, { minutes: "12" });
      await sendVisit(page, { ago: -60_000 });
      await sendVisit(page, { id: "valid-visit", minutes: 11 });
      await expect(page.getByText("You were on a break for 11 minutes.")).toBeVisible();
      await expect(page.getByText(offer)).toHaveCount(0);
    });
  });
}
