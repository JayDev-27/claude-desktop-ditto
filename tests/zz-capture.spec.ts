import { test, expect } from "@playwright/test";
import { workspace, openWorkspacePage } from "./mock";
const out = (n: string) =>
  "/private/tmp/claude-501/-Users-jatin-Projects-codex-claude-desktop/1fd5bf01-275b-4709-aae0-4353e54fd168/scratchpad/cap/" +
  n;
test.use({ viewport: { width: 1000, height: 580 }, deviceScaleFactor: 2 });
test("capture duo", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({
        version: 1,
        mode: "chat",
        settings: { fullName: "Jatin" },
        duo: { name: "Miso", pet: "miso", checkEvery: 0, tasks: [], approvals: [], channels: [], notes: [], rules: {} },
      }),
    );
  });
  await workspace(page);
  await page.locator(".sidebar nav").getByRole("button", { name: "Miso", exact: true }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: out("d-feed.png") });
  await page.getByRole("button", { name: "Tasks" }).first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("d-tasks.png") });
  await page.getByRole("button", { name: "Make" }).first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("d-make.png") });
  await page.getByRole("button", { name: "Everything" }).first().click();
  await page.getByRole("button", { name: "Task panel" }).first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("d-activity.png") });
});
test("capture collapsed", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Hide sidebar", exact: true }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("c-chat.png") });
  await page.getByRole("button", { name: "Show sidebar", exact: true }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.getByRole("button", { name: "Hide sidebar", exact: true }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("c-code.png") });
});
test("capture explore", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page
    .locator(".sidebar nav")
    .getByRole("button", { name: /^Explore/ })
    .click();
  await page.waitForTimeout(1200);
  for (let i = 0; i < 6; i++) {
    await page.screenshot({ path: out("e-" + i + ".png") });
    await page.mouse.move(600, 300);
    await page.mouse.wheel(0, 520);
    await page.waitForTimeout(500);
  }
});
test("capture code menus", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({
        version: 1,
        mode: "code",
        threads: [],
        root: "/Users/ada/gone-app",
        projects: ["/sample/workspace", "/Users/ada/Hikari", "/Users/ada/gone-app"],
        settings: { displayName: "Jatin", cloudHosts: [{ name: "devbox", host: "devbox" }] },
      }),
    );
  });
  await page.setViewportSize({ width: 1200, height: 760 });
  await workspace(page);
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("c-home2.png") });
  await page.locator(".environment").getByRole("button").first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("c-folder.png") });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Environment:/ }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("c-runs.png") });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.locator(".usage-ring").first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("c-usage.png") });
});
test("capture titlebar", async ({ page }) => {
  await workspace(page);
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("t-code.png"), clip: { x: 0, y: 0, width: 300, height: 110 } });
  await page.getByRole("button", { name: "Chat", exact: true }).first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("t-chat.png"), clip: { x: 0, y: 0, width: 300, height: 110 } });
  await page.screenshot({ path: out("t-chat-right.png"), clip: { x: 800, y: 0, width: 200, height: 80 } });
});
test("capture delete", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).first().click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("Hi");
  await box.press("Enter");
  await page.waitForTimeout(600);
  await page.locator(".thread-row").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("t-delete.png") });
  console.log(
    "DEL",
    await page.evaluate(() => {
      const b = [...document.querySelectorAll("dialog button")].find((x) => x.textContent === "Delete")!;
      const rules: string[] = [];
      for (const sh of Array.from(document.styleSheets))
        for (const r of Array.from(sh.cssRules) as CSSStyleRule[])
          if (r.selectorText && b.matches(r.selectorText) && /background/.test(r.cssText))
            rules.push(r.cssText.slice(0, 160));
      return b.className + " | " + getComputedStyle(b).backgroundColor + "\n" + rules.join("\n");
    }),
  );
});
test("capture remove project", async ({ page }) => {
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  const row = page.locator(".projectrow", { hasText: "workspace" });
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Remove from sidebar" }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("rm-project.png") });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("rm-project-dark.png") });
});
test("capture duo plugins", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "workspace",
      JSON.stringify({
        version: 1,
        mode: "chat",
        settings: { fullName: "Jatin" },
        duo: { name: "Miso", pet: "miso", checkEvery: 0, tasks: [], approvals: [], channels: [], notes: [], rules: {} },
      }),
    );
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  await page.locator(".sidebar nav").getByRole("button", { name: "Miso", exact: true }).click();
  await page.getByRole("button", { name: "Plugins" }).last().click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: out("dp-sheet.png") });
  await page.getByRole("button", { name: "Close plugins" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("dp-everything.png") });
});
test("capture session panel", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Code").click();
  await b("Open side panel").click();
  await b("Files").click();
  await b("Choose a project folder").click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("What is the test command?");
  await b("Send message").click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: out("sp-files.png") });
  await page.locator(".inspector").getByRole("button").first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("sp-home.png") });
});
test("capture code composer", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Code").click();
  await b("Open side panel").click();
  await b("Files").click();
  await b("Choose a project folder").click();
  await b("Close project panel").click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("What is the test command?");
  await b("Send message").click();
  await page.waitForTimeout(800);
  await page.locator(".composer").screenshot({ path: out("cc-empty.png") });
  await box.fill("Next");
  await page.locator(".composer").screenshot({ path: out("cc-text.png") });
  await b("Voice options").click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: out("cc-menu.png"), clip: { x: 700, y: 600, width: 740, height: 300 } });
});
test("capture turn changes", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  await page.evaluate(() => {
    (window as any).turnChanges = [
      { path: "src/model.ts", status: "M", add: 10, del: 2 },
      { path: "src/duo.ts", status: "D", add: 0, del: 321 },
      { path: "src/Duo.tsx", status: "A", add: 1465, del: 62 },
      { path: "README.md", status: "M", add: 3, del: 1 },
    ];
  });
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Code").click();
  await b("Open side panel").click();
  await b("Files").click();
  await b("Choose a project folder").click();
  await b("Close project panel").click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("What is the test command?");
  await b("Send message").click();
  await page.waitForTimeout(800);
  await page.locator(".message.assistant").last().hover();
  await page.screenshot({ path: out("turn.png") });
});
test("capture duo feed", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const day = 864e5,
      now = Date.now();
    const m = (id: string, role: string, content: string, at: number, hidden = false) => ({
      id,
      role,
      content,
      at,
      hidden,
    });
    localStorage.setItem(
      "workspace",
      JSON.stringify({
        version: 1,
        mode: "chat",
        settings: { fullName: "Jatin" },
        duo: {
          thread: "duo1",
          name: "Miso",
          pet: "miso",
          checkEvery: 0,
          tasks: [],
          approvals: [],
          channels: [],
          notes: [],
          rules: {},
        },
        threads: [
          {
            id: "duo1",
            title: "Miso",
            mode: "chat",
            root: "",
            at: now - 3 * day,
            duo: "main",
            messages: [
              m("a", "user", "[check-in] look", now - 2 * day, true),
              m(
                "b",
                "assistant",
                "My check-ins here will pause in about a day, since you haven't written here in six days.",
                now - 2 * day,
              ),
              m("c", "user", "[check-in] look", now - 2 * day + 1000, true),
              m(
                "d",
                "assistant",
                "They start again as soon as you send me a message. Nothing else needs you from this midday look.",
                now - 2 * day + 2000,
              ),
              m("e", "user", "[briefing] morning", now - 60_000, true),
              m(
                "f",
                "assistant",
                "**Good morning, Jatin**\n\nHikari's core is ready for its next session, and it's the one project I'd keep your focus on today.\n\n- **Start the next Hikari core session**\n  Your Hikari session merged one more change yesterday and closed.\n\nConnect the apps you use for work, and I can flag what needs your attention in them. To get started, tell me which ones you use.",
                now - 50_000,
              ),
            ],
          },
        ],
      }),
    );
  });
  await workspace(page);
  await page.locator(".sidebar nav").getByRole("button", { name: "Miso", exact: true }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: out("d-feed2.png") });
});

test("capture context report", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await page.addInitScript(() => {
    (window as any).claudeAuth = { loggedIn: true, authMethod: "claude.ai", subscriptionType: "pro" };
    const raw = localStorage.getItem("workspace");
    if (!raw || sessionStorage.getItem("account-set")) return;
    const s = JSON.parse(raw);
    s.settings.engine = "claude";
    s.settings.claudeInference = "account";
    localStorage.setItem("workspace", JSON.stringify(s));
    sessionStorage.setItem("account-set", "1");
  });
  await page.reload();
  await page.evaluate(() => {
    (window as any).contextReport = {
      used: 344500,
      total: 1000000,
      categories: [
        { label: "Messages", tokens: 272400 },
        { label: "MCP tools", tokens: 32100 },
        { label: "System tools", tokens: 15300 },
        { label: "System prompt", tokens: 11500 },
        { label: "Skills", tokens: 10000 },
        { label: "Autocompact buffer", tokens: 33000 },
        { label: "Free space", tokens: 621000 },
        { label: "MCP tools (deferred)", tokens: 504300 },
      ],
      lists: [
        {
          title: "Skills",
          items: [
            { name: "review", detail: "User", tokens: 50 },
            { name: "qa", detail: "User", tokens: 40 },
          ],
        },
      ],
    };
  });
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Open side panel").click();
  await b("Files").click();
  await b("Choose a project folder").click();
  await b("Close project panel").click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Custom usage check on my login");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Done on the custom model.")).toBeVisible();
  await page.getByRole("button", { name: /Session usage, context/ }).click();
  const context = page.getByRole("dialog", { name: "Context" });
  await expect(context).toContainText("34% used");
  await expect(context).toContainText("344.5K / 1M");
  const parts = context.getByRole("list", { name: "Context breakdown" });
  await expect(parts).toContainText("MCP tools32.1K3.2%");
  await expect(parts).toContainText("Autocompact buffer33K3.3%");
  await expect(parts).toContainText("MCP tools (deferred)504.3K—");
  // It branches off the session without saving, so the report never enters it.
  const asked = await page.evaluate(() => (window as any).contextAsked.at(-1));
  expect(asked.session).toBe("custom-session");
  await context.getByRole("button", { name: /Skills/ }).click();
  await expect(context.getByRole("list", { name: "Skills" })).toContainText("review");
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("ctx-report.png") });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Usage limits, 60% used" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("plan-limits.png"), clip: { x: 0, y: 380, width: 640, height: 200 } });
});
test("capture more menu", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("more.png"), clip: { x: 0, y: 0, width: 620, height: 520 } });
});
test("capture code home menus", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("code-home.png") });
  await page.getByRole("button", { name: "Environment: Local" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("runs-on.png") });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Select folder" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("folder-menu.png") });
});
test("capture chat top", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("chat-top.png"), clip: { x: 0, y: 0, width: 1440, height: 80 } });
});
test("capture explore now", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page
    .locator(".sidebar nav")
    .getByRole("button", { name: /Explore/ })
    .click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: out("explore-now.png") });
  await page.locator(".three-spotlight").scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.screenshot({ path: out("explore-mosaic.png") });
});
test("capture mode slide", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(700);
  const clip = { x: 0, y: 0, width: 460, height: 260 };
  await page.screenshot({ path: out("slide-0.png"), clip });
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(120);
  await page.screenshot({ path: out("slide-1.png"), clip });
  await page.waitForTimeout(700);
  await page.screenshot({ path: out("slide-2.png"), clip });
});
test("probe mode slide", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(700);
  const xs = await page.evaluate(async () => {
    const read = () => getComputedStyle(document.querySelector(".title-row .title-modes")!, "::before").transform;
    const out: string[] = [read()];
    (document.querySelector('.title-modes [aria-label="Code"]') as HTMLElement).click();
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 60));
      out.push(read());
    }
    return out;
  });
  console.log(xs.join(" | "));
});
test("capture batch panels", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Open side panel").click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("b-panel.png") });
  const sim = page.getByRole("button", { name: /iOS Simulator/ }).first();
  if (await sim.count()) {
    await sim.click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: out("b-sim.png") });
    await b("Back to side panel")
      .click()
      .catch(() => {});
  }
  await page
    .getByRole("button", { name: /^Browser/ })
    .first()
    .click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: out("b-browser.png") });
  await page.evaluate(() => (window as any).fire("menu-action", { id: "settings", to: "main" }));
  await page.waitForTimeout(500);
  await page
    .getByRole("button", { name: "Appearance" })
    .first()
    .click()
    .catch(() => {});
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("b-settings.png") });
});
