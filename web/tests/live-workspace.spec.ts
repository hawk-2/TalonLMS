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
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Home", exact: true })).toBeDisabled();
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
  await expect(page.locator(".calendar").getByText("School assignment")).toBeVisible();
  let chatCalls = 0;
  await page.route("**/api/ai/chat", async (route) => {
    expect(route.request().headers().authorization).toBe("Bearer test-team");
    const items = route.request().postDataJSON().workspace.items;
    if (chatCalls++ === 0) {
      expect(items).toEqual([]);
      await route.fulfill({ json: {
        reply: "## Study guide\n\nUse **active recall**. [Unsafe link](javascript:alert%281%29)\n\n- Review notes\n- Practice\n\n<img src=x onerror=alert(1)>",
        sources: [],
      } });
      return;
    }
    const assignment = items.find((item: { kind: string }) => item.kind === "assignment");
    expect(assignment.title).toBe("School assignment");
    expect(items.find((item: { kind: string }) => item.kind === "material").title).toBe("Chapter 1 handout");
    await route.fulfill({ json: {
      reply: "Assignment summary",
      sources: [{ id: assignment.id }, { id: items.find((item: { kind: string }) => item.kind === "announcement").id }],
      blocks: [
        {
          type: "diagram",
          nodes: [{ id: "read", label: "Read" }, { id: "review", label: "Review" }],
          edges: [{ from: "read", to: "review", label: "then" }],
        },
        { type: "assignments", items: [{ id: assignment.id, title: assignment.title, course: "History", status: "open", due: "2026-12-16" }] },
        { type: "checklist", items: ["Outline your answer"] },
        { type: "table", title: "Priorities", columns: ["Work", "When"], rows: [["History", "Tomorrow"]] },
        { type: "timeline", items: [{ when: "Today", label: "Review the chapter" }] },
        { type: "callout", tone: "tip", text: "Take a **short break**." },
      ],
    } });
  });
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Smart Chat" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Smart Chat" })).toHaveCount(0);
  const contextButton = page.getByRole("button", { name: "No classes" });
  const classPanel = page.locator(".study-class-context");
  const composer = page.locator(".study-composer");
  await expect(page.getByRole("checkbox", { name: "History" })).toBeVisible();
  expect((await classPanel.boundingBox())!.x).toBeGreaterThan((await composer.boundingBox())!.x);
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(contextButton).toBeVisible();
  await expect(page.getByRole("button", { name: "Attach a text file" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add context" })).toBeVisible();
  await contextButton.click();
  await expect(page.getByRole("checkbox", { name: "History" })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(classPanel).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByLabel("Ask a study question").fill("How should I study?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Study guide" })).toBeVisible();
  await expect(page.locator(".chat-markdown strong")).toHaveText("active recall");
  await expect(page.locator(".chat-markdown li")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Unsafe link" })).toHaveCount(0);
  await expect(page.locator(".chat-markdown img")).toHaveCount(0);
  await page.getByRole("checkbox", { name: "History" }).check();
  await page.getByLabel("Ask a study question").fill("What should I do first?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("table", { name: "Priorities" })).toContainText("Tomorrow");
  await expect(page.getByText("Review the chapter")).toBeVisible();
  const diagram = page.getByRole("img", { name: "Diagram. Read then Review" });
  await expect(diagram).toBeVisible();
  const diagramRows = await diagram.locator("rect").evaluateAll((nodes) => nodes.map((node) => Number(node.getAttribute("y"))));
  expect(diagramRows).toHaveLength(2);
  expect(diagramRows[1]).toBeGreaterThan(diagramRows[0]);
  await expect(diagram.locator("polyline")).toHaveCount(1);
  const sources = page.getByRole("list", { name: "Sources", exact: true });
  await expect(sources.getByRole("listitem")).toHaveCount(2);
  await expect(sources.getByRole("button", { name: "School assignment" })).toBeVisible();
  await expect(page.locator(".chat-markdown strong").last()).toHaveText("short break");
  const checklist = page.getByRole("checkbox", { name: "Outline your answer" });
  await checklist.check();
  await expect(checklist).toBeChecked();
  await page.getByRole("button", { name: "New chat", exact: true }).click();
  await expect(page.getByRole("table", { name: "Priorities" })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "History" })).not.toBeChecked();
  await page.getByRole("button", { name: "Past chats", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Past chats" })).toBeVisible();
  await page.locator(".study-history-list").getByRole("button", { name: /How should I study/ }).click();
  await expect(page.getByRole("table", { name: "Priorities" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "History" })).toBeChecked();
  await page.getByRole("checkbox", { name: "History" }).uncheck();
  expect(chatCalls).toBe(2);
  await page.getByRole("button", { name: "Open School assignment", exact: true }).click();
  await expect(page.getByRole("heading", { name: "School assignment" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: /Tuesday, Dec 15/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Classroom", exact: true })).toBeEnabled();
  releaseRestored();
  await expect(page.getByRole("button", { name: /School assignment/ })).toBeVisible();
  expect(snapshots).toBe(2);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(page.getByRole("table", { name: "Priorities" })).toBeVisible();
  await page.getByRole("button", { name: "New chat", exact: true }).click();
  await page.getByRole("button", { name: "Past chats", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Past chats" })).toBeVisible();
  await page.locator(".study-history-list").getByRole("button", { name: /How should I study/ }).click();
  await expect(page.getByRole("heading", { name: "Study guide" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "History" })).not.toBeChecked();
  expect(chatCalls).toBe(2);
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
