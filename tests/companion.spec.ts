import { test, expect, type Page } from "@playwright/test";
import { openWorkspacePage, workspace } from "./mock";

// The companion: a proactive agent with your pet's face. The mock answers its
// turns with window.duoReply(lastMessage) and records each turn in window.duoAsks.

/** What's saved, once the 220 ms save after the last change has run. */
const saved = async (page: Page) => {
  await expect.poll(() => page.evaluate(() => !!JSON.parse(localStorage.getItem("workspace") || "{}").duo)).toBe(true);
  await page.waitForTimeout(400);
  return page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}"));
};
const asks = (page: Page) => page.evaluate(() => ((window as any).duoAsks ?? []) as { last: string; system: string }[]);
const script = (page: Page, fn: string) =>
  page.evaluate((src) => ((window as any).duoReply = new Function("last", src)), fn);

/** Open the companion page and finish setup. Check-ins are off unless asked for, so turns are predictable. */
async function meet(page: Page, opts: { name?: string; pet?: string; checkIns?: string } = {}) {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Ditto Duet", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Meet your companion" })).toBeVisible();
  if (opts.pet) await page.getByRole("radio", { name: opts.pet }).click();
  if (opts.name) await page.getByRole("textbox", { name: "Companion name" }).fill(opts.name);
  await page.getByRole("radio", { name: opts.checkIns ?? "Off" }).click();
  await page.getByRole("button", { name: /^Start with/ }).click();
  await expect(page.getByRole("button", { name: "Everything" })).toBeVisible();
}
const composer = (page: Page) => page.getByRole("textbox", { name: /^Message / });
async function say(page: Page, text: string) {
  await composer(page).fill(text);
  await composer(page).press("Enter");
}

test("Companion asks for the exact connector call even with a chat grant and Stop cancels it", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({
        version: 1,
        mode: "chat",
        servers: [
          {
            id: "fixture",
            name: "Fixture",
            url: "https://example.test/mcp",
            enabled: true,
            allowed: ["search_issues"],
          },
        ],
      }),
    );
  });
  await meet(page, { name: "Pip" });
  const invocations = () => page.evaluate(() => ((window as any).mcpCalls ?? []).filter((call: any) => call.tool));
  const approval = page.locator(".duo-feed .approval-card");
  await say(page, "Look up the release checklist");
  await expect(approval).toContainText('"query": "release checklist"');
  await expect(approval.getByRole("button", { name: "Always allow" })).toHaveCount(0);
  expect(await invocations()).toHaveLength(0);
  // As round as the feed around it, with what will be sent in its own quiet box.
  await expect(approval).toHaveCSS("border-top-left-radius", "20px");
  expect(await approval.locator("pre").evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe(
    "rgba(0, 0, 0, 0)",
  );
  await approval.getByRole("button", { name: "Allow once" }).click();
  await expect.poll(invocations).toMatchObject([{ tool: "search_issues", arguments: { query: "release checklist" } }]);
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toHaveCount(0);
  await say(page, "Look up the release checklist");
  await expect(approval).toBeVisible();
  // Stop looks like the chat box's: a filled button, not an outlined square.
  const stopButton = page.getByRole("button", { name: "Stop", exact: true });
  expect(await stopButton.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
  await stopButton.click();
  await expect(approval).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("Stopped");
  expect(await invocations()).toHaveLength(1);
  await say(page, "Thanks");
  await expect(page.locator(".duo-card", { hasText: "Got it: Thanks" })).toBeVisible();
});

test("setup gives the companion a face, a name and a home in the sidebar, apart from Recents", async ({ page }) => {
  await meet(page, { name: "Pip", pet: "ember" });
  // Like Claude Duet's window, its own sidebar replaces Ditto's, with the window controls on top.
  await expect(page.locator(".app > .sidebar")).toHaveCount(0);
  await expect(page.locator(".duo-rail-title")).toHaveText("Pip");
  await expect(page.locator(".duo-sidebar").getByRole("button", { name: "Go back" })).toBeVisible();
  await expect(page.locator(".duo-sidebar").getByRole("button", { name: "Account menu" })).toBeVisible();
  await expect(page.locator(".duo-intro")).toContainText("I'm Pip.");
  await expect(page.getByRole("textbox", { name: "Message Pip" })).toBeVisible();
  await expect(page.getByText("Pip is AI and can make mistakes.")).toBeVisible();
  await say(page, "Hello there");
  await expect(page.locator(".duo-card", { hasText: "Got it: Hello there" })).toBeVisible();
  const s = await saved(page);
  expect(s.duo).toMatchObject({ name: "Pip", pet: "ember", checkEvery: 0 });
  expect(s.threads.find((t: any) => t.duo === "main").id).toBe(s.duo.thread);
  // Back in Chat, Ditto's sidebar entry takes its name; the conversation never shows in Recents.
  await page.locator(".duo-sidebar").getByRole("button", { name: "Go back" }).click();
  await expect(page.locator(".sidebar nav").getByRole("button", { name: "Pip", exact: true })).toBeVisible();
  await expect(page.locator(".thread-row")).toHaveCount(0);
  // Its system prompt carries its name, the rules and how to ask.
  const [turn] = await asks(page);
  expect(turn.system).toContain("You are Pip");
  expect(turn.system).toContain("<duo-ask");
  expect(turn.system).toMatch(/purchase \(Spend money\): Ask first/);
  // A reload keeps everything.
  await page.reload();
  await page.locator(".sidebar nav").getByRole("button", { name: "Pip", exact: true }).click();
  await expect(page.locator(".app > .sidebar")).toHaveCount(0);
  await expect(page.locator(".duo-card", { hasText: "Got it: Hello there" })).toBeVisible();
});

test("replies turn into suggested tasks and approval cards, and an edited approval is what gets sent", async ({
  page,
}) => {
  await meet(page, { name: "Pip" });
  await script(
    page,
    `if (last.startsWith("[approved]")) return "Sent it.";
     return 'I can reply to Ada now.\\n<duo-ask action="email" app="Gmail" to="ada@example.com" title="Reply to Ada">Hi Ada, Friday works.</duo-ask>\\n<duo-task title="Prepare Friday agenda">Three bullets for the sync.</duo-task>\\n<duo-note>Ada runs the Friday sync</duo-note>';`,
  );
  await say(page, "Reply to Ada about Friday");
  const card = page.locator(".duo-card", { hasText: "I can reply to Ada now." });
  await expect(card).toBeVisible();
  // Tags never show as text.
  await expect(page.locator(".duo-feed")).not.toContainText("<duo-");
  await expect(card.locator(".duo-taskline")).toContainText("Prepare Friday agenda");
  const approval = page.getByRole("group", { name: "Approval: Reply to Ada" });
  await expect(approval).toContainText("Gmail");
  await expect(approval).toContainText("ada@example.com");
  await expect(approval).toContainText("Hi Ada, Friday works.");
  // Something waits on you: its sidebar says so, on Everything.
  await expect(page.locator(".duo-rail .nav-badge")).toBeVisible();
  await approval.getByRole("button", { name: "Edit" }).click();
  await approval.getByRole("textbox", { name: "Edit before approving" }).fill("Hi Ada, Friday at 3 works.");
  await approval.getByRole("button", { name: "Approve edited" }).click();
  await expect(approval).toContainText("Approved");
  await expect(page.locator(".nav-badge")).toHaveCount(0);
  await expect(page.locator(".duo-card", { hasText: "Sent it." })).toBeVisible();
  const turns = await asks(page);
  expect(turns.at(-1)!.last).toMatch(/^\[approved\] Reply to Ada/);
  expect(turns.at(-1)!.last).toContain("Hi Ada, Friday at 3 works.");
  // Ditto's own prompts stay out of the conversation.
  await expect(page.locator(".duo-user", { hasText: "[approved]" })).toHaveCount(0);
  // The note joined its memory, shown on the profile.
  await page.getByRole("button", { name: "Profile" }).click();
  await expect(page.getByRole("complementary", { name: "Profile" })).toContainText("Ada runs the Friday sync");
});

test("declining costs no turn, and each action follows its rule", async ({ page }) => {
  await meet(page, { name: "Pip" });
  await script(
    page,
    `if (last.startsWith("[approved]")) return "Done, posted.";
     if (last.includes("buy")) return '<duo-ask action="purchase" title="Buy the domain">ditto.dev for $12</duo-ask>';
     return '<duo-ask action="message" app="Slack" to="#launch" title="Post the update">Launch is Friday.</duo-ask>';`,
  );
  await say(page, "Tell the team");
  const first = page.getByRole("group", { name: "Approval: Post the update" });
  await first.getByRole("button", { name: "Decline" }).click();
  await expect(first).toContainText("Declined");
  const count = (await asks(page)).length;
  await page.waitForTimeout(400);
  expect((await asks(page)).length).toBe(count);
  // The decline is remembered for its next turn.
  await say(page, "Tell the team again");
  await expect(page.getByRole("group", { name: "Approval: Post the update" }).nth(1)).toBeVisible();
  expect((await asks(page)).at(-1)!.last).toBe("Tell the team again");
  const s = await saved(page);
  expect(
    s.threads.find((t: any) => t.duo === "main").messages.some((m: any) => m.hidden && /^\[declined\]/.test(m.content)),
  ).toBe(true);

  // "Just do it": no card waits, the approved turn runs on its own.
  await page.getByRole("button", { name: "Profile" }).click();
  await page.getByRole("combobox", { name: "Send messages" }).selectOption("auto");
  await say(page, "Tell the team once more");
  await expect(page.locator(".duo-card", { hasText: "Done, posted." })).toBeVisible();
  expect((await asks(page)).at(-1)!.last).toMatch(/^\[approved\] Post the update/);
  // "Hand it to me": it becomes your task instead.
  await page.getByRole("combobox", { name: "Send messages" }).selectOption("handoff");
  await say(page, "And tell them one last time");
  await page.getByRole("button", { name: /^Tasks/ }).click();
  await expect(page.locator(".duo-task", { hasText: "Post the update" })).toContainText("Needs you");
  await page.getByRole("button", { name: "Everything" }).click();
  // Spending money always asks, whatever you choose.
  await expect(page.getByRole("combobox", { name: "Spend money" })).toBeDisabled();
  // Allow all sets every other action to "Just do it"; spending and deleting still ask.
  const allowAll = page.getByRole("switch", { name: "Allow all actions" });
  await expect(allowAll).toHaveAttribute("aria-checked", "false");
  await allowAll.click();
  await expect(allowAll).toHaveAttribute("aria-checked", "true");
  for (const name of ["Research and read", "Start coding sessions", "Write documents", "Send messages", "Send email"])
    await expect(page.getByRole("combobox", { name })).toHaveValue("auto");
  await expect(page.getByRole("combobox", { name: "Spend money" })).toHaveValue("ask");
  await expect(page.getByRole("combobox", { name: "Delete things" })).toHaveValue("ask");
  await say(page, "buy the domain");
  await expect(page.getByRole("group", { name: "Approval: Buy the domain" })).toContainText("always ask");
  // Turning it off puts each action back to its default.
  await allowAll.click();
  await expect(page.getByRole("combobox", { name: "Send messages" })).toHaveValue("ask");
  await expect(page.getByRole("combobox", { name: "Research and read" })).toHaveValue("auto");
});

test("Duet's composer + connects apps or opens the Tasks panel, which has Claude's small header", async ({ page }) => {
  await meet(page, { name: "Pip" });
  await expect(composer(page)).toBeVisible();
  // Only the companion shows at the top; its name is the tooltip.
  await expect(page.locator(".duo-face-name")).toBeHidden();
  await page.getByRole("button", { name: "Add apps or a task" }).click();
  const menu = page.getByRole("menu", { name: "Add" });
  await expect(menu.getByRole("menuitem")).toHaveText(["Connect apps", "Add a task"]);
  await menu.getByRole("menuitem", { name: "Add a task" }).click();
  const panel = page.getByRole("complementary", { name: "Tasks" });
  await expect(panel.getByRole("heading", { name: "Tasks" })).toHaveCSS("font-size", "14px");
  await expect(panel.locator(".duo-tasks-art")).toBeVisible();
  await expect(panel).toContainText("No tasks yet");
  await page.getByRole("button", { name: "Add apps or a task" }).click();
  await page.getByRole("menuitem", { name: "Connect apps" }).click();
  await expect(page.getByRole("dialog", { name: /Plugins/ })).toBeVisible();
});

test("tasks: add one and it starts, it reports back done, and the views filter and repeat", async ({ page }) => {
  await meet(page, { name: "Pip" });
  await script(
    page,
    `const id = /\\(id ([0-9a-f]{8})\\)/.exec(last);
     if (id) return 'Here is the changelog draft.\\n<duo-done task="' + id[1] + '">Drafted 5 entries in CHANGELOG.md</duo-done>';
     return "OK";`,
  );
  await page.getByRole("button", { name: /^Tasks/ }).click();
  await expect(page.getByText("All quiet")).toBeVisible();
  await expect(page.getByText("Select a task")).toBeVisible();
  await page.getByRole("textbox", { name: "Add a task" }).fill("Draft the changelog");
  await page.getByRole("textbox", { name: "Add a task" }).press("Enter");
  await expect.poll(async () => (await asks(page)).at(-1)?.last ?? "").toMatch(/^\[task\] Work on this task now/);
  // Done tasks leave the list unless you ask to see them, and show in the Tasks panel.
  await expect(page.locator(".duo-task", { hasText: "Draft the changelog" })).toHaveCount(0);
  await page.getByRole("button", { name: "Show completed" }).click();
  await page.locator(".duo-task", { hasText: "Draft the changelog" }).click();
  await expect(page.locator(".duo-detail")).toContainText("Completed");
  await expect(page.locator(".duo-detail")).toContainText("Drafted 5 entries in CHANGELOG.md");
  await expect(page.locator(".duo-detail")).toContainText("Added by you");
  await page.getByRole("button", { name: "Task panel" }).click();
  const activity = page.getByRole("complementary", { name: "Tasks" });
  await expect(activity.getByRole("heading", { name: "Today" })).toBeVisible();
  await expect(activity).toContainText("Draft the changelog");
  await expect(activity).toContainText("Completed · Drafted 5 entries");
  await page.getByRole("button", { name: "Close tasks" }).click();
  // Repeat it daily: it shows under Scheduled.
  await page.locator(".duo-detail").getByRole("combobox").selectOption("1440");
  await page.getByRole("tab", { name: "Scheduled" }).click();
  await expect(page.locator(".duo-task", { hasText: "Draft the changelog" })).toContainText("Every day");
  // Important and search.
  await page.getByRole("tab", { name: "All" }).click();
  await page.getByRole("button", { name: "Reopen" }).click();
  await page.getByRole("button", { name: "Mark important" }).click();
  await expect(page.locator(".duo-task-list")).not.toContainText("All quiet");
  await page.getByRole("button", { name: "Search tasks" }).click();
  await page.getByRole("textbox", { name: "Search tasks" }).fill("nothing like it");
  await expect(page.locator(".duo-task")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Search tasks" }).fill("changelog");
  await expect(page.locator(".duo-task")).toHaveCount(1);
  await expect
    .poll(async () => (await saved(page)).duo.tasks[0])
    .toMatchObject({ title: "Draft the changelog", source: "you", every: 1440, important: true });
});

test("check-ins: quiet ones leave no trace, findings arrive as cards, a briefing comes each morning", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-11T09:00:00") });
  await meet(page, { name: "Pip", checkIns: "Every 3 hours" });
  // At 9 am the first look of the day is the briefing, with a suggested task.
  const briefing = page.locator(".duo-card.duo-briefing");
  await expect(briefing).toContainText("Good morning! One thing matters today.");
  await expect(briefing).toContainText("Morning briefing");
  // Like Claude Duet: a line drawing, the label only for screen readers, and "9:00 am" stamps.
  await expect(briefing.locator(".duo-briefing-art")).toBeVisible();
  await expect(briefing.locator(".duo-kicker")).toHaveCSS("position", "absolute");
  await expect(page.locator(".duo-stamp").last()).toHaveText(/\d:\d\d [ap]m$/);
  await expect(briefing.locator(".duo-taskline")).toContainText("Review the launch post");
  await expect(page.locator(".duo-user")).toHaveCount(0);
  // The next look, three hours on, finds nothing: nothing is added.
  await page.clock.fastForward("03:00:05");
  await expect.poll(async () => (await asks(page)).filter((v) => v.last.startsWith("[check-in]")).length).toBe(1);
  await page.waitForTimeout(300);
  const thread = (await saved(page)).threads.find((t: any) => t.duo === "main");
  expect(thread.messages.filter((m: any) => m.content.startsWith("[check-in]"))).toHaveLength(0);
  await expect(page.locator(".duo-card.duo-check-in")).toHaveCount(0);
  // Asked to look now with nothing to tell, it says so.
  await page.getByRole("button", { name: "Profile" }).click();
  await page.getByRole("button", { name: "Check in now" }).click();
  await expect(page.getByText("Pip looked: nothing needs you right now.")).toBeVisible();
  // A look that finds something posts a card.
  await script(page, `return last.startsWith("[check-in]") ? "Your PR #42 has a failing check." : "OK";`);
  await page.getByRole("button", { name: "Check in now" }).click();
  await expect(page.locator(".duo-card.duo-check-in")).toContainText("Your PR #42 has a failing check.");
  // Elsewhere in Ditto, it reaches you.
  await page.locator(".duo-sidebar").getByRole("button", { name: "Go back" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.clock.fastForward("03:00:05");
  await expect(page.getByText("Pip: Your PR #42 has a failing check.").first()).toBeVisible();
});

test("check-ins pause after a week of silence, with a note the day before", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-11T10:00:00") });
  await meet(page, { name: "Pip", checkIns: "Every hour" });
  // Once the briefing's suggestion is on screen, its turn is over.
  await expect(page.locator(".duo-card.duo-briefing .duo-taskline")).toBeVisible();
  // Six days without writing: a note, written by Ditto rather than the model.
  await page.clock.fastForward(144 * 3_600_000 + 5000);
  await expect(page.locator(".duo-card", { hasText: "My check-ins here will pause in about a day" })).toBeVisible();
  const before = (await asks(page)).length;
  // A seventh day: paused, and no more turns.
  await page.clock.fastForward(24 * 3_600_000 + 5000);
  await expect(page.getByText("Check-ins are paused because you haven't written here in a week.")).toBeVisible();
  await page.clock.fastForward("05:00:00");
  expect((await asks(page)).length).toBe(before);
  // Writing again starts them.
  await say(page, "I'm back");
  await expect(page.getByText("Check-ins are paused")).toHaveCount(0);
});

test("it starts coding sessions in your projects and tracks them as tasks", async ({ page }) => {
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Ditto Duet", exact: true }).click();
  await page.getByRole("radio", { name: "Off" }).click();
  await page.getByRole("button", { name: /^Start with/ }).click();
  await script(
    page,
    `return 'I can fix that in a session.\\n<duo-code project="workspace" title="Fix the flaky test">Make the blink test wait with a MutationObserver.</duo-code>';`,
  );
  await say(page, "The blink test is flaky");
  // Starting sessions asks first by default.
  const approval = page.getByRole("group", { name: "Approval: Fix the flaky test" });
  await expect(approval).toContainText("/sample/workspace");
  await approval.getByRole("button", { name: "Approve" }).click();
  // The session shows in its Sessions list, and runs.
  const row = page.locator(".duo-session", { hasText: "Fix the flaky test" });
  await expect(row).toBeVisible();
  await expect(row).toContainText("workspace");
  await expect(row).toContainText("Done");
  await expect.poll(async () => (await saved(page)).duo.tasks.at(-1)?.status).toBe("done");
  const s = await saved(page);
  const session = s.threads.find((t: any) => t.title === "Fix the flaky test");
  expect(session).toMatchObject({ mode: "code", root: "/sample/workspace" });
  expect(session.messages[0].content).toContain("MutationObserver");
  expect(s.duo.tasks.find((t: any) => t.session === session.id)).toMatchObject({ status: "done", result: "done" });
  // Outputs on the profile open it.
  await page.getByRole("button", { name: "Profile" }).click();
  await page.locator(".duo-output", { hasText: "Fix the flaky test" }).click();
  await expect(page.getByText("Make the blink test wait with a MutationObserver.")).toBeVisible();
});

test("channels keep a topic in its own conversation", async ({ page }) => {
  await meet(page, { name: "Pip" });
  await page.getByRole("button", { name: "New channel" }).first().click();
  await page.getByRole("textbox", { name: "Channel name" }).fill("#launch");
  await page.getByRole("textbox", { name: "Channel name" }).press("Enter");
  await expect(page.getByRole("textbox", { name: "Message #launch", exact: true })).toBeVisible();
  await say(page, "Plan the launch tweets");
  await expect(page.locator(".duo-card", { hasText: "Got it: Plan the launch tweets" })).toBeVisible();
  expect((await asks(page)).at(-1)!.system).toContain('your "launch" channel');
  // The main conversation doesn't have it.
  await page.getByRole("button", { name: "Everything" }).click();
  await expect(page.locator(".duo-card", { hasText: "Plan the launch tweets" })).toHaveCount(0);
  await page.locator(".duo-rail-row", { hasText: "launch" }).click();
  await expect(page.locator(".duo-user", { hasText: "Plan the launch tweets" })).toBeVisible();
});

test("a call listens, answers aloud, and listens again; mute, typing and hanging up work", async ({ page }) => {
  await meet(page, { name: "Pip" });
  await page.evaluate(() => {
    const w = window as any;
    w.liveDictation = true;
    w.transcript = "What's on my plate today";
    // No voices in the test browser: speech ends at once.
    w.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => setTimeout(() => u.onend?.({} as any), 50);
  });
  await script(page, `return "You have two reviews and a standup at ten.";`);
  await page.getByRole("button", { name: "Call Pip" }).click();
  const call = page.getByRole("region", { name: "Call with Pip" });
  await call.getByRole("button", { name: "Captions" }).click();
  await expect(call).toContainText("it's Pip. What's up?");
  // It's listening: words show as they're heard, and a pause ends the turn.
  await expect(call).toContainText("Listening");
  await expect.poll(() => page.evaluate(() => (window as any).recordingStarted)).toBe(true);
  await page.evaluate(() =>
    (window as any).fire("dictation-partial", { owner: (window as any).recordingOwner, text: "What's on my" }),
  );
  await expect(call).toContainText("What's on my");
  await page.evaluate(() =>
    (window as any).fire("dictation-partial", {
      owner: (window as any).recordingOwner,
      text: "What's on my plate today",
    }),
  );
  await expect(call).toContainText("You have two reviews and a standup at ten.");
  expect((await asks(page)).at(-1)!.last).toBe("What's on my plate today");
  // Then it listens again.
  await expect(call).toContainText("Listening");
  await expect.poll(() => page.evaluate(() => (window as any).recordingStarted)).toBe(true);
  // Mute stops the microphone.
  await call.getByRole("button", { name: "Mute" }).click();
  await expect(call).toContainText("Muted");
  expect(await page.evaluate(() => (window as any).recordingStarted)).toBe(false);
  await call.getByRole("button", { name: "Unmute" }).click();
  await expect(call).toContainText("Listening");
  // Typing works too.
  await script(page, `return "Sure, moved to eleven.";`);
  await call.getByRole("button", { name: "Type instead" }).click();
  await call.getByRole("textbox", { name: "Say something" }).fill("Move the standup to eleven");
  await call.getByRole("textbox", { name: "Say something" }).press("Enter");
  await expect(call).toContainText("Sure, moved to eleven.");
  await call.getByRole("button", { name: "End call" }).click();
  await expect(call).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).recordingStarted)).toBe(false);
  // The call's turns are in the conversation.
  await expect(page.locator(".duo-user", { hasText: "What's on my plate today" })).toBeVisible();
  await expect(page.locator(".duo-card", { hasText: "Sure, moved to eleven." })).toBeVisible();
  // Escape hangs up too.
  await page.getByRole("button", { name: "Call Pip" }).click();
  await expect(page.getByRole("region", { name: "Call with Pip" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: "Call with Pip" })).toHaveCount(0);
});

test("the call dock keeps chat usable and stays tied to the channel where it started", async ({ page }) => {
  await meet(page, { name: "Pip" });
  await page.evaluate(() => ((window as any).micError = "Microphone access is off."));
  await page.getByRole("button", { name: "New channel" }).first().click();
  await page.getByRole("textbox", { name: "Channel name" }).fill("launch");
  await page.getByRole("textbox", { name: "Channel name" }).press("Enter");
  await composer(page).fill("Draft for launch");
  const trigger = page.getByRole("button", { name: "Call Pip", exact: true });
  await trigger.click();
  const call = page.getByRole("region", { name: "Call with Pip" });
  await expect(call.getByRole("status")).toHaveText("Text input");
  await expect(call).toContainText("#launch");
  await expect(call.getByRole("button", { name: "Captions" })).toHaveAttribute("aria-expanded", "false");
  await expect(composer(page)).toHaveValue("Draft for launch");
  await page.getByRole("button", { name: "Everything", exact: true }).click();
  await page.getByRole("button", { name: "Hide sidebar", exact: true }).click();
  await page.setViewportSize({ width: 740, height: 480 });
  await say(page, "A message in the main chat");
  await expect(page.locator(".duo-card", { hasText: "Got it: A message in the main chat" })).toBeVisible();
  await expect(call.getByRole("button", { name: "End call" })).toBeInViewport();
  await call.getByRole("textbox", { name: "Say something" }).fill("A voice turn for launch");
  await call.getByRole("button", { name: "Say it" }).click();
  await expect.poll(async () => (await asks(page)).at(-1)?.system ?? "").toContain('your "launch" channel');
  await expect(page.locator(".duo-user", { hasText: "A voice turn for launch" })).toHaveCount(0);
  await call.getByRole("button", { name: "End call" }).click();
  await expect(trigger).toBeFocused();
  await expect(call).toHaveCount(0);
});

test("profile: rename, change face, notes and check-in frequency", async ({ page }) => {
  await meet(page, { name: "Pip" });
  await page.getByRole("button", { name: "Profile" }).click();
  const profile = page.getByRole("complementary", { name: "Profile" });
  await profile.getByRole("button", { name: "Rename Pip" }).click();
  await profile.getByRole("textbox", { name: "Name" }).fill("Biscuit");
  await profile.getByRole("textbox", { name: "Name" }).press("Enter");
  await expect(page.locator(".duo-rail-title")).toHaveText("Biscuit");
  await expect(page.getByRole("textbox", { name: "Message Biscuit" })).toBeVisible();
  await profile.getByRole("button", { name: "Change face" }).click();
  await profile.getByRole("radio", { name: "moon" }).click();
  await profile.getByRole("textbox", { name: "Add a note" }).fill("Prefers short replies");
  await profile.getByRole("textbox", { name: "Add a note" }).press("Enter");
  await expect(profile).toContainText("Prefers short replies");
  await profile.getByRole("combobox", { name: "Check-ins" }).selectOption("24");
  await expect(profile).toContainText("This Mac");
  const s = await saved(page);
  expect(s.duo).toMatchObject({ name: "Biscuit", pet: "moon", checkEvery: 24, notes: ["Prefers short replies"] });
  await say(page, "Hi");
  await expect.poll(async () => (await asks(page)).at(-1)?.system ?? "").toContain("- Prefers short replies");
  await profile.getByRole("button", { name: "Forget: Prefers short replies" }).click();
  await expect(profile).not.toContainText("Prefers short replies");
});

test("the centered pet opens a picker that saves its name and face together", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({ version: 1, settings: { customPets: [{ id: "custom-poppy", name: "Poppy" }] } }),
    );
  });
  await meet(page, { name: "Pip", pet: "miso" });
  const edit = page.getByRole("button", { name: "Edit Pip", exact: true });
  const picker = page.getByRole("dialog", { name: "Edit companion", exact: true });
  const name = picker.getByRole("textbox", { name: "Companion name", exact: true });
  const save = picker.getByRole("button", { name: "Save", exact: true });
  await edit.click();
  await expect(name).toBeFocused();
  await expect(picker.getByRole("radio", { name: "Miso", exact: true })).toBeChecked();
  await expect(picker.getByRole("group", { name: "Custom pets" }).getByRole("radio", { name: "Poppy" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Profile" })).toHaveCount(0);
  await picker.getByRole("radio", { name: "Poppy", exact: true }).check();
  await name.fill("   ");
  await expect(save).toBeDisabled();
  await name.fill("Discard me");
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(edit).toBeFocused();

  await edit.click();
  await expect(name).toHaveValue("Pip");
  await expect(picker.getByRole("radio", { name: "Miso", exact: true })).toBeChecked();
  await picker.getByRole("radio", { name: "Moon", exact: true }).check();
  await name.fill("  Biscuit  ");
  await save.click();
  const renamed = page.getByRole("button", { name: "Edit Biscuit", exact: true });
  await expect(renamed).toBeFocused();
  await expect(renamed).toHaveText("Biscuit");
  await expect(page.getByRole("textbox", { name: "Message Biscuit", exact: true })).toBeVisible();
  expect((await saved(page)).duo).toMatchObject({ name: "Biscuit", pet: "moon" });
  await page.reload();
  await page.locator(".sidebar nav").getByRole("button", { name: "Biscuit", exact: true }).click();
  await renamed.click();
  await expect(picker.getByRole("radio", { name: "Moon", exact: true })).toBeChecked();
});

test("Companion can create a custom pet from its picker and share it with workspace settings", async ({ page }) => {
  await meet(page, { name: "Pip" });
  const original = (await saved(page)).settings.pet;
  await page.getByRole("button", { name: "Edit Pip", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Edit companion" });
  await expect(picker.getByRole("radio", { name: "Fern", exact: true })).toBeVisible();
  await picker.getByRole("button", { name: "Create pet", exact: true }).click();
  const maker = page.getByRole("region", { name: "Create a pet" });
  await maker.getByRole("textbox", { name: "Describe your pet" }).fill("A tiny moon bear");
  await maker.getByRole("button", { name: "Create pet", exact: true }).click();
  await maker.getByRole("textbox", { name: "Name", exact: true }).fill("Bearlet");
  await maker.getByRole("button", { name: "Save pet", exact: true }).click();
  await expect(picker.getByRole("radio", { name: "Bearlet", exact: true })).toBeChecked();
  await picker.getByRole("button", { name: "Save", exact: true }).click();
  const result = await saved(page);
  expect(result.settings.customPets).toContainEqual({ id: result.duo.pet, name: "Bearlet" });
  expect(result.settings.pet).toBe(original);
});

test("Companion previews motion and edits a manually made pet from the centered picker", async ({ page }) => {
  await meet(page, { name: "Pip" });
  const open = () => page.getByRole("button", { name: "Edit Pip", exact: true }).click();
  await open();
  const picker = page.getByRole("dialog", { name: "Edit companion" });
  await picker.getByRole("button", { name: "Create pet", exact: true }).click();
  const creator = page.getByRole("region", { name: "Create a pet" });
  await creator.getByRole("button", { name: "Customize by hand" }).click();
  await creator.getByRole("textbox", { name: "Name", exact: true }).fill("Juniper");
  await creator.getByRole("combobox", { name: "Ears", exact: true }).selectOption("bunny");
  await creator.getByRole("button", { name: "Save pet", exact: true }).click();
  await expect(picker.getByRole("radio", { name: "Juniper", exact: true })).toBeChecked();
  await picker.getByRole("combobox", { name: "Preview pet animation" }).selectOption("sleeping");
  await expect(picker.locator('.duo-identity-preview [data-state="sleeping"]')).toBeVisible();

  await picker.getByRole("button", { name: "Edit pet", exact: true }).click();
  const editor = page.getByRole("region", { name: "Edit pet" });
  await expect(editor.getByRole("combobox", { name: "Ears", exact: true })).toHaveValue("bunny");
  await editor.getByRole("textbox", { name: "Name", exact: true }).fill("Junie");
  await editor.getByRole("combobox", { name: "Ears", exact: true }).selectOption("floppy");
  await editor.getByRole("button", { name: "Save pet", exact: true }).click();
  await expect(picker.getByRole("radio", { name: "Junie", exact: true })).toBeChecked();
  await picker.getByRole("button", { name: "Save", exact: true }).click();
  await page.reload();
  await page.locator(".sidebar nav").getByRole("button", { name: "Pip", exact: true }).click();
  await open();
  await expect(picker.getByRole("radio", { name: "Junie", exact: true })).toBeChecked();
  await picker.getByRole("button", { name: "Edit pet", exact: true }).click();
  await expect(editor.getByRole("combobox", { name: "Ears", exact: true })).toHaveValue("floppy");
});

test("Companion can import and render a custom sprite sheet directly", async ({ page }) => {
  await meet(page, { name: "Pip" });
  await page.getByRole("button", { name: "Edit Pip", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Edit companion" });
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1536;
    canvas.height = 1872;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ff9840";
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 8; col++) ctx.fillRect(col * 192 + 72, row * 208 + 68, 48, 72);
    }
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await picker.getByLabel("Import companion sprite sheet").setInputFiles({
    name: "Copper.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await expect(picker.getByRole("radio", { name: "Copper", exact: true })).toBeChecked();
  await expect(picker.locator(".duo-identity-preview .sprite-sheet")).toBeVisible();
  await picker.getByRole("button", { name: "Edit pet", exact: true }).click();
  const rename = page.getByRole("dialog", { name: "Rename sprite" });
  await rename.getByRole("textbox", { name: "Pet name" }).fill("Copper Scout");
  await rename.getByRole("button", { name: "Save name" }).click();
  await expect(picker.getByRole("radio", { name: "Copper Scout", exact: true })).toBeChecked();
  await picker.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".duo-face .sprite-sheet")).toBeVisible();
  const result = await saved(page);
  expect(result.settings.customPets).toContainEqual({ id: result.duo.pet, name: "Copper Scout" });
});

test("Companion can use a bundled high-detail sprite with activity frames", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await meet(page, { name: "Pip" });
  await page.getByRole("button", { name: "Edit Pip", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Edit companion" });
  await picker.getByRole("radio", { name: "Thimble", exact: true }).check();
  const preview = picker.locator(".duo-identity-preview .sprite-sheet");
  await expect(preview).toBeVisible();
  const dimensions = await preview.evaluate(async (sprite) => {
    const image = new Image();
    image.src = getComputedStyle(sprite).backgroundImage.replace(/^url\("?|"?\)$/g, "");
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  });
  expect(dimensions).toEqual([1536, 2288]);
  const portrait = picker.locator(".duo-identity-preview .pet");
  const frame = await portrait.getAttribute("data-frame");
  await expect(portrait).not.toHaveAttribute("data-frame", frame ?? "0");
  await picker.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".duo-face .sprite-sheet")).toBeVisible();
  expect((await saved(page)).duo.pet).toBe("thimble");
});

test("overlapping tasks keep their own reply and status even without a done tag", async ({ page }) => {
  await meet(page, { name: "Pip" });
  await page.evaluate(() => ((window as any).duoDelay = 600));
  await script(
    page,
    `if (last.includes("Rename the repo")) return "Which name do you want?";
     if (last.includes("Sort the inbox")) return "Sorted 14 emails into three folders.";
     return "OK";`,
  );
  await page.getByRole("button", { name: /^Tasks/ }).click();
  const add = page.getByRole("textbox", { name: "Add a task" });
  await add.fill("Sort the inbox");
  await add.press("Enter");
  await add.fill("Rename the repo");
  await add.press("Enter");
  await expect(page.locator(".duo-task", { hasText: "Rename the repo" })).toContainText("Needs you");
  await page.getByRole("button", { name: "Show completed" }).click();
  await page.locator(".duo-task", { hasText: "Sort the inbox" }).click();
  await expect(page.locator(".duo-detail")).toContainText("Sorted 14 emails into three folders.");
  // Going ahead answers it: the task starts again.
  await page.locator(".duo-task", { hasText: "Rename the repo" }).click();
  await expect(page.locator(".duo-detail")).toContainText("Which name do you want?");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect.poll(async () => (await asks(page)).at(-1)?.last ?? "").toContain("Rename the repo");
});

test("a denied microphone falls back to keyboard and the selected voice survives restart", async ({ page }) => {
  await meet(page, { name: "Pip" });
  await page.evaluate(() => {
    const w = window as any;
    w.micError = "Microphone access is off.";
    const voice = {
      voiceURI: "test-voice",
      name: "Ava",
      lang: "en-US",
      localService: true,
      default: false,
    };
    speechSynthesis.getVoices = () => [voice];
    Object.defineProperty(SpeechSynthesisUtterance.prototype, "voice", {
      value: null,
      writable: true,
      configurable: true,
    });
    speechSynthesis.speak = (utterance) => {
      w.spokenBy = utterance.voice?.voiceURI;
      setTimeout(() => utterance.onend?.({} as SpeechSynthesisEvent), 10);
    };
  });
  await page.getByRole("button", { name: "Profile" }).click();
  const profile = page.getByRole("complementary", { name: "Profile" });
  await profile.getByRole("combobox", { name: "Call voice" }).selectOption("system:test-voice");
  await profile.getByRole("button", { name: "Preview voice" }).click();
  await expect.poll(() => page.evaluate(() => (window as any).spokenBy)).toBe("test-voice");
  await expect.poll(async () => (await saved(page)).duo.callVoice).toBe("system:test-voice");
  await page.getByRole("button", { name: "Call Pip" }).click();
  const call = page.getByRole("region", { name: "Call with Pip" });
  await expect(call.getByRole("alert")).toHaveText("Microphone access is off.");
  await call.getByRole("textbox", { name: "Say something" }).fill("Test without a microphone");
  await call.getByRole("button", { name: "Say it" }).click();
  await expect(page.locator(".duo-card", { hasText: "Got it: Test without a microphone" })).toBeVisible();
  await call.getByRole("button", { name: "Voice settings" }).click();
  await expect(call.getByRole("combobox", { name: "Call voice" })).toHaveValue("system:test-voice");
  await call.getByRole("button", { name: "End call" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Pip", exact: true }).click();
  await page.getByRole("button", { name: "Profile" }).click();
  await expect(profile.getByRole("combobox", { name: "Call voice" })).toHaveValue("system:test-voice");
});

test("ending a call during permission or transcription never leaks a recording or sends a stale message", async ({
  page,
}) => {
  await meet(page, { name: "Pip" });
  await page.evaluate(() => {
    const w = window as any;
    w.delayMic = true;
    speechSynthesis.speak = (utterance) => setTimeout(() => utterance.onend?.({} as SpeechSynthesisEvent), 10);
  });
  await page.keyboard.press("Control+Meta+t");
  const call = page.getByRole("region", { name: "Call with Pip" });
  await expect(call).toContainText("Connecting microphone");
  await expect.poll(() => page.evaluate(() => typeof (window as any).resolveMic)).toBe("function");
  await call.getByRole("button", { name: "End call" }).click();
  await page.evaluate(() => {
    const w = window as any;
    w.delayMic = false;
    w.resolveMic();
    w.delayTranscript = true;
    w.transcript = "Do not send this pending transcript";
  });
  await expect.poll(() => page.evaluate(() => (window as any).recordingStarted)).toBe(false);
  await page.getByRole("button", { name: "Call Pip" }).click();
  await call.getByRole("button", { name: "Done talking" }).click();
  await expect(call).toContainText("Transcribing");
  await expect.poll(() => page.evaluate(() => typeof (window as any).resolveTranscript)).toBe("function");
  await call.getByRole("button", { name: "Type instead" }).click();
  await call.getByRole("textbox", { name: "Say something" }).fill("Use the typed reply");
  await call.getByRole("button", { name: "Say it" }).click();
  await expect.poll(async () => (await asks(page)).map((turn) => turn.last)).toEqual(["Use the typed reply"]);
  await page.evaluate(() => (window as any).resolveTranscript());
  await call.getByRole("button", { name: "End call" }).click();
  await expect(call).toHaveCount(0);
  expect((await asks(page)).map((turn) => turn.last)).toEqual(["Use the typed reply"]);
});

test("Make collects generated artifacts from the companion", async ({ page }) => {
  await meet(page, { name: "Pip" });
  await page.getByRole("button", { name: "Make", exact: true }).click();
  await expect(page.getByText("Ask Pip to create a document")).toBeVisible();
  await page.getByRole("button", { name: "Everything" }).click();
  await script(page, 'return "Here is the plan.\\n\\n```markdown\\n# Release plan\\nReview the changelog.\\n```";');
  await say(page, "Write a release plan");
  await expect(page.getByText("Here is the plan.")).toBeVisible();
  await page.getByRole("button", { name: "Make", exact: true }).click();
  await page.getByRole("button", { name: /Release plan/ }).click();
  const preview = page.getByRole("dialog", { name: /Release plan/ });
  await expect(preview).toContainText("Review the changelog.");
  await preview.getByRole("button", { name: "Open chat" }).click();
  await expect(page.getByRole("textbox", { name: "Message Pip" })).toBeVisible();
  await expect(page.getByText("Here is the plan.")).toBeVisible();
});

test("Make builds what you describe, lists it in a grid or list, and templates fill the prompt", async ({ page }) => {
  await meet(page, { name: "Pip" });
  await script(
    page,
    `if (last.startsWith("Make a web page")) return "Here it is.\\n\\n\`\`\`html\\n<!doctype html><title>Counter</title><button>+1</button>\\n\`\`\`";
     if (last.startsWith("Make a slide deck")) return "\`\`\`html\\n<section><h1>Pitch</h1></section>\\n\`\`\`";
     return "\`\`\`csv\\nDay,Hours\\nMon,4\\n\`\`\`";`,
  );
  await page.getByRole("button", { name: "Make", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Make something that works for you" })).toBeVisible();
  // A web page is what it makes unless you pick something else; as in Duet, the
  // other kinds show only once its chip is removed.
  await expect(page.getByRole("button", { name: "Remove Web page" })).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "What to make" })).toBeHidden();
  const field = page.getByRole("textbox", { name: "Describe what to build" });
  await expect(page.getByRole("button", { name: "Build it" })).toBeDisabled();
  await field.fill("a counter");
  await field.press("Enter");
  // It asks in the companion's conversation, where the answer appears.
  await expect(composer(page)).toBeVisible();
  await expect(page.locator(".duo-user", { hasText: "Make a web page: a counter" })).toBeVisible();
  await expect.poll(async () => (await asks(page)).at(-1)?.last).toBe("Make a web page: a counter");
  expect((await asks(page)).at(-1)?.system).toContain("Ditto shows it on their Make page");
  await page.getByRole("button", { name: "Make", exact: true }).click();
  const card = page.getByRole("button", { name: "Open Counter" });
  await expect(card).toContainText("Made just now");

  // Removing the chip, by its button or Backspace, sends your words as they are.
  await page.getByRole("button", { name: "Remove Web page" }).click();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await page.getByRole("radio", { name: "Spreadsheet" }).click();
  await expect(page.getByRole("button", { name: "Remove Spreadsheet" })).toBeVisible();
  await field.press("Backspace");
  await expect(page.getByRole("button", { name: "Remove Spreadsheet" })).toHaveCount(0);
  await field.fill("Track my hours");
  await field.press("Enter");
  await expect.poll(async () => (await asks(page)).at(-1)?.last).toBe("Track my hours");

  // A template picks the kind and writes the prompt; you can still edit it.
  await page.getByRole("button", { name: "Make", exact: true }).click();
  await page.getByRole("button", { name: /^Pitch deck/ }).click();
  await expect(page.getByRole("button", { name: "Remove Slides" })).toBeVisible();
  await expect(field).toHaveValue(/ten-slide pitch deck/);
  await field.press("Enter");
  await expect
    .poll(async () => (await asks(page)).at(-1)?.last ?? "")
    .toMatch(/^Make a slide deck: a ten-slide pitch deck/);

  // Newest first; titles come from the thing itself, or from what you asked for.
  await page.getByRole("button", { name: "Make", exact: true }).click();
  await expect(page.locator(".duo-make-card strong")).toHaveText(["Pitch", "Track my hours", "Counter"]);
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.locator(".duo-make-row")).toHaveCount(3);
  await expect(page.locator(".duo-make-row").nth(1)).toContainText("csv");
  await page.locator(".duo-make-row", { hasText: "Counter" }).click();
  await expect(page.getByRole("dialog", { name: /Counter/ })).toBeVisible();
});

test("muting during a model turn keeps the microphone off after the reply", async ({ page }) => {
  await meet(page, { name: "Pip" });
  await page.evaluate(() => {
    const w = window as any;
    w.duoDelay = 700;
    w.transcript = "What is next?";
    speechSynthesis.speak = (utterance) => setTimeout(() => utterance.onend?.({} as SpeechSynthesisEvent), 10);
  });
  await page.getByRole("button", { name: "Call Pip" }).click();
  const call = page.getByRole("region", { name: "Call with Pip" });
  await call.getByRole("button", { name: "Done talking" }).click();
  await expect(call).toContainText("Thinking");
  await call.getByRole("button", { name: "Mute", exact: true }).click();
  await expect(page.locator(".duo-card", { hasText: "Got it: What is next?" })).toBeVisible();
  await expect(call.getByRole("status")).toHaveText("Muted");
  expect(await page.evaluate(() => (window as any).recordingStarted)).toBe(false);
});

test("companion calls use the chosen provider and exact custom model ID independently of Chat", async ({ page }) => {
  await meet(page, { name: "Pip" });
  const baseline = (await saved(page)).settings;
  await page.evaluate(() => {
    (window as any).modelCatalog = (provider: string) =>
      provider === "custom" ? [{ id: "vendor/custom-chat", name: "Custom chat" }] : [];
    (window as any).micError = "Microphone access is off.";
    (window as any).systemSpeech = [];
    speechSynthesis.speak = (utterance) => (window as any).systemSpeech.push(utterance.text.trim());
  });
  await page.getByRole("button", { name: "Profile" }).click();
  const profile = page.getByRole("complementary", { name: "Profile" });
  await expect(profile.getByRole("combobox", { name: "Call voice" })).toHaveValue("af_heart");
  await profile.getByRole("combobox", { name: "Companion provider" }).selectOption("custom");
  const picker = profile.getByRole("combobox", { name: "Companion model", exact: true });
  await picker.selectOption({ label: "Custom chat" });
  await profile.getByRole("button", { name: "Use model", exact: true }).click();
  await expect(profile).toContainText("Custom endpoint · vendor/custom-chat");
  await page.getByRole("button", { name: "Call Pip" }).click();
  const call = page.getByRole("region", { name: "Call with Pip" });
  await call.getByRole("textbox", { name: "Say something" }).fill("Test the configured model");
  await call.getByRole("button", { name: "Say it" }).click();
  await expect(page.locator(".duo-card", { hasText: "Got it: Test the configured model" })).toBeVisible();
  expect(await page.evaluate(() => (window as any).chatModels.at(-1))).toBe("vendor/custom-chat");
  expect(await page.evaluate(() => (window as any).chatProviders.at(-1))).toBe("custom");
  expect((await page.evaluate(() => (window as any).systemSpeech)).filter(Boolean)).toEqual([]);
  await call.getByRole("button", { name: "End call" }).click();
  const persisted = await saved(page);
  expect(persisted.duo.model).toEqual({ provider: "custom", id: "vendor/custom-chat" });
  expect(persisted.settings.provider).toBe(baseline.provider);
  expect(persisted.settings.models).toEqual(baseline.models);
  await page.reload();
  await page.getByRole("button", { name: "Pip", exact: true }).click();
  await page.getByRole("button", { name: "Profile" }).click();
  await expect(picker).toHaveValue("vendor/custom-chat");
});

test("the Companion model picker can retry discovery and ignores an old provider response", async ({ page }) => {
  await meet(page);
  await page.evaluate(() => {
    const fixture = window as any;
    let attempts = 0;
    fixture.modelCatalog = (provider: string) => {
      if (provider === "nim")
        return new Promise((resolve) => {
          fixture.finishCatalog = () => resolve([{ id: "nim/old", name: "Old provider model" }]);
        });
      if (!attempts++) throw Error("Provider unavailable");
      return [{ id: "chat-model", name: "Console chat" }];
    };
  });
  await page.getByRole("button", { name: "Profile" }).click();
  const profile = page.getByRole("complementary", { name: "Profile" });
  const provider = profile.getByRole("combobox", { name: "Companion provider" });
  const picker = profile.getByRole("combobox", { name: "Companion model", exact: true });
  await provider.selectOption("nim");
  await expect(picker).toBeDisabled();
  await expect(picker.locator("option:checked")).toHaveText("Loading models…");
  await provider.selectOption("opencode");
  await expect(profile.getByText("Couldn’t load models.")).toBeVisible();
  await expect(profile.getByRole("button", { name: "Use model" })).toBeDisabled();
  await profile.getByRole("button", { name: "Retry", exact: true }).click();
  await picker.selectOption({ label: "Console chat" });
  await page.evaluate(() => (window as any).finishCatalog());
  await expect(picker.locator("option")).toHaveText(["Choose a model", "Console chat"]);
  await expect(picker).toHaveValue("chat-model");
});

test("Companion keeps its own actions in the content pane without the app header", async ({ page }) => {
  await meet(page, { name: "Pip" });
  const main = page.getByRole("main");
  const actions = page.getByRole("group", { name: "Companion actions" });
  const call = page.getByRole("button", { name: "Call Pip", exact: true });
  const pet = page.getByRole("button", { name: "Edit Pip", exact: true });
  const expectCenteredPet = async () => {
    const [row, avatar] = await Promise.all([page.locator(".duo-controls").boundingBox(), pet.boundingBox()]);
    expect(Math.abs(row!.x + row!.width / 2 - avatar!.x - avatar!.width / 2)).toBeLessThan(1);
  };
  await expect(pet).toHaveText("Pip");
  await expectCenteredPet();
  await expect(main.locator(":scope > header")).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Open settings", exact: true })).toHaveCount(0);
  // Like Claude Duet: only Plugins and Tasks up top; the call lives in the composer.
  await expect(actions.getByRole("button")).toHaveCount(2);
  await page.getByRole("button", { name: "Hide sidebar", exact: true }).click();
  await page.setViewportSize({ width: 740, height: 560 });
  const toggle = page.getByRole("button", { name: "Show sidebar", exact: true });
  await expect(toggle).toBeVisible();
  const [windowControl, callControl] = await Promise.all([toggle.boundingBox(), call.boundingBox()]);
  expect(callControl!.y).toBeGreaterThan(windowControl!.y + windowControl!.height);
  await expectCenteredPet();
  await toggle.click();
  await page.getByRole("button", { name: "Pip profile", exact: true }).click();
  const profile = page.getByRole("complementary", { name: "Profile" });
  await expect(profile).toBeVisible();
  await profile.getByRole("button", { name: "Provider settings", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Settings", exact: true })).toBeVisible();
});

test("the Plugins sheet, like Claude Duet's, browses apps by category, connects one and searches", async ({ page }) => {
  await meet(page, { name: "Pip" });
  // "Connect apps" in its welcome opens the same sheet as the Plugins button.
  await page.getByRole("button", { name: "Connect apps" }).click();
  const sheet = page.getByRole("dialog", { name: "Plugins" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("button", { name: /0 connected/ })).toBeVisible();
  await expect(sheet.getByRole("region", { name: "Popular with engineers" })).toBeVisible();
  // Apps sit three to a row on a laptop-sized window, as in Claude Duet, so descriptions aren't cut short.
  await page.setViewportSize({ width: 1280, height: 800 });
  expect(
    await sheet
      .getByRole("region", { name: "Popular with engineers" })
      .locator("ul")
      .evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(" ").length),
  ).toBe(3);
  // The drifting rows pause and play.
  await sheet.getByRole("button", { name: "Pause" }).click();
  await expect(sheet.locator(".plugin-marquee")).toHaveClass(/paused/);
  await sheet.getByRole("button", { name: "Play" }).click();
  await expect(sheet.locator(".plugin-marquee")).not.toHaveClass(/paused/);
  // Like Duet's, category chips with a few logos drift among the apps and open their tab.
  const chip = sheet.locator(".plugin-marquee-category", { hasText: "Research" }).first();
  await expect(chip.locator(".plugin-logo, img").first()).toBeVisible();
  await chip.dispatchEvent("click");
  await expect(sheet.getByRole("tab", { name: "Research" })).toHaveAttribute("aria-selected", "true");
  await expect(sheet.locator(".plugin-sheet-item button").first()).toHaveCSS("border-top-width", "0px");

  // A category tab shows only its apps; Connect signs in through the browser.
  await sheet.getByRole("tab", { name: "Work & tasks" }).click();
  await expect(sheet.getByRole("tab", { name: "Work & tasks" })).toHaveAttribute("aria-selected", "true");
  const work = sheet.getByRole("region", { name: "Work & tasks" });
  await expect(work.getByText("Linear", { exact: true })).toBeVisible();
  await expect(work.getByText("Sentry", { exact: true })).toHaveCount(0);
  await work.getByRole("button", { name: "Connect Linear" }).click();
  await expect(work.locator(".plugin-sheet-item", { hasText: "Linear" })).toContainText("Connected");
  await expect(sheet.getByRole("button", { name: /1 connected/ })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (JSON.parse(localStorage.getItem("workspace") || "{}").servers ?? []).map((v: { name: string }) => v.name),
      ),
    )
    .toContain("Linear");
  await sheet.getByRole("button", { name: /1 connected/ }).click();
  await expect(sheet.getByRole("region", { name: "Connected" }).locator(".plugin-sheet-item strong")).toHaveText([
    "Linear",
  ]);
  // Clicking "Connected" opens a small menu that disconnects the app; Escape closes the menu first.
  const linear = sheet.getByRole("button", { name: "Linear is connected" });
  await linear.click();
  await expect(sheet.getByRole("menu", { name: "Linear" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet.getByRole("menu", { name: "Linear" })).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await linear.click();
  await sheet.getByRole("menuitem", { name: "Disconnect" }).click();
  await expect(sheet.getByText("Nothing is connected yet.", { exact: false })).toBeVisible();
  await expect(sheet.getByRole("button", { name: /0 connected/ })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("workspace") || "{}").servers ?? []))
    .toEqual([]);

  // Search across every category; Escape clears it first, then closes the sheet.
  await sheet.getByRole("textbox", { name: "Search plugins" }).fill("merge requests");
  await expect(sheet.getByRole("region", { name: "Results" }).locator(".plugin-sheet-item")).toHaveText([/GitLab/]);
  await page.keyboard.press("Escape");
  await expect(sheet.getByRole("textbox", { name: "Search plugins" })).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await page.getByRole("group", { name: "Companion actions" }).getByRole("button", { name: "Plugins" }).click();
  await expect(page.getByRole("dialog", { name: "Plugins" })).toBeVisible();
  await page.getByRole("button", { name: "Close plugins" }).click();
  await expect(page.getByRole("dialog", { name: "Plugins" })).toHaveCount(0);
});

test("Opening Duet keeps the sidebar button where it was, beside the window buttons", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const at = async () => (await page.getByRole("button", { name: "Hide sidebar" }).boundingBox())!;
  const before = await at();
  await page.getByRole("button", { name: "Ditto Duet", exact: true }).click();
  await page.getByRole("radio", { name: "Off" }).click();
  await page.getByRole("button", { name: /^Start with/ }).click();
  await expect(page.getByRole("button", { name: "Everything" })).toBeVisible();
  const after = await at();
  expect(after.x).toBe(before.x);
  expect(after.y).toBe(before.y);
});

test("Duet's small details look like Claude's: a bright greeting, stacked-cards Make, a light chosen tab and category icons", async ({
  page,
}) => {
  await meet(page, { name: "Pip" });
  await expect(page.locator(".duo-hi")).toHaveCSS("font-weight", "500");
  await expect(page.locator(".duo-intro")).toHaveCSS("border-radius", "22px");
  await expect(page.getByRole("button", { name: "Make", exact: true }).locator("svg")).toHaveClass(/lucide-copy/);
  await page.getByRole("button", { name: "Connect apps" }).click();
  const sheet = page.getByRole("dialog", { name: "Plugins" });
  // The chosen tab is a light pill with dark text, unlike the others.
  const all = sheet.getByRole("tab", { name: "All" });
  const colour = await all.evaluate((el) => getComputedStyle(el).backgroundColor);
  const text = await all.evaluate((el) => getComputedStyle(el).color);
  const light = (c: string) => (c.match(/\d+/g) ?? []).slice(0, 3).reduce((a, v) => a + Number(v), 0) > 500;
  expect(light(colour)).toBe(true);
  expect(light(text)).toBe(false);
  // Category chips among the drifting apps lead with a line icon.
  await expect(sheet.locator(".plugin-marquee-category .plugin-marquee-icon").first()).toBeAttached();
});

test("Duet's setup fits a laptop screen: faces on top, name and check-ins side by side", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Ditto Duet", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Meet your companion" })).toBeVisible();
  // The start button is on screen without scrolling.
  await expect(page.getByRole("button", { name: /^Start with/ })).toBeInViewport();
  const name = (await page.getByRole("textbox", { name: "Companion name" }).boundingBox())!;
  const checks = (await page.getByRole("radiogroup", { name: "Check-ins" }).boundingBox())!;
  expect(Math.abs(name.y - checks.y)).toBeLessThan(40);
  expect(checks.x).toBeGreaterThan(name.x + name.width);
  // The chosen check-in is a filled, rounded chip.
  const chosen = page.locator(".duo-segments label.current");
  await expect(chosen).toHaveText("Every 3 hours");
  await expect(chosen).toHaveCSS("border-top-left-radius", "999px");
});
