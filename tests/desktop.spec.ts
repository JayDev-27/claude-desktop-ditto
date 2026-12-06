import { test, expect, type Page } from "@playwright/test";

// Exercise the renderer through its normal controls. Native provider, filesystem,
// MCP, and terminal checks run separately on macOS.
/** The harness lives in settings now; tests switch it by editing saved state. */
async function setEngine(page: Page, engine: string) {
  // Patch on the next load, after the app has flushed its own state on unload.
  await page.addInitScript((e) => {
    const raw = localStorage.getItem("workspace");
    if (!raw || sessionStorage.getItem("engine-set")) return;
    const s = JSON.parse(raw);
    s.settings.engine = e;
    localStorage.setItem("workspace", JSON.stringify(s));
    sessionStorage.setItem("engine-set", "1");
  }, engine);
  await page.reload();
}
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
          return [{ id: "fixture-model", name: "Fixture model", context: 131072 }];
        if (cmd === "open_session_window") {
          w.openedWindow = a;
          return;
        }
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
        if (cmd === "codex_auth") return { loggedIn: true, authMethod: "chatgpt" };
        if (cmd === "opencode_models")
          return [
            { id: "opencode/big-pickle", name: "big-pickle", provider: "opencode", free: true },
            { id: "opencode/deepseek-v4.1-flash-free", name: "deepseek-v4.1-flash-free", provider: "opencode", free: true },
          ];
        if (cmd === "agent_turn" && a.turn.engine === "opencode") {
          w.agentTurn = a.turn;
          const cb = callbacks.get(a.events.id)!;
          let index = 0;
          const push = (message: unknown) => cb({ index: index++, message });
          push({ activity: "OpenCode 2.3.0" });
          push({ session: "ses_1", init: { model: a.turn.model } });
          push({ activity: "Edit · hello.txt" });
          push({ text: "done" });
          push({ cost: { usd: 0, turns: 1, input: 31009, output: 240, cacheRead: 13440, context: 10476, contextWindow: 200000, durationMs: 8594 } });
          push({ complete: true });
          return;
        }
        if (cmd === "harness_setup")
          return w.harnessSetup ?? {
            claude: { version: "2.1.337 (Claude Code)", loggedIn: true },
            codex: { version: null, loggedIn: false },
            opencode: { version: "2.3.0", loggedIn: true },
          };
        if (cmd === "install_harness") {
          w.installed = a.name;
          w.harnessSetup = {
            claude: { version: "2.1.337 (Claude Code)", loggedIn: true },
            codex: { version: "codex-cli 0.174.0", loggedIn: false },
            opencode: { version: "2.3.0", loggedIn: true },
          };
          return "Installed";
        }
        if (cmd === "codex_models")
          return [
            { id: "gpt-6.2-sol", name: "GPT-6.2-Sol", description: "Fast" },
            { id: "gpt-6.2-astra", name: "GPT-6.2-Astra", description: "Most capable" },
          ];
        if (cmd === "codex_catalog")
          return {
            skills: [{ name: "frontend-library", kind: "skill", source: "Codex", description: "Pick UI libraries" }],
            plugins: [
              {
                id: "chrome@openai-bundled", name: "Chrome", marketplace: "openai-bundled", version: "1.0",
                description: "Use Chrome", developer: "OpenAI", enabled: true, skills: 2, mcpServers: 1,
                logo: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnLz4=",
              },
              {
                id: "iki@iki", name: "Iki", marketplace: "iki", version: "0.5", description: "", developer: "Zeikar",
                authorUrl: "https://github.com/zeikar", enabled: false, skills: 0, mcpServers: 0,
              },
            ],
          };
        if (cmd === "harness_status")
          return { codex: "/fixture/codex", claude: "/fixture/claude" };
        if (cmd === "pick_project") return "/sample/workspace";
        if (cmd === "new_project") return "/Documents/Ditto/" + a.name;
        if (cmd === "start_terminal") {
          const id = Number(String(a.events).split(":")[1]);
          const prompt = Array.from(new TextEncoder().encode("ada@mac % "));
          setTimeout(() => callbacks.get(id)?.({ message: { bytes: prompt }, index: 0 }), 20);
          return;
        }
        if (cmd === "terminal_input") {
          (w.terminalInput ||= []).push(a.data);
          return;
        }
        if (cmd === "terminal_resize" || cmd === "close_terminal") return;
        if (cmd === "git_diff")
          return " M welcome.txt\ndiff --git a/welcome.txt b/welcome.txt\n--- a/welcome.txt\n+++ b/welcome.txt\n-Hi\n+Hello, Ditto!\n+Welcome";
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
        if (cmd === "agent_turn" && a.turn.prompt.includes("quick side question")) {
          w.btwTurn = a.turn;
          const cb = callbacks.get(a.events.id)!;
          cb({ index: 0, message: { text: "Side answer: it uses Vite." } });
          cb({ index: 1, message: { complete: true } });
          return;
        }
        if (cmd === "agent_turn" && a.turn.engine === "claude" && a.turn.prompt.includes("Custom usage")) {
          w.agentTurn = a.turn;
          const cb = callbacks.get(a.events.id)!;
          let index = 0;
          const push = (message: unknown) => cb({ index: index++, message });
          push({ session: "custom-session", init: { model: a.turn.model } });
          push({ text: "Done on the custom model." });
          push({ cost: { usd: 0, turns: 2, input: 11800, output: 200, cacheRead: 9000, cacheWrite: 2000, context: 12000, contextWindow: 200000, maxOutput: 32000, model: a.turn.model, durationMs: 3000 } });
          push({ complete: true });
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
          push({ text: "Reading the notes first." });
          push({ activity: "Read · notes.md" });
          push({ activity: "Bash · List the folder" });
          push({ text: "Reading the notes first.\n\nNow writing the summary." });
          push({ activity: "Write · summary.md" });
          push({ approval: { id: "ask-1", name: "AskUserQuestion", input: { questions: [
            { question: "Which format?", header: "Format", options: [{ label: "Markdown", description: "A .md file" }, { label: "CSV" }] },
          ] } } });
          await new Promise<void>((resolve) => {
            w.allowTool = resolve;
          });
          push({ text: "Reading the notes first.\n\nNow writing the summary.\n\nSummary written." });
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
          w.chats = [...(w.chats ?? []), a.body.messages.map((m: any) => m.content)];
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
          } else if (a.body.messages.at(-1).content === "Cut off midway") {
            push({ choices: [{ delta: { content: "The first half of the answer, " } }] });
            throw Error("Connection reset");
          } else if (String(a.body.messages.at(-1).content).startsWith("Your previous reply was cut off")) {
            push({ choices: [{ delta: { content: "and the second half." } }] });
          } else if (a.body.messages.at(-1).content === "Stream slowly") {
            // Two big chunks far apart, like a bursty network.
            push({ choices: [{ delta: { content: "Alpha ".repeat(40) } }] });
            await new Promise((r) => setTimeout(r, 900));
            push({ choices: [{ delta: { content: "Omega ".repeat(40) } }] });
          } else {
            if (a.body.messages.at(-1).content === "Think first")
              push({ choices: [{ delta: { reasoning_content: "Weighing a short greeting." } }] });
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
          }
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
  // Right-click opens the same session menu as the options button.
  await page
    .locator(".thread-row", { hasText: "Show a greeting" })
    .click({ button: "right" });
  await page.getByRole("menuitem", { name: "Pin", exact: true }).click();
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
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Archive", exact: true }).click();
  await page.getByRole("button", { name: "Open settings" }).click();
  await page
    .getByRole("button", { name: "Archived chats", exact: true })
    .click();
  await page.getByRole("button", { name: "Unarchive", exact: true }).click();
  await expect(page.getByText("No archived chats.")).toBeVisible();
});
test("project edit requires diff review and continues with the tool result", async ({
  page,
}) => {
  await workspace(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await setEngine(page, "direct");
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
  await page.waitForTimeout(300);
  await setEngine(page, "codex");
  await page
    .getByRole("button", { name: "Workspace edits", exact: true })
    .click();
  await page.getByRole("menu", { name: "Codex mode" }).getByRole("menuitem", { name: /^Plan/ }).click();
  await expect(page.getByRole("button", { name: "Plan", exact: true })).toBeVisible();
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
  await expect(divider).toHaveAttribute("aria-valuenow", "264");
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
  await expect(divider).toHaveAttribute("aria-valuenow", "264");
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
  await expect(page.locator(".engine-picker")).toHaveCount(0);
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
  // The Ditto mark animates under a reply in progress and keeps changing motion.
  const live = page.locator(".msg-working .mark-live");
  await expect(live).toBeVisible();
  const motion = (await live.getAttribute("data-motion"))!;
  await expect(live).not.toHaveAttribute("data-motion", motion, { timeout: 4000 });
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
  const order = await reply.locator(".reply-text, .tool-steps").evaluateAll((els) =>
    els.map((e) => e.textContent!.trim()),
  );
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
  for (const name of ["clear", "compact", "config", "copy", "export", "fork", "mcp", "memory", "plan", "rename", "resume", "skills", "status"]) {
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
    "Pin", "Rename", "Mark as unread", "Fork session", "Copy", "Export transcript", "Archive", "Delete",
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
  await page.getByRole("menuitem", { name: "Fork session" }).click();
  const fork = page.locator(".thread-row", { hasText: "Greeting ideas (fork)" });
  await expect(fork).toBeVisible();
  await expect(page.getByText("Here is the greeting.")).toBeVisible();

  // Cmd+Shift+[ / ] move between sessions.
  await page.keyboard.press("Meta+Shift+BracketRight");
  await expect(page.locator("header .header-title")).toHaveText("Greeting ideas");

  // Delete asks first, then removes the session for good.
  await fork.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete session?" });
  await expect(confirm).toContainText("can't be undone");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(fork).toBeVisible();
  await fork.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("dialog", { name: "Delete session?" }).getByRole("button", { name: "Delete" }).click();
  await expect(fork).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() =>
        JSON.parse(localStorage.getItem("workspace") || "{}").threads?.map((t: any) => t.title),
      ),
    )
    .toEqual(["Greeting ideas"]);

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
  await expect(page.getByRole("menu", { name: "Plugins" }).getByRole("menuitem", { name: "Manage plugins" })).toBeVisible();
  await page.keyboard.press("Escape");
});

test("permission and model pickers are menus with keyboard shortcuts", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.keyboard.press("Meta+Shift+M");
  const modes = page.getByRole("menu", { name: "Permission mode" });
  await expect(modes.getByRole("menuitem")).toHaveText([/^Manual/, /^Accept edits/, /^Plan/, /^Auto/]);
  await page.keyboard.press("2");
  await expect(page.getByRole("button", { name: "Accept edits", exact: true })).toBeVisible();
  // Bypass appears only after enabling it in settings.
  await page.getByRole("button", { name: "Open settings" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).last().click();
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
  await page.getByRole("button", { name: "View all" }).click();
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
      page.evaluate(() =>
        JSON.parse(localStorage.getItem("workspace") || "{}").threads?.map((t: any) => t.title),
      ),
    )
    .toEqual(["Show a greeting"]);
});

test("pasting an image attaches it and @ mentions project files", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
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
  await page.keyboard.press("Control+o");
  await expect(thinking.getByText("Weighing a short greeting.")).toBeVisible();
  await page.locator("header .header-title").click();
  await page.getByRole("menuitem", { name: /^Transcript view/ }).hover();
  await expect(page.getByRole("menu", { name: "Transcript view" }).getByRole("menuitem", { name: "Thinking" })).toHaveAttribute("class", /menu-item/);
  await page.getByRole("menu", { name: "Transcript view" }).getByRole("menuitem", { name: "Normal" }).click();
  await expect(thinking.getByText("Weighing a short greeting.")).toBeHidden();
});

test("collapsed sidebar becomes an icon rail and long prompts get short titles", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("Please write a detailed travel itinerary for a week in Lisbon with food tips");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.locator(".message.assistant")).toHaveCount(1);
  await expect(page.locator("header .header-title")).toHaveText("Please write a detailed travel itinerary for a…");
  await page.getByRole("button", { name: "Hide sidebar" }).click();
  const rail = page.getByRole("complementary", { name: "Collapsed sidebar" });
  await expect(rail).toBeVisible();
  // The title row stays beside the traffic lights, like Claude.
  const row = page.locator(".floating-title");
  await expect(row.getByRole("button", { name: "Show sidebar" })).toBeVisible();
  await expect(row.getByRole("button", { name: "Go back" })).toBeVisible();
  const rowBox = (await row.boundingBox())!;
  expect(rowBox.y).toBe(0);
  expect(rowBox.height).toBe(44);
  await rail.getByRole("button", { name: "Chat history" }).click();
  await expect(page.getByRole("heading", { name: "Your chat history" })).toBeVisible();
  await rail.getByRole("button", { name: "New chat" }).click();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue("");
  await rail.getByRole("button", { name: "Show sidebar" }).click();
  await expect(rail).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Hide sidebar" })).toBeVisible();
});

test("side panel shows Changes and Environment cards and Cmd+Shift+D opens the diff", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.getByRole("button", { name: "Open side panel" }).click();
  const changes = page.locator(".session-card", { hasText: "Changes" });
  await expect(changes).toContainText("1 file");
  await expect(changes).toContainText("+2");
  await expect(changes).toContainText("-1");
  await expect(page.locator(".session-card", { hasText: "Environment" })).toContainText("workspace");
  await page.getByRole("button", { name: "Close project panel" }).click();
  await page.keyboard.press("Meta+Shift+D");
  await expect(page.getByText("+Hello, Ditto!")).toBeVisible();
});

test("chat home offers Claude-style starter chips and an in-composer model picker", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const chips = page.getByRole("group", { name: "Prompt starters" });
  await expect(chips.getByRole("button")).toHaveText(["Write", "Learn", "Code", "Life stuff", "Ditto's choice"]);
  await chips.getByRole("button", { name: "Learn prompts" }).click();
  await page.getByRole("listitem").filter({ hasText: "budgeting" }).click();
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue(
    "Teach me the basics of personal budgeting",
  );
  await expect(page.locator(".composer .inline-model")).toHaveText("Fixture Model");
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
  await page.getByRole("menu", { name: "Open in" }).getByRole("menuitem", { name: /Split view/ }).click();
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
  await page.locator(".thread-row", { hasText: "Plan a trip" }).locator("button").first().click({ modifiers: ["Alt"] });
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
  await expect(page.getByRole("complementary", { name: "Collapsed sidebar" })).toBeVisible();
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
  // A second click on the button closes it, and a third opens it again.
  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(menu).toBeHidden();
  await page.getByRole("button", { name: "Account menu" }).click();
  await menu.getByRole("menuitem", { name: /^Account/ }).click();
  await page.getByRole("textbox", { name: "Full name" }).fill("Ada Lovelace");
  await page.getByRole("textbox", { name: "What should Ditto call you?" }).fill("Ada");
  await page.getByRole("combobox", { name: "What best describes your work?" }).selectOption("Researcher");
  await page.getByRole("button", { name: "Close dialog" }).click();
  const button = page.getByRole("button", { name: "Account menu" });
  await expect(button).toContainText("Ada Lovelace");
  await expect(button).toContainText("Researcher");
  await expect(button.locator(".user-avatar")).toHaveText("AL");
  // The composer has no harness button; Code uses Claude Code by default.
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await expect(page.locator(".engine-picker")).toHaveCount(0);
});

test("terminal keys reach the shell: typing, Enter and the arrow keys", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await page.keyboard.press("Control+Backquote");
  const box = page.locator(".terminal-output textarea");
  await expect(box).toBeFocused();
  await page.keyboard.type("ls");
  for (const k of ["Enter", "ArrowUp", "ArrowDown", "ArrowLeft", "Escape", "Control+c"])
    await page.keyboard.press(k);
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
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  const row = page.locator(".projectrow", { hasText: "workspace" });
  await expect(row).toBeVisible();
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Remove from sidebar" }).click();
  await expect(page.getByRole("dialog", { name: "Remove workspace?" })).toBeVisible();
  await page.getByRole("button", { name: /^(Archive and remove|Remove)$/ }).click();
  await expect(row).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace")!).projects))
    .not.toContain("/sample/workspace");
});

test("Chat mode has Claude's incognito ghost, not the terminal, and incognito chats are never saved", async ({ page }) => {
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

test("the interface uses the Claude-like sans and replies the serif", async ({ page }) => {
  await workspace(page);
  const ui = await page.evaluate(() => getComputedStyle(document.documentElement).fontFamily);
  expect(ui).toContain("Figtree");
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
  await workspace(page);
  await page.getByRole("button", { name: "Plugins", exact: true }).first().click();
  await page.getByRole("button", { name: "Codex", exact: true }).last().click();
  const chrome = page.locator(".plugin-row", { hasText: "Chrome" });
  await expect(chrome.locator("img.plugin-logo")).toHaveAttribute("src", /^data:image\/svg/);
  const iki = page.locator(".plugin-row", { hasText: "Iki" });
  await expect(iki.locator("img.plugin-logo")).toHaveAttribute("src", "https://github.com/zeikar.png?size=68");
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
  await page.getByRole("button", { name: "Open settings" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).last().click();
  await expect(page.getByText("2.1.337 (Claude Code) · signed in")).toBeVisible();
  await page.getByRole("button", { name: "Install", exact: true }).click();
  await expect(page.getByText("codex-cli 0.174.0 · not signed in")).toBeVisible();
  expect(await page.evaluate(() => (window as any).installed)).toBe("codex");
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByText("2.3.0 · free models ready")).toBeVisible();
  await page.getByRole("radio", { name: /^OpenCode/ }).click();
  await expect(page.getByRole("radio", { name: /^OpenCode/ })).toHaveAttribute("aria-checked", "true");
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "null")?.settings?.engine))
    .toBe("opencode");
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
  await page.getByRole("button", { name: /Session usage, context 9% full/ }).click();
  const dialog = page.getByRole("dialog", { name: "Session usage" });
  await expect(dialog.getByText("12,000 / 131,072 tokens · 9%")).toBeVisible();
  await expect(dialog.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "9");
  await expect(dialog.getByText("9,000 tokens", { exact: true })).toBeVisible();
  await expect(dialog.getByText("2,000 tokens", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Cost")).toHaveCount(0);
});

test("a chat with a project folder sends the project's files to the model", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Project or folder" }).click();
  await page.getByRole("dialog", { name: "Project or folder" }).getByRole("button", { name: "Add folder" }).click();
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
  await page.getByRole("button", { name: "Project or folder" }).click();
  await page.getByRole("dialog", { name: "Project or folder" }).getByRole("button", { name: "Add folder" }).click();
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
  await page.getByRole("menu", { name: "OpenCode mode" }).getByRole("menuitem", { name: /^Build/ }).click();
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
  await expect(page.getByRole("dialog", { name: "Session usage" }).getByText("10,476 / 200,000 tokens · 5%")).toBeVisible();
});
