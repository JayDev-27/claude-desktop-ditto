import { expect, test } from "@playwright/test";
import { workspace } from "./mock";

test("Chat shows Claude's destinations, and the top bar has only Chat and Code", async ({ page }) => {
  await workspace(page);
  const primary = page.locator(".sidebar nav button");
  // Claude removed Cowork: the top bar has two places, Chat and Code.
  await expect(page.locator(".title-modes button")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Cowork", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(primary).toHaveText([
    "New",
    "Search",
    "Projects",
    "Your library",
    "Scheduled",
    "Ditto Duet",
    "ExploreBeta",
    "Plugins",
  ]);
  await page.getByRole("button", { name: "Hide sidebar", exact: true }).click();
  await expect(page.locator(".app > :is(.sidebar, .rail)")).toHaveCount(0);
  await page.getByRole("button", { name: "Show sidebar", exact: true }).click();
  await primary.filter({ hasText: /^Ditto Duet$/ }).click();
  await expect(page.getByRole("heading", { name: "Meet your companion" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open settings", exact: true })).toHaveCount(0);
});

test("Claude Code's sidebar matches Claude's: Projects is Beta, Scheduled and Explore wait under More", async ({
  page,
}) => {
  await workspace(page);
  const primary = page.locator(".sidebar nav button");
  await expect(primary).toHaveText(["New", "Search", "ProjectsBeta", "Your library", "Plugins", "More"]);
  // More holds Scheduled and Explore, then Edit sidebar.
  await primary.filter({ hasText: /^More$/ }).click();
  const more = page.getByRole("menu", { name: "More" });
  await expect(more.getByRole("menuitem")).toHaveText(["Scheduled", "ExploreBeta", "Edit sidebar…"]);
  await more.getByRole("menuitem", { name: "Scheduled" }).click();
  await expect(page.getByRole("heading", { name: "Scheduled", exact: true })).toBeVisible();
  // The page you're on stays in the list while you're there.
  await expect(primary.filter({ hasText: /^Scheduled$/ })).toBeVisible();
  await primary.filter({ hasText: /^Plugins$/ }).click();
  await expect(page.getByRole("heading", { name: "Plugins" })).toBeVisible();

  // Edit sidebar keeps Code's choice apart from Chat's.
  await primary.filter({ hasText: /^More$/ }).click();
  await page.getByRole("menuitem", { name: "Edit sidebar…" }).click();
  await page.getByRole("switch", { name: "Show Scheduled in the sidebar" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(primary.filter({ hasText: /^Scheduled$/ })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace")!).settings))
    .toMatchObject({ codeSidebarHidden: ["explore"], sidebarHidden: [] });

  await page.getByRole("button", { name: "Hide sidebar", exact: true }).click();
  await expect(page.locator(".app > :is(.sidebar, .rail)")).toHaveCount(0);
  await page.getByRole("button", { name: "Show sidebar", exact: true }).click();
  await primary.filter({ hasText: /^New$/ }).click();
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

test("Companion sidebar replaces the app sidebar, reaches the window edge and resizes", async ({ page }) => {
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
  // Like Claude Duet's window, its sidebar replaces Ditto's and starts at the window edge.
  await expect(companion).toBeVisible();
  await expect(page.locator(".app > :is(.sidebar, .rail)")).toHaveCount(0);
  expect((await page.locator(".duo-sidebar").boundingBox())!.x).toBe(0);
  // Hiding the sidebar hides Companion's; the window controls stay reachable.
  await page.getByRole("button", { name: "Hide sidebar", exact: true }).click();
  await expect(companion).toHaveCount(0);
  await page.getByRole("button", { name: "Show sidebar", exact: true }).click();
  await expect(companion).toBeVisible();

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
  expect((await page.locator(".duo-sidebar").boundingBox())!.width).toBe(270);

  const reset = (await handle.boundingBox())!;
  await page.mouse.dblclick(reset.x - 1, reset.y + 90);
  await expect(handle).toHaveAttribute("aria-valuenow", "218");
});

test("More appears once something is hidden, and Edit sidebar moves them back", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const primary = page.locator(".sidebar nav button");
  const more = page.getByRole("button", { name: "More", exact: true });
  // Like Claude's chat sidebar, everything shows and there is no More yet.
  await expect(more).toHaveCount(0);
  for (const name of [/^Scheduled$/, /^ExploreBeta$/]) {
    await primary.filter({ hasText: name }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move to More" }).click();
  }
  await more.click();
  const menu = page.getByRole("menu", { name: "More" });
  await expect(menu.getByRole("menuitem")).toHaveText(["Scheduled", "ExploreBeta", "Edit sidebar…"]);
  // A second click closes it, as in Claude.
  await more.click();
  await expect(menu).toHaveCount(0);

  // Opening one from More keeps it in the list while you're there.
  await more.click();
  await menu.getByRole("menuitem", { name: /Explore/ }).click();
  await expect(primary.filter({ hasText: /^ExploreBeta$/ })).toHaveClass(/selected/);
  await primary.filter({ hasText: /^Projects$/ }).click();
  await expect(primary.filter({ hasText: /^ExploreBeta$/ })).toHaveCount(0);

  // Edit sidebar: show Scheduled, hide Plugins. Search, Projects and Your library can't be hidden.
  await more.click();
  await menu.getByRole("menuitem", { name: "Edit sidebar…" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit sidebar" });
  await expect(dialog.getByRole("switch")).toHaveCount(4);
  await expect(dialog.locator("li", { hasText: "Projects" })).toContainText("Always shown");
  await dialog.getByRole("switch", { name: "Show Scheduled in the sidebar" }).click();
  await dialog.getByRole("switch", { name: "Show Plugins in the sidebar" }).click();
  await expect(primary).toHaveText(["New", "Search", "Projects", "Your library", "Scheduled", "Ditto Duet", "More"]);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);
  await more.click();
  await expect(menu.getByRole("menuitem")).toHaveText(["ExploreBeta", "Plugins", "Edit sidebar…"]);
  await page.keyboard.press("Escape");

  // Right-click moves one to More; the choice is saved.
  await primary.filter({ hasText: /^Ditto Duet$/ }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to More" }).click();
  await expect(primary).toHaveText(["New", "Search", "Projects", "Your library", "Scheduled", "More"]);
  await expect
    .poll(async () =>
      page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").settings?.sidebarHidden),
    )
    .toEqual(["explore", "plugins", "duo"]);
  await page.reload();
  await expect(primary).toHaveText(["New", "Search", "Projects", "Your library", "Scheduled", "More"]);

  // Reset puts Claude's default back: everything shows, so More goes away.
  await primary.filter({ hasText: /^Search$/ }).click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Move to More" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Edit sidebar…" }).click();
  await dialog.getByRole("button", { name: "Reset to default" }).click();
  await expect(primary).toHaveText([
    "New",
    "Search",
    "Projects",
    "Your library",
    "Scheduled",
    "Ditto Duet",
    "ExploreBeta",
    "Plugins",
  ]);
});

test("The Chat and Code switch slides a glass pill between them, like Apple's", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const modes = page.getByRole("group", { name: "Mode" });
  const pill = () => modes.evaluate((el) => getComputedStyle(el, "::before").transform);
  await expect.poll(pill).toBe("matrix(1, 0, 0, 1, 0, 0)");
  // The pill moves with a spring rather than jumping.
  expect(await modes.evaluate((el) => getComputedStyle(el, "::before").transitionProperty)).toBe("transform");
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await expect.poll(pill).toBe("matrix(1, 0, 0, 1, 34, 0)");
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect.poll(pill).toBe("matrix(1, 0, 0, 1, 0, 0)");
});

test("Hiding the sidebar leaves its button where it was, and the account row is Claude's size", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  for (const place of ["Chat", "Code"]) {
    await page.getByRole("button", { name: place, exact: true }).click();
    const shown = await page.getByRole("button", { name: "Hide sidebar", exact: true }).boundingBox();
    await page.getByRole("button", { name: "Hide sidebar", exact: true }).click();
    const hidden = await page.getByRole("button", { name: "Show sidebar", exact: true }).boundingBox();
    expect(hidden!.x).toBe(shown!.x);
    expect(hidden!.y).toBe(shown!.y);
    await page.getByRole("button", { name: "Show sidebar", exact: true }).click();
  }
  // Compact like Claude's: a small photo on a row about 44px tall.
  const foot = page.locator(".sidebar-foot").first();
  expect((await foot.boundingBox())!.height).toBeLessThanOrEqual(46);
  expect((await foot.locator(".user-avatar").first().boundingBox())!.width).toBeLessThanOrEqual(22);
});

test("Chat and Code fit inside the sidebar even at its narrowest, in both places", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  const modes = page.getByRole("group", { name: "Mode" });
  for (const place of ["Chat", "Code"]) {
    await modes.getByRole("button", { name: place, exact: true }).click();
    // Drag the sidebar as narrow as it goes.
    const divider = page.getByRole("separator", { name: "Resize sidebar" });
    await divider.focus();
    for (let i = 0; i < 30; i++) await page.keyboard.press("ArrowLeft");
    const side = (await page.locator(".sidebar").boundingBox())!;
    expect(side.width).toBeLessThanOrEqual(257);
    const code = (await modes.getByRole("button", { name: "Code", exact: true }).boundingBox())!;
    expect(code.x + code.width).toBeLessThanOrEqual(side.x + side.width - 6);
  }
});

test("The Chat mark is one plain bubble while in Chat and two bubbles from Code, like Claude's", async ({ page }) => {
  await workspace(page);
  const chat = page.getByRole("group", { name: "Mode" }).getByRole("button", { name: "Chat", exact: true });
  await chat.click();
  await expect(chat.locator("svg[data-plain]")).toHaveCount(1);
  await expect(chat.locator("svg path")).toHaveCount(1);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await expect(chat.locator("svg[data-plain]")).toHaveCount(0);
  await expect(chat.locator("svg path")).toHaveCount(2);
});
