import { test, type Page } from "@playwright/test";
import { openSettings, openWorkspacePage, setEngine, workspace } from "./mock";

// Not a test: renders README screenshots from the mocked app. Run with
// npx playwright test --config playwright.capture.config.ts
const out = (name: string) => `assets/readme/${name}`;

/** Richer, paced fixture replies so screenshots look like a real session. */
async function storyteller(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    let inner: any;
    Object.defineProperty(w, "__TAURI_INTERNALS__", {
      configurable: true,
      get: () => inner,
      set(v) {
        const base = v.invoke;
        const cbs = new Map<number, Function>();
        const transform = v.transformCallback;
        v.transformCallback = (cb: Function) => {
          const id = transform(cb);
          cbs.set(id, cb);
          return id;
        };
        v.invoke = async (cmd: string, a: any) => {
          if (cmd === "user_name") return "Ada";
          if (cmd === "list_models")
            return [
              { id: "qwen3-coder:30b", name: "Qwen3 Coder 30B", context: 262144 },
              { id: "gpt-oss:20b", name: "gpt-oss 20B", context: 131072 },
            ];
          if (cmd === "harness_setup")
            return {
              claude: { version: "2.1.337 (Claude Code)", loggedIn: true },
              codex: { version: "codex-cli 0.174.0", loggedIn: true },
              opencode: { version: "2.3.0", loggedIn: true },
            };
          if (cmd === "project_files")
            return ["index.html", "src/app.ts", "src/cat.ts", "src/style.css", "package.json", "README.md"];
          if (cmd === "git_diff")
            return ' M src/cat.ts\ndiff --git a/src/cat.ts b/src/cat.ts\n--- a/src/cat.ts\n+++ b/src/cat.ts\n@@ -1 +1,4 @@\n-export const meow = () => "meow";\n+export const meow = (times = 3) =>\n+  Array.from({ length: times }, () => "meow").join(" ");\n+\n+export const purr = () => "prrr";';
          if (cmd === "agent_turn" && a.turn.prompt.includes("purr")) {
            const cb = cbs.get(a.events.id)!;
            let index = 0;
            const push = (message: unknown) => cb({ index: index++, message });
            const engine = a.turn.engine;
            push({
              session: "story",
              init: { model: a.turn.model || "claude-opus-5-5" },
              activity: engine === "opencode" ? "OpenCode 2.3.0" : "Claude Code 2.1 · claude-opus-5-5",
            });
            await sleep(500);
            push({ reasoning: "The cat module only meows once. Add a count and a purr, then cover both with tests." });
            push({
              todos: [
                { content: "Read src/cat.ts", status: "in_progress", activeForm: "Reading src/cat.ts" },
                { content: "Teach the cat to purr", status: "pending" },
                { content: "Run the tests", status: "pending" },
              ],
            });
            await sleep(700);
            push({ activity: "Read · src/cat.ts" });
            let text = "";
            const say = async (chunk: string) => {
              for (const word of chunk.split(/(?<= )/)) {
                text += word;
                push({ text });
                await sleep(28);
              }
            };
            await say("Found it. `meow()` always returns a single meow, and there's no purr yet. ");
            push({
              todos: [
                { content: "Read src/cat.ts", status: "completed" },
                { content: "Teach the cat to purr", status: "in_progress", activeForm: "Teaching the cat to purr" },
                { content: "Run the tests", status: "pending" },
              ],
            });
            await sleep(400);
            push({ activity: "Edit · src/cat.ts" });
            await sleep(500);
            await say("\n\nI gave `meow()` a `times` argument (three meows by default) and added `purr()`.");
            push({
              todos: [
                { content: "Read src/cat.ts", status: "completed" },
                { content: "Teach the cat to purr", status: "completed" },
                { content: "Run the tests", status: "in_progress", activeForm: "Running the tests" },
              ],
            });
            push({ activity: "Bash · npm test" });
            await sleep(900);
            await say(
              '\n\n```ts\nmeow();   // "meow meow meow"\npurr();   // "prrr"\n```\n\nAll **12 tests pass**. 🐾',
            );
            // End the turn with Ditto's recap box and its answer buttons.
            text +=
              "\n\n```next\n" +
              JSON.stringify({
                recap:
                  "The cat meows three times by default and can purr. All 12 tests pass; nothing is committed yet.",
                ask: "Commit this change?",
                actions: ["Commit it", "Not yet"],
              }) +
              "\n```";
            push({ text });
            push({
              todos: [
                { content: "Read src/cat.ts", status: "completed" },
                { content: "Teach the cat to purr", status: "completed" },
                { content: "Run the tests", status: "completed" },
              ],
            });
            push({
              cost: {
                usd: 0,
                turns: 4,
                input: 31009,
                output: 640,
                cacheRead: 13440,
                context: 24476,
                contextWindow: 200000,
                durationMs: 8594,
                model: a.turn.model,
              },
            });
            push({ complete: true });
            return;
          }
          if (cmd === "chat" && String(a.body.messages.at(-1).content).includes("haiku")) {
            const cb = cbs.get(a.events.id)!;
            let index = 0;
            const push = (message: unknown) => cb({ index: index++, message });
            const reply =
              "Here's one for your commit log:\n\n> *Tests turn green at dawn —*  \n> *the cat stretches on the keys,*  \n> *ships it anyway.*\n\nWant a version that rhymes?";
            for (const word of reply.split(/(?<= )/)) {
              push({ choices: [{ delta: { content: word } }] });
              await sleep(30);
            }
            push({ ditto_complete: true });
            cb({ index, end: true });
            return;
          }
          if (cmd === "chat" && String(a.body.messages.at(-1).content).includes("primes")) {
            const cb = cbs.get(a.events.id)!;
            let index = 0;
            const push = (message: unknown) => cb({ index: index++, message });
            const reply =
              'Here\'s a small sieve that stays fast up to a few million:\n\n```python\ndef primes(limit: int) -> list[int]:\n    sieve = bytearray([1]) * (limit + 1)\n    sieve[:2] = b"\\x00\\x00"\n    for n in range(2, int(limit ** 0.5) + 1):\n        if sieve[n]:\n            sieve[n * n :: n] = bytes(len(range(n * n, limit + 1, n)))\n    return [n for n, keep in enumerate(sieve) if keep]\n\nprint(primes(50))\n```\n\nIt prints `[2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47]`. Everything ran on your Mac.';
            for (const word of reply.split(/(?<= )/)) {
              push({ choices: [{ delta: { content: word } }] });
              await sleep(12);
            }
            push({ ditto_complete: true });
            cb({ index, end: true });
            return;
          }
          return base(cmd, a);
        };
        inner = v;
      },
    });
  });
}

async function codeSession(page: Page, engine: string) {
  await storyteller(page);
  await workspace(page);
  await openWorkspacePage(page, "Projects");
  await page.getByRole("button", { name: "Open folder" }).click();
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.waitForTimeout(300);
  await setEngine(page, engine);
}

test("hero: Claude Code session", async ({ page }) => {
  await codeSession(page, "claude");
  await page.screenshot({ path: out("code-home.png") });
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Teach the cat to purr and meow three times");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.getByText("All 12 tests pass", { exact: false }).waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: out("hero.png") });
  await page.keyboard.press("Meta+Shift+D");
  await page.waitForTimeout(700);
  await page.screenshot({ path: out("hero-diff.png") });
  // Comment on a diff line; the comments go to the chat as a review.
  await page.getByRole("button", { name: "Comment on src/cat.ts line 2" }).click();
  await page.getByRole("textbox", { name: "Comment on src/cat.ts line 2" }).fill("Cap it at nine meows, please");
  await page.getByRole("button", { name: "Comment", exact: true }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("review-comments.png") });
});

test("demo video", async ({ page }) => {
  await codeSession(page, "claude");
  await page.waitForTimeout(800);
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.click();
  await page.keyboard.type("Teach the cat to purr and meow three times", { delay: 45 });
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.getByText("All 12 tests pass", { exact: false }).waitFor();
  await page.waitForTimeout(1600);
});

test("OpenCode free models menu", async ({ page }) => {
  await codeSession(page, "opencode");
  await page.locator("[data-menu=model]").first().click();
  // Keep the pointer off the menu so no submenu flies out.
  await page.mouse.move(20, 600);
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("opencode-models.png") });
});

test("chat mode", async ({ page }) => {
  await storyteller(page);
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("chat-home.png") });
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Write a haiku about shipping on a Friday");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.getByText("Want a version that rhymes?").waitFor();
  await page.waitForTimeout(500);
  await page.screenshot({ path: out("chat.png") });
});

test("settings harness picker", async ({ page }) => {
  await workspace(page);
  await openSettings(page);
  await page.locator(".settings-nav").getByRole("button", { name: "Code", exact: true }).click();
  // Show the harness rows rather than the personal setup above them.
  await page
    .getByText("Sessions", { exact: true })
    .first()
    .evaluate((e) => e.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("settings-harness.png") });
});

test("local model answer for the website", async ({ page }) => {
  await storyteller(page);
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Write a Python function that lists primes");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.getByText("Everything ran on your Mac.").waitFor();
  await page.waitForTimeout(500);
  await page.screenshot({ path: "assets/local-conversation.png" });
  // The website's Code and Chat previews.
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.getByRole("button", { name: "New", exact: true }).first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "docs/images/code-home.png" });
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "New", exact: true }).first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "assets/chat-workspace.png" });
});
