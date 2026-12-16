import { test, expect } from "@playwright/test";

test("signs in to Blackbaud with a pasted callback and clears classes on sign-out", async ({ page }) => {
  const callback = "https://sts.sky.blackbaud.com/azureadb2c/v2/callback/bbid?state=test&code=once";
  let finishes = 0;
  let snapshots = 0;
  let releaseInitial = () => {};
  let releaseRestored = () => {};
  const initialSync = new Promise<void>((resolve) => { releaseInitial = resolve; });
  const restoredSync = new Promise<void>((resolve) => { releaseRestored = resolve; });
  await page.clock.setFixedTime(new Date("2026-12-15T17:00:00Z"));
  await page.route("**/api/blackbaud/signin/start", async (route) => {
    expect(route.request().headers().authorization).toBe("Bearer test-team");
    expect(route.request().postDataJSON()).toEqual({ username: "student" });
    await route.fulfill({ json: { url: "https://blackbaud.example/sign-in", attempt: "test-attempt" } });
  });
  await page.route("**/api/blackbaud/signin/finish", async (route) => {
    finishes += 1;
    expect(route.request().postDataJSON()).toEqual({ attempt: "test-attempt", callback });
    await route.fulfill({ json: { session: "test-session", renewal: "test-renewal", instance: "school" } });
  });
  await page.route("**/api/snapshot", async (route) => {
    snapshots += 1;
    await (snapshots === 1 ? initialSync : restoredSync);
    expect(route.request().headers()["x-talon-blackbaud-session"]).toBe("test-session");
    await route.fulfill({ json: {
      sources: [{ id: "corvus", ok: true, capabilities: { readAssignment: true, readProgress: true, updateProgress: true } }],
      assignments: [{ id: "corvus:1", title: "School assignment", course: "History", status: "open", progress: "not-started", hasStudentAssignment: true, source: "Blackbaud", due: { date: "2026-12-16" } }],
      announcements: [{ id: "corvus:2", course: "History", text: "Lecture: Bring your notes.", postedAt: "2026-12-15T12:00:00Z" }],
    } });
  });

  await page.route("**/api/blackbaud/assignment", async (route) => {
    expect(route.request().headers()["x-talon-blackbaud-session"]).toBe("test-session");
    const request = route.request().postDataJSON();
    expect(request.id).toBe("corvus:1");
    if (request.progress) {
      expect(request.progress).toBe("in-progress");
      await route.fulfill({ json: { progress: "in-progress" } });
    } else {
      await route.fulfill({ json: {
        instructions: "Read the first chapter.",
        resources: ["Worksheet.pdf"],
        progress: "not-started",
        hasStudentAssignment: true,
      } });
    }
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Home", exact: true })).toBeDisabled();
  await expect(page.getByText(/Demo workspace/)).toHaveCount(0);
  const panel = page.locator("talon-blackbaud-sign-in");
  await panel.getByLabel("School username or email").fill("student");
  await panel.getByLabel("Talon team code").fill("test-team");
  await panel.getByLabel("Talon team code").press("Enter");
  await expect(panel.getByRole("button", { name: "Open Blackbaud sign-in" })).toBeVisible();
  await panel.getByLabel("Blackbaud callback URL").fill("https://example.com/");
  await panel.getByRole("button", { name: "Finish sign-in" }).click();
  await expect(panel.getByRole("alert")).toContainText("Paste the full Blackbaud callback URL");
  expect(finishes).toBe(0);
  await panel.getByLabel("Blackbaud callback URL").fill(callback);
  await panel.getByRole("button", { name: "Finish sign-in" }).click();
  await expect(page.getByRole("heading", { name: /Tuesday, Dec 15/ })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Refreshing Blackbaud classes…" })).toBeVisible();
  releaseInitial();
  await expect(page.getByRole("button", { name: /School assignment/ })).toBeVisible();
  await page.getByRole("button", { name: /School assignment/ }).click();
  await expect(page.getByRole("heading", { name: "School assignment" })).toBeVisible();
  await expect(page.getByText("Read the first chapter.")).toBeVisible();
  await expect(page.getByText("Worksheet.pdf")).toBeVisible();
  await page.getByLabel("Assignment progress").selectOption("in-progress");
  await page.getByRole("button", { name: "Save progress" }).click();
  await expect(page.getByRole("button", { name: "Save progress" })).toBeDisabled();
  await expect(page.getByLabel("Assignment progress")).toHaveValue("in-progress");
  await page.getByRole("button", { name: "Announcements", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Announcements" })).toBeVisible();
  const preview = page.locator(".announcements-card").getByRole("button", { name: /Lecture/ });
  await preview.click();
  const dialog = page.getByRole("dialog", { name: "Lecture" });
  await expect(dialog).toBeVisible();
  await expect(page.locator(".announcements-card .announcement-message")).toHaveText("Bring your notes.");
  expect((await dialog.boundingBox())!.width).toBeGreaterThan(800);
  await page.setViewportSize({ width: 375, height: 800 });
  expect((await dialog.boundingBox())!.width).toBeLessThan(375);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(preview).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await expect(page.locator(".calendar").getByText("School assignment")).toBeVisible();
  await page.route("**/api/ai/chat", async (route) => {
    expect(route.request().headers().authorization).toBe("Bearer test-team");
    expect(route.request().postDataJSON().workspace.items).toEqual([]);
    await route.fulfill({ json: { reply: "Live reply", sources: [] } });
  });
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Study Chat" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Study Chat" })).toHaveCount(0);
  await expect(page.getByLabel("Class context")).toBeVisible();
  await page.getByLabel("Ask a study question").fill("How should I study?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Live reply")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: /Tuesday, Dec 15/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Classroom", exact: true })).toBeEnabled();
  releaseRestored();
  await expect(page.getByRole("button", { name: /School assignment/ })).toBeVisible();
  expect(snapshots).toBe(2);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(panel.getByText("School assignment")).toBeVisible();
  expect(finishes).toBe(1);
  await panel.getByRole("button", { name: "Sign out" }).click();
  await expect(panel.getByText("School assignment")).toHaveCount(0);
  await expect(panel.getByLabel("Talon team code")).toHaveValue("");
  await page.reload();
  await expect(panel.getByRole("button", { name: "Start sign-in" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Home", exact: true })).toBeDisabled();
  expect(snapshots).toBe(2);
});

test("keeps the desktop header aligned and stacks the connection cards on compact windows", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "isTauri", { value: true }));
  await page.setViewportSize({ width: 920, height: 900 });
  await page.goto("/");
  const signIn = page.locator("talon-blackbaud-sign-in");
  const google = page.locator("talon-source").first();
  await expect(google.getByText("Merlin · localhost:50052")).toBeVisible();
  const routes = page.locator(".workspace-routes");
  const actions = page.locator(".workspace-actions");
  await expect(signIn).toBeVisible();
  const [wideSignIn, wideGoogle, wideRoutes, wideActions] = await Promise.all(
    [signIn, google, routes, actions].map((element) => element.boundingBox()),
  );
  expect(wideSignIn!.x).toBeGreaterThan(wideGoogle!.x + wideGoogle!.width);
  expect(wideSignIn!.y).toBe(wideGoogle!.y);
  expect(wideRoutes!.y).toBe(wideActions!.y);
  expect(wideActions!.x + wideActions!.width).toBeGreaterThan(850);

  await page.setViewportSize({ width: 375, height: 800 });
  const [narrowSignIn, narrowGoogle, narrowRoutes, narrowActions] = await Promise.all(
    [signIn, google, routes, actions].map((element) => element.boundingBox()),
  );
  expect(narrowSignIn!.x).toBe(narrowGoogle!.x);
  expect(narrowSignIn!.width).toBe(narrowGoogle!.width);
  expect(narrowGoogle!.y).toBeGreaterThanOrEqual(narrowSignIn!.y + narrowSignIn!.height);
  expect(narrowRoutes!.y).toBeGreaterThanOrEqual(narrowActions!.y + narrowActions!.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});
