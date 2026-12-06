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
  await page.getByRole("button", { name: "Codex", exact: true }).click();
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
  await expect(
    page.getByText("Permission requested · Project access"),
  ).toBeVisible();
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
    page.getByRole("button", { name: "Codex", exact: true }),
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
