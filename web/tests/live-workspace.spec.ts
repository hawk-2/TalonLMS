import { test, expect } from "@playwright/test";
import { fromBinary, fromJson, toBinary, toJson, type JsonObject } from "@bufbuild/protobuf";
import { registry } from "../src/corvus-rpc";

test("signs in to Blackbaud through the sign-in page and clears classes on sign-out", async ({ page }) => {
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
      materials: [{ id: "corvus:3", course: "History", title: "Chapter 1 handout", text: "Causes of the war." }],
    } });
  });

  await page.route("**/v1/**", (route) => new URL(route.request().url()).pathname === "/v1/difficulty"
    ? route.fulfill({ status: 503, json: { error: "Not in this test." } }) : route.fulfill({ status: 204 }));

  const progressRef = { provider_id: "blackbaud", instance_id: "school", kind: "RESOURCE_KIND_STUDENT_ASSIGNMENT", resource_id: "1:2" };
  let updatedProgress = false;
  await page.route("**/lmspec.classroom.v1.ClassroomService/*", async (route) => {
    const req = route.request();
    expect(req.headers()["x-talon-blackbaud-session"]).toBe("test-session");
    const rpc = registry.getService("lmspec.classroom.v1.ClassroomService")!.methods.find(({ name }) => req.url().endsWith(`/${name}`))!;
    const input = toJson(rpc.input, fromBinary(rpc.input, req.postDataBuffer()!.subarray(5)), { useProtoFieldName: true });
    if (rpc.name === "UpdateStudentProgress") {
      expect(input).toEqual({ ref: progressRef, progress: "PROGRESS_STATUS_IN_PROGRESS" });
      updatedProgress = true;
    }
    const result: JsonObject = rpc.name === "GetAssignment"
      ? { assignment: { instructions: { blocks: [
          { text: { body: "Read the first chapter." } },
          { file: { filename: "Worksheet.pdf" } },
        ] } } }
      : { student_assignment: { metadata: { ref: progressRef }, progress: updatedProgress ? "PROGRESS_STATUS_IN_PROGRESS" : "PROGRESS_STATUS_NOT_STARTED" } };
    const bytes = Buffer.from(toBinary(rpc.output, fromJson(rpc.output, result)));
    const frame = Buffer.alloc(5);
    frame.writeUInt32BE(bytes.length, 1);
    const trailer = Buffer.from("grpc-status: 0\r\n");
    await route.fulfill({
      contentType: "application/grpc-web+proto",
      body: Buffer.concat([frame, bytes, Buffer.from([128, 0, 0, 0, trailer.length]), trailer]),
    });
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tonight", exact: true })).toBeDisabled();
  await expect(page.getByText(/Demo workspace/)).toHaveCount(0);
  const panel = page.locator("talon-blackbaud-sign-in");
  await panel.getByLabel("School username or email").fill("student");
  await panel.getByLabel("Talon team code").fill("test-team");
  await panel.getByLabel("Talon team code").press("Enter");
  await expect(panel.getByRole("button", { name: "Open Blackbaud sign-in" })).toBeVisible();
  // The sign-in page hands its callback back to Talon over this channel.
  const sendCallback = (url: string) => page.evaluate((url) => {
    const channel = new BroadcastChannel("talon-signin");
    channel.postMessage({ type: "talon:blackbaud-callback", url, attempt: "test-attempt" });
    channel.close();
  }, url);
  await sendCallback("https://example.com/");
  await expect(panel.getByRole("alert")).toContainText("Paste the full Blackbaud callback URL");
  expect(finishes).toBe(0);
  await sendCallback(callback);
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
  await expect.poll(() => updatedProgress).toBe(true);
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
  await expect(page.locator(".calendar p").filter({ hasText: "planned by Talon" })).toContainText("School assignment");
  await expect(page.locator(".calendar p").filter({ hasText: "Due" })).toContainText("School assignment");
  await page.reload();
  await expect(page.getByRole("heading", { name: /Tuesday, Dec 15/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Classes", exact: true })).toBeEnabled();
  releaseRestored();
  await expect(page.getByRole("button", { name: /School assignment/ })).toBeVisible();
  expect(snapshots).toBe(2);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(panel.getByText("Signed in to Blackbaud.")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Refresh classes" })).toBeEnabled();
  await expect(panel.getByText("School assignment")).toHaveCount(0);
  await expect(panel.getByText("Bring your notes.")).toHaveCount(0);
  expect(finishes).toBe(1);
  await panel.getByRole("button", { name: "Sign out" }).click();
  await expect(panel.getByLabel("Talon team code")).toHaveValue("");
  await page.reload();
  await expect(panel.getByRole("button", { name: "Start sign-in" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Tonight", exact: true })).toBeDisabled();
  expect(snapshots).toBe(2);
});

test("keeps the routes and Search on one row, and moves the routes to the bottom of a small window", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "isTauri", { value: true }));
  await page.setViewportSize({ width: 920, height: 900 });
  await page.goto("/");
  const signIn = page.locator("talon-blackbaud-sign-in");
  const google = page.locator("talon-source").first();
  await expect(google.getByText("Merlin · localhost:50052")).toBeVisible();
  const routes = page.locator(".routes");
  const actions = page.getByRole("button", { name: "Search", exact: true });
  await expect(signIn).toBeVisible();
  const [wideSignIn, wideGoogle, wideRoutes, wideActions] = await Promise.all(
    [signIn, google, routes, actions].map((element) => element.boundingBox()),
  );
  expect(wideGoogle!.x).toBeGreaterThan(wideSignIn!.x + wideSignIn!.width);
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
  expect(narrowActions!.y).toBeLessThan(80);
  expect(Math.round(narrowRoutes!.y + narrowRoutes!.height)).toBe(800);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});
