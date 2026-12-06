import { test, expect, type Page } from "@playwright/test";

// Exercise the renderer through its normal controls. Native provider, filesystem,
// MCP, and terminal checks run separately on macOS.
async function workspace(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    const callbacks = new Map<number, Function>();
    let serial = 0;
    w.isTauri = true;
    w.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: "main" } },
      transformCallback: (cb: Function) => {
        callbacks.set(++serial, cb);
        return serial;
      },
      unregisterCallback: (id: number) => callbacks.delete(id),
      invoke: async (cmd: string, a: any) => {
        if (cmd.startsWith("plugin:event")) return 1;
        if (cmd === "load_state")
          return JSON.parse(localStorage.getItem("workspace") || "null");
        if (cmd === "save_state") {
          localStorage.setItem("workspace", JSON.stringify(a.state));
          return;
        }
        if (cmd === "list_models")
          return [{ id: "fixture-model", name: "Fixture model" }];
        if (cmd === "browser_control") {
          (w.browserCalls ||= []).push(a);
          if (a.operation === "navigate" && !/^https?:\/\//.test(a.address))
            return { error: "Only HTTP or HTTPS." };
          const pages: Map<string, any> = (w.browserPages ||= new Map());
          if (a.operation === "close") {
            pages.delete(a.tabId);
            return {};
          }
          const current = pages.get(a.tabId) || {
            url: "",
            title: "",
            back: false,
            forward: false,
          };
          if ((a.operation === "open" || a.operation === "navigate") && a.address) {
            current.url = a.address;
            current.title = new URL(a.address).hostname;
            if (a.operation === "navigate") current.back = true;
            pages.set(a.tabId, current);
          }
          return {
            ...current,
            loading: false,
            failure: "",
          };
        }
        if (cmd === "start_recording") {
          w.recordingStarted = true;
          return;
        }
        if (cmd === "cancel_recording") {
          w.recordingStarted = false;
          return;
        }
        if (cmd === "stop_recording") {
          w.recordingStarted = false;
          return "Make a coding plan";
        }
        if (cmd === "claude_catalog")
          return {
            commands: [
              { name: "compact", kind: "builtin", source: "Claude Code", description: "Summarize the conversation" },
              { name: "tidy", kind: "skill", source: "Personal", description: "Clean up code" },
              { name: "kit:lint", kind: "plugin-skill", source: "kit", description: "Lint the project" },
            ],
            agents: [],
            plugins: [
              { id: "kit@market", name: "kit", marketplace: "market", version: "1.0.0", description: "Project kit", enabled: true, skills: 1, commands: 0, agents: 0, mcpServers: [], hooks: false },
              { id: "off@market", name: "dormant", marketplace: "market", version: "0.1.0", description: "Disabled plugin", enabled: false, skills: 2, commands: 1, agents: 0, mcpServers: ["db"], hooks: true },
            ],
            mcpServers: [],
            model: "opus",
          };
        if (cmd === "claude_auth") return w.claudeAuth ?? { loggedIn: true, authMethod: "claude.ai" };
        if (cmd === "user_name") return "Ada";
        if (cmd === "set_claude_plugin") {
          w.pluginToggle = a;
          return;
        }
        if (cmd === "codex_pets") return [];
        if (cmd === "harness_status")
          return { codex: "/fixture/codex", claude: "/fixture/claude" };
        if (cmd === "pick_project") return "/sample/workspace";
        if (cmd === "git_diff") return "diff --git a/welcome.txt b/welcome.txt";
        if (cmd === "project_files") return ["welcome.txt"];
        if (cmd === "read_file") return "Original\n";
        if (cmd === "apply_edit") {
          w.applied = a;
          return;
        }
        if (cmd === "float_pet") {
          w.activePet = a.kind;
          return;
        }
        if (cmd === "agent_turn" && a.turn.engine === "claude") {
          w.agentTurn = a.turn;
          const cb = callbacks.get(a.events.id)!;
          let index = 0;
          const push = (message: unknown) => cb({ index: index++, message });
          push({ session: "claude-session", init: { model: "claude-opus-5-5", slashCommands: ["compact", "tidy", "from-init"] }, activity: "Claude Code 2.1 · claude-opus-5-5" });
          push({ todos: [
            { content: "Read the notes", status: "completed" },
            { content: "Write summary.md", status: "in_progress", activeForm: "Writing summary.md" },
          ] });
          push({ activity: "Write · summary.md" });
          push({ approval: { id: "ask-1", name: "AskUserQuestion", input: { questions: [
            { question: "Which format?", header: "Format", options: [{ label: "Markdown", description: "A .md file" }, { label: "CSV" }] },
          ] } } });
          await new Promise<void>((resolve) => {
            w.allowTool = resolve;
          });
          push({ text: "Summary written." });
          push({ cost: { usd: 0.0123, turns: 3, input: 900, output: 100, durationMs: 4000 } });
          push({ complete: true });
          return;
        }
        if (cmd === "agent_turn") {
          w.agentTurn = a.turn;
          const cb = callbacks.get(a.events.id)!;
          cb({ index: 0, message: { session: "fixture-session" } });
          cb({
            index: 1,
            message: {
              approval: {
                id: "request-one",
                name: "Project access",
                input: { path: "welcome.txt" },
              },
            },
          });
          await new Promise<void>((resolve) => {
            w.allowTool = resolve;
          });
          cb({ index: 2, message: { text: "Codex finished." } });
          cb({
            index: 3,
            message: {
              usage: {
                last: { inputTokens: 85, outputTokens: 15, totalTokens: 100 },
                total: { inputTokens: 120, outputTokens: 30, totalTokens: 150 },
                modelContextWindow: 8192,
              },
            },
          });
          cb({ index: 4, message: { complete: true } });
          return;
        }
        if (cmd === "agent_decision") {
          w.decision = a;
          w.allowTool();
          return;
        }
        if (cmd === "chat") {
          const cb = callbacks.get(a.events.id)!;
          let index = 0;
          const push = (message: unknown) => cb({ index: index++, message });
          if (a.body.messages.at(-1).content === "Edit the greeting") {
            push({
              choices: [
                {
                  delta: {
                    tool_calls: [
                      {
                        index: 0,
                        id: "edit-1",
                        function: {
                          name: "propose_file",
                          arguments: JSON.stringify({
                            path: "welcome.txt",
                            content: "Hello, Ditto!\n",
                          }),
                        },
                      },
                    ],
                  },
                },
              ],
            });
          } else
            push({
              choices: [
                {
                  delta: {
                    content:
                      'Here is the greeting.\n\n```python\nprint("Hello, Ditto!")\n```',
                  },
                },
              ],
            });
          push({ ditto_complete: true });
          cb({ index, end: true });
          return;
        }
        throw Error("Unexpected command " + cmd);
      },
    };
  });
  await page.goto("/");
}
test("conversation survives restart, can be found, pinned, archived and restored", async ({
  page,
}) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("Show a greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  await page
    .getByRole("button", { name: "Options for Show a greeting" })
    .click();
  await page.getByRole("button", { name: "Pin", exact: true }).click();
  await expect(page.getByText("Pinned", { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("workspace") || "{}").threads?.[0]
            ?.pinned,
      ),
    )
    .toBe(true);
  await page.reload();
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  await page
    .getByPlaceholder("Search titles and messages")
    .fill("Hello, Ditto!");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Show a greeting/ })
    .click();
  await page
    .getByRole("button", { name: "Options for Show a greeting" })
    .click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await page.getByRole("button", { name: "Open settings" }).click();
  await page
    .getByRole("button", { name: "Archived chats", exact: true })
    .click();
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(page.getByText("No archived chats.")).toBeVisible();
});
test("project edit requires diff review and continues with the tool result", async ({
  page,
}) => {
  await workspace(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.getByRole("button", { name: "Claude Code", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Direct model/ })
    .click();
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("Edit the greeting");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.getByRole("button", { name: "Review proposed edit" }).click();
  await expect(
    page.getByRole("dialog").getByText("Original", { exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => (window as any).applied)).toBeUndefined();
  await page.getByRole("button", { name: "Apply edit", exact: true }).click();
  await expect(page.getByText("Tool result added")).toBeVisible();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();
  expect(await page.evaluate(() => (window as any).applied.after)).toBe(
    "Hello, Ditto!\n",
  );
});
test("skills, artifacts, appearance and pets are accessible from the workspace", async ({
  page,
}) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Plugins", exact: true }).click();
  await page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: "Writing partner" }) })
    .getByRole("button", { name: "Use skill" })
    .click();
  await expect(
    page.getByRole("button", { name: "Writing partner" }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("Hello");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.getByRole("button", { name: "Artifacts", exact: true }).click();
  await page.getByRole("button", { name: /python/i }).click();
  await expect(page.getByRole("dialog").locator("pre")).toContainText(
    "Hello, Ditto!",
  );
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Open settings" }).click();
  await page.getByRole("button", { name: "Mini & Pets", exact: true }).click();
  await page.getByRole("button", { name: "ember", exact: true }).click();
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await page.getByRole("button", { name: "light", exact: true }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(
    page.getByRole("button", { name: "Play with ember" }),
  ).toBeVisible();
});

test("Codex receives a plan-mode session and a user approval", async ({
  page,
}) => {
  await workspace(page);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.getByRole("button", { name: "Claude Code", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Codex/ })
    .click();
  await page
    .getByRole("button", { name: "Workspace edits", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Plan mode/ })
    .click();
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("Inspect the project");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Allow Project access?")).toBeVisible();
  expect(await page.evaluate(() => (window as any).agentTurn.engine)).toBe(
    "codex",
  );
  expect(await page.evaluate(() => (window as any).agentTurn.planOnly)).toBe(
    true,
  );
  await page.getByRole("button", { name: "Allow once" }).click();
  await expect(page.getByText("Codex finished.")).toBeVisible();
  expect(await page.evaluate(() => (window as any).decision.allow)).toBe(true);
  await page.getByRole("button", { name: "Session usage" }).click();
  await expect(page.getByRole("dialog").getByText("150 tokens")).toBeVisible();
});
test("switching an open companion updates the floating window", async ({
  page,
}) => {
  await workspace(page);
  await page.getByRole("button", { name: "Open settings" }).click();
  await page.getByRole("button", { name: "Mini & Pets", exact: true }).click();
  await page.getByRole("button", { name: "miso", exact: true }).click();
  await page.getByRole("button", { name: "Pop out" }).click();
  await page.getByRole("button", { name: "ember", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).activePet))
    .toBe("ember");
  await page.getByRole("button", { name: "Hide companion" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).activePet))
    .toBe("none");
});

test("Code homepage supports narrow windows, project navigation and persistent preferences", async ({
  page,
}) => {
  await page.setViewportSize({ width: 740, height: 680 });
  await workspace(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Code").click();
  await button("Open side panel").click();
  await button("Files").click();
  await button("Choose a project folder").click();
  await expect(button("welcome.txt")).toBeVisible();
  await button("Back to side panel").click();
  await button("Changes").click();
  await expect(
    page.getByText("diff --git a/welcome.txt b/welcome.txt"),
  ).toBeVisible();
  await button("Close project panel").click();
  await page.locator(".instruction-card").hover();
  await button("Dismiss adding instructions").click();
  const divider = page.getByRole("separator", { name: "Resize sidebar" });
  await divider.focus();
  await divider.press("ArrowLeft");
  await expect(divider).toHaveAttribute("aria-valuenow", "246");
  const box = await page.locator(".composer").boundingBox();
  expect(box!.height).toBeLessThanOrEqual(55);
  const controls = await page.locator(".environment").boundingBox();
  expect(controls!.y).toBeGreaterThanOrEqual(box!.y + box!.height - 1);
  expect(controls!.x + controls!.width).toBeLessThanOrEqual(740);
  await button("Sort projects").click();
  await button("Name").click();
  await button("More").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Scheduled" })
    .click();
  await button("Go back").click();
  await expect(page.getByText("New session", { exact: true })).toBeVisible();
  await button("Go forward").click();
  await expect(
    page.getByRole("heading", { name: /Scheduled/i }).first(),
  ).toBeVisible();
  await button("Go back").click();
  await button("Open settings").click();
  await button("Appearance").click();
  await page.getByLabel("Interface font").selectOption("serif");
  await page.getByLabel("Response font").selectOption("mono");
  await page.getByLabel("Transcript width").selectOption("wide");
  await page.getByLabel("Reduce motion").click();
  await button("Close dialog").click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("workspace") || "{}").settings
            ?.reduceMotion,
      ),
    )
    .toBe(true);
  await page.reload();
  await expect(divider).toHaveAttribute("aria-valuenow", "246");
  await expect(page.locator(".instruction-card")).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute(
    "data-response-font",
    "mono",
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-transcript-width",
    "wide",
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-interface-font",
    "serif",
  );
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
});

test("an artifact template opens in the Code composer for editing before sending", async ({
  page,
}) => {
  await workspace(page);
  await page.getByRole("button", { name: "Artifacts", exact: true }).click();
  await page.getByRole("button", { name: "Templates" }).click();
  await page.getByRole("button", { name: "Project brief" }).click();
  await expect(
    page.getByRole("textbox", { name: "Message", exact: true }),
  ).toHaveValue(/Write a project brief/);
  await expect(
    page.getByRole("button", { name: "Claude Code", exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => (window as any).agentTurn)).toBeUndefined();
});

test("workspace search opens a project and plugin filters switch between skills and connectors", async ({
  page,
}) => {
  await workspace(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Projects").click();
  await button("Open folder").click();
  await button("Search").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByPlaceholder("Search titles and messages").fill("workspace");
  await dialog.getByRole("button", { name: /sample\/workspace/ }).click();
  await expect(page.locator(".environment")).toContainText("workspace");
  await button("Plugins").click();
  await button("Connectors").click();
  await expect(
    page.getByRole("heading", { name: "Connect an MCP server" }),
  ).toBeVisible();
  await button("Skills").click();
  await expect(
    page.getByRole("heading", { name: "Writing partner" }),
  ).toBeVisible();
});

test("Claude Code browser tabs navigate and share the side panel with project tools", async ({
  page,
}) => {
  await workspace(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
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
  await expect(
    page.getByRole("button", { name: "Back", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "New tab" }).click();
  await expect(page.getByRole("textbox", { name: "Page URL" })).toHaveValue("");
  await page
    .locator(".browser-tab-select")
    .filter({ hasText: "example.com" })
    .click();
  await expect(page.getByRole("textbox", { name: "Page URL" })).toHaveValue(
    "https://example.com",
  );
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
      ((window as any).browserCalls as any[]).some(
        (v) => v.operation === "layout" && v.width > 0,
      ),
    ),
  ).toBe(true);
  expect(
    await page.evaluate(() =>
      ((window as any).browserCalls as any[]).some(
        (v) =>
          v.operation === "navigate" && v.address === "https://example.com",
      ),
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Back to side panel" }).click();
  await expect(
    page.getByRole("button", { name: "Changes", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Changes", exact: true }).click();
  await expect(
    page.getByText("diff --git a/welcome.txt b/welcome.txt"),
  ).toBeVisible();
});

test("hold to record inserts local transcription into the draft before sending", async ({
  page,
}) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  const recorder = page.getByRole("button", {
    name: "Press and hold to record",
  });
  const microphoneBox = await recorder.boundingBox();
  const sendBox = await page
    .getByRole("button", { name: "Send message", exact: true })
    .boundingBox();
  expect(microphoneBox!.x + microphoneBox!.width).toBeLessThanOrEqual(
    sendBox!.x,
  );
  await recorder.dispatchEvent("pointerdown", {
    pointerId: 1,
    isPrimary: true,
    button: 0,
  });
  await expect
    .poll(() => page.evaluate(() => Boolean((window as any).recordingStarted)))
    .toBe(true);
  await page.locator(".voice-toggle").dispatchEvent("pointerup", {
    pointerId: 1,
    isPrimary: true,
    button: 0,
  });
  await expect(
    page.getByRole("textbox", { name: "Message", exact: true }),
  ).toHaveValue("Make a coding plan");
  expect(
    await page.evaluate(() => Boolean((window as any).recordingStarted)),
  ).toBe(false);
});

test("Claude Code harness offers slash commands, skills and plugins and answers questions", async ({
  page,
}) => {
  await workspace(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await expect(page.getByRole("button", { name: "Claude Code", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask permissions", exact: true })).toBeVisible();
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
  await page.getByRole("button", { name: /Markdown/ }).click();
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.getByText("Summary written.")).toBeVisible();
  const decision = await page.evaluate(() => (window as any).decision);
  expect(decision.allow).toBe(true);
  expect(decision.input.answers).toEqual({ "Which format?": "Markdown" });
  await expect(page.getByText(/3 turns · 1,000 tokens · \$0\.0123/)).toBeVisible();
  // Commands reported by Claude Code at startup join the menu.
  await box.fill("/from");
  await expect(menu.getByRole("option", { name: /\/from-init/ })).toBeVisible();
  // App commands run locally.
  await box.fill("/permissions");
  await box.press("Enter");
  await page.getByRole("dialog").getByRole("button", { name: /Plan mode/ }).click();
  await expect(page.getByRole("button", { name: "Plan mode", exact: true })).toBeVisible();
});

test("Claude Code works without signing in by using the selected provider", async ({ page }) => {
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

test("Cowork runs tasks on Claude Code and tracks progress and files", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Cowork", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Summarize documents" }).click();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue(/summary/);
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Task progress" });
  await expect(panel.getByText("Writing summary.md")).toBeVisible();
  await expect(panel.getByText("summary.md", { exact: true })).toBeVisible();
  await expect(panel.getByText("kit")).toBeVisible();
  expect(await page.evaluate(() => (window as any).agentTurn.engine)).toBe("claude");
});

test("plugins page lists Claude Code plugins and toggles them", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Plugins", exact: true }).click();
  await page.getByRole("button", { name: "Claude Code", exact: true }).click();
  await expect(page.getByRole("heading", { name: "dormant" })).toBeVisible();
  await page.getByRole("switch", { name: "Enable dormant" }).click();
  expect(await page.evaluate(() => (window as any).pluginToggle)).toEqual({ id: "off@market", enabled: true });
});

test("pets follow the Codex atlas rows for each workspace state", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Open settings" }).click();
  await page.getByRole("button", { name: "Mini & Pets", exact: true }).click();
  await page.getByRole("button", { name: "miso", exact: true }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const pet = page.locator(".workspace-pet .pet");
  await expect(pet).toHaveAttribute("data-state", "idle");
  await pet.dispatchEvent("click");
  await expect(pet).toHaveAttribute("data-state", "jumping");
  await expect(pet).toHaveAttribute("data-state", "idle", { timeout: 3000 });
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Hello");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(pet).toHaveAttribute("data-state", "reading");
});

test("imported Codex v2 pet sheets animate only the frames each row defines", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Open settings" }).click();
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
  await workspace(page);
  await page.getByRole("button", { name: "Open settings" }).click();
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
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Write code");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Which format?")).toBeVisible();
  // Waiting on a question takes priority over the coding animation.
  await expect(page.locator(".workspace-pet .pet")).toHaveAttribute("data-state", "waiting");
});
