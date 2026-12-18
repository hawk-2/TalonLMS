import { test, expect } from "@playwright/test";

// Exercise the standalone prototype independently of the authenticated entry point.
test.beforeEach(async ({ page }) => {
  await page.route((url) => url.pathname === "/", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace('src="/main.ts"', 'src="/src/app.ts"');
    await route.fulfill({ response, body });
  });
});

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

test("reads gRPC-Web directly and clears records on disconnect", async ({
  page,
}) => {
  const paths: string[] = [];
  await page.route("**/fixture/**", async (route) => {
    const req = route.request();
    paths.push(new URL(req.url()).pathname);
    expect(req.headers().authorization).toMatch(/^LMSpec [A-Za-z0-9_-]+$/);
    const trailer = Buffer.from("grpc-status: 0\r\n");
    await route.fulfill({
      contentType: "application/grpc-web+proto",
      body: Buffer.concat([
        Buffer.from([0, 0, 0, 0, 0, 128, 0, 0, 0, trailer.length]),
        trailer,
      ]),
    });
  });
  await page.goto("/");
  await page.getByText(/Settings/).click();
  const panel = page.locator("talon-source").first();
  await panel.getByLabel("Google access token").fill("demo");
  await panel.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(panel.getByText("Assignments (0)")).toBeVisible();
  expect(paths[0]).toBe(
    "/fixture/lmspec.academic.v1.AcademicService/ListSections",
  );
  expect(paths.map((path) => path.split("/").at(-1)).sort()).toEqual([
    "GetCurrentUser",
    "ListAnnouncements",
    "ListAssignments",
    "ListGrades",
    "ListMaterials",
    "ListSections",
    "ListStudentAssignments",
    "ListSubmissions",
    "ListTopics",
  ]);
  await panel.getByRole("button", { name: "Disconnect" }).click();
  await expect(panel.getByLabel("Google access token")).toHaveValue("");
  await expect(panel.getByText("Assignments (0)")).toHaveCount(0);
});

test("analysis updates estimates, previews changes and respects availability", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Intelligence" }).click();
  await page.getByText("Adjust breakdown").click();
  await page
    .getByRole("combobox", { name: "Organize results minutes" })
    .selectOption("15");
  await expect(page.getByText(/50 min estimated/)).toBeVisible();
  await page.getByText("Edit availability").click();
  await page
    .getByRole("combobox", { name: "Available until" })
    .selectOption("1020");
  await page.getByText("Preview changes").click();
  await expect(page.getByText("Outside your availability")).toBeVisible();
  await page.getByText("Save selected blocks").click();
  await expect(
    page.locator(".calendar").getByText("Primary source analysis"),
  ).toBeVisible();
  await expect(
    page.locator(".calendar").getByText("Chapter 6 problem set"),
  ).toHaveCount(0);
});
test("chat sends Talon credentials separately and only shares the selected context", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("**/v1/assist", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
        },
      });
    requests.push(request.headers()["x-talon-adapter"] ?? "none");
    expect(request.headers().authorization).toBe("Bearer test-token");
    expect(request.postData()).not.toContain("test-token");
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { provider: "Fixture", answer: "Test answer", count: 0 },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Intelligence" }).click();
  await page.locator("nav.tabs").getByText("Smart Chat").click();
  await page.getByRole("switch", { name: "Use Talon server" }).click();
  await page.getByLabel("Talon token").fill("test-token");
  await page.getByLabel("Study question").fill("Help me plan");
  await page.getByText("Send", { exact: true }).click();
  await expect(page.getByText("Test answer")).toBeVisible();
  await page
    .getByRole("combobox", { name: "Include assignments" })
    .selectOption("corvus");
  await page.getByLabel("Blackbaud session").fill("sample");
  await page.getByLabel("Study question").fill("What is due?");
  await page.getByText("Send", { exact: true }).click();
  await expect(page.getByText("Test answer")).toHaveCount(2);
  expect(requests).toEqual(["none", "corvus"]);
});

test("native assignment preserves drafts and checks an interrupted submission before retry", async ({
  page,
  context,
}) => {
  const open = async () => {
    await page.goto("/");
    await page
      .getByText("Lab report: energy transfer", { exact: true })
      .first()
      .click();
    await page.getByText("Open submission").click();
  };
  await open();
  await page.getByLabel("Comment to teacher").fill("Updated graph");
  await page.getByText("Add text").click();
  await page.getByLabel("Attachment", { exact: true }).fill("Lab notes");
  await page.getByText("Attach text").click();
  await open();
  await expect(page.getByLabel("Comment to teacher")).toHaveValue(
    "Updated graph",
  );
  await expect(page.getByText("Lab notes")).toBeVisible();
  await context.setOffline(true);
  await page.getByText("Submit assignment").click();
  await expect(page.getByText("Submission unconfirmed")).toBeVisible();
  await context.setOffline(false);
  await page.getByText("Check status", { exact: true }).click();
  await page.getByText("Submit assignment").click();
  await expect(page.getByText(/Demo receipt/)).toBeVisible();
  await page.getByRole("button", { name: "Assignments", exact: true }).click();
  await page.getByText("Submitted", { exact: true }).click();
  await expect(page.getByText("Open submission")).toBeVisible();

  await page.getByRole("button", { name: "Overview" }).click();
  await expect(page.getByText("One assignment due tonight")).toBeVisible();
  await expect(page.getByText("Submitted assignments")).toBeVisible();
  await page.getByRole("button", { name: "Intelligence" }).click();
  await expect(page.getByText("1 assignment", { exact: true })).toBeVisible();
});
