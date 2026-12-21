import { test, expect, type Page } from "@playwright/test";
import { sampleState } from "../src/sample/index.ts";

const sampleQuestions = sampleState("quiz").questions;

// One clip per beat of the video script. Pauses are long enough to cut on.
const beat = (page: Page, ms = 1500) => page.waitForTimeout(ms);

/** Moves the sample control strip off screen so it stays usable but out of shot. */
async function hideSampleControls(page: Page) {
  await page.evaluate(() => {
    const strip = document
      .querySelector("talon-app")
      ?.shadowRoot?.querySelector<HTMLElement>('aside[aria-label="Sample controls"]');
    if (strip) Object.assign(strip.style, { position: "absolute", left: "-10000px" });
  });
}

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.locator("talon-app").waitFor();
  await hideSampleControls(page);
}

async function openSampleControls(page: Page) {
  const panel = page.locator('aside[aria-label="Sample controls"] details');
  // Opened directly: the clips don't need the click on camera, and on the night scene the
  // summary can sit outside the viewport, which blocks a click.
  await panel.evaluate((el: HTMLDetailsElement) => {
    el.open = true;
  });
}

async function setClock(page: Page, value: string) {
  await openSampleControls(page);
  await page.getByLabel("Set sample clock").fill(value);
  await page.getByLabel("Set sample clock").dispatchEvent("change");
}

const scrollThrough = async (page: Page) => {
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 260);
    await beat(page, 700);
  }
};

test.afterEach(async ({ page }, info) => {
  await beat(page, 1200);
  const video = page.video();
  await page.close();
  await video?.saveAs(`recordings/${info.project.name}-${info.title}.webm`);
});

test("turn", async ({ page }) => {
  await open(page, "/?mode=demo");
  await beat(page, 4000);
});

test("estimate", async ({ page }) => {
  await open(page, "/?scene=planning");
  await beat(page);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "How long do you think?" })).toBeVisible();
  await beat(page, 2500);
  await page
    .getByRole("button", { name: /^(15|20) minutes$/ })
    .first()
    .click();
  await expect(page.getByText(/rough estimate/i).first()).toBeVisible();
  await beat(page, 4000);
  await page.getByLabel("Final minutes").fill("25");
  await beat(page);
  await page.getByRole("button", { name: "Save and continue" }).click();
  await beat(page, 2000);
});

test("plan", async ({ page }) => {
  await open(page, "/?scene=planning");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  for (let i = 0; i < 5; i++) {
    await page.getByRole("heading", { name: "How long do you think?" }).waitFor();
    await page
      .getByRole("button", { name: /^(15|20) minutes$/ })
      .first()
      .click();
    await page.getByLabel("Final minutes").fill(i < 2 ? "15" : "20");
    await page.getByRole("button", { name: "Save and continue" }).click();
  }
  await expect(page.getByRole("heading", { name: "Plan your Flight" })).toBeVisible();
  await beat(page, 2500);
  const work = [
    "Titration reading",
    "The Marrowick river fees",
    "Quadratic methods",
    "Character and setting",
    "A weekend account",
  ];
  const offsets = [12, 15, 18, 22, 26];
  for (let i = 0; i < work.length; i++) {
    await page.getByRole("button", { name: new RegExp(`${work[i]}.*unplaced`) }).focus();
    await page.keyboard.press("Enter");
    for (let j = 0; j <= offsets[i]!; j++) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await beat(page, 900);
  }
  await beat(page, 2000);
  await page.getByRole("button", { name: "Confirm Flight" }).click();
  await expect(page.getByRole("heading", { name: "Flight in progress" })).toBeVisible();
  await beat(page, 2500);
});

test("during", async ({ page }) => {
  await open(page, "/?scene=block-ending");
  await expect(page.getByRole("heading", { name: "Titration reading" })).toBeVisible();
  await beat(page, 3000);
  await setClock(page, "2026-12-20T16:45");
  await beat(page, 2500);
  await page.getByRole("button", { name: "Move it" }).click();
  await beat(page);
  await page.getByLabel("Move no earlier than").fill("2026-12-20T16:45");
  await page.getByRole("button", { name: "Update plan" }).click();
  await beat(page, 3000);
});

test("quiz", async ({ page }) => {
  await open(page, "/?scene=quiz");
  await beat(page);
  await page.getByRole("button", { name: "Take quiz" }).click();
  await expect(page.getByText("What defines the equivalence point?")).toBeVisible();
  await beat(page, 2500);
  // Miss the first titration question so the review has something to show; get the rest right.
  for (let n = 0; n < 12; n++) {
    const prompt = page.getByRole("heading", { name: /^Question \d+ of \d+$/ });
    if (!(await prompt.isVisible())) break;
    const text = (await page.locator("talon-app .question").first().textContent())?.trim() ?? "";
    const question = sampleQuestions.find((q) => q.question === text);
    if (!question) throw new Error(`No sample question matches "${text}"`);
    const choice = question.id === "chem-q1" ? 1 : question.rightChoice;
    await page.getByRole("button", { name: question.choices[choice], exact: true }).click();
    await beat(page);
  }
  await expect(page.getByRole("heading", { name: "Quiz review" })).toBeVisible();
  await beat(page, 2000);
  await scrollThrough(page);
});

test("next-day", async ({ page }) => {
  await open(page, "/?scene=next-day");
  await expect(page.getByRole("heading", { name: "Next-day report" })).toBeVisible();
  await beat(page, 3000);
  await scrollThrough(page);
  await scrollThrough(page);
});
