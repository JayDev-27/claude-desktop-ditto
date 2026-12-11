import { expect, test } from "@playwright/test";
import { workspace } from "./mock";

test("Chat and Cowork show the shared destinations and Companion", async ({ page }) => {
  await workspace(page);
  const primary = page.locator(".sidebar nav button");
  for (const mode of ["Chat", "Cowork"]) {
    await page.getByRole("button", { name: mode, exact: true }).click();
    await expect(primary).toHaveText(["New", "Search", "Projects", "Artifacts", "Explore", "Plugins", "Companion"]);
    await page.getByRole("button", { name: "Hide sidebar", exact: true }).click();
    await expect(page.locator(".app > :is(.sidebar, .rail)")).toHaveCount(0);
    await page.getByRole("button", { name: "Show sidebar", exact: true }).click();
  }
  await primary.filter({ hasText: /^Companion$/ }).click();
  await expect(page.getByRole("heading", { name: "Meet your companion" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open settings", exact: true })).toHaveCount(0);
});

test("Claude Code shows three primary entries and hides them on collapse", async ({ page }) => {
  await workspace(page);
  const primary = page.locator(".sidebar nav button");
  await expect(primary).toHaveText(["New session", "Scheduled", "Customize"]);
  await primary.filter({ hasText: /^Customize$/ }).click();
  await expect(page.getByRole("heading", { name: "Plugins" })).toBeVisible();
  await primary.filter({ hasText: /^Scheduled$/ }).click();
  await expect(page.getByRole("heading", { name: "Scheduled", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Hide sidebar", exact: true }).click();
  await expect(page.locator(".app > :is(.sidebar, .rail)")).toHaveCount(0);
  await page.getByRole("button", { name: "Show sidebar", exact: true }).click();
  await expect(primary).toHaveText(["New session", "Scheduled", "Customize"]);
  await primary.filter({ hasText: /^New session$/ }).click();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toBeVisible();
});

test("the Codex layout hides both sidebars and can reopen them", async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("workspace")) {
      localStorage.setItem(
        "workspace",
        JSON.stringify({ version: 1, mode: "code", settings: { codeLayout: "codex", layoutRev: 1 } }),
      );
    }
  });
  await workspace(page);
  await page.getByRole("button", { name: "Hide sidebar", exact: true }).click();
  await expect(page.locator(".app > :is(.sidebar, .rail)")).toHaveCount(0);
  expect((await page.getByRole("main").boundingBox())!.x).toBe(0);
  await page.getByRole("button", { name: "Show sidebar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Hide sidebar", exact: true })).toBeVisible();
  await expect(page.locator(".sidebar nav")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Code shortcuts" })).toBeVisible();
});

test("hiding the app sidebar lets Companion reach the window edge", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({
        version: 1,
        mode: "chat",
        settings: {},
        duo: { name: "Miso", pet: "miso", checkEvery: 0, tasks: [], approvals: [], channels: [], notes: [], rules: {} },
      }),
    );
  });
  await workspace(page);
  await page.locator(".sidebar nav").getByRole("button", { name: "Miso", exact: true }).click();
  const companion = page.getByRole("complementary", { name: "Miso", exact: true });
  await expect(companion).toBeVisible();
  await page.getByRole("button", { name: "Hide sidebar", exact: true }).click();
  await expect(page.locator(".app > :is(.sidebar, .rail)")).toHaveCount(0);
  await expect(companion).toBeVisible();
  expect((await companion.boundingBox())!.x).toBe(0);
  await expect(page.getByRole("button", { name: "Show sidebar", exact: true })).toBeVisible();

  const handle = page.getByRole("separator", { name: "Resize Companion sidebar" });
  await expect(handle).toHaveAttribute("aria-valuenow", "218");
  const { x, y } = (await handle.boundingBox())!;
  await page.mouse.move(x - 1, y + 90);
  await page.mouse.down();
  await page.mouse.move(x + 59, y + 90, { steps: 5 });
  await page.mouse.up();
  await expect(handle).toHaveAttribute("aria-valuenow", "278");
  await handle.press("ArrowLeft");
  await expect(handle).toHaveAttribute("aria-valuenow", "270");
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace")!).settings.duoSidebarWidth))
    .toBe(270);
  await page.reload();
  await page.locator(".sidebar nav").getByRole("button", { name: "Miso", exact: true }).click();
  await expect(handle).toHaveAttribute("aria-valuenow", "270");
  expect((await companion.boundingBox())!.width).toBe(270);

  const reset = (await handle.boundingBox())!;
  await page.mouse.dblclick(reset.x - 1, reset.y + 90);
  await expect(handle).toHaveAttribute("aria-valuenow", "218");
});
