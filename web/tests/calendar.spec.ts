import { expect, test } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import type { TalonCalendar } from "../src/ui/calendar/index.ts";

let server: ChildProcess;
test.beforeAll(async () => {
  server = spawn(
    "bun",
    ["run", "--cwd", "web", "dev", "--host", "127.0.0.1", "--port", "4174", "--strictPort"],
    { stdio: "ignore" },
  );
  for (let tries = 0; tries < 100; tries++) {
    try {
      if ((await fetch("http://127.0.0.1:4174/tests/calendar.html")).ok) return;
    } catch {
      /* Wait for Vite. */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Calendar test server did not start");
});
test.afterAll(() => server?.kill());

for (const width of [390, 1280]) {
  test.describe(`${width}px calendar`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("http://127.0.0.1:4174/tests/calendar.html");
    });
    test("shows the evening and grows when a block moves later", async ({ page }) => {
      const calendar = page.locator("talon-calendar");
      await calendar.evaluate((el: TalonCalendar) => {
        el.now = "2026-12-20T22:00:00Z";
        el.stopTime = "2026-12-21T16:00:00Z";
      });
      const track = page.getByTestId("timeline");
      const hours = () => track.evaluate((el) => el.style.getPropertyValue("--hours"));
      await expect.poll(hours).toBe("8");
      const block = page.locator('.placed[data-block="Math"] .block-button');
      await block.focus();
      await page.keyboard.press("Enter");
      // 11:00 PM to 6:00 AM UTC: seven hours, in five-minute steps.
      for (let i = 0; i < 84; i++) await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await expect.poll(hours).toBe("10");
      // Dropping a block at the bottom edge extends the timeline by an hour.
      await track.evaluate((el) => el.scrollIntoView({ block: "end" }));
      const from = (await block.boundingBox())!;
      const bottom = await track.evaluate((el) => el.getBoundingClientRect().bottom);
      await page.mouse.move(from.x + 20, from.y + 10);
      await page.mouse.down();
      await page.mouse.move(from.x + 20, from.y + 60, { steps: 4 });
      await page.mouse.move(from.x + 20, bottom - 2, { steps: 4 });
      await expect.poll(hours).toBe("10");
      await page.mouse.up();
      await expect.poll(hours).toBe("11");
    });
    test("keyboard places, moves across midnight, warns, resizes, cancels and removes", async ({
      page,
    }) => {
      const work = page.getByRole("button", { name: /Chemistry.*unplaced/ });
      await work.focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("ArrowDown");
      for (let i = 0; i < 24; i++) await page.keyboard.press("ArrowDown");
      await expect(page.locator(".warning-text").filter({ hasText: "Overlaps" })).toBeVisible();
      await page.keyboard.press("r");
      await page.keyboard.press("ArrowDown");
      await expect(
        page.locator(".warning-text").filter({ hasText: "Past deadline" }),
      ).toBeVisible();
      await expect(page.locator('[aria-live="polite"]')).toContainText("Resized");
      await page.keyboard.press("Enter");
      const saved = await page
        .locator("talon-calendar")
        .evaluate((el: TalonCalendar) => el.blocks.find((b) => b.id === "Chemistry"));
      expect(saved?.start).toBe("2026-12-21T00:00:00.000Z");
      expect(saved?.end).toBe("2026-12-21T00:35:00.000Z");
      await page.keyboard.press("Enter");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Escape");
      expect(
        await page
          .locator("talon-calendar")
          .evaluate((el: TalonCalendar) => el.blocks.find((b) => b.id === "Chemistry")),
      ).toEqual(saved);
      await page.keyboard.press("Enter");
      await page.keyboard.press("Delete");
      await expect(page.getByRole("button", { name: /Chemistry.*unplaced/ })).toBeVisible();
      await expect(page.getByRole("button", { name: /Locked.*locked/ })).toBeDisabled();
    });
    test("pointer drag, resize, return and cancellation", async ({ page }) => {
      const track = page.getByTestId("timeline");
      await track.scrollIntoViewIfNeeded();
      const box = (await track.boundingBox())!;
      const source = page.getByRole("button", { name: /Chemistry.*unplaced/ });
      await source.scrollIntoViewIfNeeded();
      const from = (await source.boundingBox())!;

      await page.mouse.move(from.x + 20, from.y + 10);
      await page.mouse.down();
      await track.scrollIntoViewIfNeeded();
      const target = (await track.boundingBox())!;
      await page.mouse.move(target.x + 30, target.y + target.height / 2);
      await page.mouse.up();
      let data = await page
        .locator("talon-calendar")
        .evaluate((el: TalonCalendar) => el.blocks.find((b) => b.id === "Chemistry"));
      expect(data?.start).toBe("2026-12-21T00:00:00.000Z");
      const handle = page.getByRole("button", { name: "Resize Chemistry" });
      await handle.scrollIntoViewIfNeeded();
      const h = (await handle.boundingBox())!;
      await page.mouse.move(h.x + 5, h.y + 5);
      await page.mouse.down();
      await page.mouse.move(h.x + 5, h.y + 45);
      await page.mouse.up();
      data = await page
        .locator("talon-calendar")
        .evaluate((el: TalonCalendar) => el.blocks.find((b) => b.id === "Chemistry"));
      expect(data?.end).not.toBe("2026-12-21T00:30:00.000Z");
      const button = page.getByRole("button", { name: /Chemistry.*editable/ });
      await button.scrollIntoViewIfNeeded();
      const b = (await button.boundingBox())!;
      await page.mouse.move(b.x + 10, b.y + 5);
      await page.mouse.down();
      await page.mouse.move(b.x + 10, b.y + 25);
      await page.keyboard.press("Escape");
      await page.mouse.up();
      expect(
        await page
          .locator("talon-calendar")
          .evaluate((el: TalonCalendar) => el.blocks.find((v) => v.id === "Chemistry")),
      ).toEqual(data);
      await button.scrollIntoViewIfNeeded();
      const again = (await button.boundingBox())!;
      const list = page.getByRole("region", { name: "Unplaced blocks" });
      await list.scrollIntoViewIfNeeded();
      await button.scrollIntoViewIfNeeded();
      const afterScroll = (await button.boundingBox())!;
      await page.mouse.move(afterScroll.x + 10, afterScroll.y + 5);
      await page.mouse.down();
      await list.scrollIntoViewIfNeeded();
      const targetList = (await list.boundingBox())!;
      await page.mouse.move(targetList.x + 10, targetList.y + 10);
      await page.mouse.up();
      await expect(page.getByRole("button", { name: /Chemistry.*unplaced/ })).toBeVisible();
      expect(box.height).toBeGreaterThan(0);
      expect(again.width).toBeGreaterThan(0);
    });
    test("the list stays beside the timeline as the page scrolls", async ({ page }) => {
      await page.setViewportSize({ width, height: 420 });
      const list = page.getByRole("region", { name: "Unplaced blocks" });
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
      await expect(list.getByRole("button", { name: /Chemistry/ })).toBeInViewport({ ratio: 1 });
    });
    test("touch long press places and pointer cancellation restores", async ({ page }) => {
      const source = page.getByRole("button", { name: /Chemistry.*unplaced/ });
      await source.evaluate((el) =>
        el.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            pointerId: 7,
            pointerType: "touch",
            button: 0,
            clientY: 20,
          }),
        ),
      );
      await page.waitForTimeout(450);
      const track = (await page.getByTestId("timeline").boundingBox())!;
      await page.evaluate(
        ({ x, y }) =>
          window.dispatchEvent(
            new PointerEvent("pointermove", {
              bubbles: true,
              cancelable: true,
              pointerId: 7,
              pointerType: "touch",
              clientX: x,
              clientY: y,
            }),
          ),
        { x: track.x + 10, y: track.y + track.height / 2 },
      );
      await page.evaluate(() =>
        window.dispatchEvent(
          new PointerEvent("pointercancel", { pointerId: 7, pointerType: "touch" }),
        ),
      );
      await expect(source).toBeVisible();
      await source.evaluate((el) =>
        el.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            pointerId: 8,
            pointerType: "touch",
            button: 0,
            clientY: 20,
          }),
        ),
      );
      await page.waitForTimeout(450);
      await page.evaluate(
        ({ x, y }) => {
          window.dispatchEvent(
            new PointerEvent("pointermove", {
              cancelable: true,
              pointerId: 8,
              pointerType: "touch",
              clientX: x,
              clientY: y,
            }),
          );
          window.dispatchEvent(
            new PointerEvent("pointerup", {
              pointerId: 8,
              pointerType: "touch",
              clientX: x,
              clientY: y,
            }),
          );
        },
        { x: track.x + 10, y: track.y + track.height / 2 },
      );
      await expect(page.getByRole("button", { name: /Chemistry.*editable/ })).toBeVisible();
    });
  });
}

test.describe("with a finger", () => {
  test.use({ viewport: { width: 390, height: 420 }, hasTouch: true, isMobile: true });
  test("a held block follows the finger, scrolls the timeline and selects no text", async ({
    page,
  }) => {
    await page.goto("http://127.0.0.1:4174/tests/calendar.html");
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y }],
      });
    const placed = () =>
      page
        .locator("talon-calendar")
        .evaluate((el: TalonCalendar) => el.blocks.find((b) => b.id === "Chemistry")?.start);
    const scrollY = () => page.evaluate(() => window.scrollY);
    const source = page.getByRole("button", { name: /Chemistry.*unplaced/ });
    const from = (await source.boundingBox())!;
    const [x, y] = [from.x + 20, from.y + 20];

    // A quick swipe on a block scrolls the page.
    await touch("touchStart", x, y);
    for (let i = 1; i <= 8; i++) await touch("touchMove", x, y - i * 20);
    await touch("touchEnd");
    await expect.poll(scrollY).toBeGreaterThan(40);
    expect(await placed()).toBeUndefined();
    // Touching a page that's still gliding only stops it, so let it settle.
    await page.waitForTimeout(800);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);

    // A hold lifts it. Held at the bottom of the screen, the timeline scrolls underneath.
    await touch("touchStart", x, y);
    await page.waitForTimeout(400);
    const track = (await page.getByTestId("timeline").boundingBox())!;
    for (let i = 1; i <= 6; i++)
      await touch("touchMove", x + ((track.x + 60 - x) * i) / 6, y + ((410 - y) * i) / 6);
    await expect.poll(scrollY).toBeGreaterThan(40);
    expect(await page.evaluate(() => getSelection()?.toString() ?? "")).toBe("");
    await touch("touchEnd");
    await expect.poll(placed).toBeTruthy();
    expect(await page.evaluate(() => document.documentElement.style.userSelect)).toBe("");
  });
});
