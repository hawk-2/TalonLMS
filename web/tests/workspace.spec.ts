import { test, expect } from "@playwright/test";

test("review, persist and remove the suggested block", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Review suggested plan").click();
  await page.getByText("Save plan", { exact: true }).click();
  await expect(page.getByText("Plan saved")).toBeVisible();
  await page.reload();
  await page.getByText("Remove Algebra II block").click();
  await expect(page.getByText("One more block to schedule")).toBeVisible();
});

test("search by course on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("searchbox").fill("physics");
  await expect(page.getByText("Vectors practice")).toBeVisible();
  await expect(page.getByText("Chapter 6 problem set")).toHaveCount(0);
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(375);
});

test("classroom filters and assignment details", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Chapter 6 problem set").click();
  await expect(page.getByText(/Complete the Chapter/)).toBeVisible();
  await page.getByRole("button", { name: "Returned", exact: true }).click();
  await expect(page.getByText(/Revise your vector/)).toBeVisible();
  await page.getByText("Submitted", { exact: true }).click();
  await expect(page.getByText("No matching assignments.")).toBeVisible();
});

test("Alula theme follows the switch across reloads", async ({ page }) => {
  await page.goto("/");
  await page.getByText(/Settings/).click();
  await page.getByRole("switch", { name: "Dark mode" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-al-theme", "dark");
  await expect(page.locator("al-card").first()).toBeVisible();
});

test("Alula planner saves a block, prevents conflicts and removes it", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByText("Open planner").click();
  await page.getByText("New study block").click();
  await page.getByText("Save study block").click();
  await page.reload();
  await page.getByText("Open planner").click();
  await page.getByText("New study block").click();
  await expect(page.getByText(/Overlaps Chapter/)).toBeVisible();
  await page.getByText("Cancel").click();
  await page.getByText("List", { exact: true }).click();
  await page
    .getByRole("button", { name: "Remove Chapter 6 problem set" })
    .click();
  await expect(page.getByText("Review suggested plan")).toBeVisible();
});

test("planner applies selected assignment and date", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Open planner").click();
  await page.getByText("New study block").click();
  await page
    .getByRole("combobox", { name: "Assignment" })
    .selectOption("Read and annotate Act II");
  await page
    .getByRole("combobox", { name: "Date" })
    .selectOption("Wednesday, December 16, 2026");
  await page.getByText("Save study block").click();
  await expect(page.locator(".calendar article").nth(2)).toContainText(
    "Read and annotate Act II",
  );
});
