import { test, expect } from "@playwright/test";
import zlib from "node:zlib";
import { onEngine, openWorkspacePage, setEngine, workspace, openSettings } from "./mock";

// Exercise the renderer through its normal controls. Native provider, filesystem,
// MCP, and terminal checks run separately on macOS.
test("conversation survives restart, can be found, pinned, archived and restored", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  // Right-click opens the same session menu as the options button.
  await page.locator(".thread-row", { hasText: "Show a greeting" }).click({ button: "right" });
  // Chats are starred, as in Claude.
  await page.getByRole("menuitem", { name: "Star", exact: true }).click();
  await expect(page.getByText("Starred", { exact: true })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").threads?.[0]?.pinned))
    .toBe(true);
  await page.reload();
  await openWorkspacePage(page, "Search");
  await page.getByRole("dialog").getByRole("button", { name: "Chats", exact: true }).click();
  const find = page.getByPlaceholder("Search titles and messages");
  await find.fill("Hello, Ditto!");
  // Chats read as chats, with when they were last used; Enter opens the highlighted one, as in Claude.
  await expect(page.getByRole("dialog").getByRole("button", { name: /Show a greeting/ })).toContainText("Chat · ");
  await find.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Options for Show a greeting" }).first().click();
  await page.getByRole("menuitem", { name: "Archive", exact: true }).click();
  await openSettings(page);
  await page.getByRole("button", { name: "Archived chats", exact: true }).click();
  await page.getByRole("button", { name: "Unarchive", exact: true }).click();
  await expect(page.getByText("No archived chats.")).toBeVisible();
});
test("project edit requires diff review and continues with the tool result", async ({ page }) => {
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await setEngine(page, "direct");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Edit the greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.getByRole("button", { name: "Review proposed edit" }).click();
  await expect(page.getByRole("dialog").locator(".diff .remove", { hasText: "Original" })).toBeVisible();
  // Like Claude Code's diff: the change counts beside the path.
  await expect(page.getByRole("dialog").locator(".diff-stats")).toHaveText("+1−1");
  expect(await page.evaluate(() => (window as any).applied)).toBeUndefined();
  await page.getByRole("button", { name: "Apply edit", exact: true }).click();
  await expect(page.getByText("Tool result added")).toBeVisible();
  await expect(page.getByText("Edited welcome.txt")).toBeVisible();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  expect(await page.evaluate(() => (window as any).applied.after)).toBe("Hello, Ditto!\n");
});
test("skills, artifacts, appearance and pets are accessible from the workspace", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await openWorkspacePage(page, "Plugins");
  await page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: "Writing partner" }) })
    .getByRole("button", { name: "Use skill" })
    .click();
  await expect(page.getByRole("button", { name: "Writing partner" })).toBeVisible();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Hello");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await openWorkspacePage(page, "Artifacts");
  await page.getByRole("button", { name: /python/i }).click();
  await expect(page.getByRole("dialog").locator(".artifact-code code")).toContainText("Hello, Ditto!");
  await page.getByRole("button", { name: "Close dialog" }).click();
  await openSettings(page);
  await page.getByRole("button", { name: "Mini & Pets", exact: true }).click();
  await page.getByRole("button", { name: "ember", exact: true }).click();
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await page.getByRole("button", { name: "Light", exact: true }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("button", { name: "Play with ember" })).toBeVisible();
});

test("Codex receives a plan-mode session and a user approval", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await setEngine(page, "codex");
  await page.getByRole("button", { name: "Workspace edits", exact: true }).click();
  await page.getByRole("menu", { name: "Codex mode" }).getByRole("menuitem", { name: /^Plan/ }).click();
  await expect(page.getByRole("button", { name: "Plan", exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Inspect the project");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Allow Project access?")).toBeVisible();
  expect(await page.evaluate(() => (window as any).agentTurn.engine)).toBe("codex");
  expect(await page.evaluate(() => (window as any).agentTurn.planOnly)).toBe(true);
  await page.getByRole("button", { name: "Allow once" }).click();
  await expect(page.getByText("Codex finished.")).toBeVisible();
  expect(await page.evaluate(() => (window as any).decision.allow)).toBe(true);
  await page.getByRole("button", { name: "Session usage" }).click();
  await page.getByRole("dialog", { name: "Context" }).getByRole("button", { name: "Session usage details" }).click();
  await expect(page.getByRole("dialog", { name: "Session usage" }).getByText("150 tokens")).toBeVisible();
});
test("switching an open companion updates the floating window", async ({ page }) => {
  await workspace(page);
  await openSettings(page);
  await page.getByRole("button", { name: "Mini & Pets", exact: true }).click();
  await page.getByRole("button", { name: "miso", exact: true }).click();
  await page.getByRole("button", { name: "Pop out" }).click();
  await page.getByRole("button", { name: "ember", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).activePet)).toBe("ember");
  await page.evaluate(() => (window as any).fire("pet-selection", "rivets"));
  await expect.poll(() => page.evaluate(() => (window as any).activePet)).toBe("rivets");
  const size = page.getByRole("slider", { name: "Desktop pet size", exact: true });
  await size.press("End");
  await expect(size).toHaveValue("118");
  await expect.poll(() => page.evaluate(() => (window as any).emitted["pet-size"])).toBe(118);
  await page.getByRole("button", { name: "Reset size", exact: true }).click();
  await expect(size).toHaveValue("92");
  await expect.poll(() => page.evaluate(() => (window as any).emitted["pet-size"])).toBe(92);
  await page.getByRole("button", { name: "Reset position", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).petWindowCalls)).toContain("pet_reset_position");
  await page.getByRole("button", { name: "Hide companion" }).click();
  await expect.poll(() => page.evaluate(() => (window as any).activePet)).toBe("none");
});

test("the floating picker switches pets and opens the main pet settings", async ({ page }) => {
  await page.setViewportSize({ width: 220, height: 210 });
  await workspace(page);
  await page.goto("/?pet=bookmark");
  const change = page.getByRole("button", { name: "Choose desktop pet", exact: true });
  await change.focus();
  await change.press("Enter");
  const picker = page.getByRole("region", { name: "Choose desktop pet" });
  const bookmark = picker.getByRole("button", { name: "Bookmark", exact: true });
  await expect(bookmark).toHaveAttribute("aria-pressed", "true");
  await expect(bookmark).toBeFocused();
  await page.evaluate(() => (window as any).fire("pet-catalog", [{ id: "made-juniper1", name: "Juniper" }]));
  await expect(picker.getByRole("button", { name: "Juniper", exact: true })).toBeVisible();
  await picker.getByRole("button", { name: "Thimble", exact: true }).click();
  expect(await page.evaluate(() => (window as any).desktopPetChoice)).toBe("thimble");
  await expect(page.getByRole("button", { name: "Play with Thimble", exact: true })).toBeVisible();
  await expect(change).toBeFocused();
  await change.press("Enter");
  await expect(picker.getByRole("button", { name: "Thimble", exact: true })).toHaveAttribute("aria-pressed", "true");
  await picker.getByRole("button", { name: "Pet settings", exact: true }).click();
  expect(await page.evaluate(() => (window as any).openedPetSettings)).toBe(true);
  await expect(picker).toHaveCount(0);
});

test("the desktop pet redraws at the chosen size and saves placement after dragging", async ({ page }) => {
  await page.setViewportSize({ width: 220, height: 210 });
  await workspace(page);
  await page.goto("/?pet=bookmark");
  const pet = page.getByRole("button", { name: "Play with Bookmark", exact: true });
  await expect(pet).toHaveCSS("width", "92px");
  await page.evaluate(() => {
    (window as any).fire("pet-size", 108);
    (window as any).fire("tauri://move", { x: -500, y: 300 });
    (window as any).fire("tauri://move", { x: -470, y: 300 });
  });
  await expect(pet).toHaveCSS("width", "108px");
  await expect.poll(() => page.evaluate(() => (window as any).petWindowCalls)).toEqual(["pet_remember_position"]);
  await pet.press("ArrowUp");
  await expect.poll(() => page.evaluate(() => (window as any).petMoveDirection)).toBe("up");
  const close = page.getByRole("button", { name: "Close companion", exact: true });
  await close.focus();
  await close.press("Enter");
  await expect.poll(() => page.evaluate(() => (window as any).petWindowCalls)).toContain("pet_hide");
});

test("Code homepage supports narrow windows, project navigation and persistent preferences", async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 680 });
  await workspace(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Code").click();
  await button("Open side panel").click();
  await button("Files").click();
  await button("Choose a project folder").click();
  await expect(button("welcome.txt")).toBeVisible();
  await button("Back to side panel").click();
  await button("Changes").click();
  await expect(page.getByText("diff --git a/welcome.txt b/welcome.txt")).toBeVisible();
  await button("Close project panel").click();
  await page.locator(".instruction-card").hover();
  await button("Dismiss adding instructions").click();
  const divider = page.getByRole("separator", { name: "Resize sidebar" });
  await divider.focus();
  await divider.press("ArrowLeft");
  await expect(divider).toHaveAttribute("aria-valuenow", "264");
  // Claude Code's home box is two rows: the prompt, then + and the voice buttons.
  await expect(page.getByRole("heading", { name: /What’s up next/ })).toBeVisible();
  const box = await page.locator(".composer").boundingBox();
  expect(box!.height).toBeGreaterThan(70);
  expect(box!.height).toBeLessThanOrEqual(110);
  const controls = await page.locator(".environment").boundingBox();
  expect(controls!.y).toBeGreaterThanOrEqual(box!.y + box!.height - 1);
  expect(controls!.x + controls!.width).toBeLessThanOrEqual(740);
  await button("Sort projects").click();
  await button("Name (A to Z)").click();
  // Claude Code keeps Scheduled under More.
  await button("More").click();
  await page.getByRole("menuitem", { name: "Scheduled" }).click();
  await button("Go back").click();
  await expect(page.locator("main > header").getByText("New session", { exact: true })).toBeVisible();
  await button("Go forward").click();
  await expect(page.getByRole("heading", { name: /Scheduled/i }).first()).toBeVisible();
  // The mouse's back and forward buttons do the same.
  const mouseButton = (button: number) =>
    page.evaluate((b) => window.dispatchEvent(new MouseEvent("mouseup", { button: b })), button);
  await mouseButton(3);
  await expect(page.locator("main > header").getByText("New session", { exact: true })).toBeVisible();
  await mouseButton(4);
  await expect(page.getByRole("heading", { name: /Scheduled/i }).first()).toBeVisible();
  await button("Go back").click();
  await openSettings(page);
  await button("Appearance").click();
  await page.getByLabel("Interface font").selectOption("serif");
  await page.getByLabel("Response font").selectOption("mono");
  await page.getByLabel("Transcript width").selectOption("wide");
  await page.getByLabel("Motion", { exact: true }).selectOption("reduce");
  await button("Close dialog").click();
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").settings?.reduceMotion))
    .toBe(true);
  await page.reload();
  await expect(divider).toHaveAttribute("aria-valuenow", "264");
  await expect(page.locator(".instruction-card")).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-response-font", "mono");
  await expect(page.locator("html")).toHaveAttribute("data-transcript-width", "wide");
  await expect(page.locator("html")).toHaveAttribute("data-interface-font", "serif");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
});

test("artifacts keep their versions and preview HTML and SVG live", async ({ page }) => {
  await page.addInitScript(() => {
    const page1 = "<!doctype html>\n<title>Counter</title>\n<button id=b>Count</button>\n<script>let n=0</script>";
    const page2 = page1 + "\n<p>Clicks: 0</p>";
    const messages = [
      { id: "u1", role: "user", content: "Make a counter page" },
      { id: "a1", role: "assistant", content: "Here:\n\n```html\n" + page1 + "\n```" },
      { id: "u2", role: "user", content: "Show the clicks" },
      {
        id: "a2",
        role: "assistant",
        content:
          "Updated:\n\n```html\n" +
          page2 +
          "\n```\n\n```svg\n<svg viewBox='0 0 10 10'><circle r='4' cx='5' cy='5'/></svg>\n```\n\n```python\nprint(1)\n```",
      },
    ];
    const threads = [{ id: "c", title: "Counter", mode: "chat", root: "", at: 1000, messages }];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", threads, settings: {} }));
  });
  await workspace(page);
  await openWorkspacePage(page, "Artifacts");
  // The revised page is one artifact, not two.
  await expect(page.locator(".card.artifact")).toHaveCount(3);
  // The page's card shows the page itself, small and inert, in its own sandbox.
  const thumb = page.locator(".card.artifact", { hasText: "html" }).locator(".art-thumb.page iframe");
  await expect(thumb).toHaveAttribute("src", /^ditto-preview:\/\/localhost\/p\d+$/);
  await expect(thumb).toHaveAttribute("sandbox", "allow-scripts");
  await page.locator(".card.artifact", { hasText: "html" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Version 2 of 2")).toBeVisible();
  await expect(dialog.locator("iframe.artifact-frame")).toHaveAttribute("src", /^ditto-preview:\/\/localhost\/p\d+$/);
  await expect(dialog.locator("iframe.artifact-frame")).toHaveAttribute("sandbox", "allow-scripts allow-modals");
  const previews = () => page.evaluate(() => (window as any).previews as string[]);
  expect((await previews())[0]).toContain("Clicks: 0");
  await dialog.getByRole("button", { name: "Previous version" }).click();
  await expect(dialog.getByText("Version 1 of 2")).toBeVisible();
  await expect.poll(async () => (await previews()).at(-1)).not.toContain("Clicks");
  await expect(dialog.getByRole("button", { name: "Previous version" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Code" }).click();
  await expect(dialog.locator(".artifact-code code")).toContainText("<button id=b>Count</button>");
  await expect(dialog.locator(".artifact-code code")).not.toContainText("Clicks");
  await dialog.getByRole("button", { name: "Close dialog" }).click();

  // SVG previews in a page of its own; code without a preview opens as code.
  await page.locator(".card.artifact", { hasText: "svg" }).click();
  await expect(dialog.locator("iframe.artifact-frame")).toBeVisible();
  expect((await previews()).at(-1)).toMatch(/^<!doctype html>.*<svg viewBox/s);
  await expect(dialog.getByText(/Version \d of/)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await page.locator(".card.artifact", { hasText: "python" }).click();
  await expect(dialog.getByRole("group", { name: "Artifact view" })).toHaveCount(0);
  await expect(dialog.locator(".artifact-code code")).toHaveText("print(1)\n");
});

test("a project opens its own page with chats, instructions and files", async ({ page }) => {
  await page.addInitScript(() => {
    const threads = [
      {
        id: "p1",
        title: "Plan the launch",
        mode: "chat",
        root: "/Users/ada/site",
        at: Date.now() - 3_600_000,
        messages: [],
      },
      {
        id: "p2",
        title: "Fix the header",
        mode: "code",
        root: "/Users/ada/site",
        at: Date.now() - 60_000,
        messages: [],
      },
      { id: "o", title: "Elsewhere", mode: "chat", root: "", at: 1000, messages: [] },
    ];
    localStorage.setItem(
      "workspace",
      JSON.stringify({ version: 1, mode: "chat", threads, projects: ["/Users/ada/site"], settings: {} }),
    );
  });
  await workspace(page);
  await page.evaluate(() => {
    const w = window as any;
    const invoke = w.__TAURI_INTERNALS__.invoke;
    w.__TAURI_INTERNALS__.invoke = async (cmd: string, a: any) => {
      if (cmd === "project_files") return ["index.html", "src/app.ts", "README.md"];
      if (cmd === "read_file") return w.applied?.after ?? "Answer in British English.\n";
      return invoke(cmd, a);
    };
  });
  await openWorkspacePage(page, "Projects");
  await page.locator(".project-card", { hasText: "site" }).click();
  await expect(page.getByRole("heading", { name: "site", level: 1 })).toBeVisible();
  // Newest chat first, and only this project's chats.
  const chats = page.getByRole("region", { name: "Project chats" }).getByRole("button");
  await expect(chats).toHaveText([/Fix the header/, /Plan the launch/]);
  await expect(page.getByRole("region", { name: "Instructions" })).toContainText("Answer in British English.");
  await expect(page.getByRole("region", { name: "Files" })).toContainText("3 files");
  await expect(page.getByRole("region", { name: "Files" })).toContainText("src/app.ts");

  // Edit the instructions from the page.
  await page.getByRole("region", { name: "Instructions" }).getByRole("button", { name: "Edit" }).click();
  await page.getByRole("textbox", { name: "Project instructions" }).fill("Answer briefly.");
  await page.getByRole("button", { name: "Save instructions" }).click();
  await expect(page.getByRole("region", { name: "Instructions" })).toContainText("Answer briefly.");

  // Open a chat, come back, start a new one in the project.
  await chats.filter({ hasText: "Plan the launch" }).click();
  await expect(page.getByRole("heading", { name: "site", level: 1 })).toHaveCount(0);
  await openWorkspacePage(page, "Projects");
  await page.locator(".project-card", { hasText: "site" }).click();
  await page.getByRole("button", { name: "New chat", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "site", level: 1 })).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").root))
    .toBe("/Users/ada/site");

  // A folder Ditto may no longer read says so, with a way to reopen it.
  await page.evaluate(() => {
    const w = window as any;
    const invoke = w.__TAURI_INTERNALS__.invoke;
    w.__TAURI_INTERNALS__.invoke = async (cmd: string, a: any) => {
      if (cmd === "project_files") throw "Reopen this project using the folder picker.";
      return invoke(cmd, a);
    };
  });
  await openWorkspacePage(page, "Projects");
  await page.locator(".project-card", { hasText: "site" }).click();
  await expect(page.getByRole("alert")).toContainText("Reopen this project using the folder picker.");
  await expect(page.getByRole("button", { name: "Reopen folder…" })).toBeVisible();
});

test("a large project's chats get the files that match the question", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({ version: 1, mode: "chat", threads: [], projects: ["/Users/ada/shop"], settings: {} }),
    );
  });
  await workspace(page);
  await page.evaluate(() => {
    const w = window as any;
    const filler = (topic: string) =>
      Array.from({ length: 1500 }, (_, i) => `Line ${i} about ${topic} and nothing in particular.`).join("\n\n");
    const files: Record<string, string> = {
      "docs/shipping.md": filler("shipping"),
      "docs/returns.md": filler("returns"),
      "src/invoices.ts":
        "export function invoiceTotal(lines) {\n  // Invoices add VAT at 20 percent.\n}\n" + filler("totals"),
      "docs/careers.md": filler("careers"),
    };
    const invoke = w.__TAURI_INTERNALS__.invoke;
    w.__TAURI_INTERNALS__.invoke = async (cmd: string, a: any) => {
      if (cmd === "project_files") return Object.keys(files);
      if (cmd === "read_file") return files[a.path] ?? null;
      return invoke(cmd, a);
    };
  });
  await openWorkspacePage(page, "Projects");
  await page.locator(".project-card", { hasText: "shop" }).click();
  await expect(page.getByLabel("Project knowledge")).toContainText("more than fits in one chat");
  await page.getByRole("button", { name: "New chat", exact: true }).last().click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("How is VAT added to invoices?");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).chatBodies?.length ?? 0)).toBeGreaterThan(0);
  const system = await page.evaluate(() => (window as any).chatBodies.at(-1).messages[0].content as string);
  expect(system).toContain("best match the latest message");
  expect(system).toContain("Invoices add VAT at 20 percent.");
  expect(system.length).toBeLessThan(140_000);
  // Every file is still listed by name.
  expect(system).toContain("docs/careers.md");
});

test("A project's PDFs and Word documents are knowledge for its chats, like Claude's", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({ version: 1, mode: "chat", threads: [], projects: ["/Users/ada/shop"], settings: {} }),
    );
  });
  await workspace(page);
  await page.evaluate(() => {
    const w = window as any;
    w.documents = [];
    const invoke = w.__TAURI_INTERNALS__.invoke;
    w.__TAURI_INTERNALS__.invoke = async (cmd: string, a: any) => {
      if (cmd === "project_files") return ["notes.md", "contracts/lease.pdf", "plans/roadmap.docx", "logo.png"];
      if (cmd === "read_file") return a.path === "notes.md" ? "Opening hours are 9 to 5." : null;
      if (cmd === "read_document") {
        w.documents.push(a.path);
        return a.path.endsWith(".pdf") ? "The lease ends in March 2028." : "Launch the shop app in June.";
      }
      return invoke(cmd, a);
    };
  });
  await openWorkspacePage(page, "Projects");
  await page.locator(".project-card", { hasText: "shop" }).click();
  await expect(page.getByLabel("Project knowledge")).toContainText("Chats use all");
  await page.getByRole("button", { name: "New chat", exact: true }).last().click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("When does the lease end?");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).chatBodies?.length ?? 0)).toBeGreaterThan(0);
  const system = await page.evaluate(() => (window as any).chatBodies.at(-1).messages[0].content as string);
  expect(system).toContain("The lease ends in March 2028.");
  expect(system).toContain("Launch the shop app in June.");
  expect(system).toContain("Opening hours are 9 to 5.");
  // Images aren't sent to the document reader.
  expect(await page.evaluate(() => (window as any).documents)).not.toContain("logo.png");
});

test("Add files puts documents into a project's knowledge, like Claude's project page", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({ version: 1, mode: "chat", threads: [], projects: ["/Users/ada/shop"], settings: {} }),
    );
  });
  await workspace(page);
  await page.evaluate(() => {
    const w = window as any;
    const files = ["notes.md"];
    const invoke = w.__TAURI_INTERNALS__.invoke;
    w.__TAURI_INTERNALS__.invoke = async (cmd: string, a: any) => {
      if (cmd === "project_files") return [...files];
      if (cmd === "read_file") return a.path === "notes.md" ? "Opening hours are 9 to 5." : null;
      if (cmd === "read_document") return "The lease ends in March 2028.";
      if (cmd === "add_project_files") {
        w.addedTo = a.root;
        files.push("lease.pdf");
        return ["lease.pdf"];
      }
      return invoke(cmd, a);
    };
  });
  await openWorkspacePage(page, "Projects");
  await page.locator(".project-card", { hasText: "shop" }).click();
  const panel = page.getByRole("region", { name: "Files" }).or(page.locator("section[aria-label=Files]"));
  await expect(panel).toContainText("1 file");
  await panel.getByRole("button", { name: "Add files" }).click();
  await expect(page.getByText("Added lease.pdf")).toBeVisible();
  await expect(panel).toContainText("2 files");
  await expect(panel).toContainText("lease.pdf");
  expect(await page.evaluate(() => (window as any).addedTo)).toBe("/Users/ada/shop");
  // The new document is knowledge for the project's chats right away.
  await page.getByRole("button", { name: "New chat", exact: true }).last().click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("When does the lease end?");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).chatBodies?.length ?? 0)).toBeGreaterThan(0);
  const system = await page.evaluate(() => (window as any).chatBodies.at(-1).messages[0].content as string);
  expect(system).toContain("The lease ends in March 2028.");
});

test("an artifact template opens in the Code composer for editing before sending", async ({ page }) => {
  await workspace(page);
  await openWorkspacePage(page, "Artifacts");
  await page.getByRole("button", { name: "Templates", exact: true }).click();
  await page.getByRole("button", { name: "Project brief" }).click();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue(/Write a project brief/);
  await expect(page.locator(".engine-picker")).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).agentTurn)).toBeUndefined();
});

test("workspace search opens a project and plugin filters switch between skills and connectors", async ({ page }) => {
  await workspace(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await openWorkspacePage(page, "Projects");
  await button("Open folder").click();
  await openWorkspacePage(page, "Search");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByPlaceholder("Search titles and messages").fill("workspace");
  await dialog.getByRole("button", { name: /sample\/workspace/ }).click();
  await expect(page.locator(".environment")).toContainText("workspace");
  await openWorkspacePage(page, "Plugins");
  await button("Connectors").click();
  await expect(page.locator(".connector-featured")).toContainText("GitHub");
  await button("Skills").click();
  await expect(page.getByRole("heading", { name: "Writing partner" })).toBeVisible();
});

test("Claude Code browser tabs navigate and share the side panel with project tools", async ({ page }) => {
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.getByRole("button", { name: "Open side panel" }).click();
  const address = page.getByRole("textbox", { name: "Page URL" });
  await expect(address).toBeHidden();
  await page.getByRole("button", { name: "Browser", exact: true }).click();
  await expect(address).toBeVisible();
  await address.fill("example.com");
  await page.getByRole("button", { name: "Go to address" }).click();
  await expect(address).toHaveValue("https://example.com");
  await address.fill("file:///etc/passwd");
  await page.getByRole("button", { name: "Go to address" }).click();
  await expect(page.getByText("Only HTTP or HTTPS.")).toBeVisible();
  await address.fill("https://example.com");
  await page.getByRole("button", { name: "Go to address" }).click();
  await expect(page.getByRole("button", { name: "Back", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "New tab" }).click();
  await expect(page.getByRole("textbox", { name: "Page URL" })).toHaveValue("");
  await page.locator(".browser-tab-select").filter({ hasText: "example.com" }).click();
  await expect(page.getByRole("textbox", { name: "Page URL" })).toHaveValue("https://example.com");
  await page.getByRole("button", { name: "Back to side panel" }).click();
  await expect(address).toBeHidden();
  await page.getByRole("button", { name: "Browser", exact: true }).click();
  await expect(address).toHaveValue("https://example.com");
  expect(
    await page.evaluate(() =>
      ((window as any).browserCalls as any[]).some(
        (v) => v.operation === "open" && v.address === "https://example.com",
      ),
    ),
  ).toBe(true);
  expect(
    await page.evaluate(() =>
      ((window as any).browserCalls as any[]).some((v) => v.operation === "layout" && v.width > 0),
    ),
  ).toBe(true);
  expect(
    await page.evaluate(() =>
      ((window as any).browserCalls as any[]).some(
        (v) => v.operation === "navigate" && v.address === "https://example.com",
      ),
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Back to side panel" }).click();
  await expect(page.getByRole("button", { name: "Changes", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Changes", exact: true }).click();
  await expect(page.getByText("diff --git a/welcome.txt b/welcome.txt")).toBeVisible();
});

test("Changes commits to a new branch, pushes and opens a pull request", async ({ page }) => {
  await workspace(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Code").click();
  await button("Open side panel").click();
  await button("Files").click();
  await button("Choose a project folder").click();
  await button("Back to side panel").click();
  await button("Changes").click();
  const git = page.getByRole("region", { name: "Git" });
  await expect(git).toContainText("main");
  // On the default branch, Commit offers a new branch first.
  await git.getByRole("button", { name: "Commit", exact: true }).click();
  const commit = page.getByRole("form", { name: "Commit changes" });
  await expect(commit.getByRole("checkbox", { name: "Commit to a new branch" })).toBeChecked();
  await expect(commit.getByRole("button", { name: "Commit 1 file" })).toBeDisabled();
  await commit.getByRole("textbox", { name: "Commit message" }).fill("Greet visitors");
  await commit.getByRole("textbox", { name: "Branch name" }).fill("ditto/greeting");
  await commit.getByRole("button", { name: "Commit 1 file" }).click();
  await expect(page.getByText("Committed 1 file to ditto/greeting")).toBeVisible();
  await expect(git).toContainText("ditto/greeting");
  // Not pushed yet, so Create PR is offered (it pushes first).
  await git.getByRole("button", { name: "Create PR" }).click();
  const pr = page.getByRole("form", { name: "Create pull request" });
  await expect(pr.getByRole("textbox", { name: "Pull request title" })).toHaveValue("greeting");
  await pr.getByRole("textbox", { name: "Pull request title" }).fill("Greet visitors");
  await pr.getByRole("checkbox", { name: "Open as a draft" }).check();
  await pr.getByRole("button", { name: "Push and create PR into main" }).click();
  await expect(page.getByText("Pull request created")).toBeVisible();
  const chip = git.getByRole("button", { name: "Pull request 42" });
  await expect(chip).toContainText("#42 Greet visitors");
  await expect(chip).toContainText("Draft");
  await expect(chip.getByLabel("Checks")).toContainText("1 running");
  await expect(chip.getByLabel("Checks")).toContainText("2 passed");
  await expect(git.getByRole("button", { name: "Push" })).toHaveCount(0);
  const calls = await page.evaluate(() => (window as any).gitCalls);
  expect(calls[0]).toEqual([
    "commit",
    expect.objectContaining({ message: "Greet visitors", branch: "ditto/greeting" }),
  ]);
  expect(calls[1]).toEqual(["pr", expect.objectContaining({ title: "Greet visitors", draft: true })]);

  // A folder that isn't a repository says so instead of showing buttons.
  await page.evaluate(() => ((window as any).gitError = "This folder isn't a Git repository."));
  await button("Back to side panel").click();
  await button("Changes").click();
  await expect(page.getByText("This folder isn't a Git repository.")).toBeVisible();
});

test("Auto-fix sends a pull request's failing checks to its session once", async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    const w = window as any;
    w.git = {
      branch: "ditto/greeting",
      default_branch: "main",
      upstream: "origin/ditto/greeting",
      ahead: 0,
      behind: 0,
      changes: 0,
      remote: true,
      gh: true,
      pr: {
        number: 42,
        url: "https://github.com/ada/site/pull/42",
        title: "Greet visitors",
        state: "OPEN",
        draft: false,
        checks: { passed: 2, failed: 1, pending: 0 },
        comments: 1,
      },
    };
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({
        version: 1,
        mode: "code",
        root: "/sample/workspace",
        projects: ["/sample/workspace"],
        active: "t1",
        threads: [
          {
            id: "t1",
            title: "Greeting",
            mode: "code",
            root: "/sample/workspace",
            at: 1000,
            messages: [
              { id: "u1", role: "user", content: "Add a greeting" },
              { id: "a1", role: "assistant", content: "Done." },
            ],
          },
        ],
        settings: {},
      }),
    );
  });
  await workspace(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.getByText("Greeting", { exact: true }).first().click();
  await button("Open side panel").click();
  await button("Changes").click();
  const git = page.getByRole("region", { name: "Git" });
  await git.getByRole("switch", { name: "Auto-fix" }).check();
  await expect(page.getByText("Auto-fix is on")).toBeVisible();
  await page.clock.runFor(61_000);
  await expect(page.getByText(/Auto-fix is sending the failures to “Greeting”/)).toBeVisible();
  await expect(
    page.locator("article.message.user", { hasText: "Auto-fix: the checks on pull request #42 failed" }),
  ).toBeVisible();
  const autoFix = () => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").threads[0].autoFix);
  await expect.poll(autoFix).toMatchObject({ on: true, tries: 1 });
  // The same failures aren't sent twice.
  await page.clock.runFor(61_000);
  await expect(page.locator("article.message.user", { hasText: "Auto-fix:" })).toHaveCount(1);
  // A new review comment is sent too; the one already there wasn't.
  await page.evaluate(() => ((window as any).git.pr.comments = 2));
  await page.clock.runFor(61_000);
  await expect(page.getByText(/New review comments on #42/)).toBeVisible();
  await expect(
    page.locator("article.message.user", { hasText: "Auto-fix: there are new review comments" }),
  ).toBeVisible();
  await expect.poll(autoFix).toMatchObject({ comments: 2 });
  // Merged: Auto-fix turns itself off.
  await page.evaluate(() => ((window as any).git.pr.state = "MERGED"));
  await page.clock.runFor(61_000);
  await expect(page.getByText("Auto-fix is off: #42 is merged")).toBeVisible();
  await expect.poll(autoFix).toBeUndefined();
});

test("Research searches the web, reads pages and answers with sources", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Add context" }).click();
  await page.getByRole("menuitemcheckbox", { name: /^Research/ }).click();
  await expect(page.getByRole("button", { name: "Research on. Turn off" })).toBeVisible();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("What changed in Kokoro this year?");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Kokoro added British voices [1].")).toBeVisible();
  // Ditto ran the search and the page read itself, then the model answered.
  expect(await page.evaluate(() => (window as any).webCalls)).toEqual([
    ["search", "Kokoro TTS 2026"],
    ["fetch", "https://kokoro.example/news"],
  ]);
  const bodies = await page.evaluate(() => (window as any).chatBodies);
  expect(bodies).toHaveLength(3);
  expect(bodies[0].messages[0].content).toContain("Research mode is on");
  expect(
    bodies[2].messages
      .filter((m: any) => m.role === "tool")
      .map((m: any) => m.content)
      .join(),
  ).toContain("This year Kokoro added British English voices.");
  const steps = page.getByRole("list", { name: "Web steps" });
  await expect(steps.first()).toContainText("Searched “Kokoro TTS 2026”");
  await expect(steps.nth(1)).toContainText("Read kokoro.example");
  await expect(page.getByText("Tool result added")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Kokoro news" })).toBeVisible();
  // No review buttons for web steps, and the composer is free.
  await expect(page.getByRole("button", { name: /Review/ })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toBeEnabled();

  // A Brave Search key can be saved in Settings.
  await openSettings(page);
  await page.getByRole("button", { name: "Desktop app", exact: true }).click();
  await page.getByRole("textbox", { name: "Brave Search API key" }).fill("brave-test-key");
  await page.getByRole("button", { name: "Save search key" }).click();
  await expect(page.getByText("Web search and Research use Brave Search with your key.")).toBeVisible();
  expect(await page.evaluate(() => (window as any).searchKey)).toBe("brave-test-key");
});

test("hold to record inserts local transcription into the draft before sending", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  const recorder = page.getByRole("button", {
    name: "Press and hold to record",
  });
  // Like Claude Code, send shows once there's something to send, right of the mic.
  await expect(page.getByRole("button", { name: "Send message", exact: true })).toBeHidden();
  const draft = page.getByRole("textbox", { name: "Message", exact: true });
  await draft.fill("x");
  const microphoneBox = await recorder.boundingBox();
  const sendBox = await page.getByRole("button", { name: "Send message", exact: true }).boundingBox();
  expect(microphoneBox!.x + microphoneBox!.width).toBeLessThanOrEqual(sendBox!.x);
  await draft.fill("");
  await recorder.dispatchEvent("pointerdown", {
    pointerId: 1,
    isPrimary: true,
    button: 0,
  });
  await expect.poll(() => page.evaluate(() => Boolean((window as any).recordingStarted))).toBe(true);
  await page.locator(".voice-toggle").dispatchEvent("pointerup", {
    pointerId: 1,
    isPrimary: true,
    button: 0,
  });
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue("Make a coding plan");
  expect(await page.evaluate(() => Boolean((window as any).recordingStarted))).toBe(false);
});

test("live dictation shows words while the microphone is held", async ({ page }) => {
  await page.addInitScript(() => ((window as any).liveDictation = true));
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const recorder = page.getByRole("button", { name: "Press and hold to record" });
  await recorder.dispatchEvent("pointerdown", { pointerId: 1, isPrimary: true, button: 0 });
  const live = page.locator(".dictation-live");
  await expect(live).toHaveText("Listening…");
  // The live mode doesn't show the Whisper "release to transcribe" popup.
  await expect(page.getByText("release to transcribe on this Mac")).toHaveCount(0);
  await page.evaluate(() => (window as any).fire("dictation-partial", { owner: null, text: "Make a" }));
  await expect(live).toHaveText("Make a");
  await page.evaluate(() => (window as any).fire("dictation-partial", { owner: null, text: "Make a coding" }));
  await expect(live).toHaveText("Make a coding");
  await page.locator(".voice-toggle").dispatchEvent("pointerup", { pointerId: 1, isPrimary: true, button: 0 });
  await expect(live).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue("Make a coding plan");
});

test("Claude Code harness offers slash commands, skills and plugins and answers questions", async ({ page }) => {
  await onEngine(page, "claude");
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await expect(page.getByRole("button", { name: "Manual", exact: true })).toBeVisible();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("/");
  const menu = page.getByRole("listbox", { name: "Commands" });
  await expect(menu.getByRole("option", { name: /\/tidy/ })).toBeVisible();
  await expect(menu.getByRole("option", { name: /\/kit:lint/ })).toBeVisible();
  await expect(menu.getByRole("option", { name: /\/compact/ })).toBeVisible();
  await box.fill("/li");
  await expect(menu.getByRole("option").first()).toContainText("/kit:lint");
  await box.press("Enter");
  await expect(box).toHaveValue("/kit:lint ");
  await box.pressSequentially("src");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Which format?")).toBeVisible();
  const turn = await page.evaluate(() => (window as any).agentTurn);
  expect(turn.engine).toBe("claude");
  expect(turn.inference).toBe("account");
  expect(turn.prompt).toBe("/kit:lint src");
  expect(turn.permissionMode).toBe("manual");
  await expect(page.getByText("Writing summary.md")).toBeVisible();
  // Claude Code's working line: four dots, what it is doing now, and the time, without "esc to interrupt".
  const working = page.locator(".msg-working");
  await expect(working.locator(".dot-spinner circle")).toHaveCount(4);
  await expect(working.locator(".working-step")).toHaveText(/summary\.md/);
  await expect(working.locator(".verb-meta")).toHaveText(/^\d+s$/);
  await expect(working).not.toContainText("esc to interrupt");
  await page.getByRole("button", { name: /Markdown/ }).click();
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.getByText("Summary written.")).toBeVisible();
  const decision = await page.evaluate(() => (window as any).decision);
  expect(decision.allow).toBe(true);
  expect(decision.input.answers).toEqual({ "Which format?": "Markdown" });
  await expect(page.getByText(/3 turns · 1,000 tokens · \$0\.0123/)).toBeVisible();
  await expect(page.locator(".msg-working")).toHaveCount(0);
  // Tool steps sit between the text they happened between, like Claude.
  const reply = page.locator(".message.assistant").last();
  const order = await reply
    .locator(".reply-text, .tool-steps")
    .evaluateAll((els) => els.map((e) => e.textContent!.trim()));
  expect(order).toEqual([
    "Reading the notes first.",
    "Read a file, ran a command",
    "Now writing the summary.",
    "Wrotesummary.md",
    "Summary written.",
  ]);
  await reply.getByRole("button", { name: "Read a file, ran a command" }).click();
  await expect(reply.locator(".tool-step").filter({ hasText: "notes.md" })).toBeVisible();
  await expect(reply.locator(".tool-step").filter({ hasText: "List the folder" })).toBeVisible();
  // Claude Code's built-ins are all in the menu, and /btw answers on the side.
  const before = await page.locator(".message").count();
  await box.fill("/");
  await expect(menu.getByText("Built-in commands")).toBeVisible();
  await expect(menu.getByText("Skills", { exact: true })).toBeVisible();
  await box.fill("/b");
  await expect(menu.getByRole("option", { name: /\/btw/ })).toBeVisible();
  await box.press("Enter");
  await expect(box).toHaveValue("/btw ");
  await box.pressSequentially("which bundler?");
  await box.press("Enter");
  const side = page.getByRole("dialog", { name: "Side question" });
  await expect(side.getByText("Side answer: it uses Vite.")).toBeVisible();
  const btwTurn = await page.evaluate(() => (window as any).btwTurn);
  expect(btwTurn.session).toBe("claude-session");
  expect(btwTurn.fork).toBe(true);
  expect(btwTurn.permissionMode).toBe("plan");
  await expect(page.locator(".message")).toHaveCount(before);
  await page.keyboard.press("Escape");
  await expect(side).toBeHidden();
  for (const name of [
    "clear",
    "compact",
    "config",
    "copy",
    "export",
    "fork",
    "mcp",
    "memory",
    "plan",
    "rename",
    "resume",
    "skills",
    "status",
  ]) {
    await box.fill("/" + name);
    await expect(menu.getByRole("option", { name: new RegExp("^\\S*/" + name + "\\b") }).first()).toBeVisible();
  }
  // Commands reported by Claude Code at startup join the menu.
  await box.fill("/from");
  await expect(menu.getByRole("option", { name: /\/from-init/ })).toBeVisible();
  // App commands run locally.
  await box.fill("/permissions");
  await box.press("Enter");
  await page.getByRole("menu", { name: "Permission mode" }).getByRole("menuitem", { name: /^Plan/ }).click();
  await expect(page.getByRole("button", { name: "Plan", exact: true })).toBeVisible();
});

test("Claude Code works without signing in by using the selected provider", async ({ page }) => {
  await onEngine(page, "claude");
  await page.addInitScript(() => {
    (window as any).claudeAuth = { loggedIn: false, authMethod: "none" };
  });
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await expect(page.getByText(/Sign in/)).toHaveCount(0);
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Hi");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Which format?")).toBeVisible();
  const turn = await page.evaluate(() => (window as any).agentTurn);
  expect(turn.inference).toBe("provider");
});

test("plugins page lists Claude Code plugins and toggles them", async ({ page }) => {
  await workspace(page);
  await openWorkspacePage(page, "Plugins");
  await page.getByRole("button", { name: "Claude Code", exact: true }).click();
  await expect(page.getByRole("heading", { name: "dormant" })).toBeVisible();
  await page.getByRole("switch", { name: "Enable dormant" }).click();
  expect(await page.evaluate(() => (window as any).pluginToggle)).toEqual({ id: "off@market", enabled: true });
});

test("pets follow the Codex atlas rows for each workspace state", async ({ page }) => {
  await workspace(page);
  await openSettings(page);
  await page.getByRole("button", { name: "Mini & Pets", exact: true }).click();
  await page.getByRole("button", { name: "miso", exact: true }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const pet = page.locator(".workspace-pet .pet");
  await expect(pet).toHaveAttribute("data-state", "idle");
  // It blinks on its own, and each tap starts the next pastime. A blink lasts about
  // 0.2 s, short enough for polling to miss on a busy CI runner, so a
  // MutationObserver records the first one the moment it happens.
  await page.locator(".workspace-pet").evaluate(
    (root) =>
      new Promise<void>((resolve, reject) => {
        const blinking = () => root.querySelector('.pet[data-eyes="blink"]') !== null;
        const timer = setTimeout(() => {
          observer.disconnect();
          reject(new Error("The pet did not blink within 15 s."));
        }, 15_000);
        const observer = new MutationObserver(() => {
          if (!blinking()) return;
          clearTimeout(timer);
          observer.disconnect();
          resolve();
        });
        observer.observe(root, { attributes: true, attributeFilter: ["data-eyes"], subtree: true });
        if (blinking()) {
          clearTimeout(timer);
          observer.disconnect();
          resolve();
        }
      }),
  );
  for (const pastime of ["cooking", "browsing", "reading", "coding", "cooking"]) {
    await pet.dispatchEvent("click");
    await expect(pet).toHaveAttribute("data-state", pastime);
  }
  await expect(pet).toHaveAttribute("data-eyes", "happy");
  await expect(pet).toHaveAttribute("data-state", "idle", { timeout: 9000 });
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Hello");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(pet).toHaveAttribute("data-state", "reading");
});

test("imported Codex v2 pet sheets animate only the frames each row defines", async ({ page }) => {
  await workspace(page);
  await openSettings(page);
  await page.getByRole("button", { name: "Mini & Pets", exact: true }).click();
  const input = page.locator(".pet-import input[type=file]");
  await input.evaluate(async (el: HTMLInputElement) => {
    const canvas = new OffscreenCanvas(1536, 2288);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#c86";
    ctx.fillRect(20, 20, 150, 170);
    const blob = await canvas.convertToBlob({ type: "image/png" });
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "Pip.png", { type: "image/png" }));
    el.files = dt.files;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.getByRole("button", { name: "Pip", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const pet = page.locator(".workspace-pet .pet");
  const sheet = pet.locator(".sprite-sheet");
  await expect(sheet).toHaveCSS("background-size", /800% 1100%/);
  const frames = new Set<string>();
  for (let i = 0; i < 12; i++) {
    frames.add((await pet.getAttribute("data-frame")) ?? "");
    await page.waitForTimeout(90);
  }
  expect([...frames].every((f) => Number(f) < 6)).toBe(true);
  expect(frames.size).toBeGreaterThan(2);
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Hello");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(pet).toHaveAttribute("data-state", "reading");
  await expect(sheet).toHaveCSS("background-position", /% 80%$/);
});

test("home greeting varies and uses the person's name", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const seen = new Set<string>();
  for (let i = 0; i < 8; i++) {
    seen.add((await page.getByRole("heading", { level: 1 }).textContent()) ?? "");
    await page.getByRole("button", { name: "New", exact: true }).click();
  }
  expect(seen.size).toBeGreaterThan(1);
  expect([...seen].some((v) => v.includes("Ada"))).toBe(true);
});

test("sidebar and side panel columns resize in every mode", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const handle = page.getByRole("separator", { name: "Resize sidebar" });
  const sidebar = page.locator("aside.sidebar");
  const before = (await sidebar.boundingBox())!.width;
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + 1, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 81, box.y + 200, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await sidebar.boundingBox())!.width).toBeGreaterThan(before + 60);
  await handle.focus();
  await page.keyboard.press("ArrowLeft");
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "null")?.settings.sidebarWidth ?? 0),
    )
    .toBeGreaterThan(before + 40);
});

test("built-in pets type on a laptop in Code and cook in Chat", async ({ page }) => {
  await onEngine(page, "claude");
  await workspace(page);
  await openSettings(page);
  await page.getByRole("button", { name: "Mini & Pets", exact: true }).click();
  await page.getByRole("button", { name: "ember", exact: true }).click();
  const preview = page.locator(".pet-preview .pet");
  await expect(preview).toHaveAttribute("data-state", "coding");
  await page.getByRole("group", { name: "Preview animation" }).getByRole("button", { name: "Cooking" }).click();
  await expect(preview).toHaveAttribute("data-state", "cooking");
  const frames = new Set<string>();
  for (let i = 0; i < 8; i++) {
    frames.add((await preview.getAttribute("data-frame")) ?? "");
    await page.waitForTimeout(80);
  }
  expect(frames.size).toBeGreaterThan(3);
  await page.getByRole("button", { name: "Close dialog" }).click();
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Write code");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Which format?")).toBeVisible();
  // Waiting on a question takes priority over the coding animation.
  await expect(page.locator(".workspace-pet .pet")).toHaveAttribute("data-state", "waiting");
});

test("session menu renames, marks unread, forks and deletes like Claude", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  const row = page.locator(".thread-row", { hasText: "Show a greeting" });

  // Rename inline from the context menu.
  await row.click({ button: "right" });
  const menu = page.getByRole("menu", { name: /Session options/ });
  await expect(menu.getByRole("menuitem")).toContainText([
    "Star",
    "Rename",
    "Mark as unread",
    "Fork chat",
    "Copy",
    "Export transcript",
    "Archive",
    "Delete",
  ]);
  await menu.getByRole("menuitem", { name: "Rename" }).click();
  const field = page.getByRole("textbox", { name: "Rename Show a greeting" });
  await field.fill("Greeting ideas");
  await field.press("Enter");
  const renamed = page.locator(".thread-row", { hasText: "Greeting ideas" });
  await expect(renamed).toBeVisible();
  await expect(page.locator("header .header-title")).toHaveText("Greeting ideas");

  // Escape cancels a rename.
  await renamed.locator("button").first().dblclick();
  await page.getByRole("textbox", { name: "Rename Greeting ideas" }).fill("Nope");
  await page.keyboard.press("Escape");
  await expect(renamed).toBeVisible();

  // Mark unread shows the dot; opening the session clears it.
  await renamed.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Mark as unread" }).click();
  await expect(renamed.getByLabel("Unread")).toBeVisible();
  await renamed.click({ button: "right" });
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await renamed.locator("button").first().click();
  await expect(renamed.getByLabel("Unread")).toHaveCount(0);

  // Fork copies the conversation into a new session.
  await page.getByRole("button", { name: "Options for Greeting ideas" }).click();
  await page.getByRole("menuitem", { name: "Fork chat" }).click();
  const fork = page.locator(".thread-row", { hasText: "Greeting ideas (fork)" });
  await expect(fork).toBeVisible();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();

  // Cmd+Shift+[ / ] move between sessions.
  await page.keyboard.press("Meta+Shift+BracketRight");
  await expect(page.locator("header .header-title")).toHaveText("Greeting ideas");

  // Delete asks first, then removes the session for good.
  await fork.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete chat?" });
  await expect(confirm).toContainText("can't be undone");
  // Like Claude's: no close button, and Delete (not the dialog's X) has focus.
  await expect(confirm.getByRole("button", { name: "Close dialog" })).toHaveCount(0);
  await expect(confirm.getByRole("button", { name: "Delete" })).toBeFocused();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(fork).toBeVisible();
  await fork.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("dialog", { name: "Delete chat?" }).getByRole("button", { name: "Delete" }).click();
  await expect(fork).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").threads?.map((t: any) => t.title)),
    )
    .toEqual(["Greeting ideas"]);
  // And it stays deleted after Ditto reloads.
  await page.reload();
  await expect(page.locator(".thread-row", { hasText: "Greeting ideas" })).toBeVisible();
  await expect(fork).toHaveCount(0);

  // Cmd+/ lists the keyboard shortcuts.
  await page.keyboard.press("Meta+/");
  const keys = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(keys).toContainText("Close session");
  await expect(keys).toContainText("⌘ ⇧ M");
  await page.keyboard.press("Escape");

  // The + button opens Claude's add menu.
  await page.getByRole("button", { name: "Add context" }).click();
  const add = page.getByRole("menu", { name: "Add context" });
  await expect(add.getByRole("menuitem", { name: "Add files or photos" })).toBeVisible();
  await add.getByRole("menuitem", { name: "Plugins" }).hover();
  await expect(
    page.getByRole("menu", { name: "Plugins" }).getByRole("menuitem", { name: "Manage plugins" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
});

test("permission and model pickers are menus with keyboard shortcuts", async ({ page }) => {
  await onEngine(page, "claude");
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.keyboard.press("Meta+Shift+M");
  const modes = page.getByRole("menu", { name: "Permission mode" });
  await expect(modes.getByRole("menuitem")).toHaveText([/^Manual/, /^Accept edits/, /^Plan/, /^Auto/]);
  await page.keyboard.press("2");
  await expect(page.getByRole("button", { name: "Accept edits", exact: true })).toBeVisible();
  // Bypass appears only after enabling it in settings.
  await openSettings(page);
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Code", exact: true }).click();
  await expect(page.getByRole("radio", { name: /^Claude Code Your skills/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radiogroup", { name: "Coding harness" }).getByRole("radio")).toHaveCount(5);
  await page.getByRole("switch", { name: "Allow bypass permissions mode" }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Accept edits", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: /^Bypass permissions/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Default/ }).click();
  const models = page.getByRole("menu", { name: "Model" });
  await models.getByRole("menuitem", { name: /^Effort/ }).hover();
  await page.getByRole("menu", { name: "Effort" }).getByRole("menuitem", { name: "High", exact: true }).click();
  await expect(page.getByRole("button", { name: /Default · High/ })).toBeVisible();
});

test("messages can be copied, edited and retried", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  await page.locator(".message.user").hover();
  await page.getByRole("button", { name: "Edit message" }).click();
  const edit = page.getByRole("textbox", { name: "Edit message" });
  await edit.fill("Show a warmer greeting");
  await edit.press("Enter");
  await expect(page.locator(".message.user")).toHaveText(/Show a warmer greeting/);
  await expect(page.locator(".message.assistant")).toHaveCount(1);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".message.assistant")).toHaveCount(1);
  const chats = await page.evaluate(() => (window as any).chats as string[][]);
  expect(chats).toHaveLength(3);
  expect(chats[1].at(-1)).toBe("Show a warmer greeting");
  expect(chats[2].filter((c) => c === "Show a warmer greeting")).toHaveLength(1);
});

test("View all lists chat history with search, select, archive and delete", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  for (const text of ["Show a greeting", "Plan a trip"]) {
    await page.getByRole("button", { name: "New", exact: true }).click();
    await box.fill(text);
    await page.getByRole("button", { name: "Send message", exact: true }).click();
    await expect(page.locator(".message.assistant")).toHaveCount(1);
  }
  const history = page.locator(".sidebar").getByRole("button", { name: "View all", exact: true });
  await history.click();
  await expect(page.getByRole("heading", { name: "Your chat history" })).toBeVisible();
  // New chat at the top of the page starts a chat, as in Claude.
  await page.getByRole("main").getByRole("button", { name: "New chat" }).click();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toBeFocused();
  await expect(page.getByRole("heading", { name: "Your chat history" })).toHaveCount(0);
  await page.getByRole("complementary").getByRole("button", { name: "View all" }).click();
  await expect(page.getByRole("heading", { name: "Your chat history" })).toBeVisible();
  await expect(page.getByText("You have 2 previous chats in Ditto")).toBeVisible();
  await page.getByRole("textbox", { name: "Search your chats" }).fill("trip");
  await expect(page.locator(".history-row")).toHaveCount(1);
  await page.getByRole("textbox", { name: "Search your chats" }).fill("");
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Select Plan a trip" }).check();
  await page.getByRole("button", { name: "Archive" }).click();
  await expect(page.locator(".history-row")).toHaveCount(1);
  await page.getByRole("tab", { name: "Archived" }).click();
  await expect(page.locator(".history-row")).toHaveText(/Plan a trip/);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Select all" }).check();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog", { name: "Delete chat?" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No archived chats.")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").threads?.map((t: any) => t.title)),
    )
    .toEqual(["Show a greeting"]);
});

test("pasting an image attaches it and @ mentions project files", async ({ page }) => {
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.focus();
  await page.evaluate(() => {
    const bytes = Uint8Array.from(
      atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="),
      (c) => c.charCodeAt(0),
    );
    const data = new DataTransfer();
    data.items.add(new File([bytes], "shot.png", { type: "image/png" }));
    document
      .querySelector("textarea[aria-label=Message]")!
      .dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(page.getByRole("button", { name: "Remove shot.png" })).toBeVisible();
  await expect(page.locator(".image-chip img")).toHaveAttribute("src", /^data:image\/png;base64,/);
  await box.fill("Look at @wel");
  const files = page.getByRole("listbox", { name: "Files" });
  await expect(files.getByRole("option", { name: /@welcome\.txt/ })).toBeVisible();
  await box.press("Enter");
  await expect(box).toHaveValue("Look at @welcome.txt ");
});

test("thought process collapses in Normal view and Ctrl+O cycles transcript views", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Think first");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  const thinking = page.locator(".thinking-block");
  const toggle = thinking.getByRole("button", { name: /^Thought for \d+s$/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(thinking.getByText("Weighing a short greeting.")).toBeHidden();
  await toggle.click();
  await expect(thinking.getByText("Weighing a short greeting.")).toBeVisible();
  await toggle.click();
  await expect(thinking.getByText("Weighing a short greeting.")).toBeHidden();
  // Like Claude, replies carry no name or model header; the latest shows the mark.
  await expect(page.locator(".assistant-label")).toHaveCount(0);
  await expect(page.locator(".message.assistant .msg-mark")).toBeVisible();
  await expect(page.getByText("Ditto can make mistakes. Please double-check responses.")).toBeVisible();
  // Focus, like Claude Code's: only the words, no thinking or steps.
  await page.keyboard.press("Control+o");
  await expect(thinking).toBeHidden();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  await page.keyboard.press("Control+o");
  await expect(thinking.getByText("Weighing a short greeting.")).toBeVisible();
  await page.locator("header .header-title").click();
  await page.getByRole("menuitem", { name: /^Transcript view/ }).hover();
  await expect(
    page.getByRole("menu", { name: "Transcript view" }).getByRole("menuitem", { name: "Thinking" }),
  ).toHaveAttribute("class", /menu-item/);
  await page.getByRole("menu", { name: "Transcript view" }).getByRole("menuitem", { name: "Normal" }).click();
  await expect(thinking.getByText("Weighing a short greeting.")).toBeHidden();
});

test("collapsing hides the sidebar, preserves the title row, and leaves the chat open", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("Please write a detailed travel itinerary for a week in Lisbon with food tips");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.locator(".message.assistant")).toHaveCount(1);
  await expect(page.locator("header .header-title")).toHaveText("Please write a detailed travel itinerary for a…");
  await page.getByRole("button", { name: "Hide sidebar" }).click();
  await expect(page.locator(".app > :is(.sidebar, .rail)")).toHaveCount(0);
  const row = page.locator(".collapsed-title");
  await expect(row.getByRole("button", { name: "Show sidebar" })).toBeVisible();
  await expect(row.getByRole("button", { name: "Go back" })).toBeVisible();
  const rowBox = (await row.boundingBox())!;
  expect(rowBox.y).toBe(0);
  expect(rowBox.height).toBe(44);
  expect((await row.getByRole("button", { name: "Show sidebar" }).boundingBox())!.x).toBe(rowBox.x);
  await expect(page.locator(".message.assistant")).toHaveCount(1);
  await row.getByRole("button", { name: "Show sidebar" }).click();
  await expect(row).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Hide sidebar" })).toBeVisible();
  await page.getByRole("button", { name: "New", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue("");
});

test("side panel shows Changes and Environment cards and Cmd+Shift+D opens the diff", async ({ page }) => {
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.getByRole("button", { name: "Session details" }).click();
  const changes = page.locator(".session-card", { hasText: "Changes" });
  await expect(changes).toContainText("1 file");
  await expect(changes).toContainText("+2");
  await expect(changes).toContainText("-1");
  const environment = page.locator(".session-card", { hasText: "Environment" });
  await expect(environment).toContainText("workspace");
  // Claude Code's panel is flat, with Environment first and Changes after it.
  await expect(environment).toHaveCSS("border-top-width", "0px");
  const [envBox, changesBox] = [await environment.boundingBox(), await changes.boundingBox()];
  expect(envBox!.y).toBeLessThan(changesBox!.y);
  await page.getByRole("button", { name: "Session details" }).click();
  await page.keyboard.press("Meta+Shift+D");
  await expect(page.getByText("+Hello, Ditto!")).toBeVisible();
});

test("chat home offers Claude-style starter chips and puts the model under the composer", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const chips = page.getByRole("group", { name: "Prompt starters" });
  await expect(chips.getByRole("button")).toHaveText(["Write", "Learn", "Code", "Life stuff", "Ditto's choice"]);
  // Like Claude, send only shows once there is something to send.
  await expect(page.getByRole("button", { name: "Send message", exact: true })).toBeHidden();
  await chips.getByRole("button", { name: "Learn prompts" }).click();
  await page.getByRole("listitem").filter({ hasText: "budgeting" }).click();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue(
    "Teach me the basics of personal budgeting",
  );
  await expect(page.getByRole("button", { name: "Send message", exact: true })).toBeVisible();
  await expect(page.locator(".composer .inline-model")).toHaveCount(0);
  await expect(page.locator(".composer-meta .inline-model")).toHaveText("Fixture Model");
});

test("Open in split view shows a second session with its own composer", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  for (const text of ["Show a greeting", "Plan a trip"]) {
    await page.getByRole("button", { name: "New", exact: true }).click();
    await box.fill(text);
    await page.getByRole("button", { name: "Send message", exact: true }).click();
    await expect(page.locator(".canvas .message.assistant")).toHaveCount(1);
  }
  await page.locator(".thread-row", { hasText: "Show a greeting" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Open in" }).hover();
  await page
    .getByRole("menu", { name: "Open in" })
    .getByRole("menuitem", { name: /Split view/ })
    .click();
  const pane = page.getByRole("region", { name: "Split view: Show a greeting" });
  await expect(pane).toBeVisible();
  await expect(page.locator("header .header-title")).toHaveText("Plan a trip");
  await pane.getByRole("textbox", { name: "Message Show a greeting" }).fill("And a farewell");
  await pane.getByRole("button", { name: "Send to Show a greeting" }).click();
  await expect(pane.locator(".message.user")).toHaveCount(2);
  await expect(pane.locator(".message.assistant")).toHaveCount(2);
  await expect(page.locator(".canvas .message.user")).toHaveCount(1);
  // Swap which session is main.
  await pane.getByRole("button", { name: "Open as main session" }).click();
  await expect(page.locator("header .header-title")).toHaveText("Show a greeting");
  await expect(page.getByRole("region", { name: "Split view: Plan a trip" })).toBeVisible();
  // Cmd+Ctrl+W leaves split view; Option-click opens it again.
  await page.keyboard.press("Meta+Control+w");
  await expect(page.locator(".split-pane")).toHaveCount(0);
  await page
    .locator(".thread-row", { hasText: "Plan a trip" })
    .locator("button")
    .first()
    .click({ modifiers: ["Alt"] });
  await expect(page.getByRole("region", { name: "Split view: Plan a trip" })).toBeVisible();
});

test("Open in new window opens a session-only window", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.locator(".message.assistant")).toHaveCount(1);
  await page.locator(".thread-row", { hasText: "Show a greeting" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Open in" }).hover();
  await page.getByRole("menuitem", { name: /New window/ }).click();
  const opened = await page.evaluate(() => (window as any).openedWindow);
  expect(opened.title).toBe("Show a greeting");
  // The new window loads ?session=<id>: just that session, sidebar collapsed.
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").threads?.length))
    .toBe(1);
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.goto(page.url().split("?")[0] + "?session=" + opened.id);
  await expect(page.locator("header .header-title")).toHaveText("Show a greeting");
  await expect(page.locator(".app > :is(.sidebar, .rail)")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Show sidebar", exact: true })).toBeVisible();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
});

test("streamed replies reveal smoothly instead of jumping a chunk at a time", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Stream slowly");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  const reply = page.locator(".message.assistant .message-text");
  await expect(reply).toContainText("Alpha");
  // Sample the visible length while the first 240-character chunk is revealed.
  const lengths: number[] = [];
  for (let i = 0; i < 8; i++) {
    lengths.push(((await reply.textContent()) ?? "").length);
    await page.waitForTimeout(60);
  }
  const distinct = new Set(lengths).size;
  expect(distinct).toBeGreaterThan(3);
  expect(lengths[0]).toBeLessThan(240);
  for (let i = 1; i < lengths.length; i++) expect(lengths[i]).toBeGreaterThanOrEqual(lengths[i - 1]);
  await expect(reply).toContainText("Omega ".repeat(40).trim());
});

test("a reply streamed while the window is hidden is shown in full", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Stream slowly");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  const reply = page.locator(".message.assistant .message-text");
  await expect(reply).toContainText("Alpha");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(reply).toContainText("Alpha ".repeat(40).trim(), { timeout: 300 });
  await expect(reply).toContainText("Omega ".repeat(40).trim());
});

test("account menu opens from the sidebar and Account settings keep the profile", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  const menu = page.getByRole("menu", { name: "Account" });
  await expect(menu.getByRole("menuitem", { name: /^Settings/ })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: /^Usage/ })).toBeVisible();
  // Like Claude's: Help holds Get help, release notes and About; then feedback, apps and API keys.
  await expect(menu.getByRole("menuitem")).toHaveText([
    /^Settings/,
    "Usage",
    "Help",
    "Send feedback",
    "Get apps and extensions",
    "Get API keys",
  ]);
  await menu.getByRole("menuitem", { name: "Help" }).hover();
  const more = page.getByRole("menu", { name: "Help" });
  await more.getByRole("menuitem", { name: "About Ditto" }).click();
  const about = page.getByRole("dialog", { name: "About Ditto" });
  await expect(about).toContainText(/Version \d+\.\d+\.\d+/);
  await about.getByRole("button", { name: "Release notes" }).click();
  expect((await page.evaluate(() => (window as any).links)).at(-1).url).toMatch(/claude-desktop-ditto\/releases$/);
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Account menu" }).click();
  await menu.getByRole("menuitem", { name: "Help" }).hover();
  await more.getByRole("menuitem", { name: "Get help" }).click();
  expect((await page.evaluate(() => (window as any).links)).at(-1).url).toMatch(/claude-desktop-ditto\/issues$/);
  await page.getByRole("button", { name: "Account menu" }).click();
  // A second click on the button closes it, and a third opens it again.
  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(menu).toBeHidden();
  await page.getByRole("button", { name: "Account menu" }).click();
  await menu.getByRole("menuitem", { name: /^Settings/ }).click();
  await page.getByRole("button", { name: "Account", exact: true }).click();
  await page.getByRole("textbox", { name: "Full name" }).fill("Ada Lovelace");
  await page.getByRole("textbox", { name: "What should Ditto call you?" }).fill("Ada");
  await page.getByRole("combobox", { name: "What best describes your work?" }).selectOption("Researcher");
  await page.getByRole("button", { name: "Close dialog" }).click();
  const button = page.getByRole("button", { name: "Account menu" });
  await expect(button).toContainText("Ada Lovelace");
  // Like Claude, what you do stays out of the sidebar and only shapes the model's answers.
  await expect(button).not.toContainText("Researcher");
  await expect(button.locator(".user-avatar")).toHaveText("AL");
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).chats?.length ?? 0)).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as any).chats.at(-1)[0])).toContain("The user's work: Researcher.");
  // The composer has no harness button; Code uses Claude Code by default.
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await expect(page.locator(".engine-picker")).toHaveCount(0);
});

test("terminal keys reach the shell: typing, Enter and the arrow keys", async ({ page }) => {
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await page.keyboard.press("Control+Backquote");
  const box = page.locator(".terminal-output textarea");
  await expect(box).toBeFocused();
  await page.keyboard.type("ls");
  for (const k of ["Enter", "ArrowUp", "ArrowDown", "ArrowLeft", "Escape", "Control+c"]) await page.keyboard.press(k);
  await expect
    .poll(() => page.evaluate(() => (window as any).terminalInput?.join("")))
    .toBe("ls\r\x1b[A\x1b[B\x1b[D\x1b\x03");
  // Esc went to the shell, so the terminal is still open.
  await expect(page.locator(".terminal-pane")).toBeVisible();
});

test("the title row fits in the narrowest sidebar", async ({ page }) => {
  await workspace(page);
  const modes = page.getByRole("group", { name: "Mode" });
  await expect(modes).toBeVisible();
  const side = await page.locator(".sidebar").boundingBox();
  const code = await modes.getByRole("button", { name: "Code" }).boundingBox();
  expect(code!.x + code!.width).toBeLessThanOrEqual(side!.x + side!.width);
});

test("a project folder can be removed from the sidebar, archiving its sessions", async ({ page }) => {
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  const row = page.locator(".projectrow", { hasText: "workspace" });
  await expect(row).toBeVisible();
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Remove from sidebar" }).click();
  const ask = page.getByRole("dialog", { name: "Remove workspace?" });
  await expect(ask).toBeVisible();
  // Claude's confirmation: a title and buttons, no close button, the safe choice focused.
  await expect(ask).toHaveClass(/confirm/);
  await expect(ask.getByRole("button", { name: "Close dialog" })).toHaveCount(0);
  await expect(ask.getByRole("button", { name: /^(Archive and remove|Remove)$/ })).toBeFocused();
  await page.getByRole("button", { name: /^(Archive and remove|Remove)$/ }).click();
  await expect(row).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace")!).projects))
    .not.toContain("/sample/workspace");
});

test("Chat mode has Claude's incognito ghost, not the terminal, and incognito chats are never saved", async ({
  page,
}) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open terminal" })).toHaveCount(0);
  await page.getByRole("button", { name: "Incognito chat" }).click();
  await expect(page.getByRole("heading", { name: "You're incognito" })).toBeVisible();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("A secret question");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.locator(".message.user")).toContainText("A secret question");
  await expect(page.getByRole("button", { name: "Leave incognito" })).toBeVisible();
  await page.waitForTimeout(800);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}"));
  expect(JSON.stringify(saved.threads ?? [])).not.toContain("A secret question");
  await expect(page.locator(".sidebar")).not.toContainText("A secret question");
  // Leaving drops it from memory too.
  await page.getByRole("button", { name: "Leave incognito" }).click();
  await expect(page.getByRole("heading", { name: "You're incognito" })).toHaveCount(0);
  await expect(page.getByText("A secret question")).toHaveCount(0);
});

test("the interface uses the system font by default, and Figtree loads when chosen", async ({ page }) => {
  await workspace(page);
  const font = () => page.evaluate(() => getComputedStyle(document.documentElement).fontFamily);
  expect(await font()).toMatch(/^ui-sans-serif/);
  await openSettings(page);
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await page.getByLabel("Interface font").selectOption("figtree");
  await expect.poll(font).toContain("Figtree");
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('16px "Figtree Variable"'))).toBe(true);
});

test("a new chat starts with no project, and the picker searches, picks and adds folders", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const button = page.getByRole("button", { name: "Project or folder" });
  await expect(button).toBeVisible();
  await button.click();
  const picker = page.getByRole("dialog", { name: "Project or folder" });
  await expect(picker.getByText("No projects yet.")).toBeVisible();
  await expect(picker.getByRole("button", { name: "New project" })).toBeVisible();
  await picker.getByRole("button", { name: "Add folder" }).click();
  await expect(picker).toHaveCount(0);
  await expect(page.locator(".composer-meta .project-button")).toContainText("workspace");
  // Claude has no Cowork any more: a chat with a folder stays a chat.
  await expect(page.locator(".app")).toHaveClass(/\bchat\b/);
  await expect(page.getByRole("button", { name: "Chat", exact: true })).toHaveClass(/selected/);
  await expect(page.getByRole("button", { name: "Cowork", exact: true })).toHaveCount(0);
  // A new chat goes back to no project.
  await page.getByRole("button", { name: "New", exact: true }).click();
  await expect(page.getByRole("button", { name: "Project or folder" })).toBeVisible();
  await page.getByRole("button", { name: "Project or folder" }).click();
  await picker.getByRole("textbox", { name: "Search projects" }).fill("work");
  await picker.getByRole("button", { name: "workspace" }).click();
  await expect(page.locator(".composer-meta .project-button")).toContainText("workspace");
  await page.locator(".composer-meta .project-button").click();
  await picker.getByRole("textbox", { name: "Search projects" }).fill("zzz");
  await expect(picker.getByText("No matching projects.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await page.locator(".composer-meta .project-button").click();
  await picker.getByRole("button", { name: "New project" }).click();
  await picker.getByRole("textbox", { name: "Project name" }).fill("Garden plan");
  await picker.getByRole("button", { name: "Create" }).click();
  await expect(page.locator(".composer-meta .project-button")).toContainText("Garden plan");
});

test("Continue picks up a reply that was cut off instead of rewriting it", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Cut off midway");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  const reply = page.locator(".message.assistant .message-text").last();
  await expect(reply).toContainText("The first half of the answer,");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(reply).toContainText("The first half of the answer, and the second half.");
  await expect(page.locator(".message.assistant")).toHaveCount(1);
  // The model saw its partial reply and was asked to continue, not to start over.
  const sent = await page.evaluate(() => (window as any).chats.at(-1));
  expect(sent.at(-2)).toBe("The first half of the answer, ");
  expect(sent.at(-1)).toContain("Continue from exactly where it stopped");
});

test("switching mode opens that mode's new session instead of converting the open one", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Hello there");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "null")?.threads?.[0]?.mode))
    .toBe("chat");
});

test("fast typing in the composer keeps every character in order", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.click();
  const text = "Write a 400-word story about a lighthouse keeper and a stray cat.";
  await page.keyboard.type(text, { delay: 0 });
  await expect(box).toHaveValue(text);
});

test("Codex plugins show their real logos and Codex skills are listed", async ({ page }) => {
  // Site icons and avatars come from local fixtures, so the test never waits on the network.
  const icon = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAmElEQVR4nO3QMREAIBDAsJeGNKThDGRkoEP2Xmftc382OkBrgA7QGqADtAboAK0BOkBrgA7QGqADtAboAK0BOkBrgA7QGqADtAboAK0BOkBrgA7QGqADtAboAK0BOkBrgA7QGqADtAboAK0BOkBrgA7QGqADtAboAK0BOkBrgA7QGqADtAboAK0BOkBrgA7QGqADtAboAO0BiFvySpwvu7kAAAAASUVORK5CYII=",
    "base64",
  );
  await page.route(/^https:\/\/(www\.google\.com\/s2\/favicons|github\.com\/[^/]+\.png)/, (r) =>
    r.fulfill({ contentType: "image/png", body: icon }),
  );
  await workspace(page);
  await openWorkspacePage(page, "Plugins");
  await page.getByRole("button", { name: "Codex", exact: true }).last().click();
  const chrome = page.locator(".plugin-row", { hasText: "Chrome" });
  await expect(chrome.locator("img.plugin-logo")).toHaveAttribute("src", /^data:image\/svg/);
  const iki = page.locator(".plugin-row", { hasText: "Iki" });
  await expect(iki.locator(".plugin-remote img")).toHaveAttribute("src", "https://github.com/zeikar.png?size=68");
  // OpenAI's own bundled plugins ship no icon file; they get the OpenAI mark, not a letter.
  const tools = page.locator(".plugin-row", { hasText: "codex-app-tools" });
  await expect(tools.locator(".plugin-mark svg")).toBeVisible();
  await expect(tools.locator(".plugin-letter")).toHaveCount(0);
  // A partner's plugin with only a website shows that site's icon.
  const canva = page.locator(".plugin-row", { hasText: "Canva" });
  await expect(canva.locator(".plugin-remote img")).toHaveAttribute("src", /s2\/favicons\?sz=64&domain=canva\.com$/);
  await expect(page.getByText("frontend-library")).toBeVisible();
});

test("the Code model menu offers signed-in Codex models and custom models", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await setEngine(page, "codex");
  await page.waitForTimeout(500);
  await page.locator("[data-menu=model]").first().click();
  const menu = page.getByRole("menu", { name: "Model" });
  await expect(menu.getByRole("menuitem", { name: /GPT-6.2-Astra/ })).toBeVisible();
  await expect(menu.getByText("Custom models")).toBeVisible();
  await menu.getByRole("menuitem", { name: /GPT-6.2-Astra/ }).click();
  await expect(page.locator("[data-menu=model]").first()).toContainText("GPT-6.2-Astra");
});

test("Settings → Code installs and signs in to the harnesses", async ({ page }) => {
  await workspace(page);
  await openSettings(page);
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Code", exact: true }).click();
  await expect(page.getByText("2.1.337 (Claude Code) · signed in")).toBeVisible();
  // The five harnesses, OpenCode first and the default.
  await expect(page.getByRole("radiogroup", { name: "Coding harness" }).getByRole("radio")).toHaveText([
    /^OpenCode/,
    /^Claude Code/,
    /^Codex/,
    /^DeepSeek Harness/,
    /^Ditto Code/,
  ]);
  await expect(page.getByRole("radio", { name: /^OpenCode/ })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Install", exact: true }).first().click();
  await expect(page.getByText("codex-cli 0.174.0 · not signed in")).toBeVisible();
  expect(await page.evaluate(() => (window as any).installed)).toBe("codex");
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByText("2.3.0 · free models ready")).toBeVisible();
  await page.getByRole("radio", { name: /^Ditto Code/ }).click();
  await expect(page.getByRole("radio", { name: /^Ditto Code/ })).toHaveAttribute("aria-checked", "true");
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "null")?.settings?.engine))
    .toBe("ditto");
});

test("Claude Code runs on a custom model and reports its context window", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await page.addInitScript(() => {
    const raw = localStorage.getItem("workspace");
    if (!raw || sessionStorage.getItem("custom-set")) return;
    const s = JSON.parse(raw);
    s.settings.engine = "claude";
    s.settings.claudeInference = "provider";
    localStorage.setItem("workspace", JSON.stringify(s));
    sessionStorage.setItem("custom-set", "1");
  });
  await page.reload();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Custom usage check");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Done on the custom model.")).toBeVisible();
  const turn = await page.evaluate(() => (window as any).agentTurn);
  expect(turn.inference).toBe("provider");
  expect(turn.model).toBe("fixture-model");
  // The provider catalog's window (131,072) wins over Claude Code's guess (200,000).
  // Like Claude Code's, the ring opens a Context popover first.
  await page.getByRole("button", { name: /Session usage, context 9% full/ }).click();
  const context = page.getByRole("dialog", { name: "Context" });
  await expect(context).toContainText("9% used");
  await expect(context).toContainText("12K / 131.1K");
  await expect(context.getByRole("meter", { name: "Context used" })).toHaveAttribute("aria-valuenow", "12000");
  await expect(context.getByRole("list", { name: "Context breakdown" })).toContainText("Free space");
  await expect(context.getByRole("combobox", { name: "Auto-compact at" })).toBeVisible();
  await context.getByRole("button", { name: "Session usage details" }).click();
  await expect(context).toHaveCount(0);
  const dialog = page.getByRole("dialog", { name: "Session usage" });
  await expect(dialog.getByText("12K / 131K tokens · 9%")).toBeVisible();
  await expect(dialog.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "9");
  await expect(dialog.getByText("9.0K tokens", { exact: true })).toBeVisible();
  await expect(dialog.getByText("2.0K tokens", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Cost")).toHaveCount(0);
});

test("On its own login, Claude Code's /context breakdown and plan limits fill the Context popover and usage ring", async ({
  page,
}) => {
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
  await expect(context.getByRole("button", { name: /Skills/ })).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  // Like Claude's, the ring by your name shows the plan's own 5-hour and weekly limits.
  await page.getByRole("button", { name: "Usage limits, 60% used" }).click();
  const limits = page.getByRole("dialog", { name: "Usage limits" });
  await expect(limits).toContainText("Plan usage limits · Pro");
  await expect(page.getByRole("button", { name: "Account menu" }).first()).toContainText("Pro");
  await expect(limits.getByRole("progressbar", { name: "5-hour limit" })).toHaveAttribute("aria-valuenow", "60");
  await expect(limits.getByRole("progressbar", { name: "Weekly · all models" })).toHaveAttribute("aria-valuenow", "22");
  await expect(limits).toContainText(/Resets (at|\w{3}) \d/);
  await expect(limits).toContainText(/Resets (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d/);
});

test("a chat with a project folder sends the project's files to the model", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  // A project from the list keeps a plain chat that reads the folder.
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Improve the welcome text");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).chats?.length ?? 0)).toBeGreaterThan(0);
  const system: string = await page.evaluate(() => (window as any).chats.at(-1)[0]);
  expect(system).toContain('<file path="welcome.txt">');
  expect(system).toContain("Original");
  expect(system).toContain("Never reply with JSON");
});

test("a chat with a project stays out of Code's sidebar, so Code never opens Chat", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  // A project from the list keeps a plain chat that reads the folder.
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Polish the welcome page");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  const sidebar = page.getByRole("complementary");
  await expect(sidebar.getByRole("button", { name: "Polish the welcome page", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Code", exact: true }).first().click();
  await expect(sidebar.getByRole("button", { name: "Polish the welcome page", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Code", exact: true }).first()).toHaveClass(/selected/);
});

test("OpenCode harness lists free models and runs on them without a provider", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await setEngine(page, "opencode");
  // OpenCode's own Build / Plan modes, separate from Claude Code's permission mode.
  await expect(page.getByRole("button", { name: "Build", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Build", exact: true }).click();
  await page.getByRole("menu", { name: "OpenCode mode" }).getByRole("menuitem", { name: /^Plan/ }).click();
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await page
    .getByRole("menu", { name: "OpenCode mode" })
    .getByRole("menuitem", { name: /^Build/ })
    .click();
  await page.locator("[data-menu=model]").first().click();
  const menu = page.getByRole("menu", { name: "Model" });
  await expect(menu.getByText("Free models")).toBeVisible();
  await menu.getByRole("menuitem", { name: /^Effort/ }).click();
  await page.getByRole("menuitem", { name: /^High/ }).click();
  await page.locator("[data-menu=model]").first().click();
  await menu.getByRole("menuitem", { name: /big-pickle/ }).click();
  await expect(page.locator("[data-menu=model]").first()).toContainText("big-pickle");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Write hello.txt");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("done", { exact: true })).toBeVisible();
  const turn = await page.evaluate(() => (window as any).agentTurn);
  expect(turn.engine).toBe("opencode");
  expect(turn.inference).toBe("account");
  expect(turn.model).toBe("opencode/big-pickle");
  expect(turn.effort).toBe("high");
  expect(turn.planOnly).toBe(false);
  await page.getByRole("button", { name: /Session usage, context 5% full/ }).click();
  // OpenCode has no auto-compact; Escape closes the popover.
  const context = page.getByRole("dialog", { name: "Context" });
  await expect(context.getByRole("combobox", { name: "Auto-compact at" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(context).toHaveCount(0);
  await page.getByRole("button", { name: /Session usage, context 5% full/ }).click();
  await context.getByRole("button", { name: "Session usage details" }).click();
  await expect(page.getByRole("dialog", { name: "Session usage" }).getByText("10K / 200K tokens · 5%")).toBeVisible();
});

test("the thinking trail stays collapsed until you open it", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await setEngine(page, "opencode");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Write hello.txt");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("done", { exact: true })).toBeVisible();
  await expect(page.getByText("Drafting the paw icon")).toHaveCount(0);
  await page.locator(".thinking-toggle").click();
  await expect(page.getByText("Drafting the paw icon")).toBeVisible();
});

test("Chat styles, copyable code blocks and interface zoom work like Claude Desktop", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  // Pick the Concise style from the + menu; a chip shows it and the prompt carries it.
  await page.getByRole("button", { name: "Add context" }).click();
  await page.getByRole("menuitem", { name: /^Use style/ }).click();
  await page
    .getByRole("menu", { name: "Use style" })
    .getByRole("menuitem", { name: /^Concise/ })
    .click();
  await expect(page.getByRole("button", { name: "Style: Concise. Use Normal style" })).toBeVisible();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  const system: string = await page.evaluate(() => (window as any).chats.at(-1)[0]);
  expect(system).toContain("Style: be concise.");
  // Code blocks show their language and copy their text.
  const block = page.locator(".code-block");
  await expect(block.locator(".code-block-head")).toContainText("python");
  await block.getByRole("button", { name: "Copy code" }).click();
  await expect(block.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('print("Hello, Ditto!")');
  // The chip goes back to Normal.
  await page.getByRole("button", { name: "Style: Concise. Use Normal style" }).click();
  await expect(page.locator(".style-chip")).toHaveCount(0);
  // ⌘+ zooms the interface, ⌘0 resets it, and the level is saved.
  await page.keyboard.press("Meta+Equal");
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("zoom"))).toBe("1.1");
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "null")?.settings?.zoom))
    .toBe(1.1);
  await page.keyboard.press("Meta+0");
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("zoom"))).toBe("");
});

test("messages sent while Claude Code works are queued and go out when the turn ends", async ({ page }) => {
  await onEngine(page, "claude");
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("Summarize the notes");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Which format?")).toBeVisible();
  // While the turn runs, an empty composer stops it and a typed one queues.
  await expect(page.getByRole("button", { name: "Stop generating" })).toBeVisible();
  await box.fill("Then add a table of contents");
  await page.getByRole("button", { name: "Queue message" }).click();
  await box.fill("And a title");
  await box.press("Meta+Enter");
  const queue = page.getByRole("list", { name: "Queued messages" });
  await expect(queue.getByRole("listitem")).toHaveCount(2);
  await expect(box).toHaveValue("");
  // A queued message can be taken back into the composer to edit.
  await queue.getByRole("button", { name: "Edit queued message: And a title" }).click();
  await expect(box).toHaveValue("And a title");
  await expect(queue.getByRole("listitem")).toHaveCount(1);
  await box.fill("");
  await page.getByRole("button", { name: /Markdown/ }).click();
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.getByText("Summary written.").first()).toBeVisible();
  // The turn ended, so the queued message is sent as the next turn.
  await expect.poll(() => page.evaluate(() => (window as any).agentTurn.prompt)).toBe("Then add a table of contents");
  await expect(page.getByRole("list", { name: "Queued messages" })).toHaveCount(0);
  await expect(page.locator(".message.user", { hasText: "Then add a table of contents" })).toBeVisible();
});

test("stopping a turn puts queued messages back in the composer", async ({ page }) => {
  await onEngine(page, "claude");
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("Summarize the notes");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Which format?")).toBeVisible();
  await box.fill("Then add a table of contents");
  await page.getByRole("button", { name: "Queue message" }).click();
  await page.getByRole("button", { name: "Stop generating" }).click();
  await expect(box).toHaveValue("Then add a table of contents");
  await expect(page.getByRole("list", { name: "Queued messages" })).toHaveCount(0);
});

test("Cmd+F finds text in the open conversation and steps through matches", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  await page.waitForTimeout(1200);
  await page.keyboard.press("Meta+f");
  const find = page
    .getByRole("searchbox", { name: "Find in conversation" })
    .or(page.getByRole("textbox", { name: "Find in conversation" }));
  await expect(find).toBeFocused();
  await find.fill("greeting");
  const count = page.locator(".find-count");
  // "Show a greeting" (the question) and "Here is the greeting."
  await expect(count).toHaveText("1 of 2");
  await find.press("Enter");
  await expect(count).toHaveText("2 of 2");
  await find.press("Enter");
  await expect(count).toHaveText("1 of 2");
  await find.press("Shift+Enter");
  await expect(count).toHaveText("2 of 2");
  // ⌘G and ⌘⇧G step too, even with focus back in the conversation.
  await page.locator(".messages").click();
  await page.keyboard.press("Meta+g");
  await expect(count).toHaveText("1 of 2");
  await page.keyboard.press("Meta+Shift+g");
  await expect(count).toHaveText("2 of 2");
  await find.fill("platypus");
  await expect(count).toHaveText("No results");
  await find.press("Escape");
  await expect(page.getByRole("search", { name: "Find in conversation" })).toHaveCount(0);
});

test("a chat reply can be retried with another model", async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).models = [
      { id: "fixture-model", name: "Fixture model", context: 131072 },
      { id: "second-model", name: "Second model", context: 65536 },
    ];
  });
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  await page.getByRole("button", { name: "Retry with another model" }).click();
  const menu = page.getByRole("menu", { name: "Retry with" });
  await expect(menu.getByRole("menuitem")).toHaveCount(2);
  await menu.getByRole("menuitem", { name: /Second model|second-model/i }).click();
  await expect.poll(() => page.evaluate(() => (window as any).chats.length)).toBe(2);
  await expect(page.getByText("Here is the greeting.")).toHaveCount(1);
  // The retry used the chosen model without changing the composer's model.
  expect(await page.evaluate(() => (window as any).chatModels)).toEqual(["fixture-model", "second-model"]);
  await expect(page.locator(".inline-model")).toContainText(/Fixture/i);
});

test("replies take thumbs feedback and Extended thinking asks the model to reason", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Add context" }).click();
  await page.getByRole("menuitemcheckbox", { name: /^Extended thinking/ }).click();
  const chip = page.getByRole("button", { name: "Extended thinking on. Turn off" });
  await expect(chip).toBeVisible();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  const body = await page.evaluate(() => (window as any).chatBodies.at(-1));
  expect(body.reasoning_effort ?? body.reasoning?.effort).toBe("high");

  // Thumbs up toggles on and off.
  const up = page.getByRole("button", { name: "Give positive feedback" });
  await up.click();
  await expect(up).toHaveClass(/selected/);
  await up.click();
  await expect(up).not.toHaveClass(/selected/);

  // Thumbs down asks what went wrong and keeps the note.
  await page.getByRole("button", { name: "Give negative feedback" }).click();
  const dialog = page.getByRole("dialog", { name: "Give feedback" });
  await dialog.getByRole("textbox").fill("Too short");
  await dialog.getByRole("button", { name: "Submit" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Give negative feedback" })).toHaveClass(/selected/);

  // Turning it off drops the parameter.
  await chip.click();
  await expect(chip).toHaveCount(0);
});

test("Quick entry hands its prompt to a new chat and Web search works with any provider", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  // ⌥Space's floating prompt sends its text to the main window as a new chat.
  await expect.poll(() => page.evaluate(() => typeof (window as any).fire)).toBe("function");
  await page.evaluate(() => (window as any).fire("quick-entry", "Show a greeting"));
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  expect(await page.evaluate(() => (window as any).chats.length)).toBe(1);
  await expect(page.getByRole("button", { name: "Chat", exact: true })).toHaveClass(/selected/);

  // Web search works with any provider: Ditto runs the searches itself.
  await page.getByRole("button", { name: "Add context" }).click();
  const web = page.getByRole("menuitemcheckbox", { name: /^Web search/ });
  await expect(web).toBeEnabled();
  await web.click();
  await expect(page.getByRole("button", { name: "Web search on. Turn off" })).toBeVisible();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).chatBodies.length)).toBe(2);
  const body = await page.evaluate(() => (window as any).chatBodies.at(-1));
  expect(body.tools.map((t: any) => t.function.name)).toEqual(["web_search", "fetch_page"]);
  expect(body.plugins).toBeUndefined();
});

test("the Quick entry window sends on Enter", async ({ page }) => {
  await workspace(page);
  await page.goto(page.url().replace(/\?.*$/, "") + "?quick=1");
  const box = page.getByRole("textbox", { name: "Quick entry" });
  await expect(box).toBeFocused();
  await box.fill("What's new in Tauri?");
  await box.press("Enter");
  await expect.poll(() => page.evaluate(() => (window as any).quickSent)).toBe("What's new in Tauri?");
  await expect(box).toHaveValue("");
});

test("Web search asks OpenRouter for live results", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem("workspace"))).toBe(true);
  await page.addInitScript(() => {
    const raw = localStorage.getItem("workspace");
    if (!raw || sessionStorage.getItem("provider-set")) return;
    const s = JSON.parse(raw);
    s.settings.provider = "openrouter";
    s.settings.models.openrouter = "fixture-model";
    localStorage.setItem("workspace", JSON.stringify(s));
    sessionStorage.setItem("provider-set", "1");
  });
  await page.reload();
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Add context" }).click();
  await page.getByRole("menuitemcheckbox", { name: /^Web search/ }).click();
  await expect(page.getByRole("button", { name: "Web search on. Turn off" })).toBeVisible();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  const body = await page.evaluate(() => (window as any).chatBodies.at(-1));
  expect(body.plugins).toEqual([{ id: "web" }]);
});

test("retried replies keep earlier versions with ‹ n / N › arrows", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  const up = page.getByRole("button", { name: "Give positive feedback" });
  await up.click();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).chats.length)).toBe(2);
  const versions = page.getByRole("group", { name: "Response versions" });
  await expect(versions).toContainText("2 / 2");
  // The new version has no feedback; the first one kept its thumbs up.
  await expect(up).not.toHaveClass(/selected/);
  await versions.getByRole("button", { name: "Previous version" }).click();
  await expect(versions).toContainText("1 / 2");
  await expect(up).toHaveClass(/selected/);
  await expect(versions.getByRole("button", { name: "Previous version" })).toBeDisabled();
  await versions.getByRole("button", { name: "Next version" }).click();
  await expect(versions).toContainText("2 / 2");
  await expect(up).not.toHaveClass(/selected/);
  // A third try adds a third version, and it survives a reload.
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(versions).toContainText("3 / 3");
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByRole("group", { name: "Response versions" })).toContainText("3 / 3");
});

test("editing a message branches the conversation and arrows switch branches", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  await page.getByRole("button", { name: "Edit message" }).first().click();
  const edit = page.getByRole("textbox", { name: /Edit message/i });
  await edit.fill("Show a friendly greeting");
  await edit.press("Enter");
  await expect.poll(() => page.evaluate(() => (window as any).chats.length)).toBe(2);
  const versions = page.getByRole("group", { name: "Response versions" });
  await expect(versions).toContainText("2 / 2");
  await expect(page.locator(".message-text", { hasText: "Show a friendly greeting" })).toBeVisible();
  await versions.getByRole("button", { name: "Previous version" }).click();
  await expect(versions).toContainText("1 / 2");
  await expect(page.locator(".message-text", { hasText: /^Show a greeting$/ })).toBeVisible();
  await expect(page.locator(".message-text", { hasText: "Show a friendly greeting" })).toHaveCount(0);
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  await versions.getByRole("button", { name: "Next version" }).click();
  await expect(page.locator(".message-text", { hasText: "Show a friendly greeting" })).toBeVisible();
});

test("Take a screenshot attaches the captured image", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Add context" }).click();
  await page.getByRole("menuitem", { name: "Take a screenshot" }).click();
  await expect(page.getByText("Screenshot.png")).toBeVisible();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("What is on my screen?");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  const body = await page.evaluate(() => (window as any).chatBodies.at(-1));
  expect(JSON.stringify(body.messages.at(-1))).toContain("data:image/png;base64,");
});

test("Ditto Code runs on the selected provider with Claude-style permission cards", async ({ page }) => {
  await onEngine(page, "ditto");
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  // Ditto Code takes the same permission modes as Claude Code.
  await page.keyboard.press("Meta+Shift+M");
  await expect(page.getByRole("menu", { name: "Permission mode" }).getByRole("menuitem")).toHaveText([
    /^Manual/,
    /^Accept edits/,
    /^Plan/,
    /^Auto/,
  ]);
  await page.keyboard.press("1");
  // Its model menu lists the provider's models.
  await page.locator(".modelbtn").first().click();
  await expect(page.getByRole("menuitem", { name: "More models…" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Run the tests");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  // Manual mode: Pi's tool call becomes an approval card in Ditto.
  await expect(page.getByText("Ran npm test")).toBeVisible();
  await page.getByRole("button", { name: "Allow once" }).click();
  await expect(page.getByText("Ditto Code finished.")).toBeVisible();
  const turn = await page.evaluate(() => (window as any).agentTurn);
  expect(turn.engine).toBe("ditto");
  expect(turn.inference).toBe("provider");
  expect(turn.permissionMode).toBe("manual");
  expect(await page.evaluate(() => (window as any).dittoDecision?.allow)).toBe(true);
});

test("Mermaid blocks draw as diagrams, keys are masked and triple-click selects a code block", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Draw the flow");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  // The flowchart renders as an SVG diagram, with a toggle back to its source.
  const diagram = page.getByRole("img", { name: "Mermaid diagram" });
  await expect(diagram.locator("svg")).toBeVisible({ timeout: 15000 });
  await expect(diagram).toContainText("Plan");
  const view = page.getByRole("group", { name: "Diagram view" });
  await view.getByRole("button", { name: "Code" }).click();
  await expect(page.locator(".code-block pre").first()).toContainText("Ask --> Plan --> Ship");
  await view.getByRole("button", { name: "Diagram" }).click();
  await expect(diagram).toBeVisible();
  // Keys are masked in prose and in code until the eye is pressed.
  const full = "sk-or-v1-abcdefghijklmnopqrstuvwx1234";
  await expect(page.locator(".messages")).not.toContainText(full);
  await expect(page.locator(".secret")).toContainText("sk-••••");
  await page.getByRole("button", { name: "Show secret", exact: true }).click();
  await expect(page.locator(".secret")).toContainText(full);
  const bash = page.locator(".code-block", { hasText: "echo done" });
  await expect(bash.locator("pre")).not.toContainText(full);
  await bash.getByRole("button", { name: "Show secrets" }).click();
  await expect(bash.locator("pre")).toContainText(full);
  // Triple-click selects the whole block, both lines.
  await bash.locator("pre").click({ clickCount: 3 });
  const selected = await page.evaluate(() => getSelection()?.toString() ?? "");
  expect(selected).toContain("export KEY=");
  expect(selected).toContain("echo done");
});

test("Settings shows disk use, frees space and turns shortcuts off", async ({ page }) => {
  await workspace(page);
  await openSettings(page);
  await page.getByRole("button", { name: "Device storage", exact: true }).click();
  const disk = page.getByRole("region", { name: "Disk use" });
  await expect(disk).toContainText("5.0 MB");
  await expect(disk.getByRole("button", { name: "Clear Ditto Code session history" })).toBeDisabled();
  // Clearing asks first, then reports what it freed and measures again.
  await disk.getByRole("button", { name: "Clear Conversation backups" }).click();
  await disk.getByRole("button", { name: "Cancel" }).click();
  await expect(disk).toContainText("5.0 MB");
  await disk.getByRole("button", { name: "Clear Conversation backups" }).click();
  await disk.getByRole("button", { name: "Clear 5.0 MB" }).click();
  await expect(page.getByText("Freed 5.0 MB")).toBeVisible();
  await expect(disk.getByRole("button", { name: "Clear Conversation backups" })).toBeDisabled();

  // Turn off ⌘/ and the Terminal shortcut; ⌘/ then does nothing.
  await page.getByRole("button", { name: "Keyboard shortcuts", exact: true }).click();
  const help = page.getByRole("switch", { name: "Show keyboard shortcuts shortcut" });
  await expect(help).toHaveAttribute("aria-checked", "true");
  await help.click();
  await expect(help).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
  await page.keyboard.press("Meta+/");
  await page.waitForTimeout(300);
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toHaveCount(0);
  // Menu keys and ⌥Space are switched off natively.
  await openSettings(page);
  await page.getByRole("button", { name: "Keyboard shortcuts", exact: true }).click();
  await page.getByRole("switch", { name: "New session shortcut" }).click();
  await page.getByRole("switch", { name: "Quick entry (from any app) shortcut" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).shortcutsOff))
    .toEqual(["shortcuts", "new", "quick-entry"]);
  await page.keyboard.press("Escape");
  // Restore defaults brings it back.
  await openSettings(page);
  await page.getByRole("button", { name: "Keyboard shortcuts", exact: true }).click();
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Meta+/");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  expect(await page.evaluate(() => (window as any).shortcutsOff)).toEqual([]);
});

test("Send now ends the running turn and sends that queued message next", async ({ page }) => {
  await onEngine(page, "claude");
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("Summarize the notes");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Which format?")).toBeVisible();
  await box.fill("First in line");
  await page.getByRole("button", { name: "Queue message" }).click();
  await box.fill("Do this one now");
  await page.getByRole("button", { name: "Queue message" }).click();
  const queue = page.getByRole("list", { name: "Queued messages" });
  await expect(queue.getByRole("listitem")).toHaveCount(2);
  await queue.getByRole("button", { name: "Send now: Do this one now" }).click();
  // The turn stops and the chosen message goes out first; the other waits.
  await expect.poll(() => page.evaluate(() => (window as any).agentTurn.prompt)).toBe("Do this one now");
  await expect(page.locator(".message.user", { hasText: "Do this one now" })).toBeVisible();
  await expect(queue.getByRole("listitem")).toHaveText([/First in line/]);
});

test("a warning appears at 75% of the context window and can't be dismissed when full", async ({ page }) => {
  await onEngine(page, "claude");
  await workspace(page);
  await page.evaluate(() => Object.assign(window as any, { ctxUsed: 160000, ctxWindow: 200000 }));
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("Summarize the notes");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.getByRole("button", { name: /Markdown/ }).click();
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  const warning = page.locator(".context-warning");
  await expect(warning).toContainText("Context is 80% full");
  await warning.getByRole("button", { name: "Compact" }).click();
  await expect(box).toHaveValue("/compact");
  await warning.getByRole("button", { name: "Dismiss context warning" }).click();
  await expect(warning).toHaveCount(0);
  // A full context can't be dismissed.
  await page.evaluate(() => Object.assign(window as any, { ctxUsed: 200000 }));
  await box.fill("Keep going");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.getByRole("button", { name: /Markdown/ }).click();
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(warning).toContainText("Context limit reached");
  await expect(warning.getByRole("button", { name: "Dismiss context warning" })).toHaveCount(0);
});

test("the session rail shows context, tasks and connectors, and cards can be hidden", async ({ page }) => {
  await onEngine(page, "claude");
  await workspace(page);
  await page.evaluate(() => Object.assign(window as any, { ctxUsed: 50000, ctxWindow: 200000 }));
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Summarize the notes");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.getByRole("button", { name: /Markdown/ }).click();
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.getByText("Summary written.").first()).toBeVisible();
  await page.getByRole("button", { name: "Session details" }).click();
  const rail = page.locator(".session-cards");
  await expect(rail).toContainText("25% used");
  const tasks = rail.getByLabel("Tasks");
  await expect(tasks).toContainText("1 / 2");
  await expect(tasks).toContainText("Writing summary.md");
  // Like Claude Code's Outputs, files the session wrote are listed and open in Files.
  const outputs = rail.getByLabel("Outputs");
  await expect(outputs.getByRole("button", { name: "summary.md" })).toBeVisible();
  // Like Claude Code's, Connectors is one heading row with a count; it opens connectors.
  await expect(rail.getByLabel("Connectors").getByRole("button", { name: /^Connectors/ })).toContainText("added");
  // Right-click a card header to choose cards; the choice is remembered.
  await tasks.locator(".card-title").click({ button: "right" });
  const menu = page.getByRole("menu", { name: "Rail cards" });
  await menu.getByRole("menuitemcheckbox", { name: "Tasks" }).click();
  await expect(rail.getByLabel("Tasks")).toHaveCount(0);
  await expect(menu.getByRole("menuitemcheckbox", { name: "Tasks" })).toHaveAttribute("aria-checked", "false");
  await page.locator(".card-menu-scrim").click();
  await expect(menu).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").settings?.hiddenCards))
    .toEqual(["tasks"]);
  await outputs.getByRole("button", { name: "summary.md" }).click();
  await expect(page.locator(".inspector .panel-tab")).toContainText("Files");
});

test("sidebar projects sort A to Z and reorder by dragging", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({
        version: 1,
        projects: ["/p/alpha", "/p/beta", "/p/gamma"],
        settings: { engine: "claude", projectOrder: "recent" },
      }),
    );
  });
  await workspace(page);
  await page.waitForTimeout(300);
  const names = () =>
    page.locator(".projectrow").evaluateAll((rows) => rows.map((r) => r.textContent!.match(/alpha|beta|gamma/)![0]));
  await expect.poll(names).toEqual(["gamma", "beta", "alpha"]);
  await page.getByRole("button", { name: "Sort projects" }).click();
  await page.getByRole("button", { name: "Name (A to Z)" }).click();
  await expect.poll(names).toEqual(["alpha", "beta", "gamma"]);
  await page.locator(".projectrow", { hasText: "gamma" }).dragTo(page.locator(".projectrow", { hasText: "alpha" }));
  await expect.poll(names).toEqual(["gamma", "alpha", "beta"]);
  await page.getByRole("button", { name: "Sort projects" }).click();
  await expect(
    page.getByRole("dialog", { name: "Sort projects" }).getByRole("button", { name: /^Custom / }),
  ).toHaveClass(/chosen/);
  await page.keyboard.press("Escape");
  // No wait: the pending save is written when the page goes away.
  await page.reload();
  await expect.poll(names).toEqual(["gamma", "alpha", "beta"]);
});

test("a project with many sessions shows more on request", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const threads = Array.from({ length: 15 }, (_, i) => ({
      id: "t" + i,
      title: "Session " + i,
      mode: "code",
      root: "/p/alpha",
      at: 1000 + i,
      messages: [{ id: "m" + i, role: "user", content: "hi" }],
    }));
    localStorage.setItem(
      "workspace",
      JSON.stringify({ version: 1, projects: ["/p/alpha"], threads, settings: { engine: "claude" } }),
    );
  });
  await workspace(page);
  const rows = page.locator(".nested").getByText(/^Session \d+$/);
  await expect(rows).toHaveCount(12);
  await page.getByRole("button", { name: "Show more (3)" }).click();
  await expect(rows).toHaveCount(15);
  await expect(page.getByRole("button", { name: /Show more/ })).toHaveCount(0);
});

test("a staged image can be marked up before sending", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).focus();
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 200;
    c.height = 120;
    const g = c.getContext("2d")!;
    g.fillStyle = "#222";
    g.fillRect(0, 0, 200, 120);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/jpeg"));
    const data = new DataTransfer();
    data.items.add(new File([blob], "screen.jpg", { type: "image/jpeg" }));
    document
      .querySelector("textarea[aria-label=Message]")!
      .dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  const before = await page.locator(".image-chip img").getAttribute("src");
  await page.getByRole("button", { name: "Mark up screen.jpg" }).click();
  const dialog = page.getByRole("dialog", { name: "Mark up image" });
  const done = dialog.getByRole("button", { name: "Done" });
  await expect(done).toBeDisabled();
  const canvas = dialog.getByLabel("Drawing on screen.jpg");
  await expect.poll(() => canvas.evaluate((c: HTMLCanvasElement) => c.width)).toBe(200);
  const box = (await canvas.boundingBox())!;
  const drag = async (x0: number, y0: number, x1: number, y1: number) => {
    await page.mouse.move(box.x + box.width * x0, box.y + box.height * y0);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1, { steps: 6 });
    await page.mouse.up();
  };
  await drag(0.1, 0.1, 0.5, 0.5);
  await dialog.getByRole("button", { name: "Undo mark" }).click();
  await expect(done).toBeDisabled();
  await dialog.getByRole("button", { name: "Box" }).click();
  await dialog.getByRole("button", { name: "Yellow" }).click();
  await drag(0.2, 0.2, 0.8, 0.8);
  // The box outline is yellow on the dark picture.
  const pixel = await canvas.evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext("2d")!.getImageData(Math.round(c.width * 0.2), Math.round(c.height * 0.5), 1, 1).data;
    return [d[0], d[1], d[2]];
  });
  expect(pixel[0]).toBeGreaterThan(200);
  expect(pixel[2]).toBeLessThan(120);
  await done.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mark up screen.png" })).toBeVisible();
  const after = await page.locator(".image-chip img").getAttribute("src");
  expect(after).toMatch(/^data:image\/png;base64,/);
  expect(after).not.toBe(before);
  await page.getByRole("button", { name: "Remove screen.png" }).click();
  await expect(page.locator(".image-chip")).toHaveCount(0);
});

test("Shift-click selects several sessions to archive or delete together", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const threads = ["One", "Two", "Three", "Four"].map((title, i) => ({
      id: "t" + i,
      title,
      mode: "chat",
      root: "",
      at: 1000 + i,
      messages: [{ id: "m" + i, role: "user", content: "hi" }],
    }));
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", threads, settings: {} }));
  });
  await workspace(page);
  const row = (name: string) => page.locator(".thread-row", { hasText: new RegExp("^" + name + "$") });
  await row("One").getByRole("button").first().click();
  await row("Two")
    .getByRole("button")
    .first()
    .click({ modifiers: ["Shift"] });
  await row("Three")
    .getByRole("button")
    .first()
    .click({ modifiers: ["Shift"] });
  // The open session joins the selection.
  await expect(page.locator(".thread-row.chosen")).toHaveCount(3);
  await row("Three")
    .getByRole("button")
    .first()
    .click({ modifiers: ["Shift"] });
  await expect(page.locator(".thread-row.chosen")).toHaveCount(2);
  // An unselected session still gets its own menu.
  await row("Four").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Rename" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".thread-row.chosen")).toHaveCount(2);
  await row("Two").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Archive 2 sessions" }).click();
  await expect(row("One")).toHaveCount(0);
  await expect(row("Two")).toHaveCount(0);
  await expect(page.locator(".thread-row.chosen")).toHaveCount(0);

  await row("Three").getByRole("button").first().click();
  await row("Four")
    .getByRole("button")
    .first()
    .click({ modifiers: ["Shift"] });
  await expect(page.locator(".thread-row.chosen")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(page.locator(".thread-row.chosen")).toHaveCount(0);
  await row("Four")
    .getByRole("button")
    .first()
    .click({ modifiers: ["Shift"] });
  await row("Four").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete 2 sessions" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete 2 sessions?" });
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(row("Three")).toHaveCount(0);
  await expect(row("Four")).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() =>
        JSON.parse(localStorage.getItem("workspace")!).threads.map((t: any) => [t.title, !!t.archived]),
      ),
    )
    .toEqual([
      ["One", true],
      ["Two", true],
    ]);
});

test("a session marked done folds under Done until you send in it again", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const threads = ["Alpha", "Beta"].map((title, i) => ({
      id: "d" + i,
      title,
      mode: "chat",
      root: "",
      at: 1000 + i,
      messages: [{ id: "dm" + i, role: "user", content: "hi" }],
    }));
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", threads, settings: {} }));
  });
  await workspace(page);
  const row = (name: string) => page.locator(".thread-row", { hasText: new RegExp("^" + name + "$") });
  await row("Alpha").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Mark as done" }).click();
  await expect(row("Alpha")).toHaveCount(0);
  const toggle = page.getByRole("button", { name: "Done (1)" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(row("Alpha")).toBeVisible();
  await row("Alpha").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Mark as not done" })).toBeVisible();
  await page.keyboard.press("Escape");
  await row("Alpha").getByRole("button").first().click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("One more thing");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Done \(/ })).toHaveCount(0);
  await expect(row("Alpha")).toBeVisible();
});

test("sessions can be moved into your own sidebar sections", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const threads = ["Bugs", "Ideas", "Notes"].map((title, i) => ({
      id: "s" + i,
      title,
      mode: "chat",
      root: "",
      at: 1000 + i,
      messages: [{ id: "sm" + i, role: "user", content: "hi" }],
    }));
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", threads, settings: {} }));
  });
  await workspace(page);
  const row = (name: string) => page.locator(".thread-row", { hasText: new RegExp("^" + name + "$") });
  const section = page.locator(".user-section");
  await row("Bugs").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to section" }).click();
  await page.getByRole("menuitem", { name: "New section…" }).click();
  await page.getByRole("textbox", { name: "Section name" }).fill("Work");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(section.getByRole("button", { name: "Work", exact: true })).toBeVisible();
  await expect(section.locator(".thread-row")).toHaveText(["Bugs"]);

  // A Shift-click selection moves into the existing section.
  await row("Ideas").getByRole("button").first().click();
  await row("Notes")
    .getByRole("button")
    .first()
    .click({ modifiers: ["Shift"] });
  await row("Notes").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move 2 sessions to section" }).click();
  await page.getByRole("menuitem", { name: "Work" }).click();
  await expect(section.locator(".thread-row")).toHaveCount(3);

  await section.getByRole("button", { name: "Work", exact: true }).click();
  await expect(section.locator(".thread-row")).toHaveCount(0);
  await section.getByRole("button", { name: "Work", exact: true }).click();

  await section.locator(".section-head").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rename section" }).click();
  await page.getByRole("textbox", { name: "Section name" }).fill("Client work");
  await page.getByRole("button", { name: "Rename" }).click();
  await expect(section.getByRole("button", { name: "Client work", exact: true })).toBeVisible();

  await row("Bugs").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to section" }).click();
  await page.getByRole("menuitem", { name: "Remove from section" }).click();
  await expect(section.locator(".thread-row")).toHaveCount(2);
  await expect(row("Bugs")).toBeVisible();

  await section.locator(".section-head").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete section" }).click();
  await expect(section).toHaveCount(0);
  await expect(page.locator(".thread-row")).toHaveCount(3);
  await page.reload();
  await expect(page.locator(".thread-row")).toHaveCount(3);
  await expect(section).toHaveCount(0);
});

test("Chat's Recents are one newest-first list, like Claude's, and the heading folds them", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const now = new Date();
    const noon = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime();
    const day = 864e5;
    const threads = [
      ["Fresh", Math.min(noon, now.getTime() - 1000)],
      ["Last night", noon - day],
      ["Midweek", noon - 3 * day],
      ["Long ago", noon - 60 * day],
    ].map(([title, at], i) => ({
      id: "r" + i,
      title,
      mode: "chat",
      root: "",
      at,
      messages: [{ id: "rm" + i, role: "user", content: "hi" }],
    }));
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", threads, settings: {} }));
  });
  await workspace(page);
  const list = page.getByRole("group", { name: "Recent chats" });
  await expect(list.locator(".thread-row")).toHaveText(["Fresh", "Last night", "Midweek", "Long ago"]);
  await expect(page.locator(".day-label")).toHaveCount(0);
  const heading = page.getByRole("button", { name: "Recents" });
  await heading.click();
  await expect(heading).toHaveAttribute("aria-expanded", "false");
  await expect(list).toHaveCount(0);
  await heading.click();
  await expect(list.locator(".thread-row")).toHaveCount(4);
});

test("sessions can be dragged onto a section, and back onto Recents", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const threads = ["Plan", "Draft", "Review"].map((title, i) => ({
      id: "g" + i,
      title,
      mode: "chat",
      root: "",
      at: Date.now() - (3 - i) * 1000,
      messages: [{ id: "gm" + i, role: "user", content: "hi" }],
    }));
    localStorage.setItem(
      "workspace",
      JSON.stringify({ version: 1, mode: "chat", threads, sections: [{ id: "w", name: "Writing" }], settings: {} }),
    );
  });
  await workspace(page);
  const row = (name: string) => page.locator(".thread-row", { hasText: new RegExp("^" + name + "$") });
  const section = page.locator(".user-section");
  const head = section.locator(".section-head");
  await expect(section.getByText("No sessions here")).toBeVisible();
  await row("Plan").dragTo(head);
  await expect(section.locator(".thread-row")).toHaveText(["Plan"]);

  await row("Draft").getByRole("button").first().click();
  await row("Review")
    .getByRole("button")
    .first()
    .click({ modifiers: ["Shift"] });
  await row("Review").dragTo(head);
  await expect(section.locator(".thread-row")).toHaveCount(3);
  await expect(page.locator(".thread-row.chosen")).toHaveCount(0);

  await section.locator(".thread-row", { hasText: "Plan" }).dragTo(page.getByRole("button", { name: "Recents" }));
  await expect(section.locator(".thread-row")).toHaveCount(2);
  await expect(page.locator(".recent-list .thread-row")).toHaveText(["Plan"]);
});

test("sidebar sessions work from the keyboard: arrows, F2 and Delete", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const threads = ["First", "Second", "Third", "Fourth"].map((title, i) => ({
      id: "k" + i,
      title,
      mode: "chat",
      root: "",
      at: Date.now() - i * 1000,
      messages: [{ id: "km" + i, role: "user", content: "hi" }],
    }));
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", threads, settings: {} }));
  });
  await workspace(page);
  const main = (name: string) =>
    page
      .locator(".thread-row", { hasText: new RegExp("^" + name + "$") })
      .getByRole("button")
      .first();
  await main("First").focus();
  await page.keyboard.press("ArrowDown");
  await expect(main("Second")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await expect(main("Second")).toBeFocused();

  await page.keyboard.press("F2");
  const rename = page.locator(".rename-input");
  await rename.fill("Second, renamed");
  await rename.press("Enter");
  await expect(main("Second, renamed")).toBeVisible();

  await main("Third").focus();
  await page.keyboard.press("Delete");
  const one = page.getByRole("dialog", { name: "Delete chat?" });
  await expect(one).toContainText("Third");
  await one.getByRole("button", { name: "Delete" }).click();
  await expect(page.locator(".thread-row")).toHaveCount(3);

  await main("First").click();
  await main("Fourth").click({ modifiers: ["Shift"] });
  await main("Fourth").focus();
  await page.keyboard.press("ControlOrMeta+Backspace");
  const many = page.getByRole("dialog", { name: "Delete 2 sessions?" });
  await many.getByRole("button", { name: "Delete" }).click();
  await expect(page.locator(".thread-row")).toHaveText(["Second, renamed"]);
});

test("archiving, marking done and deleting a section can be undone from the toast", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const threads = ["Apple", "Banana", "Cherry"].map((title, i) => ({
      id: "u" + i,
      title,
      mode: "chat",
      root: "",
      at: Date.now() - i * 1000,
      pinned: i === 0,
      section: i === 2 ? "fruit" : undefined,
      messages: [{ id: "um" + i, role: "user", content: "hello " + title }],
    }));
    localStorage.setItem(
      "workspace",
      JSON.stringify({ version: 1, mode: "chat", threads, sections: [{ id: "fruit", name: "Fruit" }], settings: {} }),
    );
  });
  await workspace(page);
  const row = (name: string) => page.locator(".thread-row", { hasText: new RegExp("^" + name + "$") });
  const undo = page.locator(".toast").getByRole("button", { name: "Undo" });

  // Archive the open, pinned session, then undo: it's back, pinned and open.
  await row("Apple").getByRole("button").first().click();
  await expect(page.getByText("hello Apple")).toBeVisible();
  await row("Apple").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(row("Apple")).toHaveCount(0);
  await expect(page.locator(".toast")).toContainText("Session archived");
  await undo.click();
  await expect(row("Apple")).toBeVisible();
  await expect(page.getByText("hello Apple")).toBeVisible();
  await expect(page.locator(".toast")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace")!).threads[0].pinned))
    .toBe(true);

  // Bulk archive, then undo.
  await row("Apple").getByRole("button").first().click();
  await row("Banana")
    .getByRole("button")
    .first()
    .click({ modifiers: ["Shift"] });
  await row("Banana").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Archive 2 sessions" }).click();
  await expect(page.locator(".thread-row")).toHaveCount(1);
  await undo.click();
  await expect(page.locator(".thread-row")).toHaveCount(3);

  // Mark done, then undo.
  await row("Banana").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Mark as done" }).click();
  await expect(page.getByRole("button", { name: "Done (1)" })).toBeVisible();
  await undo.click();
  await expect(page.getByRole("button", { name: /^Done \(/ })).toHaveCount(0);

  // Delete a section, then undo: the section and its session come back.
  await page.locator(".section-head").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete section" }).click();
  await expect(page.locator(".user-section")).toHaveCount(0);
  await undo.click();
  await expect(page.locator(".user-section .thread-row")).toHaveText(["Cherry"]);
});

test("a folded project shows when its sessions are running or unread", async ({ page }) => {
  await onEngine(page, "claude");
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("Summarize the notes");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Which format?")).toBeVisible();

  const project = page.locator(".projectrow", { hasText: "workspace" });
  await expect(project.locator(".project-status")).toHaveCount(0);
  await project.getByRole("button").first().click();
  await expect(project.getByRole("img", { name: "1 session running" })).toBeVisible();
  await project.getByRole("button").first().click();
  await expect(project.locator(".project-status")).toHaveCount(0);

  // A finished session marked unread shows the blue dot instead.
  await page.getByRole("button", { name: "Stop generating", exact: true }).click();
  await page.locator(".nested .thread-row").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Mark as unread" }).click();
  await project.getByRole("button").first().click();
  await expect(project.getByRole("img", { name: "1 unread session" })).toBeVisible();
});

test("a very long paste becomes a Pasted text attachment", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.focus();
  const paste = (text: string) =>
    page.evaluate((t) => {
      const data = new DataTransfer();
      data.setData("text/plain", t);
      const el = document.querySelector("textarea[aria-label=Message]")!;
      const ok = el.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
      );
      // The browser only inserts text for a real paste, so do it when the app didn't take it.
      if (ok) document.execCommand("insertText", false, t);
    }, text);
  await paste("short note");
  await expect(box).toHaveValue("short note");
  await expect(page.locator(".attachments")).toHaveCount(0);

  await paste("log line\n".repeat(120));
  await paste("x".repeat(5000));
  await expect(page.getByRole("button", { name: "Remove Pasted text.txt" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove Pasted text 2.txt" })).toBeVisible();
  // Each shows as a card with its first lines and its length, like Claude's.
  const card = page.getByRole("button", { name: "Preview Pasted text.txt" });
  await expect(card.locator(".file-card-text")).toContainText("log line");
  await expect(card).toContainText("Pasted");
  await expect(card).toContainText("120 lines");
  await expect(box).toHaveValue("short note");

  // Clicking a text attachment previews it; Remove in the preview drops it.
  await page.getByRole("button", { name: "Preview Pasted text.txt" }).click();
  const preview = page.getByRole("dialog", { name: "Pasted text.txt" });
  await expect(preview).toContainText("1,080 characters · 121 lines");
  await expect(preview.getByLabel("Contents of Pasted text.txt")).toContainText("log line");
  await preview.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Remove Pasted text.txt" })).toBeVisible();
  await page.getByRole("button", { name: "Preview Pasted text 2.txt" }).click();
  await page.getByRole("dialog", { name: "Pasted text 2.txt" }).getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("button", { name: "Remove Pasted text 2.txt" })).toHaveCount(0);

  await page.getByRole("button", { name: "Send message", exact: true }).click();
  // The attachment sits above the bubble, as a file card.
  const sent = page.locator(".user-files").last();
  await expect(sent).toContainText("Pasted");
  await expect(sent).toContainText("120 lines");
  await expect(sent.locator(".user-file")).toHaveCount(1);
  await expect(page.locator(".attachments")).toHaveCount(0);
});

test("hovering a new message shows when it was sent; older history shows no time", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const threads = [
      {
        id: "old",
        title: "Old chat",
        mode: "chat",
        root: "",
        at: Date.now() - 1000,
        messages: [
          { id: "o1", role: "user", content: "from before timestamps" },
          { id: "o2", role: "assistant", content: "an old reply" },
        ],
      },
    ];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", threads, settings: {} }));
  });
  await workspace(page);
  await page.locator(".thread-row", { hasText: "Old chat" }).getByRole("button").first().click();
  await expect(page.getByText("an old reply")).toBeVisible();
  await expect(page.locator(".msg-time")).toHaveCount(0);

  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("A new question");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  const mine = page.locator(".message.user", { hasText: "A new question" });
  await mine.hover();
  const time = mine.locator(".msg-time");
  await expect(time).toBeVisible();
  await expect(time).toHaveText(/^\d{1,2}:\d{2}\s?(AM|PM)?$/i);
  await expect(time).toHaveAttribute("title", /\d/);
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem("workspace")!).threads[0].messages.map((m: any) => !!m.at)),
    )
    .toEqual([false, false, true, true]);
});

test("Appearance has a code font, Increase contrast and scroll-on-send", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const messages = Array.from({ length: 40 }, (_, i) => ({
      id: "s" + i,
      role: i % 2 ? "assistant" : "user",
      content:
        i === 1
          ? "Here's code: `npm test`\n\n" + "line\n\n".repeat(8)
          : "message " + i + "\n\n" + "filler\n\n".repeat(6),
    }));
    const threads = [{ id: "long", title: "Long chat", mode: "chat", root: "", at: Date.now(), messages }];
    localStorage.setItem(
      "workspace",
      JSON.stringify({ version: 1, mode: "chat", active: "long", threads, settings: {} }),
    );
  });
  await workspace(page);
  const code = page.locator(".message-text code").first();
  await expect(code).toBeVisible();
  const muted = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--muted").trim());
  const before = await muted();

  await openSettings(page);
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await page.getByRole("combobox", { name: "Code font" }).selectOption("menlo");
  await page.getByRole("combobox", { name: "Contrast" }).selectOption("high");
  await page.getByRole("switch", { name: "Scroll to the newest message when sending" }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();

  await expect(page.locator("html")).toHaveAttribute("data-code-font", "menlo");
  expect(await code.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^Menlo/);
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
  expect(await muted()).not.toBe(before);

  // With scroll-on-send off, sending while scrolled up leaves you where you were.
  const scroller = page.locator(".messages");
  await scroller.evaluate((el) => el.scrollTo(0, 0));
  await expect(page.getByRole("button", { name: "Scroll to bottom" })).toBeVisible();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("Stay put");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.locator(".message.user", { hasText: "Stay put" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Scroll to bottom" })).toBeVisible();
  expect(await scroller.evaluate((el) => el.scrollTop)).toBeLessThan(50);
});

test("code blocks are syntax highlighted, with a Code colours setting", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const reply =
      "Here you go:\n\n```ts\n// greet someone\nexport function greet(name: string): string {\n  return `Hi ${name}`;\n}\nconst n = 42;\n```\n\n```zzlang\nplain stays plain\n```";
    const threads = [
      {
        id: "hl",
        title: "Highlight",
        mode: "chat",
        root: "",
        at: Date.now(),
        messages: [
          { id: "h1", role: "user", content: "write greet" },
          { id: "h2", role: "assistant", content: reply },
        ],
      },
    ];
    localStorage.setItem(
      "workspace",
      JSON.stringify({ version: 1, mode: "chat", active: "hl", threads, settings: {} }),
    );
  });
  await workspace(page);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const ts = page.locator(".code-block").first();
  const keyword = ts.locator(".hljs-keyword").first();
  await expect(keyword).toHaveText("export");
  await expect(ts.locator(".hljs-comment")).toHaveText("// greet someone");
  await expect(ts.locator(".hljs-number")).toHaveText("42");
  await expect(page.locator(".code-block").nth(1).locator("[class^=hljs-]")).toHaveCount(0);
  const colour = () => keyword.evaluate((el) => getComputedStyle(el).color);
  const text = await ts.locator("pre").evaluate((el) => getComputedStyle(el).color);
  const ditto = await colour();
  expect(ditto).not.toBe(text);

  await openSettings(page);
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await page.getByRole("combobox", { name: "Code colours" }).selectOption("github");
  await expect(page.locator("html")).toHaveAttribute("data-code-theme", "github");
  const github = await colour();
  expect(github).not.toBe(ditto);
  await page.getByRole("combobox", { name: "Code colours" }).selectOption("plain");
  await page.getByRole("button", { name: "Close dialog" }).click();
  expect(await colour()).toBe(text);

  await ts.getByRole("button", { name: "Copy code" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    "export function greet(name: string): string {",
  );
});

test("notifications can be chosen per event: finished, error and approval", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await setEngine(page, "codex");

  await openSettings(page);
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  const events = page.getByRole("group", { name: "Notify me when a session" });
  await expect(events.getByRole("switch")).toHaveCount(3);
  const main = page.getByRole("switch", { name: "Notifications", exact: true });
  await main.click();
  await expect(events).toHaveCount(0);
  await main.click();
  await expect(events.getByRole("switch")).toHaveCount(3);
  await events.getByRole("switch", { name: "Notify when a session finishes" }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();

  // Ditto in the background: approvals still notify, finishing doesn't.
  await page.evaluate(() => (document.hasFocus = () => false));
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Inspect the project");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Allow Project access?")).toBeVisible();
  await page.getByRole("button", { name: "Allow once" }).click();
  await expect(page.getByText("Codex finished.")).toBeVisible();
  await page.waitForTimeout(300);
  const notices = await page.evaluate(() => (window as any).notices ?? []);
  expect(notices.map((n: any) => n.body)).toEqual(["Needs your approval to continue."]);
});

test("Chrome control pairs the extension and adds a connector", async ({ page }) => {
  await workspace(page);
  await openSettings(page);
  await page.getByRole("button", { name: "Desktop app", exact: true }).click();
  await expect(page.getByLabel("Chrome connection")).toHaveText("Not connected");
  await page.getByRole("button", { name: "Set up" }).click();
  const setup = page.getByRole("group", { name: "Chrome setup" });
  await expect(setup).toContainText("chrome://extensions");
  await expect(setup.getByRole("button", { name: "Show folder" })).toBeVisible();
  await setup.getByRole("button", { name: "Add connector" }).click();
  await expect(page.getByText("Chrome added to your connectors")).toBeVisible();
  await expect(setup.getByRole("button", { name: "Added" })).toBeDisabled();
  await expect(setup).toContainText("--chrome-mcp");
  // The extension connects: Settings notices within a few seconds.
  await page.evaluate(() => ((window as any).chromeConnected = true));
  await expect(page.getByLabel("Chrome connection")).toHaveText("Connected", { timeout: 8000 });
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect.poll(() => page.evaluate(() => JSON.stringify(localStorage))).toContain("--chrome-mcp");
});

test("email notifications go through Mail once you've been away", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await setEngine(page, "codex");
  await openSettings(page);
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await page.getByRole("switch", { name: "Email notifications" }).click();
  const address = page.getByRole("textbox", { name: "Email address" });
  await address.fill("not an address");
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await address.fill("ada@example.com");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Emails go to ada@example.com.")).toBeVisible();
  await page.getByRole("button", { name: "Send test" }).click();
  await expect(page.getByText("Test email sent to ada@example.com")).toBeVisible();
  await page.getByRole("combobox", { name: "Email after away" }).selectOption("0");
  await page.getByRole("button", { name: "Close dialog" }).click();
  const emails = () => page.evaluate(() => (window as any).emails ?? []);
  expect((await emails())[0]).toMatchObject({ to: "ada@example.com", subject: "Ditto: test email" });

  // Away from Ditto: the approval request is emailed too.
  await page.evaluate(() => {
    document.hasFocus = () => false;
    window.dispatchEvent(new Event("blur"));
  });
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Inspect the project");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Allow Project access?")).toBeVisible();
  await expect.poll(async () => (await emails()).length).toBe(2);
  expect((await emails())[1]).toMatchObject({ to: "ada@example.com" });
  expect((await emails())[1].body).toContain("Needs your approval to continue.");

  // Back in Ditto: no email for what happens while you're here.
  await page.evaluate(() => {
    document.hasFocus = () => true;
    window.dispatchEvent(new Event("focus"));
  });
  await page.getByRole("button", { name: "Allow once" }).click();
  await expect(page.getByText("Codex finished.")).toBeVisible();
  await page.waitForTimeout(300);
  expect(await emails()).toHaveLength(2);
});

test("Add context brings in the current browser tab", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Add context" }).click();
  await page.getByRole("menuitem", { name: "Current browser tab" }).click();
  await expect(page.getByText('Added "Release notes" from Google Chrome')).toBeVisible();
  await expect(page.getByText("Release notes.md")).toBeVisible();
  // A page Ditto had to load itself says how to read it as you see it.
  await page.evaluate(() => {
    (window as any).browserTab = {
      browser: "Safari",
      title: "Docs",
      url: "https://example.com/docs",
      text: "Hello",
      source: "fetched",
    };
  });
  await page.getByRole("button", { name: "Add context" }).click();
  await page.getByRole("menuitem", { name: "Current browser tab" }).click();
  await expect(page.getByText("Allow JavaScript from Apple Events in Safari", { exact: false })).toBeVisible();
  await expect(page.getByText("Docs.md")).toBeVisible();
});

test("On Windows the browser tab and test email say what Ditto could do", async ({ page }) => {
  await workspace(page);
  // Only the window title was readable: the note from the app replaces the Apple Events hint.
  await page.evaluate(() => {
    (window as any).browserTab = {
      browser: "Microsoft Edge",
      title: "Quarterly plan",
      url: "",
      text: "",
      source: "title",
      note: "Added \"Quarterly plan\" by its title only: Ditto couldn't read Microsoft Edge's address bar. Paste the address to add the page.",
    };
  });
  await page.getByRole("button", { name: "Add context" }).click();
  await page.getByRole("menuitem", { name: "Current browser tab" }).click();
  await expect(page.getByText("couldn't read Microsoft Edge's address bar", { exact: false })).toBeVisible();
  await expect(page.getByText("Apple Events", { exact: false })).toHaveCount(0);
  await expect(page.getByText("Quarterly plan.md")).toBeVisible();

  // The test email opens a draft in the mail app rather than sending.
  await page.evaluate(() => {
    (window as any).emailReply = "Opened an email to ada@example.com in your mail app. Send it from there.";
  });
  await openSettings(page);
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await page.getByRole("switch", { name: "Email notifications" }).click();
  await page.getByRole("textbox", { name: "Email address" }).fill("ada@example.com");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Send test" }).click();
  await expect(
    page.getByText("Opened an email to ada@example.com in your mail app. Send it from there."),
  ).toBeVisible();
  await expect(page.getByText("Test email sent to", { exact: false })).toHaveCount(0);
});

test("Keep awake holds off sleep only while a session runs, and only when turned on", async ({ page }) => {
  await onEngine(page, "claude");
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  const calls = () => page.evaluate(() => (window as any).keepAwake ?? []);
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  const stop = page.getByRole("button", { name: "Stop generating", exact: true });

  // Off (the default): a running turn never asks to stay awake.
  await box.fill("Summarize the notes");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Which format?")).toBeVisible();
  expect(await calls()).not.toContain(true);
  await stop.click();

  await openSettings(page);
  await page.getByRole("button", { name: "Desktop app", exact: true }).click();
  await page.getByRole("switch", { name: "Keep awake while a session runs" }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();

  await box.fill("Summarize the notes");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Which format?").last()).toBeVisible();
  await expect.poll(async () => (await calls()).at(-1)).toBe(true);
  await stop.click();
  await expect.poll(async () => (await calls()).at(-1)).toBe(false);
});

test("Run on startup reads and writes the login item", async ({ page }) => {
  await workspace(page);
  await openSettings(page);
  await page.getByRole("button", { name: "Desktop app", exact: true }).click();
  const toggle = page.getByRole("switch", { name: "Run on startup" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  expect(await page.evaluate(() => (window as any).atLogin)).toBe(true);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  expect(await page.evaluate(() => (window as any).atLogin)).toBe(false);
});

test("Show in menu bar is on by default and can be turned off", async ({ page }) => {
  await workspace(page);
  const calls = () => page.evaluate(() => (window as any).menuBar ?? []);
  // On by default, like Claude: the icon is added at start.
  await expect.poll(async () => (await calls()).at(-1)).toBe(true);
  await openSettings(page);
  await page.getByRole("button", { name: "Desktop app", exact: true }).click();
  const toggle = page.getByRole("switch", { name: "Show in menu bar" });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect.poll(async () => (await calls()).at(-1)).toBe(false);
  await toggle.click();
  await expect.poll(async () => (await calls()).at(-1)).toBe(true);
});

test("Bounce Dock icon asks for attention on approvals only when turned on", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await setEngine(page, "codex");
  const bounces = () => page.evaluate(() => (window as any).attention ?? 0);
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await page.evaluate(() => (document.hasFocus = () => false));

  // Off by default.
  await box.fill("Inspect the project");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Allow Project access?")).toBeVisible();
  expect(await bounces()).toBe(0);
  await page.getByRole("button", { name: "Allow once" }).click();
  await expect(page.getByText("Codex finished.")).toBeVisible();

  await openSettings(page);
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await page.getByRole("switch", { name: "Bounce Dock icon for approvals" }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();

  await box.fill("Inspect the project");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Allow Project access?").last()).toBeVisible();
  await expect.poll(bounces).toBe(1);
});

test("long chats render the latest messages first and load earlier ones", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const messages = Array.from({ length: 150 }, (_, i) => ({
      id: "m" + i,
      role: i % 2 ? "assistant" : "user",
      content: "Message number " + i,
    }));
    const threads = [{ id: "long", title: "Long chat", mode: "chat", root: "", at: 1000, messages }];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", threads, settings: {} }));
  });
  await workspace(page);
  await page.locator(".thread-row", { hasText: "Long chat" }).getByRole("button").first().click();
  const shown = page.locator("article.message");
  await expect(shown).toHaveCount(60);
  await expect(page.getByText("Message number 149", { exact: true })).toBeVisible();
  await expect(page.getByText("Message number 89", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Show earlier messages (90)" }).click();
  await expect(shown).toHaveCount(120);
  // The view stays where it was instead of jumping to the oldest message.
  await expect(page.getByText("Message number 90", { exact: true })).toBeInViewport();

  // Scrolling to the top loads the rest.
  await page.locator(".messages").evaluate((el) => (el.scrollTop = 0));
  await expect(shown).toHaveCount(150);
  await expect(page.getByRole("button", { name: /Show earlier messages/ })).toHaveCount(0);

  // Replies out of view skip rendering; the latest message always renders.
  expect(
    await page.evaluate(() => {
      const replies = [...document.querySelectorAll(".message-inner > article.message.assistant")];
      return [getComputedStyle(replies[0]).contentVisibility, getComputedStyle(replies.at(-1)!).contentVisibility];
    }),
  ).toEqual(["auto", "visible"]);

  // Back at the latest message, the earlier ones are unloaded and the view stays at the bottom.
  await page.locator(".messages").evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(shown).toHaveCount(60);
  await expect(page.getByText("Message number 149", { exact: true })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Show earlier messages (90)" })).toBeAttached();
});

test("Downloads: ask each time, or save straight to a chosen folder", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  const row = page.locator(".thread-row", { hasText: "Show a greeting" });
  const exportIt = async () => {
    await row.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Export transcript" }).click();
  };

  // Default: the save dialog asks.
  await exportIt();
  await expect.poll(() => page.evaluate(() => (window as any).saveDialogs ?? [])).toEqual(["Show a greeting.md"]);

  await openSettings(page);
  await page.getByRole("button", { name: "Desktop app", exact: true }).click();
  await page.getByRole("combobox", { name: "Downloads" }).selectOption("folder");
  await expect(page.getByText("Download folder")).toBeVisible();
  await page.getByRole("button", { name: "Change…" }).click();
  await expect(page.getByText("/Users/ada/Exports")).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();

  await exportIt();
  await expect(page.getByText("Saved Show a greeting.md")).toBeVisible();
  const saved = await page.evaluate(() => (window as any).downloads);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ name: "Show a greeting.md", folder: "/Users/ada/Exports" });
  expect(saved[0].content).toContain("Show a greeting");
  await expect(page.getByRole("button", { name: /Show in (Finder|Explorer)/ })).toBeVisible();
  expect(await page.evaluate(() => (window as any).saveDialogs)).toHaveLength(1);
});

test("Open links in sends chat links to the chosen browser", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const messages = [
      { id: "u", role: "user", content: "Where are the docs?" },
      { id: "a", role: "assistant", content: "See [the docs](https://example.com/docs)." },
    ];
    const threads = [{ id: "l", title: "Docs link", mode: "chat", root: "", at: 1000, messages }];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", threads, settings: {} }));
  });
  await workspace(page);
  await page.locator(".thread-row", { hasText: "Docs link" }).getByRole("button").first().click();
  const links = () => page.evaluate(() => (window as any).links ?? []);

  await page.getByRole("link", { name: "the docs" }).click();
  await expect.poll(links).toEqual([{ url: "https://example.com/docs", browser: null }]);

  await openSettings(page);
  await page.getByRole("button", { name: "Desktop app", exact: true }).click();
  const choice = page.getByRole("combobox", { name: "Open links in" });
  await expect(choice.locator("option")).toHaveText(["Default browser", "Safari", "Google Chrome", "Firefox"]);
  await choice.selectOption("Firefox");
  await page.getByRole("button", { name: "Close dialog" }).click();

  await page.getByRole("link", { name: "the docs" }).click();
  await expect
    .poll(async () => (await links()).at(-1))
    .toEqual({ url: "https://example.com/docs", browser: "Firefox" });
});

test("Break reminder suggests a break after active time, and can snooze", async ({ page }) => {
  // About an hour of simulated use; GitHub's runners need more than the default 30 s.
  test.setTimeout(90_000);
  await page.clock.install();
  await workspace(page);
  await page.evaluate(() => (document.hasFocus = () => true));
  await openSettings(page);
  await page.getByRole("button", { name: "Wellbeing", exact: true }).click();
  await page.getByRole("combobox", { name: "Break reminder" }).selectOption("30");
  await page.getByRole("button", { name: "Close dialog" }).click();
  const reminder = page.getByText("You've been working for 30 minutes. Time for a short break?");
  // Active use: some input every few minutes (a minute counts if there was input in the last 5).
  // fastForward fires the once-a-minute tick without running every animation frame in between.
  const work = async (minutes: number) => {
    for (let m = 0; m < minutes; m++) {
      if (m % 4 === 0) await page.mouse.move(100 + (m % 7), 200);
      await page.clock.fastForward(60_000);
    }
  };

  await work(29);
  await expect(reminder).toHaveCount(0);
  await work(1);
  await expect(reminder).toBeVisible();

  // Snooze: 10 more active minutes bring it back.
  await page.getByRole("button", { name: "Snooze 10 min" }).click();
  await expect(reminder).toHaveCount(0);
  await work(10);
  await expect(reminder).toBeVisible();
  await page.getByRole("button", { name: "Snooze 10 min" }).click();

  // Fifteen idle minutes count as a break, so the next reminder needs 30 active minutes again.
  await page.clock.fastForward(16 * 60_000);
  await work(20);
  await expect(reminder).toHaveCount(0);
});

test("Daily limit says once a day when today's active time reaches it", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 7, 10, 0) });
  await page.addInitScript(() =>
    localStorage.setItem("ditto-usage", JSON.stringify({ day: "2026-12-07", minutes: 58 })),
  );
  await workspace(page);
  await page.evaluate(() => (document.hasFocus = () => true));
  await openSettings(page);
  await page.getByRole("button", { name: "Wellbeing", exact: true }).click();
  await expect(page.getByText("Today so far: 58 minutes.")).toBeVisible();
  await page.getByRole("combobox", { name: "Daily limit" }).selectOption("60");
  await page.getByRole("button", { name: "Close dialog" }).click();
  const limit = page.getByText("You've used Ditto for an hour today, your daily limit.");
  const work = async (minutes: number) => {
    for (let m = 0; m < minutes; m++) {
      await page.mouse.move(100 + (m % 7), 200);
      await page.clock.runFor(60_000);
    }
  };

  await work(1);
  await expect(limit).toHaveCount(0);
  await work(1);
  await expect(limit).toBeVisible();
  // Only once a day.
  await page.clock.runFor(6_000);
  await expect(limit).toHaveCount(0);
  await work(10);
  await expect(page.getByText(/your daily limit/)).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("ditto-usage")!))).toMatchObject({
    day: "2026-12-07",
    minutes: 70,
    warned: true,
  });
});

test("Wellbeing: Reflect recaps your chats and quiet hours pause notifications", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 8, 21, 58) });
  await page.addInitScript(() => {
    const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 15).getTime();
    const msg = (id: string, when: number) => ({ id, role: "user", content: "hi", at: when });
    const threads = [
      {
        id: "1",
        title: "Rust tauri build",
        mode: "code",
        root: "/p",
        at: at(1, 22),
        messages: [msg("a", at(1, 22)), msg("b", at(2, 22))],
      },
      {
        id: "2",
        title: "Tauri window menu",
        mode: "code",
        root: "/p",
        at: at(3, 22),
        messages: [msg("c", at(3, 22)), msg("d", at(3, 23))],
      },
      { id: "3", title: "Dinner recipes", mode: "chat", root: "", at: at(4, 9), messages: [msg("e", at(4, 9))] },
      {
        id: "4",
        title: "Secret plans",
        mode: "chat",
        root: "",
        at: at(5, 9),
        incognito: true,
        messages: [msg("f", at(5, 9))],
      },
      {
        id: "5",
        title: "Old tauri notes",
        mode: "chat",
        root: "",
        at: new Date(2026, 3, 1).getTime(),
        messages: [msg("g", new Date(2026, 3, 1).getTime())],
      },
    ];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", threads, settings: {} }));
  });
  await workspace(page);
  await openSettings(page);
  await page.getByRole("button", { name: "Wellbeing", exact: true }).click();
  const recap = page.getByRole("region", { name: "Reflect" });
  // Past month: three chats (not incognito, not April), five messages on four days.
  await expect(recap.locator(".reflect-stats")).toContainText("3chats");
  await expect(recap.locator(".reflect-stats")).toContainText("5messages sent");
  await expect(recap.locator(".reflect-stats")).toContainText("4active days");
  await expect(recap.locator(".reflect-topics li").first()).toHaveText("tauri2");
  await expect(recap).toContainText("usually at night, around 10");
  await expect(recap).not.toContainText("secret");
  await recap.getByRole("combobox", { name: "Recap period" }).selectOption("12");
  await expect(recap.locator(".reflect-stats")).toContainText("4chats");
  await expect(recap.locator(".reflect-topics li").first()).toHaveText("tauri3");

  // Quiet hours from 22:00: Ditto says when they start.
  await page.getByRole("switch", { name: "Quiet hours" }).click();
  await expect(page.getByLabel("Quiet hours start")).toHaveValue("22:00");
  await page.getByRole("button", { name: "Close dialog" }).click();
  const notice = page.getByText("Quiet hours have started. Notifications are paused until 07:00.");
  await page.clock.runFor(60_000);
  await expect(notice).toHaveCount(0);
  await page.clock.runFor(60_000);
  await expect(page.getByText("Quiet hours have started. Notifications are paused until 07:00.")).toBeVisible();
});

test("chart blocks draw an interactive chart", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const spec = {
      type: "bar",
      title: "Signups by quarter",
      labels: ["Q1", "Q2", "Q3", "Q4"],
      series: [
        { name: "2025", data: [120, 180, 150, 210] },
        { name: "2026", data: [160, 220, 260, 300] },
      ],
    };
    const messages = [
      { id: "u", role: "user", content: "Chart the signups" },
      {
        id: "a",
        role: "assistant",
        content:
          "Here it is:\n\n```chart\n" +
          JSON.stringify(spec) +
          '\n```\n\nAnd a broken one:\n\n```chart\n{"type":"pie"}\n```',
      },
    ];
    const threads = [{ id: "c", title: "Signups chart", mode: "chat", root: "", at: 1000, messages }];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", threads, settings: {} }));
  });
  await workspace(page);
  await page.locator(".thread-row", { hasText: "Signups chart" }).getByRole("button").first().click();
  const chart = page.locator("figure.chart");
  await expect(chart).toHaveCount(1);
  await expect(chart.locator("figcaption")).toHaveText("Signups by quarter");
  await expect(chart.locator("svg rect[rx]")).toHaveCount(8);

  // Hovering a quarter shows every series' value.
  await chart.locator(".chart-hit").nth(2).hover();
  const tip = page.getByRole("tooltip");
  await expect(tip).toContainText("Q3");
  await expect(tip).toContainText("2025: 150");
  await expect(tip).toContainText("2026: 260");

  // The legend hides a series.
  await chart.getByRole("button", { name: "2025" }).click();
  await expect(chart.getByRole("button", { name: "2025" })).toHaveAttribute("aria-pressed", "false");
  await expect(chart.locator("svg rect[rx]")).toHaveCount(4);

  // Code view shows the JSON, and Chart brings it back.
  const views = page.getByRole("group", { name: "Diagram view" });
  await views.getByRole("button", { name: "Code", exact: true }).click();
  await expect(chart).toHaveCount(0);
  await expect(page.getByText('"Signups by quarter"')).toBeVisible();
  await views.getByRole("button", { name: "Chart", exact: true }).click();
  await expect(chart).toHaveCount(1);

  await expect(page.getByText(`Couldn't draw this chart: type must be "bar" or "line".`)).toBeVisible();
});

test("Memory: Remember this, edit in Settings, and send with chats", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  const system = async () => page.evaluate(() => (window as any).chatBodies.at(-1).messages[0].content as string);
  expect(await system()).not.toContain("Things to remember");

  // Remember this, with Undo.
  await page.locator("article.message.user").hover();
  await page.getByRole("button", { name: "Remember this" }).click();
  await expect(page.getByText("Saved to memory")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await page.locator("article.message.user").hover();
  await page.getByRole("button", { name: "Remember this" }).click();

  await openSettings(page);
  await page.getByRole("button", { name: "Your Ditto", exact: true }).click();
  // Like Claude, the memory opens from its row and exports as Markdown.
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Memory 1" })).toHaveValue("Show a greeting");
  await expect(page.getByRole("textbox", { name: "Memory 2" })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Add to memory" }).fill("I write in British English");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Forget memory 1" }).click();
  await expect(page.getByRole("textbox", { name: "Memory 1" })).toHaveValue("I write in British English");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).exportedText))
    .toBe("# Ditto's memory\n\n- I write in British English\n");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Memory 1" })).toHaveCount(0);
  await page.getByRole("button", { name: "Close dialog" }).click();

  await box.fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect.poll(system).toContain("Things to remember about the user:\n- I write in British English");
  expect(await system()).not.toContain("- Show a greeting");

  // Turning memory off leaves it out.
  await openSettings(page);
  await page.getByRole("button", { name: "Your Ditto", exact: true }).click();
  await page.getByRole("switch", { name: "Use memory" }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await box.fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect.poll(async () => page.evaluate(() => (window as any).chatBodies.length)).toBe(3);
  expect(await system()).not.toContain("Things to remember");
});

test("Remember automatically saves facts the model marks, hidden from the reply", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  const memory = () => page.evaluate(() => JSON.parse(localStorage.getItem("workspace")!).settings.memory ?? []);
  const system = () => page.evaluate(() => (window as any).chatBodies.at(-1).messages[0].content as string);

  // Off by default: the tag never shows, and nothing is saved.
  await box.fill("I write in British English");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Noted, I'll use British spelling.")).toBeVisible();
  await expect(page.getByText(/remember>/)).toHaveCount(0);
  expect(await system()).not.toContain("<remember>");
  expect(await memory()).toEqual([]);

  await openSettings(page);
  await page.getByRole("button", { name: "Your Ditto", exact: true }).click();
  await page.getByRole("switch", { name: "Generate memory from chats" }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();

  await box.fill("I write in British English");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Remembered: Writes in British English")).toBeVisible();
  expect(await system()).toContain("<remember>");
  await expect.poll(memory).toEqual(["Writes in British English"]);
  await expect(page.getByText(/remember>/)).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(memory).toEqual([]);
});

test("Remember automatically works in Codex sessions too", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({ version: 1, mode: "chat", threads: [], settings: { autoMemory: true } }),
    );
  });
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await setEngine(page, "codex");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("I write in British English");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.getByRole("button", { name: "Allow once" }).click();
  await expect(page.getByText("Codex finished.")).toBeVisible();
  expect(await page.evaluate(() => (window as any).agentTurn.prompt)).toContain("<remember>");
  await expect(page.getByText("Remembered: Writes in British English")).toBeVisible();
  await expect(page.getByText(/remember>/)).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace")!).settings.memory))
    .toEqual(["Writes in British English"]);
});

test("Read aloud speaks replies in the chosen female or male voice", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    const voice = (name: string, voiceURI: string, lang = "en-US") => ({
      name,
      voiceURI,
      lang,
      localService: true,
      default: false,
    });
    const list = [
      voice("Samantha", "com.apple.voice.compact.en-US.Samantha"),
      voice("Ava (Premium)", "com.apple.voice.premium.en-US.Ava"),
      voice("Zarvox", "com.apple.speech.synthesis.voice.Zarvox"),
      voice("Daniel", "com.apple.voice.compact.en-GB.Daniel", "en-GB"),
      voice("Evan (Enhanced)", "com.apple.voice.enhanced.en-US.Evan"),
    ];
    w.spoken = [];
    let queue: any[] = [];
    const synth = {
      getVoices: () => list,
      speak: (u: any) => {
        w.spoken.push({ text: u.text, voice: u.voice?.name, rate: u.rate });
        queue.push(u);
      },
      cancel: () => (queue = []),
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    Object.defineProperty(window, "speechSynthesis", { value: synth });
    w.SpeechSynthesisUtterance = function (this: any, text: string) {
      this.text = text;
    };
    // Finishes everything queued, like the voice reaching the end.
    w.finishSpeaking = () => {
      const q = queue;
      queue = [];
      q.forEach((u) => u.onend?.());
    };
    const messages = [
      { id: "u", role: "user", content: "Say hello" },
      {
        id: "a",
        role: "assistant",
        content: "**Hello** there. See [the docs](https://example.com).\n\n```js\nconsole.log(1)\n```\n\nBye!",
      },
    ];
    const threads = [{ id: "r", title: "Read me", mode: "chat", root: "", at: 1000, messages }];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", threads, settings: {} }));
  });
  await workspace(page);
  await page.locator(".thread-row", { hasText: "Read me" }).getByRole("button").first().click();
  const spoken = () => page.evaluate(() => (window as any).spoken);

  await page.locator("article.message.assistant").hover();
  await page.getByRole("button", { name: "Read aloud" }).click();
  await expect(page.getByRole("button", { name: "Stop reading" })).toBeVisible();
  // Markdown and code are left out, and the Premium female voice is used.
  await expect.poll(spoken).toEqual([
    { text: "Hello there.", voice: "Ava (Premium)", rate: 1 },
    { text: "See the docs.", voice: "Ava (Premium)", rate: 1 },
    { text: "Bye!", voice: "Ava (Premium)", rate: 1 },
  ]);
  await page.evaluate(() => (window as any).finishSpeaking());
  await expect(page.getByRole("button", { name: "Read aloud" })).toBeVisible();

  // Male voice, faster.
  await openSettings(page);
  await page.getByRole("button", { name: "Desktop app", exact: true }).click();
  await expect(page.getByText("Ava (Premium), a Mac system voice.")).toBeVisible();
  await page.getByRole("combobox", { name: "Read-aloud voice" }).selectOption("male");
  await expect(
    page.getByText("Evan (Enhanced), a Mac system voice. Download the natural voices for far more realistic speech."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Manage voices…" }).click();
  expect(await page.evaluate(() => (window as any).voiceSettingsOpened)).toBe(true);
  await page.getByRole("combobox", { name: "Speaking speed" }).selectOption("1.15");
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.evaluate(() => ((window as any).spoken = []));
  await page.locator("article.message.assistant").hover();
  await page.getByRole("button", { name: "Read aloud" }).click();
  await expect
    .poll(async () => (await spoken())[0])
    .toEqual({ text: "Hello there.", voice: "Evan (Enhanced)", rate: 1.15 });
  // Stop reading cancels it.
  await page.getByRole("button", { name: "Stop reading" }).click();
  await expect(page.getByRole("button", { name: "Read aloud" })).toBeVisible();
});

test("Natural voices download once and then read replies on this Mac", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.spoken = [];
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => [{ name: "Samantha", voiceURI: "com.apple.voice.compact.en-US.Samantha", lang: "en-US" }],
        speak: (u: any) => w.spoken.push(u.text),
        cancel: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
      },
    });
    const messages = [
      { id: "u", role: "user", content: "Hi" },
      { id: "a", role: "assistant", content: "Hello there. This one is read by the **natural** voice." },
    ];
    const threads = [{ id: "n", title: "Natural", mode: "chat", root: "", at: 1000, messages }];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", threads, settings: {} }));
  });
  await workspace(page);
  await page.evaluate(() => {
    const w = window as any;
    const invoke = w.__TAURI_INTERNALS__.invoke;
    w.said = [];
    w.__TAURI_INTERNALS__.invoke = async (cmd: string, a: any) => {
      if (cmd !== "tts_speak") return invoke(cmd, a);
      w.said.push({ tokens: a.tokens.length, style: a.style.length, speed: a.speed });
      return new Float32Array(2400).buffer;
    };
  });
  await openSettings(page);
  await page.getByRole("button", { name: "Desktop app", exact: true }).click();
  await expect(page.getByText("A one-time 92 MB download", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Download" }).click();
  await expect(page.getByText("Downloading… 50%")).toBeVisible();
  await page.evaluate(() => (window as any).finishTtsDownload());
  await expect(page.getByText("Downloaded. Replies are read by a neural voice", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Manage voices…" })).toHaveCount(0);
  // Thirteen natural voices, American and British.
  const picker = page.getByRole("combobox", { name: "Read-aloud voice" });
  await expect(picker.locator("option")).toHaveCount(13);
  await picker.selectOption("bm_george");
  await expect(page.getByText("George, a natural British English voice that runs on this Mac.")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").settings.voice))
    .toBe("male");
  await page.getByRole("button", { name: "Close dialog" }).click();

  await page.locator(".thread-row", { hasText: "Natural" }).getByRole("button").first().click();
  await page.locator("article.message.assistant").hover();
  const voiceFile = page.waitForRequest(/bm_george\.bin/);
  await page.getByRole("button", { name: "Read aloud" }).click();
  await voiceFile;
  // Phonemes go to the native model with George's style; the system voice stays quiet.
  await expect.poll(() => page.evaluate(() => (window as any).said.length), { timeout: 15_000 }).toBeGreaterThan(0);
  const said = await page.evaluate(() => (window as any).said);
  expect(said[0].style).toBe(256);
  expect(said[0].tokens).toBeGreaterThan(5);
  expect(said[0].speed).toBe(1);
  await expect(page.getByRole("button", { name: "Read aloud" })).toBeVisible({ timeout: 10_000 });
  // Only a silent blank utterance (which unlocks speech inside the click) went to the Mac voice.
  expect(await page.evaluate(() => (window as any).spoken.filter((t: string) => t.trim()))).toEqual([]);

  // Removing the model falls back to the Mac's voice.
  await openSettings(page);
  await page.getByRole("button", { name: "Desktop app", exact: true }).click();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("button", { name: "Download" })).toBeVisible();
});

test("Voice conversation sends dictation on release and reads the reply aloud", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.spoken = [];
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => [{ name: "Samantha", voiceURI: "com.apple.voice.compact.en-US.Samantha", lang: "en-US" }],
        speak: (u: any) => w.spoken.push(u.text),
        cancel: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
      },
    });
    w.SpeechSynthesisUtterance = function (this: any, text: string) {
      this.text = text;
    };
    if (!localStorage.getItem("workspace"))
      localStorage.setItem(
        "workspace",
        JSON.stringify({ version: 1, mode: "chat", threads: [], settings: { voiceMode: true } }),
      );
  });
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const recorder = page.getByRole("button", { name: "Press and hold to record" });
  await recorder.dispatchEvent("pointerdown", { pointerId: 1, isPrimary: true, button: 0 });
  await expect.poll(() => page.evaluate(() => Boolean((window as any).recordingStarted))).toBe(true);
  await page.locator(".voice-toggle").dispatchEvent("pointerup", { pointerId: 1, isPrimary: true, button: 0 });
  // Sent without pressing Send, and the draft is cleared.
  await expect(page.locator("article.message.user")).toContainText("Make a coding plan");
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue("");
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).spoken)).toContain("Here is the greeting.");
});

test("A chat can be added to a project from its menu, and removed again", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const threads = [
      {
        id: "c1",
        title: "Plan a cache",
        mode: "chat",
        root: "",
        at: Date.now(),
        messages: [{ id: "u1", role: "user", content: "Hi" }],
      },
    ];
    localStorage.setItem(
      "workspace",
      JSON.stringify({ version: 1, mode: "chat", active: "c1", threads, projects: ["/Users/ada/notes"] }),
    );
  });
  await workspace(page);
  const row = page.locator(".thread-row", { hasText: "Plan a cache" });
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Add to project" }).click();
  await page.getByRole("menuitem", { name: "notes" }).click();
  await expect(page.getByText("Added to notes")).toBeVisible();
  await expect(page.locator(".composer-meta, .project-chip").getByText("notes").first()).toBeVisible();
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Change project" }).click();
  await page.getByRole("menuitem", { name: "Remove from project" }).click();
  await expect(page.getByText("Removed from notes")).toBeVisible();
  await expect(page.getByRole("button", { name: /Project or folder/ })).toBeVisible();
});

test("An HTML code block in a reply opens a live preview, like an artifact", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const reply = "Here it is.\n\n```html\n<!doctype html><h1>Hello preview</h1>\n```\n\n```ts\nconst a = 1;\n```";
    const threads = [
      {
        id: "c1",
        title: "Landing page",
        mode: "chat",
        root: "",
        at: Date.now(),
        messages: [
          { id: "u1", role: "user", content: "Make a page" },
          { id: "a1", role: "assistant", content: reply, model: "fixture" },
        ],
      },
    ];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", active: "c1", threads }));
  });
  await workspace(page);
  // Only the page gets Preview; plain code doesn't.
  await expect(page.getByRole("button", { name: "Preview", exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  // It opens beside the chat, as Claude's artifacts do.
  await expect(page.getByRole("complementary", { name: "Landing page" })).toBeVisible();
  await expect(page.getByTitle("Landing page preview")).toBeVisible();
  const previews: string[] = await page.evaluate(() => (window as any).previews);
  expect(previews.map((v) => v.trim())).toEqual(["<!doctype html><h1>Hello preview</h1>"]);
});

test("The plugin marketplace browses, filters and installs plugins, and adds skills", async ({ page }) => {
  await workspace(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await openWorkspacePage(page, "Plugins");
  await button("Browse plugins").click();
  const market = page.getByRole("region", { name: "Plugin marketplace" });
  await expect(market).toContainText("3 plugins · from 2 marketplaces");
  await expect(market.locator(".market-card")).toHaveCount(3);
  // Made for Codex, then a search.
  await market.getByRole("button", { name: "Codex", exact: true }).click();
  await expect(market.locator(".market-card")).toHaveCount(1);
  await market.getByRole("button", { name: "All", exact: true }).click();
  await market.getByRole("button", { name: "Productivity" }).click();
  await expect(market.locator(".market-card")).toHaveCount(1);
  await market.getByRole("button", { name: "All categories" }).click();
  await market.getByRole("textbox", { name: "Search plugins" }).fill("pull requests");
  await expect(market.locator(".market-card")).toHaveCount(2);
  await expect(market).toContainText("2 plugins match “pull requests”");

  // Install asks first, then uses the tool's own installer.
  await market.getByRole("button", { name: "Install code-review" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Install only ones you trust");
  await dialog.getByRole("button", { name: "Install", exact: true }).click();
  await expect(page.getByText("Installed code-review. New Claude Code sessions can use it.")).toBeVisible();
  await expect(market.getByRole("button", { name: "Remove code-review" })).toContainText("Installed");
  await market.getByRole("button", { name: "Remove github" }).click();
  await expect(page.getByText("Removed github from Claude Code.")).toBeVisible();
  expect(await page.evaluate(() => (window as any).marketCalls)).toEqual([
    { tool: "claude", id: "code-review@claude-plugins-official", install: true },
    { tool: "claude", id: "github@claude-plugins-official", install: false },
  ]);

  // A failed install says why.
  await page.evaluate(() => ((window as any).marketError = "marketplace not found"));
  await market.getByRole("textbox", { name: "Search plugins" }).fill("");
  await market.getByRole("button", { name: "Install Linear" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Install", exact: true }).click();
  await expect(page.getByText("Couldn't install Linear: marketplace not found")).toBeVisible();

  // Skills from the marketplaces join your own.
  await button("Browse skills").click();
  const library = page.getByRole("region", { name: "Skill library" });
  await expect(library.locator(".market-card")).toHaveCount(2);
  await library.getByRole("button", { name: "Add check-diff" }).click();
  await expect(page.getByText("Added check-diff to your skills")).toBeVisible();
  await expect(library.getByRole("button", { name: "Added check-diff" })).toBeDisabled();
  await button("Skills").click();
  await expect(page.locator(".card", { hasText: "check-diff" })).toContainText("Look for bugs");
});

test("GitHub connects like Claude's connector and its tools work in chat after approval", async ({ page }) => {
  await workspace(page);
  await openWorkspacePage(page, "Plugins");
  await page.getByRole("button", { name: "Connectors", exact: true }).click();
  const featured = page.locator(".connector-featured");
  await expect(featured).toContainText("GitHub");
  await featured.getByRole("button", { name: "Connect" }).click();
  // Signs in with the GitHub CLI account against GitHub's remote MCP server.
  const row = page.locator(".connector-row", { hasText: "GitHub" });
  await expect(row).toContainText("Connected · 2 tools · your GitHub CLI account");
  const first = (await page.evaluate(() => (window as any).mcpCalls))[0];
  expect(first).toMatchObject({ url: "https://api.githubcopilot.com/mcp/", auth: "github", tool: null });
  await expect(featured).toHaveCount(0);
  await expect(row.getByRole("switch", { name: "Use GitHub in chats" })).toHaveAttribute("aria-checked", "true");

  // In a chat, GitHub's tools are offered; each call waits for approval.
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  // "/" and "@" work in Chat too, like Claude's: chat commands and connector mentions.
  const chatBox = page.getByRole("textbox", { name: "Message", exact: true });
  await chatBox.fill("/");
  const commands = page.getByRole("listbox", { name: "Commands" });
  for (const c of ["/research", "/web", "/think", "/style", "/export"])
    await expect(commands.getByRole("option", { name: new RegExp(c) })).toBeVisible();
  await expect(commands.getByRole("option", { name: /\/permissions/ })).toHaveCount(0);
  await chatBox.fill("/web");
  await chatBox.press("Enter");
  await expect(page.getByText("Web search on")).toBeVisible();
  await expect(chatBox).toHaveValue("");
  await chatBox.fill("/web");
  await chatBox.press("Enter");
  await expect(page.getByText("Web search off")).toBeVisible();
  await chatBox.fill("/style concise");
  await chatBox.press("Enter");
  await expect(page.getByText("Style: Concise")).toBeVisible();
  await chatBox.fill("/style normal");
  await chatBox.press("Enter");
  await expect(page.getByText("Style: Normal")).toBeVisible();
  await chatBox.fill("Hi @Git");
  const mentions = page.getByRole("listbox", { name: "Mentions" });
  await expect(mentions.getByRole("option", { name: /@GitHub/ })).toBeVisible();
  await expect(mentions.locator(".plugin-logo")).toBeVisible();
  await chatBox.press("Enter");
  await expect(chatBox).toHaveValue("Hi @GitHub ");
  await chatBox.fill("Who am I on GitHub?");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  const card = page.locator(".approval-card");
  await expect(card).toContainText("Use Get me from GitHub?");
  await expect(card.locator(".plugin-logo")).toBeVisible();
  await expect(page.getByRole("button", { name: /Review/ })).toHaveCount(0);
  await card.getByRole("button", { name: "Always allow" }).click();
  await expect(page.getByText("You're signed in as octo-fixture.")).toBeVisible();
  // Like Claude: one quiet step line above the reply, no "tool result" note,
  // and the "Connected" toast clear of the composer's chips.
  await expect(page.locator(".activity-log summary")).toHaveText("Used GitHub · get_me");
  // A turn that only used a tool doesn't leave a gap before the next one.
  await expect(page.locator(".message.steps-only").first()).toHaveCSS("margin-bottom", "0px");
  await expect(page.locator(".activity-log")).not.toHaveCSS("border-top-style", "solid");
  await expect(page.getByText("Tool result added")).toHaveCount(0);
  const toast = await page.locator(".toast").boundingBox();
  const chip = await page.getByRole("button", { name: "Project or folder" }).boundingBox();
  if (toast && chip) expect(toast.x >= chip.x + chip.width || toast.y + toast.height <= chip.y).toBe(true);
  const bodies = await page.evaluate(() => (window as any).chatBodies);
  expect(bodies[0].messages[0].content).toContain("Connected apps: GitHub");
  const calls = await page.evaluate(() => (window as any).mcpCalls);
  expect(calls.at(-1)).toMatchObject({ tool: "get_me", auth: "github" });

  // “Always allow” remembers the tool: the next ask runs without a card.
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Who am I on GitHub?");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("You're signed in as octo-fixture.")).toHaveCount(2);
  await expect(card).toHaveCount(0);
  // …and the tool really ran again, with no card.
  expect((await page.evaluate(() => (window as any).mcpCalls)).filter((c: any) => c.tool === "get_me")).toHaveLength(2);

  // The connector's Tools list shows that choice and can take it back, like Claude's settings.
  await openWorkspacePage(page, "Plugins");
  await page.getByRole("button", { name: "Connectors", exact: true }).click();
  await page.locator(".connector-row", { hasText: "GitHub" }).getByRole("button", { name: /Tools/ }).click();
  const panel = page.getByRole("dialog", { name: "Tool permissions" });
  await expect(panel).toContainText("2 tools · 1 always allowed");
  const permission = panel.getByRole("radiogroup", { name: "Permission for get_me" });
  await expect(permission.getByRole("radio", { name: "Always allow" })).toHaveAttribute("aria-checked", "true");
  // "Allow all" at the top sets every tool; "Needs approval" takes them all back.
  const everyTool = panel.getByRole("radiogroup", { name: "Permission for all tools" });
  await everyTool.getByRole("radio", { name: "Allow all" }).click();
  await expect(panel).toContainText("all allowed");
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").servers?.[0]?.allowed?.length),
    )
    .toBe(2);
  await everyTool.getByRole("radio", { name: "Needs approval" }).click();
  await expect(panel).toContainText("all ask first");
  await expect(permission.getByRole("radio", { name: "Needs approval" })).toHaveAttribute("aria-checked", "true");
  await permission.getByRole("radio", { name: "Always allow" }).click();
  await permission.getByRole("radio", { name: "Needs approval" }).click();
  // Rows read like Claude's: a plain name, the tool id, a short description.
  await expect(panel.locator(".tool-perm").first().locator("strong")).toHaveText("Get me");
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").servers?.[0]?.allowed))
    .toEqual([]);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Who am I on GitHub?");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(card).toContainText("Use Get me from GitHub?");
  await card.getByRole("button", { name: "Allow once" }).click();
  await expect(page.getByText("You're signed in as octo-fixture.")).toHaveCount(3);
  // A message that mentions @GitHub tells the model to answer with GitHub's tools.
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("@GitHub my open issues");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect
    .poll(async () => (await page.evaluate(() => (window as any).chatBodies)).at(-1).messages[0].content)
    .toContain("The user mentioned @GitHub");

  // Switched off in the composer's Plugins list (search, logo, switch, like
  // Claude's), chats no longer get GitHub's tools.
  await page.getByRole("button", { name: "Add context" }).click();
  await page.getByRole("menuitem", { name: "Plugins" }).hover();
  const plugins = page.getByRole("menu", { name: "Plugins" });
  await expect(plugins.getByRole("textbox", { name: "Search plugins" })).toBeVisible();
  await plugins.getByRole("textbox", { name: "Search plugins" }).fill("zzz");
  await expect(plugins).toContainText("No matches");
  await plugins.getByRole("textbox", { name: "Search plugins" }).fill("git");
  const github = plugins.getByRole("menuitemcheckbox", { name: "GitHub" });
  await expect(github).toHaveAttribute("aria-checked", "true");
  await expect(github.locator(".plugin-logo")).toBeVisible();
  await github.click();
  // The switch flips and the menu stays open, as in Claude.
  await expect(github).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Escape");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Hello");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect.poll(async () => (await page.evaluate(() => (window as any).chatBodies)).at(-1).tools ?? []).toEqual([]);
});

test("A custom remote connector saves its token privately and shows why it failed", async ({ page }) => {
  await workspace(page);
  await page.evaluate(() => ((window as any).mcpFail = "This connector needs you to sign in. Add an access token."));
  await openWorkspacePage(page, "Plugins");
  await page.getByRole("button", { name: "Connectors", exact: true }).click();
  await page.getByRole("button", { name: "Add custom connector" }).click();
  await page.getByLabel("Name").fill("Tracker");
  await page.getByLabel("Remote MCP server URL").fill("http://tracker.example/mcp");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Connectors must use https://.")).toBeVisible();
  await page.getByLabel("Remote MCP server URL").fill("https://tracker.example/mcp");
  await page.getByLabel("Sign-in").selectOption("token");
  await page.locator("input[type=password]").fill("tok-fixture");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const row = page.locator(".connector-row", { hasText: "Tracker" });
  await expect(row).toContainText("This connector needs you to sign in");
  const tokens = await page.evaluate(() => (window as any).tokens);
  expect(tokens[0].token).toBe("tok-fixture");
  // The token never lands in saved settings.
  expect(await page.evaluate(() => localStorage.getItem("workspace") ?? "")).not.toContain("tok-fixture");
  await page.evaluate(() => ((window as any).mcpFail = ""));
  await row.getByRole("button", { name: "Retry" }).click();
  await expect(row).toContainText("Connected · 2 tools");
});

test("A sent image sits above its message like Claude's, and the chat stays on the latest reply", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  for (let i = 0; i < 4; i++) {
    await box.fill("Message number " + i);
    await box.press("Enter");
    await expect(page.locator(".message.assistant")).toHaveCount(i + 1);
  }
  await box.focus();
  await page.evaluate(async () => {
    const c = new OffscreenCanvas(900, 520);
    c.getContext("2d")!.fillRect(0, 0, 900, 520);
    const data = new DataTransfer();
    data.items.add(new File([await c.convertToBlob({ type: "image/png" })], "Screenshot.png", { type: "image/png" }));
    document
      .querySelector("textarea[aria-label=Message]")!
      .dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await box.fill("solve it");
  await box.press("Enter");
  const files = page.locator(".user-files").last();
  await expect(files.locator("img")).toBeVisible();
  const bubble = page.locator(".message.user").last();
  await expect(bubble).toContainText("solve it");
  await expect(bubble).not.toContainText("Screenshot.png");
  // The thumbnail is above the bubble, not inside it.
  const [img, msg] = await Promise.all([files.boundingBox(), bubble.boundingBox()]);
  expect(img!.y + img!.height).toBeLessThanOrEqual(msg!.y);
  await expect(page.locator(".message.assistant")).toHaveCount(5);
  // After the reply finishes (and its code is highlighted), the end is still in view.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const el = document.querySelector(".messages")!;
        return el.scrollHeight - el.scrollTop - el.clientHeight;
      }),
    )
    .toBeLessThan(2);
  await files.getByRole("button", { name: "Open Screenshot.png" }).click();
  await expect(page.getByRole("dialog", { name: "Image" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Image" })).toHaveCount(0);
});

test("The connector directory connects with a browser sign-in, like Claude's", async ({ page }) => {
  await workspace(page);
  await openWorkspacePage(page, "Plugins");
  await page.getByRole("button", { name: "Connectors", exact: true }).click();
  const directory = page.getByRole("region", { name: "Connector directory" });
  await directory.getByRole("textbox", { name: "Search connectors" }).fill("issues");
  await expect(directory.getByRole("heading", { name: "Linear" })).toBeVisible();
  await expect(directory.getByRole("heading", { name: "Canva" })).toHaveCount(0);
  await directory.getByRole("textbox", { name: "Search connectors" }).fill("");
  await directory.getByRole("group", { name: "Connector categories" }).getByRole("button", { name: "Design" }).click();
  await expect(directory.getByRole("heading", { name: "Figma" })).toBeVisible();
  await expect(directory.getByRole("heading", { name: "Linear" })).toHaveCount(0);
  // Developer docs servers that need no sign-in (#11).
  await directory
    .getByRole("group", { name: "Connector categories" })
    .getByRole("button", { name: "Developer" })
    .click();
  await expect(directory.getByRole("heading", { name: "Microsoft Learn" })).toBeVisible();
  await expect(directory.getByRole("heading", { name: "Astro Docs" })).toBeVisible();
  await directory.getByRole("button", { name: "All", exact: true }).click();

  // A cancelled sign-in leaves a Sign in button on the row.
  await page.evaluate(() => ((window as any).signInFail = "Sign-in was cancelled (access_denied)."));
  await directory.getByRole("button", { name: "Connect Linear" }).click();
  const row = page.locator(".connector-row", { hasText: "Linear" });
  await expect(row).toContainText("Sign-in was cancelled");
  expect(await page.evaluate(() => (window as any).signIns)).toEqual(["https://mcp.linear.app/mcp"]);
  await expect(directory.getByRole("heading", { name: "Linear" })).toHaveCount(0);
  await page.evaluate(() => ((window as any).signInFail = ""));
  await row.getByRole("button", { name: "Sign in" }).click();
  await expect(row).toContainText("Connected · 2 tools");

  // One that needs no sign-in connects straight away.
  await directory.getByRole("button", { name: "Connect DeepWiki" }).click();
  await expect(page.locator(".connector-row", { hasText: "DeepWiki" })).toContainText("Connected · 2 tools");
  expect(await page.evaluate(() => (window as any).signIns)).toHaveLength(2);
});

test("A desktop extension (.mcpb) installs with its settings, like Claude Desktop", async ({ page }) => {
  await workspace(page);
  await openWorkspacePage(page, "Plugins");
  await page.getByRole("button", { name: "Connectors", exact: true }).click();
  await page.getByRole("button", { name: "Install extension" }).click();
  const dialog = page.getByRole("dialog", { name: "Install Notes?" });
  await expect(dialog).toContainText("by Ada · v1.0.0");
  await expect(dialog.getByLabel("Folder (optional)")).toHaveValue("${HOME}/Notes");
  const key = dialog.locator("input[type=password]");
  await key.fill("sk-fixture");
  await dialog.getByRole("button", { name: "Install" }).click();
  const row = page.locator(".connector-row", { hasText: "Notes" });
  await expect(row).toContainText("Connected · 2 tools");
  await expect(row.locator("img.plugin-logo")).toHaveAttribute("src", /^data:image\/svg/);
  const installs = await page.evaluate(() => (window as any).installs);
  expect(installs[0]).toMatchObject({ path: "/fixture/notes.mcpb", values: { key: "sk-fixture" } });
  // The key went to the backend's credentials store, never into saved settings.
  await expect.poll(() => page.evaluate(() => localStorage.getItem("workspace") ?? "")).toContain("${user_config.key}");
  expect(await page.evaluate(() => localStorage.getItem("workspace") ?? "")).not.toContain("sk-fixture");
  // Reinstalling replaces it instead of adding a second row.
  await page.getByRole("button", { name: "Install extension" }).click();
  await dialog.locator("input[type=password]").fill("sk-2");
  await dialog.getByRole("button", { name: "Install" }).click();
  await expect(page.locator(".connector-row", { hasText: "Notes" })).toHaveCount(1);
});

test("Sending a new chat's first message glides the composer down instead of jumping", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  const before = (await page.locator(".composer").boundingBox())!.y;
  await box.fill("solve it");
  await box.press("Enter");
  await expect(page.locator(".message.user")).toHaveCount(1);
  const moving = await page.evaluate(() =>
    document
      .querySelector(".composer")!
      .getAnimations()
      .map((a) => (a.effect as KeyframeEffect).getKeyframes()[0].transform),
  );
  expect(moving[0]).toMatch(/^translateY\(-\d+/);
  await expect.poll(async () => (await page.locator(".composer").boundingBox())!.y).toBeGreaterThan(before + 100);
  // Reduce motion: no glide.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "New", exact: true }).first().click();
  await box.fill("again");
  await box.press("Enter");
  await expect(page.locator(".message.user")).toHaveCount(1);
  expect(await page.evaluate(() => document.querySelector(".composer")!.getAnimations().length)).toBe(0);
});

test("The app's security policy lets plugin and connector logos load", async () => {
  // Browser tests run without Tauri's CSP, so check the real one: every host
  // PluginLogo loads from (and where it redirects) must be allowed for images.
  const { readFileSync } = await import("node:fs");
  const csp: string = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")).app.security.csp;
  const img = csp.split(";").find((d) => d.trim().startsWith("img-src"))!;
  for (const host of [
    "https://github.com",
    "https://avatars.githubusercontent.com",
    "https://www.google.com",
    "https://*.gstatic.com",
  ])
    expect(img).toContain(host);
  const logo = readFileSync("src/PluginLogo.tsx", "utf8");
  for (const url of logo.match(/https:\/\/[a-z0-9.-]+/gi) ?? [])
    expect(img, url + " is used by PluginLogo").toContain(url.replace(/\/\/[^.]+\.gstatic/, "//*.gstatic"));
});

test("Partner plugins in Anthropic's marketplace show the partner's logo, not the Claude mark", async ({ page }) => {
  await page.route(/^https:\/\/www\.google\.com\/s2\/favicons/, (r) =>
    r.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"/>',
    }),
  );
  await workspace(page);
  await openWorkspacePage(page, "Plugins");
  await page.getByRole("button", { name: "Browse plugins", exact: true }).click();
  const market = page.getByRole("region", { name: "Plugin marketplace" });
  // Anthropic's own plugin keeps the mark; GitHub's gets github.com's icon.
  await expect(market.locator(".market-card", { hasText: "code-review" }).locator(".plugin-mark svg")).toBeVisible();
  const github = market.locator(".market-card", { hasText: "Work with GitHub" });
  await expect(github.locator(".plugin-remote img")).toHaveAttribute("src", /s2\/favicons\?sz=64&domain=github\.com$/);
  await expect(github.locator(".plugin-mark")).toHaveCount(0);
});

test("You can create, use, edit and delete your own chat styles, like Claude's", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const styles = async () => {
    await page.getByRole("button", { name: "Add context" }).click();
    await page.getByRole("menuitem", { name: /^Use style/ }).click();
    return page.getByRole("menu", { name: "Use style" });
  };
  await (await styles()).getByRole("menuitem", { name: "Create & edit styles" }).click();
  const dialog = page.getByRole("dialog", { name: "Styles" });
  await expect(dialog.getByRole("button", { name: "Create style" })).toBeDisabled();
  await dialog.getByLabel("Style name").fill("Pirate");
  await dialog.getByLabel("How should replies sound?").fill("Talk like a friendly pirate.");
  await dialog.getByRole("button", { name: "Create style" }).click();
  // It's picked at once, shows as a chip, and its instructions reach the model.
  const chip = page.getByRole("button", { name: "Style: Pirate. Use Normal style" });
  await expect(chip).toBeVisible();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  const system: string = await page.evaluate(() => (window as any).chats.at(-1)[0]);
  expect(system).toContain("Style: Pirate. Talk like a friendly pirate.");
  // It's listed beside the built-in styles, checked.
  const menu = await styles();
  await expect(
    menu.getByRole("menuitemcheckbox", { name: /^Pirate/ }).or(menu.getByRole("menuitem", { name: /^Pirate/ })),
  ).toBeVisible();
  await menu.getByRole("menuitem", { name: "Create & edit styles" }).click();
  // Edit renames it; delete removes it and goes back to Normal.
  await dialog.getByRole("button", { name: "Edit" }).click();
  await dialog.getByLabel("Style name").fill("Captain");
  await dialog.getByRole("button", { name: "Save style" }).click();
  await expect(page.getByRole("button", { name: "Style: Captain. Use Normal style" })).toBeVisible();
  await (await styles()).getByRole("menuitem", { name: "Create & edit styles" }).click();
  await dialog.getByRole("button", { name: "Delete Captain" }).click();
  await expect(dialog.getByRole("list", { name: "Your styles" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".style-chip")).toHaveCount(0);
});

test("New project asks what it's for and makes the folder, like Claude's", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "Create a project" });
  const create = dialog.getByRole("button", { name: "Create project" });
  await expect(create).toBeDisabled();
  await dialog.getByRole("textbox", { name: "What are you working on?" }).fill("Trip to Kyoto");
  await dialog
    .getByRole("textbox", { name: "What are you trying to achieve?" })
    .fill("Plan a week in Kyoto in spring.");
  await create.click();
  await expect(dialog).toHaveCount(0);
  // The project page opens, and the goal is saved as its instructions.
  await expect(page.getByRole("heading", { name: "Trip to Kyoto" })).toBeVisible();
  const applied = await page.evaluate(() => (window as any).applied);
  expect(applied).toMatchObject({
    root: "/Documents/Ditto/Trip to Kyoto",
    before: null,
    after: "Plan a week in Kyoto in spring.\n",
  });
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").projects))
    .toContain("/Documents/Ditto/Trip to Kyoto");
  // The card says what the project is for, from its instructions.
  await page.getByRole("button", { name: "All projects" }).click();
  await expect(page.locator(".project-card", { hasText: "Trip to Kyoto" })).toContainText("Original");
  // The project page starts a chat straight from its message box.
  await page.locator(".project-card", { hasText: "Trip to Kyoto" }).click();
  const box = page.getByRole("textbox", { name: "Message this project" });
  // Like the chat box, send shows only once there's something to send.
  const start = page.getByRole("button", { name: "Start a chat in this project" });
  await expect(start).toBeHidden();
  await box.fill("Show a greeting");
  await expect(start).toBeVisible();
  await box.press("Enter");
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").threads?.[0]?.root))
    .toBe("/Documents/Ditto/Trip to Kyoto");
  await openWorkspacePage(page, "Projects");
  await expect(page.locator(".project-card", { hasText: "Trip to Kyoto" })).toContainText("1 chat · Updated just now");
});

test("A project's … menu and right-clicking its card offer its options, like Claude's", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "New project" }).click();
  await page.getByRole("textbox", { name: "What are you working on?" }).fill("Garden");
  await page.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("button", { name: "Project options for Garden" }).click();
  const menu = page.getByRole("menu", { name: "Project options for Garden" });
  await expect(menu.getByRole("menuitem", { name: "New chat" })).toBeVisible();
  await menu.getByRole("menuitem", { name: "Edit instructions" }).click();
  await expect(page.getByRole("dialog", { name: "AGENTS.md" })).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "All projects" }).click();
  await page.locator(".project-card", { hasText: "Garden" }).click({ button: "right" });
  await expect(menu.getByRole("menuitem", { name: "Remove project" })).toBeVisible();
});

test("Share in a chat's header copies or saves the chat, which stays on this Mac", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(page.getByRole("button", { name: "Share", exact: true })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const menu = page.getByRole("menu", { name: "Share chat" });
  await expect(menu).toContainText("Chats stay on this Mac");
  await expect(menu.getByRole("menuitem", { name: "Copy chat as Markdown" })).toBeVisible();
  await menu.getByRole("menuitem", { name: "Save as Markdown…" }).click();
  await expect.poll(() => page.evaluate(() => (window as any).saveDialogs?.at(-1))).toMatch(/\.md$/);
  // A chat's Copy menu has the chat, not a Code session ID.
  await page.locator(".thread-row", { hasText: "Show a greeting" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Copy", exact: true }).hover();
  const copyMenu = page.getByRole("menu", { name: "Copy" });
  await expect(copyMenu.getByRole("menuitem", { name: "Chat as Markdown" })).toBeVisible();
  await expect(copyMenu.getByRole("menuitem", { name: "Session ID" })).toHaveCount(0);
});

test("Artifact cards show a picture of each artifact and when it was edited, like Claude's library", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const reply =
      "```svg\n<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'><circle cx='5' cy='5' r='4'/></svg>\n```\n\n```ts\nconst a = 1;\n```";
    const threads = [
      {
        id: "c1",
        title: "Shapes",
        mode: "chat",
        root: "",
        at: Date.now(),
        messages: [
          { id: "u1", role: "user", content: "Draw" },
          { id: "a1", role: "assistant", content: reply, model: "fixture" },
        ],
      },
    ];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", active: "c1", threads }));
  });
  await workspace(page);
  await openWorkspacePage(page, "Artifacts");
  const svg = page.locator(".card.artifact", { hasText: "svg" });
  await expect(svg.locator(".art-thumb.picture img")).toHaveAttribute("src", /^data:image\/svg\+xml/);
  await expect(svg).toContainText("Edited just now");
  await expect(page.locator(".card.artifact", { hasText: "ts ·" }).locator(".art-thumb.code")).toContainText(
    "const a = 1;",
  );
});

test("Settings has Capabilities, like Claude's, and it shares switches with the + menu", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await openSettings(page);
  await page.getByRole("button", { name: "Capabilities", exact: true }).click();
  const web = page.getByRole("switch", { name: "Web search" });
  await expect(web).toHaveAttribute("aria-checked", "false");
  await web.click();
  await expect(web).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("switch", { name: "Use memory" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Add context" }).click();
  await expect(page.getByRole("menuitemcheckbox", { name: "Web search" })).toHaveAttribute("aria-checked", "true");
});

test("A starred project sits under Starred in Chat's sidebar, like Claude's", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "New project" }).click();
  await page.getByRole("textbox", { name: "What are you working on?" }).fill("Garden");
  await page.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("button", { name: "Project options for Garden" }).click();
  await page.getByRole("menuitem", { name: "Star", exact: true }).click();
  const sidebar = page.getByRole("complementary");
  await expect(sidebar.getByText("Starred", { exact: true })).toBeVisible();
  // The star beside the title shows it and can take it back.
  await expect(page.getByRole("button", { name: "Unstar project" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "All projects" }).click();
  await expect(page.locator(".project-card", { hasText: "Garden" }).getByLabel("Starred")).toBeVisible();
  await sidebar.locator(".starred-project").getByRole("button", { name: "Garden" }).click();
  await expect(page.getByRole("heading", { name: "Garden" })).toBeVisible();
  await sidebar.locator(".starred-project").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Unstar" }).click();
  await expect(sidebar.locator(".starred-project")).toHaveCount(0);
  await expect(sidebar.getByText("Starred", { exact: true })).toHaveCount(0);
});
test("Empty Scheduled and Artifacts pages offer starting points, like Claude's", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Scheduled" }).click();
  await page.getByRole("button", { name: "Weekly project summary" }).click();
  const form = page.getByRole("dialog", { name: "Schedule a task" });
  await expect(form.getByRole("textbox", { name: "Task name" })).toHaveValue("Weekly project summary");
  await expect(form.getByRole("textbox", { name: "Prompt" })).toHaveValue(/Summarise what changed/);
  await expect(form.getByRole("combobox", { name: "Repeat every" })).toHaveValue("10080");
  // Claude's dialog footer: Cancel, then the main button, which waits for a name and a prompt.
  await expect(form.getByRole("button", { name: "Create schedule" })).toBeEnabled();
  await form.getByRole("textbox", { name: "Task name" }).fill("");
  await expect(form.getByRole("button", { name: "Create schedule" })).toBeDisabled();
  await expect(form.getByRole("textbox", { name: "Task name" })).toHaveAttribute("placeholder", "Morning news digest");
  // The label is bold; what you type stays regular weight.
  await expect(form.getByRole("textbox", { name: "Task name" })).toHaveCSS("font-weight", "400");
  await form.getByRole("button", { name: "Cancel" }).click();
  await expect(form).toHaveCount(0);
  await page.getByRole("button", { name: "Weekly project summary" }).click();
  await form.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await openWorkspacePage(page, "Artifacts");
  await page.getByRole("button", { name: "Browse templates" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Start a chat" }).click();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toBeFocused();
});
test("A narrow window tucks the sidebar away and widening brings it back, like Claude's", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 780 });
  await workspace(page);
  await expect(page.getByRole("button", { name: "Hide sidebar" })).toBeVisible();
  await page.setViewportSize({ width: 700, height: 700 });
  await expect(page.getByRole("button", { name: "Show sidebar" })).toBeVisible();
  await page.setViewportSize({ width: 1200, height: 780 });
  await expect(page.getByRole("button", { name: "Hide sidebar" })).toBeVisible();
});
test("Claude Code's new session header links to What's new", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  const link = page.locator("header").getByRole("button", { name: "What's new", exact: true });
  await expect(link).toBeVisible();
  await link.click();
  await expect
    .poll(() => page.evaluate(() => (window as any).links?.at(-1)?.url))
    .toBe("https://github.com/JayDev-27/claude-desktop-ditto/releases/latest");
  // Chat's home has no such link.
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(page.locator("header").getByRole("button", { name: "What's new", exact: true })).toHaveCount(0);
});

test("Claude's menu bar items (⌘N, ⌘K, ⌘B, ⌘, ⌘/ and Go) do what they say", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const menu = (id: string) => page.evaluate((v) => (window as any).fire("menu-action", { id: v, to: "main" }), id);
  await menu("search");
  await expect(page.getByPlaceholder("Search titles and messages")).toBeVisible();
  await page.keyboard.press("Escape");
  await menu("sidebar");
  await expect(page.getByRole("button", { name: "Show sidebar" }).first()).toBeVisible();
  await menu("sidebar");
  await expect(page.getByRole("button", { name: "Hide sidebar" })).toBeVisible();
  await menu("settings");
  await expect(page.getByRole("heading", { name: "Desktop app" })).toBeVisible();
  await page.keyboard.press("Escape");
  await menu("shortcuts");
  await expect(page.getByRole("dialog")).toContainText(/shortcuts/i);
  await page.keyboard.press("Escape");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  await menu("new");
  await expect(page.getByText("Here is the greeting.")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue("");
  // Claude's Go menu switches places.
  await menu("go-code");
  await expect(page.getByRole("button", { name: "Code", exact: true })).toHaveClass(/selected/);
  await menu("go-chat");
  await expect(page.getByRole("button", { name: "Chat", exact: true })).toHaveClass(/selected/);
  await menu("go-projects");
  await expect(page.getByRole("heading", { name: "Projects" }).first()).toBeVisible();
});
test("An artifact opened from its chat sits beside the chat, like Claude's", async ({ page }) => {
  await page.addInitScript(() => {
    const html = "<!doctype html>\n<title>Counter</title>\n<button id=b>Count</button>";
    const messages = [
      { id: "u1", role: "user", content: "Make a counter page" },
      { id: "a1", role: "assistant", content: "Here:\n\n```html\n" + html + "\n```" },
    ];
    const threads = [{ id: "c", title: "Counter", mode: "chat", root: "", at: 1000, messages }];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", threads, settings: {} }));
  });
  await page.setViewportSize({ width: 1300, height: 800 });
  await workspace(page);
  await page.locator(".thread-row", { hasText: "Counter" }).click();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Counter" });
  await expect(panel).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The chat stays usable beside it.
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toBeVisible();
  await expect(panel.locator("iframe.artifact-frame")).toBeVisible();
  await panel.getByRole("button", { name: "Code" }).click();
  await expect(panel.locator(".artifact-code code")).toContainText("<button id=b>Count</button>");
  await expect(panel.getByRole("button", { name: "Open chat" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  // From the Artifacts page it still opens on top.
  await openWorkspacePage(page, "Artifacts");
  await page.locator(".card.artifact").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
test("Chat's model button opens a short menu above it, like Claude's", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(page.locator(".inline-model")).toContainText(/Fixture/i);
  await page.locator(".inline-model").click();
  const menu = page.getByRole("menu", { name: "Model" });
  await expect(menu.getByRole("menuitem", { name: "Fixture Model" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await menu.getByRole("menuitem", { name: "Provider settings…" }).click();
  await expect(page.getByRole("heading", { name: "Providers" })).toBeVisible();
});

test("Picking some chats on the Chats page shows a dash in Select all and highlights each row", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const mk = (id: string, title: string) => ({
      id,
      title,
      mode: "chat",
      root: "",
      at: Date.now() - 3600e3,
      messages: [{ id: id + "u", role: "user", content: title }],
    });
    const threads = [mk("a", "Trip ideas"), mk("b", "Recipe for ramen")];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", threads, settings: {} }));
  });
  await workspace(page);
  await page.locator(".sidebar").getByRole("button", { name: "View all", exact: true }).click();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Select Trip ideas" }).check();
  const all = page.getByRole("checkbox", { name: "Select all" });
  expect(await all.evaluate((el: HTMLInputElement) => el.indeterminate)).toBe(true);
  await expect(page.locator(".history-row.picked")).toHaveCount(1);
  await page.getByRole("checkbox", { name: "Select Recipe for ramen" }).check();
  expect(await all.evaluate((el: HTMLInputElement) => el.indeterminate)).toBe(false);
  await expect(all).toBeChecked();
});
test("An empty Chats page says what goes there and starts a chat, like Claude's", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.locator(".sidebar").getByRole("button", { name: "View all", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No chats yet" })).toBeVisible();
  await expect(page.getByText(/previous chats/)).toHaveCount(0);
  await page.getByRole("tab", { name: "Archived" }).click();
  await expect(page.getByText("No archived chats.")).toBeVisible();
  await page.getByRole("tab", { name: "Recent" }).click();
  await page.getByRole("button", { name: "Start a chat" }).click();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toBeVisible();
});

test("Settings opens as a centred panel in Code too, like Claude's, never the whole window", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).first().click();
  await openSettings(page);
  const box = (await page.getByRole("dialog", { name: "Settings" }).boundingBox())!;
  expect(box.x).toBeGreaterThan(40);
  expect(box.y).toBeGreaterThan(20);
  expect(box.x + box.width).toBeLessThan(1400);
  expect(box.y + box.height).toBeLessThan(880);
  expect(box.width).toBeGreaterThan(900);
});

test("Settings → Code starts with Claude's Your setup rows and sets the default transcript view", async ({ page }) => {
  await workspace(page);
  await openSettings(page);
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Code", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog.getByRole("heading", { name: "Your setup" })).toBeVisible();
  await expect(dialog.locator(".row-badge", { hasText: "Local only" })).toHaveCount(3);
  // settings.json opens in the Mac's editor.
  await dialog.locator(".row", { hasText: "settings.json" }).getByRole("button", { name: "Edit" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { openedSettings?: number }).openedSettings))
    .toBe(1);
  // The transcript view is a segmented control, like Claude's.
  const view = dialog.getByRole("group", { name: "Default transcript view" });
  await expect(view.getByRole("button", { name: "Normal" })).toHaveAttribute("aria-pressed", "true");
  await view.getByRole("button", { name: "Verbose" }).click();
  await expect(view.getByRole("button", { name: "Verbose" })).toHaveAttribute("aria-pressed", "true");
  // Code theme and font goes to Appearance; Personal instructions to Personalization.
  await dialog.getByRole("button", { name: "Open Appearance" }).click();
  await expect(dialog.getByRole("heading", { name: "Appearance", level: 2 })).toBeVisible();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Code", exact: true }).click();
  await dialog.locator(".row", { hasText: "Personal instructions" }).getByRole("button", { name: "Edit" }).click();
  await expect(dialog.getByRole("heading", { name: "Your Ditto", level: 2 })).toBeVisible();
  // Notifications have their own section, like Claude's.
  await expect(dialog.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
  // The nav groups sections with rules instead of an "App" heading.
  await expect(dialog.locator(".settings-nav hr")).toHaveCount(3);
});

/** A small solid-colour PNG, for reference-image uploads. */
function solidPng(r: number, g: number, b: number, size = 8) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: size }, () => [r, g, b]).flat())]);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test("Create a pet: the chat model designs it from a description and reference image, then you tweak, save, edit and delete it", async ({
  page,
}) => {
  await workspace(page);
  await openSettings(page);
  await page.getByRole("button", { name: "Mini & Pets", exact: true }).click();
  await page.getByRole("button", { name: "Create a pet" }).click();
  const maker = page.getByRole("region", { name: "Create a pet" });
  await expect(maker.locator(".pet-maker-egg")).toBeVisible();

  // Nothing to go on yet.
  await maker.getByRole("button", { name: "Create pet" }).click();
  await expect(maker.getByRole("alert")).toHaveText("Describe your pet, or add a reference image.");

  // A description and a reference picture; its colours show as swatches and go to the model.
  await maker.getByRole("textbox", { name: "Describe your pet" }).fill("A sleepy grey cat with glasses");
  await maker.getByLabel("Reference image").setInputFiles({
    name: "ref.png",
    mimeType: "image/png",
    buffer: solidPng(200, 60, 40),
  });
  await expect(maker.getByRole("img", { name: "Reference: ref.png" })).toBeVisible();
  await expect(maker.locator(".pet-maker-swatches span")).toHaveCount(1);
  await maker.getByRole("button", { name: "Create pet" }).click();
  await expect(maker.getByRole("textbox", { name: "Name" })).toHaveValue("Pip");
  const requests = () => page.evaluate(() => (window as any).petRequests as { text: string; image: boolean }[]);
  const first = (await requests())[0];
  expect(first.image).toBe(true);
  expect(first.text).toContain("A sleepy grey cat with glasses");
  expect(first.text).toMatch(/Main colours of the reference picture.*#c[0-9a-f]{5}/);
  await expect(maker.getByRole("combobox", { name: "Ears" })).toHaveValue("round");
  await expect(maker.getByRole("combobox", { name: "Accessory" })).toHaveValue("glasses");
  await expect(maker.getByLabel("Fur colour")).toHaveValue("#8e8e9a");

  // The preview animates every pastime with the new look.
  const pet = maker.locator(".pet-maker-pet .pet");
  await expect(pet).toHaveAttribute("aria-label", "Play with Pip");
  await maker.getByRole("button", { name: "Reading", exact: true }).click();
  await expect(pet).toHaveAttribute("data-state", "reading");
  // It keeps its glasses on while it reads.
  await expect(pet.locator("rect[fill='#2f6f4f']").first()).toBeAttached();
  await maker.getByRole("button", { name: "Idle", exact: true }).click();
  await expect(pet).toHaveAttribute("data-state", "idle");

  // Ask for changes: the current design goes along, and only the change comes back.
  await maker.getByRole("textbox", { name: "Ask for changes" }).fill("make it orange with a crown");
  await maker.getByRole("button", { name: "Update" }).click();
  await expect(maker.getByRole("combobox", { name: "Accessory" })).toHaveValue("crown");
  await expect(maker.getByLabel("Fur colour")).toHaveValue("#e08a3c");
  const second = (await requests())[1];
  expect(second.text).toContain("Here is the current design");
  expect(second.text).toContain("Change this: make it orange with a crown");

  // Tweak by hand, rename and save.
  await maker.getByRole("combobox", { name: "Tail" }).selectOption("none");
  await maker.getByLabel("Fur colour").fill("#112233");
  await maker.getByRole("textbox", { name: "Name" }).fill("Pippa");
  await maker.getByRole("button", { name: "Save pet" }).click();
  await expect(maker).toHaveCount(0);
  await expect(page.locator(".pet-options .picked")).toContainText("Pippa");
  const saved = await page.evaluate(
    () => Object.values(JSON.parse(localStorage.getItem("ditto.petDesigns")!))[0] as any,
  );
  expect(saved).toMatchObject({ name: "Pippa", body: "#112233", tail: "none", accessory: "crown" });
  expect(saved.id).toMatch(/^made-[a-z0-9]{8}$/);
  await expect(page.locator(".pet-preview .pet rect[fill='#112233']").first()).toBeAttached();

  // It lives in the workspace too.
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(page.locator(".workspace-pet .pet")).toHaveAttribute("aria-label", "Play with Pippa");

  // Edit it again, then delete it.
  await openSettings(page);
  await page.getByRole("button", { name: "Mini & Pets", exact: true }).click();
  await page.getByRole("button", { name: "Edit pet" }).click();
  const edit = page.getByRole("region", { name: "Edit pet" });
  await expect(edit.getByRole("textbox", { name: "Name" })).toHaveValue("Pippa");
  await edit.getByRole("button", { name: "Delete pet" }).click();
  await expect(page.locator(".pet-options")).not.toContainText("Pippa");
  await expect(page.locator(".pet-options .picked")).toContainText("miso");
  expect(await page.evaluate(() => localStorage.getItem("ditto.petDesigns"))).toBe("{}");
});

test("Create a pet explains a reply that isn't a design", async ({ page }) => {
  await workspace(page);
  await openSettings(page);
  await page.getByRole("button", { name: "Mini & Pets", exact: true }).click();
  await page.getByRole("button", { name: "Create a pet" }).click();
  const maker = page.getByRole("region", { name: "Create a pet" });
  await maker.getByRole("textbox", { name: "Describe your pet" }).fill("nonsense");
  await maker.getByRole("button", { name: "Create pet" }).click();
  await expect(maker.getByRole("alert")).toContainText("wasn't a pet design");
  await expect(maker.getByRole("button", { name: "Save pet" })).toBeDisabled();
});

test("Remote Control shares a session with your phone: pair by code, read along, reply and turn it off", async ({
  page,
}) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("Hello");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.locator(".message.assistant").first()).toBeVisible();
  const w = () =>
    page.evaluate(() => ({ remoteStarts: (window as any).remoteStarts, remoteStops: (window as any).remoteStops }));
  const last = () => page.evaluate(() => (window as any).remoteSnapshots?.at(-1));

  // Nothing is served until a session is shared.
  expect((await w()).remoteStarts).toBeUndefined();
  await expect(page.locator(".header-remote")).toHaveCount(0);

  // The session menu turns it on and shows the pairing code.
  await page.locator("header .header-title").click();
  await page.getByRole("menuitem", { name: "Remote Control" }).click();
  const dialog = page.getByRole("dialog", { name: "Remote Control" });
  await expect(dialog.getByRole("img", { name: "Pairing code" }).locator("svg")).toBeAttached();
  // The secret part of the link isn't shown, only copied.
  await expect(dialog.locator(".remote-link code")).toHaveText("http://192.168.1.20:47630/");
  await expect(dialog.getByRole("status")).toHaveText("Waiting for your phone…");
  await expect.poll(async () => (await w()).remoteStarts).toBe(1);

  // The phone sees the session and its messages.
  await expect.poll(async () => (await last())?.sessions?.[0]?.messages?.[0]?.text).toBe("Hello");
  const id: string = (await last()).sessions[0].id;
  await page.evaluate(() => (window as any).fire("remote-clients", 1));
  await expect(dialog.getByRole("status")).toHaveText("A phone is connected");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Remote Control: phone connected" })).toBeVisible();

  // A message typed on the phone runs in the session.
  await page.evaluate(
    (id) => (window as any).fire("remote-action", { kind: "send", thread: id, text: "From my phone" }),
    id,
  );
  await expect(page.locator(".message.user", { hasText: "From my phone" })).toBeVisible();
  await expect(page.locator(".message.assistant")).toHaveCount(2);
  await expect.poll(async () => (await last()).sessions[0].messages.map((m: any) => m.text)).toContain("From my phone");

  // Sessions that aren't shared can't be steered.
  await page.evaluate(() =>
    (window as any).fire("remote-action", { kind: "send", thread: "someone-else", text: "Sneaky" }),
  );
  await page.waitForTimeout(300);
  await expect(page.getByText("Sneaky")).toHaveCount(0);

  // A new link signs out the old phones.
  await page.getByRole("button", { name: "Remote Control: phone connected" }).click();
  await dialog.getByRole("button", { name: "New link" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Waiting for your phone…");
  await expect.poll(async () => (await w()).remoteStarts).toBe(2);

  // Turning it off stops serving. (Ditto also stops at launch, in case a reload left a server running.)
  const stops = (await w()).remoteStops ?? 0;
  await dialog.getByRole("button", { name: "Turn off for this session" }).click();
  await expect(page.locator(".header-remote")).toHaveCount(0);
  await expect.poll(async () => (await w()).remoteStops).toBe(stops + 1);

  // Or share every session from Settings.
  await openSettings(page);
  await page.getByRole("button", { name: "Desktop app", exact: true }).click();
  await page.getByRole("switch", { name: "Remote Control for all sessions" }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(page.locator(".header-remote")).toBeVisible();
  await expect.poll(async () => (await w()).remoteStarts).toBe(3);
});

test("Remote Control: approve a tool and stop a session from the phone", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await setEngine(page, "codex");
  await openSettings(page);
  await page.getByRole("button", { name: "Desktop app", exact: true }).click();
  await page.getByRole("switch", { name: "Remote Control for all sessions" }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Inspect the project");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Allow Project access?")).toBeVisible();
  const last = () => page.evaluate(() => (window as any).remoteSnapshots?.at(-1));
  await expect.poll(async () => (await last())?.sessions?.[0]?.approvals?.length).toBe(1);
  const s = (await last()).sessions[0];
  expect(s.busy).toBe(true);
  expect(s.approvals[0].title).toMatch(/^Allow /);
  await page.evaluate(
    ([thread, request]) => (window as any).fire("remote-action", { kind: "decide", thread, request, allow: true }),
    [s.id, s.approvals[0].id],
  );
  await expect(page.getByText("Codex finished.")).toBeVisible();
  await expect.poll(async () => (await last()).sessions[0].approvals.length).toBe(0);
  expect((await page.evaluate(() => (window as any).decision)).allow).toBe(true);
});

/** Append agent events to a cloud session's log, as the server would. */
const cloudEvents = (page: import("@playwright/test").Page, id: string, events: unknown[], exit?: number) =>
  page.evaluate(
    ([id, lines, exit]) => {
      const c = (window as any).cloud[id as string];
      c.lines.push(...(lines as string[]));
      if (exit !== undefined) c.exit = exit;
    },
    [id, events.map((e) => JSON.stringify(e)), exit] as const,
  );

test("Cloud sessions on your SSH server: set it up, start a session there, read it back, follow up and stop", async ({
  page,
}) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);

  // Settings → Cloud offers the hosts in ~/.ssh/config and checks each one.
  await openSettings(page);
  await page.getByRole("button", { name: "Cloud", exact: true }).click();
  const known = page.getByLabel("Hosts in your SSH config");
  await known.getByRole("button", { name: "devbox" }).click();
  const devbox = page.getByRole("group", { name: "Server devbox" });
  await expect(devbox.getByRole("status")).toHaveText("Ready.");
  await devbox.getByRole("textbox", { name: "Folder on the server" }).fill("~/code/app");
  await page.getByRole("textbox", { name: "SSH host" }).fill("gpu");
  await page.getByRole("button", { name: "Add server" }).click();
  await expect(page.getByRole("group", { name: "Server gpu" }).getByRole("status")).toContainText("Missing: tmux");
  await expect(known).toHaveCount(0);
  await page.getByRole("button", { name: "Close dialog" }).click();

  // Claude's "Runs on" menu: Local, Cloud and your other machines.
  await page.getByRole("button", { name: "Environment: Local" }).click();
  const menu = page.getByRole("menu", { name: "Runs on" });
  await expect(menu.getByRole("menuitem")).toHaveText([/Local/, /Cloud/, /Other machines/]);
  await menu.getByRole("menuitem", { name: /Other machines/ }).click();
  const machines = page.getByRole("menu", { name: "Other machines" });
  await expect(machines.getByRole("menuitem", { name: /gpu/ })).toBeVisible();
  await machines.getByRole("menuitem", { name: /devbox/ }).click();
  await expect(page.getByRole("button", { name: "Environment: devbox" })).toBeVisible();

  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Fix the tests");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  const starts = () => page.evaluate(() => (window as any).cloudStarts ?? []);
  await expect.poll(async () => (await starts()).length).toBe(1);
  const first = (await starts())[0];
  expect(first.target).toEqual({ kind: "ssh", name: "devbox" });
  // It works in the folder set for that server.
  expect(first.start).toMatchObject({
    agent: "claude",
    dir: "~/code/app",
    repo: "",
    prompt: "Fix the tests",
    session: null,
  });
  const id: string = first.start.id;

  // It's working over there; what it does shows up here.
  await expect(page.getByRole("button", { name: "Stop generating" })).toBeVisible();
  await cloudEvents(page, id, [
    { type: "system", subtype: "init", session_id: "sess-1" },
    { type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input: { command: "npm test" } }] } },
    { type: "assistant", message: { content: [{ type: "text", text: "All tests pass now." }] } },
  ]);
  await expect(page.getByText("All tests pass now.")).toBeVisible({ timeout: 8000 });
  await expect(page.getByRole("button", { name: "Stop generating" })).toBeVisible();
  await cloudEvents(
    page,
    id,
    [{ type: "result", subtype: "success", result: "All tests pass now.", session_id: "sess-1" }],
    0,
  );
  await expect(page.getByRole("button", { name: "Stop generating" })).toHaveCount(0, { timeout: 8000 });
  await expect(page.locator(".environment-fixed")).toHaveText("devbox");
  // The step it took, too.
  await expect(page.locator(".message.assistant").last()).toContainText(/npm test|1 step/);

  // A follow-up continues the same agent session.
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Now commit it");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect.poll(async () => (await starts()).length).toBe(2);
  expect((await starts())[1].start).toMatchObject({ id, session: "sess-1", prompt: "Now commit it" });

  // Stop reaches the server.
  await page.getByRole("button", { name: "Stop generating" }).click();
  await expect.poll(() => page.evaluate(() => (window as any).cloudStops)).toEqual([id]);
  await expect(page.locator(".message.assistant").last()).toContainText("Stopped", { timeout: 8000 });
});

test("Cloud sessions in a Codespace run Codex in its repository", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await openSettings(page);
  await page.getByRole("button", { name: "Cloud", exact: true }).click();
  await page.getByRole("combobox", { name: "Cloud agent" }).selectOption("codex");
  await page.getByRole("button", { name: "Find Codespaces" }).click();
  await page.getByRole("button", { name: /fluffy/ }).click();
  await expect(page.getByRole("group", { name: "Codespace fluffy" })).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();

  await page.getByRole("button", { name: "Environment: Local" }).click();
  await page.getByRole("menu", { name: "Runs on" }).getByRole("menuitem", { name: /Cloud/ }).click();
  await page
    .getByRole("menu", { name: "Cloud" })
    .getByRole("menuitem", { name: /fluffy/ })
    .click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Add a README");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  const starts = () => page.evaluate(() => (window as any).cloudStarts ?? []);
  await expect.poll(async () => (await starts()).length).toBe(1);
  const s = (await starts())[0];
  expect(s.target).toEqual({ kind: "codespace", name: "fluffy-x7" });
  expect(s.start).toMatchObject({ agent: "codex", dir: "/workspaces/app", repo: "" });
  await cloudEvents(
    page,
    s.start.id,
    [
      { type: "thread.started", thread_id: "th-9" },
      { type: "item.completed", item: { type: "command_execution", command: "ls" } },
      {
        type: "item.completed",
        item: { type: "file_change", changes: [{ path: "/workspaces/app/README.md", kind: "add" }] },
      },
      { type: "item.completed", item: { type: "agent_message", text: "Added README.md." } },
      { type: "turn.completed" },
    ],
    0,
  );
  await expect(page.getByText("Added README.md.")).toBeVisible({ timeout: 8000 });
  await expect(page.locator(".environment-fixed")).toHaveText("fluffy");
  // The sidebar marks it as a cloud session.
  await expect(
    page.locator(".thread-row", { hasText: "Add a README" }).getByRole("img", { name: "Runs on fluffy" }),
  ).toBeVisible();

  // Open in → Terminal connects to the Codespace instead of this Mac.
  await page.locator(".thread-row", { hasText: "Add a README" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Open in" }).hover();
  await expect(page.getByRole("menuitem", { name: "Finder" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Terminal on fluffy" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).cloudTerminals))
    .toEqual([{ target: { kind: "codespace", name: "fluffy-x7" }, id: s.start.id, dir: "/workspaces/app", repo: "" }]);

  // Deleting it cleans up its folder in the Codespace too.
  await page.locator(".thread-row", { hasText: "Add a README" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.getByText("Its folder on fluffy is removed too.")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).cloudForgets))
    .toEqual([{ target: { kind: "codespace", name: "fluffy-x7" }, id: s.start.id }]);
});

test("Stop keeps a chat reply stopped: nothing runs it again afterwards", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(300);
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Count for a long time");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  const reply = page.locator(".message.assistant").last();
  await expect(reply).toContainText("5 ");
  await page.getByRole("button", { name: "Stop generating" }).click();
  await expect(reply).toContainText("Stopped");
  // A stop you asked for is a quiet note, not an error box.
  await expect(reply.locator(".stopped-note")).toBeVisible();
  await expect(reply.locator(".notice")).toHaveCount(0);
  // Let the transcript finish revealing what had arrived before Stop.
  await page.waitForTimeout(600);
  const text = await reply.textContent();
  await page.waitForTimeout(2500);
  // Still one request, the partial reply unchanged, and Continue offered.
  expect(await page.evaluate(() => (window as any).chats.length)).toBe(1);
  expect(await reply.textContent()).toBe(text);
  await expect(reply.getByRole("button", { name: "Continue" })).toBeVisible();
});

test("The Code side panel matches Claude's: environment rows, side chat, background tasks and shortcuts", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Code").click();
  await b("Open side panel").click();
  await b("Files").click();
  await b("Choose a project folder").click();
  await b("Back to side panel").click();
  // Claude's list button opens the session details beside the side panel.
  await b("Session details").click();
  // A folder that isn't a git repository says so instead of "Checking…" forever.
  await page.evaluate(() => ((window as any).noGit = true));
  await b("Files").click();
  await b("Back to side panel").click();
  await expect(page.locator(".session-card", { hasText: "Changes" })).toContainText("Not a git repository");
  await page.evaluate(() => ((window as any).noGit = false));
  await b("Files").click();
  await b("Back to side panel").click();
  // Environment: where it runs, the folder, the branch, instructions, memory and Remote Control.
  const env = page.locator(".env-card");
  await expect(env.getByText("Local", { exact: true })).toBeVisible();
  await expect(env.getByLabel("Branch main")).toBeVisible();
  await expect(env.getByRole("button", { name: /Memory/ })).toContainText("None yet");
  // Launcher rows show their shortcuts, and ⇧⌘F opens Files.
  await expect(b("Changes").last()).toContainText("⇧⌘D");
  await page.keyboard.press("Meta+Shift+F");
  await expect(b("Back to side panel")).toBeVisible();
  await expect(page.locator(".inspector .panel-tab")).toContainText("Files");
  await b("Back to side panel").click();
  // A long task: the composer offers to queue, and Background tasks lists it with a timer.
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Keep working on the project");
  await b("Send message").click();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveAttribute(
    "placeholder",
    "Queue another message",
  );
  // Claude's running composer: the mic, then the sound wave, then an orange stop button.
  const stopButton = b("Stop generating");
  expect(await stopButton.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(
    await page.evaluate(() => {
      const probe = document.createElement("i");
      probe.style.color = "var(--accent)";
      document.body.append(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    }),
  );
  const x = async (name: string) => (await page.getByRole("button", { name, exact: true }).boundingBox())!.x;
  expect(await x("Press and hold to record")).toBeLessThan(await x("Voice mode"));
  await b("Background tasks").click();
  const task = page.getByLabel("Background tasks").locator(".bg-task");
  await expect(task).toContainText("Keep working on the project");
  await expect(task).toContainText(/\ds/);
  // Stop is a small solid square, not an outline that reads as a checkbox.
  await expect(b("Stop Keep working on the project").locator("svg.stop-glyph")).toHaveAttribute("fill", "currentColor");
  await b("Stop Keep working on the project").click();
  await expect(page.locator(".bg-tasks")).toContainText("Nothing is running in the background.");
  await b("Back to side panel").click();
  // Remote Control for this session, from the panel.
  await page.getByRole("switch", { name: "Remote Control for this session" }).check();
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").threads?.[0]?.remote))
    .toBe(true);
  await page.keyboard.press("Escape");
  // Side chat (⌘;) starts a side question that isn't added to the conversation.
  await page.getByRole("textbox", { name: "Message", exact: true }).click();
  await page.keyboard.press("Meta+;");
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue("/btw ");
  // Voice mode toggles from the composer.
  await b("Voice mode").click();
  await expect(b("Voice mode")).toHaveAttribute("aria-pressed", "true");
  // Claude Code's chevron after the voice buttons: Voice mode, Read replies aloud, Voice settings.
  await b("Voice options").click();
  const voice = page.getByRole("menu", { name: "Voice options" });
  await expect(voice.getByRole("menuitemcheckbox", { name: /Voice mode/ })).toHaveAttribute("aria-checked", "true");
  await voice.getByRole("menuitemcheckbox", { name: /Read replies aloud/ }).click();
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").settings?.autoRead))
    .toBe(true);
  await page.keyboard.press("Escape");
  await expect(voice).toHaveCount(0);
  // Memory opens Settings → Personalization.
  await page
    .getByLabel("Environment")
    .getByRole("button", { name: /Memory/ })
    .click();
  await expect(page.getByRole("button", { name: "Your Ditto", exact: true })).toBeVisible();
});

test("/goal keeps the session working until the goal is met, shown in the side panel", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Code").click();
  await b("Open side panel").click();
  await b("Files").click();
  await b("Choose a project folder").click();
  await b("Back to side panel").click();
  await b("Session details").click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Inspect the project");
  await b("Send message").click();
  await expect(page.getByText("done", { exact: true })).toBeVisible();
  // The context card splits what fills the context and shows the free space.
  const parts = page.getByLabel("Context breakdown");
  await expect(parts).toContainText("Messages");
  await expect(parts).toContainText("Free space");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("/goal hello.txt says hi");
  await page.keyboard.press("Enter");
  // Turn one isn't done, so Ditto continues on its own; turn two says the goal is met.
  await expect(page.getByText("Half way there.")).toBeVisible();
  await expect(page.getByText(/Keep going: the goal isn't met yet/)).toBeVisible();
  const goal = page.getByLabel("Goal", { exact: true });
  await expect(goal).toContainText("hello.txt says hi");
  await expect(goal).toContainText("2 turns · last check: Met");
  expect(await page.evaluate(() => (window as any).goalTurns)).toBe(2);
  await goal.getByRole("button", { name: "Clear goal" }).click();
  await expect(page.getByLabel("Goal", { exact: true })).toHaveCount(0);
});

test("Auto-compact compacts a Claude Code session once context passes the chosen level", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await onEngine(page, "claude");
  await workspace(page);
  await page.evaluate(() => Object.assign(window as any, { ctxUsed: 160000, ctxWindow: 200000 }));
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Summarize the notes");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.getByRole("button", { name: /Markdown/ }).click();
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.locator(".context-warning")).toContainText("Context is 80% full");
  await page.getByRole("button", { name: "Session details" }).click();
  await page.getByRole("combobox", { name: "Auto-compact at" }).selectOption("75");
  await expect.poll(() => page.evaluate(() => (window as any).agentTurn?.prompt)).toBe("/compact");
});

test("A shell code block's Run button runs it in the terminal, as in Claude", async ({ page }) => {
  await workspace(page);
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Code").click();
  await b("Open side panel").click();
  await b("Files").click();
  await b("Choose a project folder").click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("What is the test command?");
  await b("Send message").click();
  await expect(page.locator(".code-block")).toContainText("npm test");
  await page.locator(".code-block").getByRole("button", { name: "Run in terminal" }).click();
  await expect(page.locator(".terminal-pane")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).terminalInput?.join(""))).toBe("npm test\r");
});

test("Restore code puts the project back to before a message, as in Claude's checkpoints", async ({ page }) => {
  await workspace(page);
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Code").click();
  await b("Open side panel").click();
  await b("Files").click();
  await b("Choose a project folder").click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("What is the test command?");
  await b("Send message").click();
  await expect(page.locator(".code-block")).toContainText("npm test");
  await page.locator(".message.user").last().hover();
  await b("Restore code to before this message").click();
  const dialog = page.getByRole("dialog", { name: "Restore code?" });
  await expect(dialog).toContainText("Changes made since then");
  await expect(dialog).toHaveClass(/confirm/);
  await expect(dialog.getByRole("button", { name: "Restore code" })).toBeFocused();
  await dialog.getByRole("button", { name: "Restore code" }).click();
  await expect.poll(() => page.evaluate(() => (window as any).restored)).toEqual(["abc1234def"]);
  await expect(page.getByText("Code restored to before that message")).toBeVisible();
});

test("a Code turn that edits files ends with Claude Code's Changed files card", async ({ page }) => {
  await workspace(page);
  await page.evaluate(() => {
    (window as any).turnChanges = [
      { path: "src/model.ts", status: "M", add: 10, del: 2 },
      { path: "src/duo.ts", status: "D", add: 0, del: 321 },
      { path: "src/Duo.tsx", status: "A", add: 1465, del: 62 },
      { path: "logo.png", status: "A", add: null, del: null },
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
  const card = page.getByRole("region", { name: "Changed 5 files" });
  await expect(card).toBeVisible();
  // The latest turn compares its checkpoint with the files now.
  expect(await page.evaluate(() => (window as any).turnChangesAsked.at(-1))).toEqual(["abc1234def", null]);
  await expect(card.getByRole("listitem")).toHaveCount(3);
  await expect(card.getByRole("button", { name: /duo\.ts D \+0 −321/ })).toHaveClass(/ D/);
  await card.getByRole("button", { name: "Show 2 more" }).click();
  await expect(card.getByRole("listitem")).toHaveCount(5);
  await expect(card).toContainText("Binary");
  // Claude's diff bars: a green and a red pill per file, the deleted file marked D.
  await expect(card.locator(".turn-file.D .turn-bar.del")).toBeVisible();
  await expect(card.locator(".turn-file.D .turn-bar.add")).toHaveCount(0);
  // The card sits above the reply's copy / fork / pin row, as in Claude.
  expect(
    await page.evaluate(() => {
      const c = document.querySelector(".turn-changes")!;
      const row = c.parentElement!.querySelector(".msg-actions");
      return !row || !!(c.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING);
    }),
  ).toBe(true);
  await expect(card.getByRole("button", { name: /View changes/ })).toContainText("+1,478 −386");
  await card.getByRole("button", { name: /View changes/ }).click();
  await expect(page.locator(".inspector .panel-tab")).toContainText("Changes");
  // Undo asks first, like Restore code.
  await card.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("dialog", { name: "Restore code?" })).toBeVisible();
  await page.keyboard.press("Escape");
  // Claude Code's reply row: copy, fork, pin, read aloud, ask in side chat and "just now".
  const reply = page.locator(".message.assistant").last();
  await reply.hover();
  await expect(reply.locator(".msg-time")).toHaveText("just now");
  await expect(reply.getByRole("button", { name: "Give positive feedback" })).toHaveCount(0);
  await reply.getByRole("button", { name: "Ask about this in side chat" }).click();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue(/^\/btw About “Run this:/);
  await reply.getByRole("button", { name: "Pin message" }).click();
  await expect(reply.getByRole("button", { name: "Unpin message" })).toBeVisible();
  // Pinned replies are listed in the session details, as in Claude.
  await b("Session details").click();
  await expect(page.getByLabel("Pinned").getByRole("button", { name: /Run this:/ })).toBeVisible();
  await reply.hover();
  await reply.getByRole("button", { name: "Fork from here" }).click();
  await expect(page.getByText("What is the test command? (fork)").first()).toBeVisible();
  // The fork keeps the conversation up to and including that reply.
  await expect
    .poll(() =>
      page.evaluate(() =>
        JSON.parse(localStorage.getItem("workspace") || "{}")
          .threads?.find((t: any) => t.title.endsWith("(fork)"))
          ?.messages.at(-1)
          ?.content.startsWith("Run this:"),
      ),
    )
    .toBe(true);
});

test("Output style and Fast mode in Code settings go to Claude Code turns", async ({ page }) => {
  await workspace(page);
  await openSettings(page);
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Code", exact: true }).click();
  await page.getByRole("combobox", { name: "Output style" }).selectOption("Learning");
  await page.getByRole("switch", { name: "Fast mode" }).click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem("workspace") || "{}").settings || {};
        return [s.outputStyle, s.fastMode];
      }),
    )
    .toEqual(["Learning", true]);
});

test("Comments on diff lines in Changes go to the composer with file and line, as in Claude", async ({ page }) => {
  await workspace(page);
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await openWorkspacePage(page, "Projects");
  await b("Open folder").click();
  await b("Code").click();
  await b("Session details").click();
  await expect(page.locator(".session-card", { hasText: "Changes" })).toContainText("1 file");
  await b("Session details").click();
  await page.keyboard.press("Meta+Shift+D");
  await page.getByRole("button", { name: "Comment on welcome.txt line 2" }).click();
  await page.getByRole("textbox", { name: "Comment on welcome.txt line 2" }).fill("Say it warmer");
  await b("Comment").click();
  await expect(page.locator(".diff-comment")).toHaveText("Say it warmer");
  await expect(page.locator(".diff-review-bar")).toContainText("1 comment");
  await b("Send to chat").click();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue(
    "Please address these review comments:\n\n- welcome.txt:2 (`Welcome`): Say it warmer",
  );
});

test("/fast and /output-style change Claude Code's fast mode and output style", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("/fas");
  await expect(page.getByRole("option", { name: /fast/ })).toBeVisible();
  await box.fill("/fast on");
  await box.press("Enter");
  await expect(page.getByText("Fast mode on for Claude Code sessions")).toBeVisible();
  await box.fill("/output-style learning");
  await box.press("Enter");
  await expect(page.getByText("Output style: Learning")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem("workspace") || "{}").settings || {};
        return [s.fastMode, s.outputStyle];
      }),
    )
    .toEqual([true, "Learning"]);
});

test("A long conversation gets an outline of what you asked; clicking one jumps to it", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const messages = [];
    for (let i = 1; i <= 40; i++) {
      messages.push({ id: "u" + i, role: "user", content: "Question number " + i });
      messages.push({ id: "a" + i, role: "assistant", content: ("Answer " + i + ". ").repeat(40) });
    }
    localStorage.setItem(
      "workspace",
      JSON.stringify({
        version: 1,
        mode: "chat",
        active: "t1",
        threads: [{ id: "t1", title: "Long talk", mode: "chat", messages, updated: Date.now() }],
        projects: [],
        settings: {},
      }),
    );
  });
  await workspace(page);
  const outline = page.getByRole("navigation", { name: "Conversation outline" });
  await expect(outline.getByRole("button")).toHaveCount(40);
  await outline.hover();
  await outline.getByRole("button", { name: "Question number 2", exact: true }).click();
  // The early message wasn't loaded; it is now, and in view.
  await expect(page.locator('[data-mid="u2"]')).toBeInViewport();
});

test("A reply's next-step block shows as Claude's end-of-turn box, and its buttons answer", async ({ page }) => {
  await workspace(page);
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Code").click();
  await b("Open side panel").click();
  await b("Files").click();
  await b("Choose a project folder").click();
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("Tidy the readme");
  await b("Send message").click();
  const next = page.getByRole("region", { name: "Next step" });
  await expect(next).toContainText("The readme is tidied. Nothing is committed.");
  await expect(next).toContainText("Commit the readme?");
  // The block itself isn't shown as code.
  await expect(page.locator(".message.assistant").last()).not.toContainText("```");
  await expect(page.locator(".message.assistant .code-block")).toHaveCount(0);
  await next.getByRole("button", { name: "Commit it" }).click();
  await expect(page.locator(".message.user").last()).toContainText("Commit it");
});

test("provider save feedback stays with the controls after changing the model", async ({ page }) => {
  await workspace(page);
  await openSettings(page);
  const settings = page.getByRole("dialog", { name: "Settings", exact: true });
  await settings.getByRole("button", { name: "Providers", exact: true }).click();
  await settings.getByRole("combobox", { name: "Provider", exact: true }).selectOption("free");
  const model = settings.getByRole("combobox", { name: "Model ID", exact: true });
  await model.fill("fixture/changed");
  const save = settings.getByRole("button", { name: "Save connection", exact: true });
  await save.click();
  const status = settings.locator(".provider-actions").getByRole("status");
  await expect(status).toHaveText("Connection saved");
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").settings?.models?.free))
    .toBe("fixture/changed");
  await expect(status).toHaveText("Connection saved");
  await settings.getByLabel("Base URL", { exact: true }).fill("http://example.com/v1");
  await expect(status).toBeEmpty();
  await save.click();
  await expect(settings.getByRole("alert")).toHaveText("Use an HTTPS endpoint or HTTP on localhost.");
});

test("The usage ring shows this chat's context, today's time against the daily limit, and today's spend", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const now = Date.now();
    localStorage.setItem("ditto-usage", JSON.stringify({ day: new Date().toLocaleDateString("en-CA"), minutes: 108 }));
    const reply = (id: string, at: number, total: number, usd: number) => ({
      id,
      role: "assistant",
      content: "Done.",
      at,
      usage: {
        last: { inputTokens: total - 100, outputTokens: 100, totalTokens: total },
        total: { inputTokens: total - 100, outputTokens: 100, totalTokens: total },
        modelContextWindow: 200000,
      },
      cost: { usd },
    });
    localStorage.setItem(
      "workspace",
      JSON.stringify({
        version: 1,
        mode: "chat",
        active: "t1",
        settings: { dailyLimit: 120 },
        threads: [
          {
            id: "t1",
            title: "Release plan",
            mode: "chat",
            root: "",
            at: now,
            messages: [reply("a1", now, 50000, 0.4)],
          },
          // Yesterday's reply doesn't count toward today.
          {
            id: "t2",
            title: "Old",
            mode: "chat",
            root: "",
            at: now - 2 * 86_400_000,
            messages: [reply("a2", now - 2 * 86_400_000, 9000, 5)],
          },
        ],
      }),
    );
  });
  await workspace(page);
  // The ring fills as far as the fullest limit: 108 of 120 minutes is 90%.
  const ring = page.getByRole("button", { name: "Usage limits, 90% used" });
  await expect(ring).toHaveClass(/full/);
  await ring.click();
  const pop = page.getByRole("dialog", { name: "Usage limits" });
  await expect(pop).toContainText("Usage limits · ");
  await expect(pop.getByRole("progressbar", { name: "This chat · context" })).toHaveAttribute("aria-valuenow", "25");
  await expect(pop).toContainText("50K of 200K");
  await expect(pop.getByRole("progressbar", { name: "Today · active time" })).toHaveAttribute("aria-valuenow", "90");
  await expect(pop).toContainText("Resets ");
  await expect(pop.locator(".usage-limit", { hasText: "Today · tokens" })).toContainText("50K · $0.40");
  // Escape closes it and gives focus back to the ring.
  await page.keyboard.press("Escape");
  await expect(pop).toHaveCount(0);
  await expect(ring).toBeFocused();
  // See all opens the session usage details.
  await ring.click();
  await pop.getByRole("button", { name: "See all" }).click();
  await expect(page.getByRole("dialog", { name: "Session usage" })).toBeVisible();
});

test("Without a daily limit, the usage popover offers to set one", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: /^Usage limits/ }).click();
  const pop = page.getByRole("dialog", { name: "Usage limits" });
  await expect(pop).toContainText("No chat open");
  await expect(pop.getByRole("progressbar")).toHaveCount(0);
  await pop.getByRole("button", { name: "Set one" }).click();
  await expect(pop).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Wellbeing" })).toHaveClass(/selected/);
});

test("Home shows the three newest artifacts with their dates, like Claude's recent cards", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const day = 86_400_000;
    const now = Date.now();
    const block = (title: string) => "```markdown\n# " + title + "\nBody.\n```";
    const thread = (id: string, title: string, started: number, replies: [number, string][]) => ({
      id,
      title,
      mode: "chat",
      root: "",
      at: now - started,
      messages: replies.map(([ago, content], i) => ({ id: id + i, role: "assistant", content, at: now - ago })),
    });
    localStorage.setItem(
      "workspace",
      JSON.stringify({
        version: 1,
        mode: "chat",
        threads: [
          // An old chat whose artifact was revised today counts as today's.
          thread("t1", "Old chat", 30 * day, [
            [30 * day, "```markdown\n# Roadmap\nShip v1 in spring.\n```"],
            [0, "```markdown\n# Roadmap\nShip v1 in spring, v2 in autumn.\n```"],
          ]),
          thread("t2", "Plan", 6 * day, [[6 * day, block("Build plan")]]),
          thread("t3", "Notes", 3 * day, [[3 * day, block("Meeting notes")]]),
          thread("t4", "Oldest", 40 * day, [[40 * day, block("Archive")]]),
        ],
      }),
    );
  });
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "New", exact: true }).click();
  const cards = page.locator(".recent-art .art-card-foot");
  await expect(cards).toHaveCount(3);
  await expect(cards.locator("> span")).toHaveText(["Old chat", "Notes", "Plan"]);
  const short = (ago: number) =>
    page.evaluate(
      (at) => new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
      Date.now() - ago,
    );
  await expect(cards.locator("time")).toHaveText([
    await short(0),
    await short(3 * 86_400_000),
    await short(6 * 86_400_000),
  ]);
});

test("the iOS Simulator panel boots a simulator, shows its screen and sends taps, like Claude Code's", async ({
  page,
}) => {
  await workspace(page);
  await page.getByRole("button", { name: "Open side panel" }).click();
  await page.getByRole("button", { name: "iOS Simulator", exact: true }).click();
  const panel = page.getByRole("region", { name: "iOS Simulator" });
  await expect(panel.getByRole("combobox", { name: "Simulator" })).toHaveValue("AAAA-1111");
  await panel.getByRole("button", { name: "Boot iPhone 16 Pro" }).click();
  const screen = panel.getByRole("img", { name: "iPhone 16 Pro screen" });
  await expect(screen).toBeVisible();
  // A click on the screen taps at the same spot, as a fraction of the screen.
  const box = (await screen.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 4);
  await panel.getByRole("button", { name: "Home" }).click();
  await panel.getByRole("button", { name: "Dark appearance" }).click();
  await expect(panel.getByRole("button", { name: "Light appearance" })).toBeVisible();
  await panel.getByRole("textbox", { name: "Open a URL in the simulator" }).fill("myapp://home");
  await panel.getByRole("textbox", { name: "Open a URL in the simulator" }).press("Enter");
  const calls = await page.evaluate(() => (window as any).simCalls);
  const tap = calls.find((c: any) => c.cmd === "sim_tap");
  expect(tap.x).toBeCloseTo(0.5, 1);
  expect(tap.y).toBeCloseTo(0.25, 1);
  expect(calls).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ cmd: "sim_input", button: "home" }),
      expect.objectContaining({ cmd: "sim_appearance", dark: true }),
      expect.objectContaining({ cmd: "sim_open_url", url: "myapp://home" }),
    ]),
  );
  // Shutting it down returns to the Boot prompt.
  await panel.getByRole("button", { name: "Shut down" }).click();
  await expect(panel.getByRole("button", { name: "Boot iPhone 16 Pro" })).toBeVisible();

  // Without Xcode it says how to set it up, and checks again.
  await page.addInitScript(() => ((window as any).simError = "The iOS Simulator needs Xcode. Install Xcode."));
  await page.reload();
  await page.getByRole("button", { name: "Open side panel" }).click();
  await page.getByRole("button", { name: "iOS Simulator", exact: true }).click();
  await expect(panel.getByText("Set up the iOS Simulator")).toBeVisible();
  await expect(panel).toContainText("needs Xcode");
  await page.evaluate(() => delete (window as any).simError);
  await panel.getByRole("button", { name: "Check again" }).click();
  await expect(panel.getByRole("combobox", { name: "Simulator" })).toBeVisible();
});

test("shortcuts read Ctrl, Alt and Shift on Windows and keep Mac symbols elsewhere", async ({ page }) => {
  await page.goto("/");
  const labels = await page.evaluate(async () => {
    const { keyLabel } = await import("/src/shortcuts.ts");
    return [
      keyLabel("⌘ ,", true),
      keyLabel("⇧⌘D", true),
      keyLabel("⌥ Space", true),
      keyLabel("⌘ ⌃ W", true),
      keyLabel("Delete or ⌘ ⌫", true),
      keyLabel("⌘⏎", true),
      keyLabel("⌘ ,", false),
    ];
  });
  expect(labels).toEqual([
    "Ctrl ,",
    "Ctrl Shift D",
    "Alt Space",
    "Ctrl W",
    "Delete or Ctrl Backspace",
    "Ctrl Enter",
    "⌘ ,",
  ]);
});

test("Code's folder menu searches, starts from scratch, marks moved folders and lists repositories, like Claude Code's", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({
        version: 1,
        mode: "code",
        threads: [],
        root: "/Users/ada/gone-app",
        projects: ["/sample/workspace", "/Users/ada/notes", "/Users/ada/gone-app"],
        settings: {},
      }),
    );
  });
  await workspace(page);
  const folder = page.locator(".environment").getByRole("button").first();
  // The session's folder was moved or deleted.
  await expect(folder).toHaveText("Folder not found");
  await folder.click();
  const menu = page.getByRole("menu", { name: "Folder" });
  await expect(menu.getByRole("textbox", { name: "Search" })).toBeVisible();
  await expect(menu.getByRole("menuitem")).toHaveText([
    "Start from scratch",
    "Open a folder",
    /gone-app.*Not found/,
    "notes",
    "workspace",
    "Folders",
    "Repositories",
    "Environments",
  ]);
  await menu.getByRole("textbox", { name: "Search" }).fill("note");
  await expect(menu.getByRole("menuitem", { name: "notes" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "workspace" })).toHaveCount(0);
  await menu.getByRole("textbox", { name: "Search" }).fill("");
  // Only git folders are repositories.
  await menu.getByRole("menuitem", { name: "Repositories" }).click();
  const repos = page.getByRole("menu", { name: "Repositories" });
  await expect(repos.getByRole("menuitem", { name: "workspace" })).toBeVisible();
  await expect(repos.getByRole("menuitem", { name: "notes" })).toHaveCount(0);
  await repos.getByRole("menuitem", { name: "workspace" }).click();
  await expect(folder).toHaveText("workspace");

  // Start from scratch makes a fresh folder and opens it.
  await folder.click();
  await page.getByRole("menu", { name: "Folder" }).getByRole("menuitem", { name: "Start from scratch" }).click();
  await expect(folder).toHaveText("Untitled");
});

test("Claude Code's list button shows session details and its panel button opens the tools, each on its own", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(
    () =>
      ((window as any).launchJson = JSON.stringify({
        configurations: [
          { name: "studio-web", port: 1420 },
          { name: "website", port: 5173 },
          { name: "broken", port: "nope" },
        ],
      })),
  );
  await workspace(page);
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Code").click();
  // The side panel opens on the list of tools alone, with no session cards.
  await b("Open side panel").click();
  const panel = page.locator(".inspector.side-panel");
  await expect(panel.getByRole("button", { name: "Changes", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "iOS Simulator", exact: true })).toBeVisible();
  await expect(panel.locator(".session-card")).toHaveCount(0);
  await b("Files").click();
  await b("Choose a project folder").click();
  // What is open shows as a tab; "+" goes back to the list.
  await expect(panel.locator(".panel-tab")).toContainText("Files");
  await b("Back to side panel").click();
  // The list button opens session details beside it, and remembers that.
  await b("Session details").click();
  const details = page.getByRole("complementary", { name: "Session details" });
  await expect(details.getByLabel("Environment")).toContainText("workspace");
  await expect(details.locator(".panel-launcher")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("sessionDetails"))).toBe("1");
  // Changes in the details opens the diff in the side panel.
  await details.locator(".session-card", { hasText: "Changes" }).click();
  await expect(panel.locator(".panel-tab")).toContainText("Changes");
  await expect(page.getByText("diff --git a/welcome.txt b/welcome.txt")).toBeVisible();
  // The browser's tabs sit in the panel's tab row, and a new tab lists .claude/launch.json servers.
  await b("Back to side panel").click();
  await b("Browser").click();
  await expect(panel.locator(".panel-tabs .browser-tab")).toHaveCount(1);
  const servers = page.getByRole("list", { name: "Dev servers" });
  await expect(servers.getByRole("listitem")).toHaveCount(2);
  await expect(servers).toContainText("studio-web:1420");
  await servers.getByRole("button", { name: "Open website" }).click();
  await expect(page.getByRole("textbox", { name: "Page URL" })).toHaveValue("http://localhost:5173");
  await b("Session details").click();
  await expect(details).toHaveCount(0);
});

test("Settings Appearance reads like Claude's: theme icons, then Motion, Contrast and Popups pickers", async ({
  page,
}) => {
  await workspace(page);
  await openSettings(page);
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  const theme = page.getByRole("group", { name: "Theme" });
  await expect(theme.getByRole("button", { name: "System" })).toHaveAttribute("aria-pressed", "true");
  await theme.getByRole("button", { name: "Dark" }).click();
  await expect(theme.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible();
  await page.getByRole("combobox", { name: "Popups" }).selectOption("keep");
  await page.getByRole("combobox", { name: "Motion" }).selectOption("reduce");
  const prefs = () => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").settings);
  await expect.poll(async () => (await prefs())?.persistentPopups).toBe(true);
  await expect.poll(async () => (await prefs())?.reduceMotion).toBe(true);
  // Pickers are borderless, like Claude's "Narrow ⌄".
  await expect(page.getByRole("combobox", { name: "Popups" })).toHaveCSS("border-top-width", "0px");
});

test("The iOS Simulator panel draws the phone with zoom buttons, and offers Get Xcode without it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Open side panel").click();
  await b("iOS Simulator").click();
  const panel = page.getByRole("region", { name: "iOS Simulator" });
  const phone = panel.locator(".sim-phone");
  await expect(phone).toContainText("Watch Ditto test your app");
  await panel.getByRole("button", { name: "Actual size" }).click();
  await expect.poll(async () => Math.round((await phone.boundingBox())!.width)).toBe(300);
  await panel.getByRole("button", { name: "Zoom out" }).click();
  await expect.poll(async () => Math.round((await phone.boundingBox())!.width)).toBe(225);
  await panel.getByRole("button", { name: "Fit to panel" }).click();
  await expect(panel.getByRole("button", { name: "Fit to panel" })).toHaveClass(/selected/);
  // Without Xcode, the phone asks for it and links to it.
  await page.addInitScript(() => ((window as any).simError = "The iOS Simulator needs Xcode. Install Xcode."));
  await page.reload();
  await b("Open side panel").click();
  await b("iOS Simulator").click();
  await panel.getByRole("button", { name: "Get Xcode" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).links?.at(-1)?.url))
    .toBe("https://apps.apple.com/app/xcode/id497799835");
});

test("A failed Code turn shows Claude's quiet error card with Retry, after the dots-and-time working line", async ({
  page,
}) => {
  await workspace(page);
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Code").click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Hit the limit");
  await b("Send message").click();
  const working = page.locator(".msg-working");
  await expect(working.locator(".working-step")).toHaveText("Read hello.txt");
  await expect(working).not.toContainText("esc to interrupt");
  const card = page.getByRole("alert").filter({ hasText: "Free usage limit reached" });
  await expect(card).toBeVisible();
  // "Internal error:" is dropped; the reason reads on its own.
  await expect(card.locator(".turn-error-text")).toHaveText(/^Free usage limit reached\./);
  await expect(card.getByRole("button", { name: "Retry", exact: true })).toBeVisible();
});

test("Claude Code's terminal is a side panel tab in Claude's colours that keeps its shell behind other tabs", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Code").click();
  await b("Open side panel").click();
  await b("Files").click();
  await b("Choose a project folder").click();
  await b("Back to side panel").click();
  await b("Terminal").click();
  const term = page.locator(".side-panel .terminal-pane.docked");
  await expect(term).toBeVisible();
  // No title row or resize bar of its own: the tab says Terminal, like Claude's.
  await expect(page.locator(".side-panel .panel-tab")).toContainText("Terminal");
  await expect(b("Close terminal")).toHaveCount(0);
  await expect(page.getByRole("separator", { name: "Resize terminal" })).toHaveCount(0);
  await expect(term).toHaveCSS("background-color", "rgb(12, 12, 12)");
  // Clear separation lines: down the panel's side, and under its tab row from edge to edge.
  await expect(page.locator(".side-panel")).toHaveCSS("border-left-width", "1px");
  const [row, side] = [
    await page.locator(".side-panel > .panel-tabs").boundingBox(),
    await page.locator(".side-panel").boundingBox(),
  ];
  expect(row!.x + row!.width).toBe(side!.x + side!.width);
  await expect(page.locator(".side-panel > .panel-tabs")).toHaveCSS("border-bottom-width", "1px");
  // Like Claude's, the panel runs to the top: its tab row shares the title row, and the
  // panel's own button sits at its right end instead of in the conversation's row.
  expect(row!.y).toBeLessThan(4);
  await expect(b("Open side panel")).toBeHidden();
  await expect(
    page.locator(".side-panel > .panel-tabs").getByRole("button", { name: "Close project panel" }),
  ).toBeVisible();
  await page.locator(".terminal-output textarea").focus();
  await page.keyboard.type("ls");
  await page.keyboard.press("Enter");
  // Another tab in front keeps the shell: the Terminal tab waits beside it.
  await b("Back to side panel").click();
  await b("Files").click();
  await expect(term).toBeHidden();
  await page.locator(".panel-tab.idle").getByRole("button", { name: "Terminal", exact: true }).click();
  await expect(term).toBeVisible();
  expect(await page.evaluate(() => (window as any).terminalInput?.join(""))).toBe("ls\r");
  // Its × closes the shell; the bottom terminal pane is never used in Claude's layout.
  await b("Close Terminal").click();
  await expect(page.locator(".terminal-pane")).toHaveCount(0);
});

test("Small things look like Claude's: blue switches, a roomy account menu, a + menu that drops below, quiet Settings titles", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  const b = (name: string) => page.getByRole("button", { name, exact: true }).first();
  await b("Chat").click();
  // On a new chat the composer sits mid-screen, so its + menu opens below it and leaves the greeting clear.
  const plus = await b("Add context").boundingBox();
  await b("Add context").click();
  const menu = page.getByRole("menu", { name: "Add context" });
  expect((await menu.boundingBox())!.y).toBeGreaterThan(plus!.y + plus!.height);
  await expect.poll(async () => (await menu.boundingBox())!.width).toBeGreaterThanOrEqual(271);
  await page.keyboard.press("Escape");
  // The account menu is wider than the sidebar's row, like Claude's.
  await b("Account menu").click();
  await expect
    .poll(async () => (await page.getByRole("menu", { name: "Account" }).boundingBox())!.width)
    .toBeGreaterThanOrEqual(263);
  await page.keyboard.press("Escape");
  // Switches are Claude's blue wherever they are.
  await b("Plugins").click();
  await expect(page.locator(".toggle.on").first()).toHaveCSS("background-color", "rgb(47, 124, 246)");
  // Settings pages open on a small heading, not a large title; Your Ditto starts at Instructions.
  await openSettings(page);
  await page.locator(".settings-nav").getByRole("button", { name: "Desktop app", exact: true }).click();
  await expect(page.locator(".settings-body > h2")).toHaveCSS("font-size", "15px");
  await page.locator(".settings-nav").getByRole("button", { name: "Your Ditto", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Instructions", level: 3 })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Custom instructions" })).toHaveCSS(
    "border-top-color",
    "rgba(0, 0, 0, 0)",
  );
});

test("A Code session's name in the top bar is regular weight with Claude Code's ··· after it", async ({ page }) => {
  await workspace(page);
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Code").click();
  await b("Open side panel").click();
  await b("Files").click();
  await b("Choose a project folder").click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("What is the test command?");
  await b("Send message").click();
  const title = page.locator("header .header-title");
  await expect(title).toHaveText("What is the test command?");
  await expect(title).toHaveCSS("font-weight", "400");
  await expect(title.locator(".lucide-ellipsis")).toBeVisible();
  // Its menu still opens from the name.
  await title.click();
  await expect(page.getByRole("menu").first()).toBeVisible();
});

test("Code's session details are spaced like Claude's, with lines between sections, and the composer row fits a narrow window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 580 });
  await workspace(page);
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Code").click();
  await b("Open side panel").click();
  await b("Files").click();
  await b("Choose a project folder").click();
  await b("Close project panel").click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("What is the test command?");
  await b("Send message").click();
  const details = page.locator(".session-details");
  if (!(await details.count())) await b("Session details").click();
  // Rows about 32px apart, and a thin line above each section after Environment.
  const rows = details.locator(".env-row");
  const first = (await rows.nth(0).boundingBox())!;
  const second = (await rows.nth(1).boundingBox())!;
  expect(second.y - first.y).toBe(32);
  await expect(details.locator('[data-card="connectors"]')).toHaveCSS("border-top-width", "1px");
  await expect(details.locator('[data-card="environment"]')).toHaveCSS("border-top-width", "0px");
  // The folder and model names give way with "…", so nothing runs past the composer.
  const row = page.locator(".claude-code .environment");
  expect(await row.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await expect(row.locator(".env-folder-name")).toHaveCSS("text-overflow", "ellipsis");
});

test("Settings has Claude's proportions: a 1000px sheet, rows about 52px apart, nav items 32px apart", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  await openSettings(page);
  await page.locator(".settings-nav").getByRole("button", { name: "Appearance" }).click();
  const sheet = (await page.locator(".modal:has(.settings)").boundingBox())!;
  expect(Math.abs(sheet.width - 1000)).toBeLessThanOrEqual(2);
  const rows = page.locator(".settings-body > .row");
  const a = (await rows.nth(1).boundingBox())!;
  const b = (await rows.nth(2).boundingBox())!;
  expect(Math.round(b.y - a.y)).toBe(52);
  const nav = page.locator(".settings-nav > button");
  const n1 = (await nav.nth(2).boundingBox())!;
  const n2 = (await nav.nth(3).boundingBox())!;
  expect(Math.round(n2.y - n1.y)).toBe(32);
});

test("Desktop app settings open like Claude's: the version first, Run on startup, and Keyboard shortcuts → Manage", async ({
  page,
}) => {
  await workspace(page);
  await openSettings(page);
  await page.locator(".settings-nav").getByRole("button", { name: "Desktop app" }).click();
  const rows = page.locator(".settings-body > .row");
  await expect(rows.first()).toContainText("Desktop app version");
  await expect(page.getByRole("switch", { name: "Run on startup" })).toBeVisible();
  // Its dropdowns sit in filled boxes with the text on the left.
  const select = page.getByRole("combobox").first();
  await expect(select).toHaveCSS("text-align", "left");
  await expect(select).toHaveCSS("border-radius", "8px");
  await page.getByRole("button", { name: "Manage", exact: true }).click();
  await expect(page.locator(".settings-nav").getByRole("button", { name: "Keyboard shortcuts" })).toHaveClass(
    /selected/,
  );
});

test("The account menu's rows sit about 28px apart with 17px icons, like Claude's", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  const items = page.getByRole("menu", { name: "Account" }).getByRole("menuitem");
  await expect.poll(async () => (await items.nth(0).boundingBox())?.height).toBe(28);
  const a = (await items.nth(0).boundingBox())!;
  const b = (await items.nth(1).boundingBox())!;
  expect(Math.round(b.y - a.y)).toBe(28);
  await expect(items.nth(0).locator(".menu-icon svg")).toHaveCSS("width", "17px");
});

test("Code's folder and Runs on menus are sized like Claude's: about 290px wide with 14px rows 28px apart", async ({
  page,
}) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  const env = page.getByRole("button", { name: "Environment: Local" });
  await expect(env).toHaveCSS("font-size", "13px");
  await env.click();
  const runs = page.getByRole("menu", { name: "Runs on" });
  await expect.poll(async () => (await runs.boundingBox())!.width).toBeGreaterThanOrEqual(288);
  const item = runs.getByRole("menuitemradio").or(runs.getByRole("menuitem")).first();
  await expect(item).toHaveCSS("font-size", "14px");
  await expect.poll(async () => Math.round((await item.boundingBox())!.height)).toBe(28);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Select folder" }).click();
  const folder = page.getByRole("menu", { name: "Folder" });
  await expect.poll(async () => (await folder.boundingBox())!.width).toBeGreaterThanOrEqual(288);
  // Claude's folder search is plain text, with no magnifier.
  await expect(folder.locator(".menu-search svg")).toBeHidden();
});

test("Explore's header sits below the title bar like Claude's, with a 28px serif title", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page
    .locator(".sidebar nav")
    .getByRole("button", { name: /Explore/ })
    .click();
  const title = page.locator(".explore-header h1");
  await expect(title).toHaveCSS("font-size", "28px");
  expect((await title.boundingBox())!.y).toBeGreaterThan(44);
  const header = (await page.locator(".explore-header").boundingBox())!;
  expect(Math.round(header.height)).toBeGreaterThanOrEqual(100);
});

test("Settings has Claude's Plugins tab: filter, All / Connectors / Skills, and a ··· menu to disconnect or remove", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({
        version: 1,
        mode: "code",
        servers: [
          { id: "a", name: "Linear", command: "", args: [], url: "https://mcp.linear.app/mcp", enabled: true },
          { id: "b", name: "Browser", command: "node", args: ["browser.js"], enabled: true },
        ],
      }),
    );
  });
  await workspace(page);
  await openSettings(page);
  await page.locator(".settings-nav").getByRole("button", { name: "Plugins" }).click();
  const body = page.locator(".plugin-settings");
  await expect(body.getByText("Linear")).toBeVisible();
  await expect(body.getByText("Local MCP server")).toBeVisible();
  await expect(body.getByText("Code review")).toBeVisible();
  // Narrow to connectors, then filter.
  await page.getByRole("tab", { name: "Connectors" }).click();
  await expect(body.getByText("Code review")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Filter your plugins" }).fill("lin");
  await expect(body.getByText("Browser")).toHaveCount(0);
  // Disconnect a connector from its ··· menu.
  await page.getByRole("button", { name: "More for Linear" }).click();
  await page.getByRole("menuitem", { name: "Disconnect" }).click();
  await expect(body.getByText("No connectors match.")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (JSON.parse(localStorage.getItem("workspace") || "{}").servers ?? []).map((v: { name: string }) => v.name),
      ),
    )
    .toEqual(["Browser"]);
  // Skills can be removed the same way.
  await page.getByRole("tab", { name: "Skills" }).click();
  await page.getByRole("textbox", { name: "Filter your plugins" }).fill("");
  await page.getByRole("button", { name: "More for Code review" }).click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await expect(body.getByText("Code review")).toHaveCount(0);
});

test("Your Ditto imports memory from another assistant like Claude's: copy a prompt, paste the reply, keep its list items", async ({
  page,
}) => {
  await workspace(page);
  await openSettings(page);
  await page.locator(".settings-nav").getByRole("button", { name: "Your Ditto" }).click();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByRole("button", { name: "Copy prompt" })).toBeVisible();
  const add = page.getByRole("button", { name: "Add to memory", exact: true });
  await expect(add).toBeDisabled();
  await page
    .getByRole("textbox", { name: "Reply to import" })
    .fill("Here you go:\n- I'm a designer in Lisbon\n- I prefer short answers\n- I prefer short answers");
  await add.click();
  await expect(page.getByText("Added 2 memories")).toBeVisible();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Memory 1" })).toHaveValue("I'm a designer in Lisbon");
  await expect(page.getByRole("textbox", { name: "Memory 2" })).toHaveValue("I prefer short answers");
  await expect(page.getByRole("textbox", { name: "Memory 3" })).toHaveCount(0);
});

test("Settings has Claude's Usage tab, listing each limit, and Set one opens Wellbeing", async ({ page }) => {
  await workspace(page);
  await openSettings(page);
  const nav = page.locator(".settings-nav");
  await nav.getByRole("button", { name: "Usage" }).click();
  const usage = page.locator(".usage-settings");
  await expect(usage.getByRole("heading", { name: /Usage limits/ })).toBeVisible();
  await expect(usage.locator(".usage-settings-row")).toHaveCount(3);
  await expect(usage.getByText("Today · daily limit")).toBeVisible();
  await usage.getByRole("button", { name: "Set one" }).click();
  await expect(page.getByRole("heading", { name: "Wellbeing" })).toBeVisible(); // Asking for the same section again still goes there.
  await nav.getByRole("button", { name: "Usage" }).click();
  await usage.getByRole("button", { name: "Set one" }).click();
  await expect(page.getByRole("heading", { name: "Wellbeing" })).toBeVisible();
});

test("Wellbeing quiet hours pick their days like Claude's, and a night belongs to the day it starts", async ({
  page,
}) => {
  await workspace(page);
  await openSettings(page);
  await page.getByRole("button", { name: "Wellbeing", exact: true }).click();
  await expect(page.getByRole("group", { name: "Quiet days" })).toHaveCount(0);
  await page.getByRole("switch", { name: "Quiet hours" }).click();
  const days = page.getByRole("group", { name: "Quiet days" });
  await expect(days.getByRole("button", { pressed: true })).toHaveCount(7);
  await days.getByRole("button", { name: "Saturday" }).click();
  await days.getByRole("button", { name: "Sunday" }).click();
  await expect(days.getByRole("button", { name: "Saturday" })).toHaveAttribute("aria-pressed", "false");
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").settings?.quietDays))
    .toEqual([1, 2, 3, 4, 5]);
  // Friday 23:00 is quiet; Saturday 01:00 still is (Friday's night); Saturday 23:00 is not.
  const quiet = await page.evaluate(async () => {
    const { inQuietHours } = await import("/src/model.ts");
    const p = { quietHours: true, quietFrom: "22:00", quietTo: "07:00", quietDays: [1, 2, 3, 4, 5] };
    return [
      inQuietHours(p, new Date(2026, 11, 18, 23)),
      inQuietHours(p, new Date(2026, 11, 19, 1)),
      inQuietHours(p, new Date(2026, 11, 19, 23)),
    ];
  });
  expect(quiet).toEqual([true, true, false]);
});

test("Project cards show Claude's ··· button on hover, opening the project's menu", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({ version: 1, mode: "chat", threads: [], projects: ["/Users/ada/site"], settings: {} }),
    );
  });
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  const more = page.getByRole("button", { name: "Project options for site" });
  await expect(more).toHaveCSS("opacity", "0");
  await page.locator(".project-card", { hasText: "site" }).hover();
  await expect(more).toHaveCSS("opacity", "1");
  await more.click();
  await expect(page.getByRole("menu", { name: "Project options for site" })).toBeVisible();
});

test("The + menu's Memory switch, like Claude's, keeps memory out of one new chat", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({
        version: 1,
        mode: "chat",
        threads: [],
        projects: [],
        settings: { memory: ["I write in British English"] },
      }),
    );
  });
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Add context" }).click();
  const item = page.getByRole("menuitemcheckbox", { name: /^Memory/ });
  await expect(item).toHaveAttribute("aria-checked", "true");
  await item.click();
  await page.keyboard.press("Escape");
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  const system = () => page.evaluate(() => (window as any).chatBodies.at(-1).messages[0].content as string);
  expect(await system()).not.toContain("British English");
  // Once the chat has started, the switch is gone from the menu.
  await page.getByRole("button", { name: "Add context" }).click();
  await expect(page.getByRole("menuitemcheckbox", { name: /^Memory/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  // A new chat uses memory again.
  await page.getByRole("button", { name: "New", exact: true }).first().click();
  await box.fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect.poll(system).toContain("British English");
});

test("Voice mode is hands-free like Claude's: it listens, a pause sends, and it listens again after the reply", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.spoken = [];
    w.liveDictation = true;
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => [{ name: "Samantha", voiceURI: "com.apple.voice.compact.en-US.Samantha", lang: "en-US" }],
        // Each utterance finishes at once, so the reply is "read to the end".
        speak: (u: any) => {
          w.spoken.push(u.text);
          setTimeout(() => u.onend?.(), 10);
        },
        cancel: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
      },
    });
    w.SpeechSynthesisUtterance = function (this: any, text: string) {
      this.text = text;
    };
  });
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Voice mode" }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).recordingStarted))).toBe(true);
  await page.evaluate(() => (window as any).fire("dictation-partial", { owner: null, text: "Make a coding plan" }));
  // No Send press: the pause sends it.
  await expect(page.locator("article.message.user")).toContainText("Make a coding plan", { timeout: 5000 });
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).spoken.join(" "))).toContain("Here is the greeting.");
  // Read to the end, so it listens for the next turn.
  await expect.poll(() => page.evaluate(() => Boolean((window as any).recordingStarted))).toBe(true);
  // Turning voice mode off stops listening.
  await page.getByRole("button", { name: "Voice mode" }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).recordingStarted))).toBe(false);
});

test('Quick write, like Claude\'s: turned on in Desktop app, it types what you said or drafts after "Ditto,"', async ({
  page,
}) => {
  await workspace(page);
  await page.evaluate(() => {
    const w = window as any;
    const invoke = w.__TAURI_INTERNALS__.invoke;
    w.typed = [];
    w.__TAURI_INTERNALS__.invoke = async (cmd: string, a: any) => {
      if (cmd === "set_quick_write") return void (w.quickWrite = a.on);
      if (cmd === "type_into_app") return void w.typed.push(a.text);
      if (cmd === "hide_quick_write_pill") return void (w.pillHidden = (w.pillHidden ?? 0) + 1);
      return invoke(cmd, a);
    };
  });
  await openSettings(page);
  await page.locator(".settings-nav").getByRole("button", { name: "Desktop app" }).click();
  await page.getByRole("switch", { name: "Quick write" }).click();
  await expect.poll(() => page.evaluate(() => (window as any).quickWrite)).toBe(true);
  await expect(page.getByText("Quick write is on: hold ⌃⌥Space in any app and speak")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").settings?.quickWrite))
    .toBe(true);
  // Plain words are typed as said.
  // Plain words are typed as said, once, even if the result arrives twice.
  await page.evaluate(() => {
    (window as any).fire("quick-write", { phase: "text", text: "See you at noon" });
    (window as any).fire("quick-write", { phase: "text", text: "See you at noon" });
  });
  await expect.poll(() => page.evaluate(() => (window as any).typed)).toEqual(["See you at noon"]);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as any).typed)).toEqual(["See you at noon"]);
  // The pill goes away before the words are typed.
  expect(await page.evaluate(() => (window as any).pillHidden)).toBe(1);
  // "Ditto, …" asks the model and types its draft.
  await page.evaluate(() =>
    (window as any).fire("quick-write", { phase: "text", text: "Ditto, reply that Friday works" }),
  );
  await expect.poll(() => page.evaluate(() => (window as any).typed.length)).toBe(2);
  // Code mode's engine writes the draft, without tools (plan only).
  const turn = await page.evaluate(() => (window as any).agentTurn);
  expect(turn.planOnly).toBe(true);
  const ask = turn.prompt as string;
  expect(ask).toContain("reply that Friday works");
  expect(ask).toContain("Reply with only that text");
  // Errors show, and it's listed with the shortcuts.
  await page.evaluate(() =>
    (window as any).fire("quick-write", { phase: "error", message: "Microphone access is off." }),
  );
  await expect(page.getByText("Microphone access is off.")).toBeVisible();
  await page.locator(".settings-nav").getByRole("button", { name: "Keyboard shortcuts" }).click();
  await expect(page.getByText("Quick write (hold, from any app)")).toBeVisible();
});

test("Quick write's pill shows the words as you speak, then Typing or Writing, like Claude's", async ({ page }) => {
  await workspace(page);
  await page.goto(page.url().replace(/\?.*$/, "") + "?pill=1");
  const pill = page.getByRole("status");
  await expect(pill).toHaveText("Listening…");
  await page.evaluate(() =>
    (window as any).fire("dictation-partial", { owner: "quick-write", text: "See you at noon" }),
  );
  await expect(pill).toHaveText("See you at noon");
  // Another window's dictation stays out of it.
  await page.evaluate(() => (window as any).fire("dictation-partial", { owner: null, text: "Chat words" }));
  await expect(pill).toHaveText("See you at noon");
  await page.evaluate(() => (window as any).fire("quick-write", { phase: "text", text: "See you at noon" }));
  await expect(pill).toHaveText("Typing…");
  await page.evaluate(() => (window as any).fire("quick-write", { phase: "listening" }));
  await page.evaluate(() => (window as any).fire("quick-write", { phase: "text", text: "Ditto, say yes" }));
  await expect(pill).toHaveText("Writing…");
});

test("An interrupted reply ends with Claude's quiet note: a small solid stop mark, not a checkbox", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const threads = [
      {
        id: "c1",
        title: "Plan a cache",
        mode: "chat",
        root: "",
        at: Date.now(),
        messages: [
          { id: "u1", role: "user", content: "Write a haiku about caches" },
          {
            id: "a1",
            role: "assistant",
            content: "Fast memory waits,",
            error: "Interrupted before the reply finished.",
          },
        ],
      },
    ];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", active: "c1", threads }));
  });
  await workspace(page);
  const note = page.locator(".stopped-note");
  await expect(note).toContainText("Interrupted");
  await expect(note.locator("svg")).toHaveCount(0);
  const mark = note.locator(".stopped-mark");
  await expect(mark).toHaveCSS("width", "7px");
  expect(await mark.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
  await expect(note.getByRole("button", { name: "Continue" })).toBeVisible();
});

test("Your library opens a page with the same name as its sidebar row", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Your library", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your library" })).toBeVisible();
});

test("A table in a reply reads like Claude's: left-aligned, lines between rows, no box", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const content = "| Option | Speed |\n| --- | --- |\n| Redis | Fast |\n| CDN | Varies |";
    const threads = [
      {
        id: "c1",
        title: "Caching",
        mode: "chat",
        root: "",
        at: Date.now(),
        messages: [
          { id: "u1", role: "user", content: "Compare" },
          { id: "a1", role: "assistant", content },
        ],
      },
    ];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", active: "c1", threads }));
  });
  await workspace(page);
  const th = page.locator(".message-text th").first();
  await expect(th).toHaveText("Option");
  await expect(th).toHaveCSS("text-align", "left");
  await expect(th).toHaveCSS("border-left-width", "0px");
  await expect(page.locator(".message-text td").first()).toHaveCSS("border-top-width", "0px");
});

test("Dialog buttons sit at the bottom right, like Claude's", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const threads = [
      {
        id: "c1",
        title: "Plan",
        mode: "chat",
        root: "",
        at: Date.now(),
        messages: [
          { id: "u1", role: "user", content: "Hi" },
          { id: "a1", role: "assistant", content: "Hello there" },
        ],
      },
    ];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", active: "c1", threads }));
  });
  await workspace(page);
  await page.locator(".message.assistant").last().hover();
  await page.getByRole("button", { name: "Give negative feedback" }).click();
  const dialog = page.getByRole("dialog", { name: "Give feedback" });
  const box = (await dialog.boundingBox())!;
  const submit = (await dialog.getByRole("button", { name: "Submit" }).boundingBox())!;
  const cancel = (await dialog.getByRole("button", { name: "Cancel" }).boundingBox())!;
  expect(box.x + box.width - (submit.x + submit.width)).toBeLessThan(30);
  expect(cancel.x).toBeLessThan(submit.x);
  expect(submit.width).toBeLessThan(box.width / 3);
});

test("Code's empty side panel has no stray line under its tab row", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.getByRole("button", { name: "Open side panel", exact: true }).click();
  const launcher = page.locator(".inspector.side-panel.home .panel-launcher");
  await expect(launcher.getByRole("button", { name: /Changes/ })).toBeVisible();
  await expect(launcher).toHaveCSS("border-top-width", "0px");
});

test("The mistakes note stays on one line, and steps aside in a narrow window", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    const threads = [
      {
        id: "c1",
        title: "Plan",
        mode: "chat",
        root: "",
        at: Date.now(),
        messages: [
          { id: "u1", role: "user", content: "Hi" },
          { id: "a1", role: "assistant", content: "Hello there" },
        ],
      },
    ];
    localStorage.setItem("workspace", JSON.stringify({ version: 1, mode: "chat", active: "c1", threads }));
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await workspace(page);
  const note = page.locator(".msg-actions .disclaimer");
  await expect(note).toBeVisible();
  await expect(note).toHaveCSS("white-space", "nowrap");
  await page.setViewportSize({ width: 820, height: 700 });
  await expect(note).toBeHidden();
  await expect(page.getByRole("button", { name: "Copy response" })).toBeVisible();
});
