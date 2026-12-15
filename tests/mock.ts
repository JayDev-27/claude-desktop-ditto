import type { Page } from "@playwright/test";

/** Open a shared workspace page through the navigation in the current layout. */
export async function openWorkspacePage(page: Page, name: "Search" | "Projects" | "Artifacts" | "Plugins") {
  await page.locator(".app").waitFor();
  // Chat and Claude Code share these sidebar places; Artifacts is called Your library, as in Claude.
  await page
    .locator(".sidebar nav")
    // Claude Code marks Projects as Beta, which joins its name.
    .getByRole("button", { name: new RegExp("^" + (name === "Artifacts" ? "Your library" : name) + "( Beta)?$") })
    .first()
    .click();
}

/** The harness lives in settings now; tests switch it by editing saved state. */
export async function setEngine(page: Page, engine: string) {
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
/** Start a test on a given harness instead of the default (OpenCode). */
export async function onEngine(page: Page, engine: string) {
  await page.addInitScript((e) => ((window as any).seedEngine = e), engine);
}
export async function workspace(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    const callbacks = new Map<number, Function>();
    let serial = 0;
    // Ditto ships for macOS; report a Mac so Mac-only UI also shows on Linux CI.
    Object.defineProperty(navigator, "platform", { get: () => "MacIntel" });
    w.isTauri = true;
    w.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
      unregisterListener: (event: string, handler: number) => {
        callbacks.delete(handler);
        w.listeners[event] = (w.listeners[event] ?? []).filter((id: number) => id !== handler);
      },
    };
    w.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: "main" } },
      transformCallback: (cb: Function) => {
        callbacks.set(++serial, cb);
        return serial;
      },
      unregisterCallback: (id: number) => callbacks.delete(id),
      invoke: async (cmd: string, a: any) => {
        if (cmd === "plugin:event|listen") {
          // Tests fire app events with window.fire(name, payload).
          (w.listeners ||= {})[a.event] = [...(w.listeners[a.event] ?? []), a.handler];
          w.fire ||= (event: string, payload: unknown) =>
            (w.listeners[event] ?? []).forEach((h: number) => callbacks.get(h)?.({ event, id: 0, payload }));
          return a.handler;
        }
        if (cmd === "plugin:event|emit") (w.emitted ||= {})[a.event] = a.payload;
        if (cmd.startsWith("plugin:event")) return 1;
        if (cmd === "stop_agent" || cmd === "stop_run") {
          w.stopped = (w.stopped ?? 0) + 1;
          w.stopTurn?.();
          w.stopTurn = undefined;
          return;
        }
        // The iOS Simulator panel: two simulators; set window.simError to act as if Xcode is missing.
        if (cmd.startsWith("sim_")) {
          if (w.simError) throw w.simError;
          w.sim ||= [
            { udid: "AAAA-1111", name: "iPhone 16 Pro", state: "Shutdown", runtime: "iOS 18.2" },
            { udid: "BBBB-2222", name: "iPad Air", state: "Shutdown", runtime: "iOS 18.2" },
          ];
          (w.simCalls ||= []).push({ cmd, ...a });
          const d = w.sim.find((x: any) => x.udid === a.udid);
          if (cmd === "sim_devices") return w.sim.map((x: any) => ({ ...x }));
          if (cmd === "sim_boot") d.state = "Booted";
          if (cmd === "sim_shutdown") d.state = "Shutdown";
          if (cmd === "sim_screenshot")
            return (
              "data:image/svg+xml," +
              encodeURIComponent(
                '<svg xmlns="http://www.w3.org/2000/svg" width="390" height="844"><rect width="390" height="844" fill="#fff"/></svg>',
              )
            );
          if (cmd === "sim_install") return "com.example.app";
          return null;
        }
        // Cloud sessions: each session's event log, which tests append to.
        if (cmd === "cloud_hosts") return ["devbox", "gpu"];
        if (cmd === "cloud_check")
          return { home: "/home/ada", tmux: a.target.name !== "gpu", claude: true, codex: true, git: true };
        if (cmd === "codespaces")
          return [{ name: "fluffy-x7", label: "fluffy", repository: "ada/app", state: "Available" }];
        if (cmd === "git_origin") return "https://github.com/ada/app.git";
        if (cmd === "cloud_start") {
          (w.cloudStarts ||= []).push(a);
          w.cloud ||= {};
          const c = (w.cloud[a.start.id] ||= { lines: [] });
          c.exit = null;
          return;
        }
        if (cmd === "cloud_poll") {
          const c = w.cloud?.[a.id] ?? { lines: [], exit: null };
          return {
            lines: c.lines.slice(a.offset),
            offset: c.lines.length,
            running: c.exit == null,
            exit: c.exit,
            error: "",
          };
        }
        if (cmd === "cloud_terminal") {
          (w.cloudTerminals ||= []).push(a);
          return;
        }
        if (cmd === "cloud_forget") {
          (w.cloudForgets ||= []).push(a);
          return;
        }
        if (cmd === "cloud_stop") {
          (w.cloudStops ||= []).push(a.id);
          if (w.cloud?.[a.id]) w.cloud[a.id].exit = 130;
          return;
        }
        if (cmd === "remote_start") {
          w.remoteStarts = (w.remoteStarts ?? 0) + 1;
          const t = a.fresh ? "fresh" + w.remoteStarts : "abc123";
          return {
            url: "http://192.168.1.20:47630/#t=" + t,
            host: "192.168.1.20",
            port: 47630,
            qr: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><rect width="1" height="1"/></svg>',
          };
        }
        if (cmd === "remote_stop") {
          w.remoteStops = (w.remoteStops ?? 0) + 1;
          return;
        }
        if (cmd === "remote_publish") {
          (w.remoteSnapshots ||= []).push(JSON.parse(a.snapshot));
          return;
        }
        if (cmd === "open_claude_settings") {
          w.openedSettings = (w.openedSettings ?? 0) + 1;
          return;
        }
        if (cmd === "reveal_path") {
          w.revealed = a;
          return;
        }
        if (cmd === "browsers") return ["Safari", "Google Chrome", "Firefox"];
        if (cmd === "open_link") {
          (w.links ||= []).push(a);
          return null;
        }
        if (cmd === "save_download") {
          (w.downloads ||= []).push(a);
          return (a.folder || "/Users/ada/Downloads") + "/" + a.name;
        }
        if (cmd === "pick_download_folder") return "/Users/ada/Exports";
        if (cmd === "export_text") {
          (w.saveDialogs ||= []).push(a.name);
          w.exportedText = a.content;
          return true;
        }
        if (cmd === "browser_tab")
          return (
            w.browserTab ?? {
              browser: "Google Chrome",
              title: "Release notes",
              url: "https://example.com/notes",
              text: "Version 2 ships today.",
              source: "browser",
            }
          );
        if (cmd === "chrome_status")
          return {
            connected: !!w.chromeConnected,
            token: "pair-token-123",
            extension: "/Applications/Ditto.app/Contents/Resources/chrome-extension",
            command: "/Applications/Ditto.app/Contents/MacOS/Ditto",
            args: ["--chrome-mcp", "/Users/me/Library/Application Support/dev.ditto.workspace/chrome-token"],
          };
        if (cmd === "send_email_notice") {
          (w.emails ||= []).push(a);
          return w.emailReply ?? null;
        }
        if (cmd === "preview_html") {
          (w.previews ||= []).push(a.html);
          return "p" + w.previews.length;
        }
        if (cmd === "tts_model_ready") return !!w.ttsReady;
        if (cmd === "download_tts_model") {
          w.fire("tts-download", { received: 46_000_000, total: 92_361_116 });
          await new Promise((r) => (w.finishTtsDownload = r));
          w.ttsReady = true;
          return null;
        }
        if (cmd === "delete_tts_model") {
          w.ttsReady = false;
          return null;
        }
        if (cmd === "open_voice_settings") {
          w.voiceSettingsOpened = true;
          return null;
        }
        if (cmd === "request_attention") {
          w.attention = (w.attention || 0) + 1;
          return null;
        }
        if (cmd === "set_menu_bar") {
          (w.menuBar ||= []).push(a.on);
          return a.on;
        }
        if (cmd === "launch_at_login") return !!w.atLogin;
        if (cmd === "set_launch_at_login") {
          w.atLogin = a.on;
          return a.on;
        }
        if (cmd === "set_keep_awake") {
          (w.keepAwake ||= []).push(a.on);
          return a.on;
        }
        if (cmd === "notify_done") {
          (w.notices ||= []).push(a);
          return;
        }
        if (cmd === "set_shortcuts") {
          w.shortcutsOff = a.disabled;
          return;
        }
        if (cmd === "storage_usage")
          return [
            {
              id: "conversations",
              label: "Conversations and settings",
              path: "/data/workspace.json",
              bytes: 2048,
              files: 1,
              clearable: false,
            },
            {
              id: "backups",
              label: "Conversation backups",
              path: "/data/backups",
              bytes: w.backupsCleared ? 0 : 5 * 1024 * 1024,
              files: w.backupsCleared ? 0 : 10,
              clearable: true,
            },
            {
              id: "ditto-code",
              label: "Ditto Code session history",
              path: "/home/.ditto/ditto-code/sessions",
              bytes: 0,
              files: 0,
              clearable: true,
            },
            {
              id: "deepseek",
              label: "DeepSeek Harness data",
              path: "/home/.ditto/dsh",
              bytes: 300,
              files: 2,
              clearable: true,
            },
          ];
        if (cmd === "storage_clear") {
          if (a.id === "backups") w.backupsCleared = true;
          return a.id === "backups" ? 5 * 1024 * 1024 : 0;
        }
        if (cmd === "take_screenshot")
          return w.screenshotCancelled
            ? null
            : {
                name: "Screenshot.png",
                mime: "image/png",
                content:
                  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
              };
        if (cmd === "quick_entry_send") {
          w.quickSent = a.text;
          return;
        }
        if (cmd === "load_state")
          return (
            JSON.parse(localStorage.getItem("workspace") || "null") ??
            // Tests written for one harness start on it (OpenCode is the app default).
            (w.seedEngine ? { version: 1, settings: { engine: w.seedEngine } } : null)
          );
        if (cmd === "save_state") {
          localStorage.setItem("workspace", JSON.stringify(a.state));
          return;
        }
        if (cmd === "list_models")
          return (
            w.modelCatalog?.(a.provider.id) ??
            w.models ?? [{ id: "fixture-model", name: "Fixture model", context: 131072 }]
          );
        if (cmd === "open_session_window") {
          w.openedWindow = a;
          return;
        }
        if (cmd === "browser_control") {
          (w.browserCalls ||= []).push(a);
          if (a.operation === "navigate" && !/^https?:\/\//.test(a.address)) return { error: "Only HTTP or HTTPS." };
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
          if (w.delayMic) await new Promise((resolve) => (w.resolveMic = resolve));
          if (w.micError) throw w.micError;
          if (w.recordingStarted) throw "A recording is already in progress.";
          w.recordingOwner = a?.owner;
          w.recordingStarted = true;
          return !!w.liveDictation;
        }
        if (cmd === "cancel_recording") {
          if (w.recordingOwner === a?.owner) w.recordingStarted = false;
          return;
        }
        if (cmd === "stop_recording") {
          if (w.recordingOwner !== a?.owner) throw "Start a recording before transcribing.";
          w.recordingStarted = false;
          if (w.delayTranscript) await new Promise((resolve) => (w.resolveTranscript = resolve));
          return w.transcript ?? "Make a coding plan";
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
              {
                id: "kit@market",
                name: "kit",
                marketplace: "market",
                version: "1.0.0",
                description: "Project kit",
                enabled: true,
                skills: 1,
                commands: 0,
                agents: 0,
                mcpServers: [],
                hooks: false,
              },
              {
                id: "off@market",
                name: "dormant",
                marketplace: "market",
                version: "0.1.0",
                description: "Disabled plugin",
                enabled: false,
                skills: 2,
                commands: 1,
                agents: 0,
                mcpServers: ["db"],
                hooks: true,
              },
            ],
            mcpServers: [],
            model: "opus",
          };
        if (cmd === "claude_context") {
          (w.contextAsked ||= []).push(a);
          if (!w.contextReport) throw "Claude Code didn't report its context.";
          return w.contextReport;
        }
        if (cmd === "claude_auth") return w.claudeAuth ?? { loggedIn: true, authMethod: "claude.ai" };
        if (cmd === "user_name") return "Ada";
        if (cmd === "set_claude_plugin") {
          w.pluginToggle = a;
          return;
        }
        if (cmd === "plugin_market") {
          w.marketLoads = (w.marketLoads ?? 0) + 1;
          return {
            marketplaces: [
              { tool: "claude", name: "claude-plugins-official" },
              { tool: "codex", name: "openai-curated" },
            ],
            plugins: [
              {
                id: "code-review@claude-plugins-official",
                tool: "claude",
                marketplace: "claude-plugins-official",
                name: "code-review",
                description: "Review pull requests with several agents",
                category: "development",
                developer: "Anthropic",
                installed: false,
              },
              {
                id: "github@claude-plugins-official",
                tool: "claude",
                marketplace: "claude-plugins-official",
                name: "github",
                description: "Work with GitHub issues and pull requests",
                category: "development",
                developer: "GitHub",
                installed: true,
              },
              {
                id: "linear@openai-curated",
                tool: "codex",
                marketplace: "openai-curated",
                name: "Linear",
                description: "Find and reference issues and projects.",
                category: "Productivity",
                developer: "OpenAI",
                brandColor: "#5E6AD2",
                installed: false,
              },
            ],
            skills: [
              {
                id: "/m/plugins/review/skills/check/SKILL.md",
                name: "check-diff",
                description: "Check a diff for bugs",
                plugin: "code-review",
                tool: "claude",
                marketplace: "claude-plugins-official",
              },
              {
                id: "/m/plugins/linear/skills/linear/SKILL.md",
                name: "linear",
                description: "Triage Linear issues",
                plugin: "Linear",
                tool: "codex",
                marketplace: "openai-curated",
              },
            ],
          };
        }
        if (cmd === "market_plugin") {
          (w.marketCalls ||= []).push(a);
          if (w.marketError) throw w.marketError;
          return;
        }
        if (cmd === "market_skill") return "---\nname: check-diff\n---\nLook for bugs in " + a.path;
        if (cmd === "refresh_market") return;
        if (cmd === "codex_pets") return [];
        if (cmd === "codex_auth") return { loggedIn: true, authMethod: "chatgpt" };
        if (cmd === "opencode_models")
          return [
            { id: "opencode/big-pickle", name: "big-pickle", provider: "opencode", free: true },
            {
              id: "opencode/deepseek-v4.1-flash-free",
              name: "deepseek-v4.1-flash-free",
              provider: "opencode",
              free: true,
            },
          ];
        if (cmd === "agent_turn" && a.turn.engine === "ditto") {
          // Ditto Code: a permission card, a step, then the reply.
          w.agentTurn = a.turn;
          const cb = callbacks.get(a.events.id)!;
          let index = 0;
          const push = (message: unknown) => cb({ index: index++, message });
          push({ activity: "Ditto Code on Pi", session: "pi_1", init: { model: a.turn.model } });
          push({ activity: "Read hello.txt" });
          if (a.turn.permissionMode === "manual") {
            w.dittoAsk = new Promise((done) => (w.dittoDecide = done));
            push({ approval: { id: "ask1", name: "Ran npm test", input: { command: "npm test" } } });
            await w.dittoAsk;
          }
          push({ text: "Ditto Code finished." });
          push({ cost: { usd: 0, turns: 1, input: 2700, output: 40, context: 2740, durationMs: 900 } });
          push({ complete: true });
          return;
        }
        if (cmd === "agent_decision" && w.dittoDecide) {
          w.dittoDecision = a;
          w.dittoDecide();
          w.dittoDecide = undefined;
          return;
        }
        if (cmd === "agent_turn" && a.turn.engine === "opencode" && String(a.turn.prompt).includes("Hit the limit")) {
          // OpenCode's free tier running out mid-session: the turn fails with its message.
          const cb = callbacks.get(a.events.id)!;
          cb({ index: 0, message: { activity: "Read hello.txt" } });
          await new Promise((done) => setTimeout(done, 1500));
          throw "Internal error: Free usage limit reached. Connect a provider or subscribe to OpenCode Go to keep going, or switch models.";
        }
        if (cmd === "agent_turn" && a.turn.engine === "opencode" && String(a.turn.prompt).includes("Keep working")) {
          // A long task that runs until it is stopped, for Background tasks and queueing.
          const cb = callbacks.get(a.events.id)!;
          cb({ index: 0, message: { activity: "Read hello.txt" } });
          await new Promise<void>((done) => (w.stopTurn = done));
          cb({ index: 1, message: { error: "Stopped" } });
          cb({ index: 2, message: { complete: true } });
          return;
        }
        if (cmd === "agent_turn" && a.turn.engine === "opencode" && String(a.turn.prompt).includes("Tidy the readme")) {
          const cb = callbacks.get(a.events.id)!;
          cb({
            index: 0,
            message: {
              text:
                "I tidied the readme.\n\n```next\n" +
                JSON.stringify({
                  recap: "The readme is tidied. Nothing is committed.",
                  ask: "Commit the readme?",
                  actions: ["Commit it", "Not now"],
                }) +
                "\n```",
            },
          });
          cb({ index: 1, message: { complete: true } });
          return;
        }
        if (cmd === "agent_turn" && a.turn.engine === "opencode" && String(a.turn.prompt).includes("test command")) {
          const cb = callbacks.get(a.events.id)!;
          cb({ index: 0, message: { text: "Run this:\n\n```bash\nnpm test\n```" } });
          cb({ index: 1, message: { complete: true } });
          return;
        }
        if (cmd === "agent_turn" && a.turn.engine === "opencode" && String(a.turn.prompt).includes("Goal")) {
          // /goal: not met on the first turn, met on the next.
          w.goalTurns = (w.goalTurns ?? 0) + 1;
          const cb = callbacks.get(a.events.id)!;
          cb({ index: 0, message: { text: w.goalTurns === 1 ? "Half way there." : "All done.\n\nGOAL MET" } });
          cb({ index: 1, message: { complete: true } });
          return;
        }
        if (cmd === "agent_turn" && a.turn.engine === "opencode") {
          w.agentTurn = a.turn;
          const cb = callbacks.get(a.events.id)!;
          let index = 0;
          const push = (message: unknown) => cb({ index: index++, message });
          push({ activity: "OpenCode 2.3.0" });
          push({ session: "ses_1", init: { model: a.turn.model } });
          push({ reasoning: "Drafting the paw icon" });
          push({ activity: "Edit · hello.txt" });
          push({ text: "done" });
          push({
            cost: {
              usd: 0,
              turns: 1,
              input: 31009,
              output: 240,
              cacheRead: 13440,
              context: 10476,
              contextWindow: 200000,
              durationMs: 8594,
            },
          });
          push({ complete: true });
          return;
        }
        if (cmd === "harness_setup")
          return (
            w.harnessSetup ?? {
              claude: { version: "2.1.337 (Claude Code)", loggedIn: true },
              codex: { version: null, loggedIn: false },
              opencode: { version: "2.3.0", loggedIn: true },
            }
          );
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
                id: "chrome@openai-bundled",
                name: "Chrome",
                marketplace: "openai-bundled",
                version: "1.0",
                description: "Use Chrome",
                developer: "OpenAI",
                enabled: true,
                skills: 2,
                mcpServers: 1,
                logo: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnLz4=",
              },
              {
                id: "codex-app-tools@openai-bundled",
                name: "codex-app-tools",
                marketplace: "openai-bundled",
                version: "26.1",
                description: "Provides Codex desktop app tools",
                developer: "OpenAI",
                enabled: true,
                skills: 1,
                mcpServers: 1,
              },
              {
                id: "canva@openai-curated",
                name: "Canva",
                marketplace: "openai-curated",
                version: "1.0",
                description: "Design with Canva",
                developer: "Canva",
                authorUrl: "https://www.canva.com",
                enabled: false,
                skills: 0,
                mcpServers: 1,
              },
              {
                id: "iki@iki",
                name: "Iki",
                marketplace: "iki",
                version: "0.5",
                description: "",
                developer: "Zeikar",
                authorUrl: "https://github.com/zeikar",
                enabled: false,
                skills: 0,
                mcpServers: 0,
              },
            ],
          };
        if (cmd === "harness_status") return { codex: "/fixture/codex", claude: "/fixture/claude" };
        if (cmd === "pick_project") return "/sample/workspace";
        if (cmd === "new_project") return "/Documents/Ditto/" + a.name;
        // Folders whose name contains "gone" were moved or deleted; "/sample/workspace" is a repository.
        if (cmd === "folder_kinds")
          return (a.paths as string[]).map((v) =>
            v.includes("gone") ? "missing" : v === "/sample/workspace" ? "git" : "folder",
          );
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
        if (cmd === "web_search") {
          (w.webCalls ||= []).push(["search", a.query]);
          return [{ title: "Kokoro news", url: "https://kokoro.example/news", snippet: "British voices arrive." }];
        }
        if (cmd === "fetch_page") {
          (w.webCalls ||= []).push(["fetch", a.url]);
          return { url: a.url, title: "Kokoro news", text: "This year Kokoro added British English voices." };
        }
        if (cmd === "has_search_key") return !!w.searchKey;
        if (cmd === "set_search_key") {
          w.searchKey = a.key;
          return null;
        }
        if (cmd === "git_checkpoint") return w.noGit ? null : "abc1234def";
        if (cmd === "git_turn_changes") {
          (w.turnChangesAsked ||= []).push([a.from, a.to]);
          return w.turnChanges ?? [];
        }
        if (cmd === "git_restore") {
          (w.restored ||= []).push(a.tree);
          return 3;
        }
        if (cmd === "git_info") {
          if (w.gitError) throw w.gitError;
          return (w.git ||= {
            branch: "main",
            default_branch: "main",
            upstream: "origin/main",
            ahead: 0,
            behind: 0,
            changes: 1,
            remote: true,
            gh: true,
            pr: null,
          });
        }
        if (cmd === "git_commit") {
          (w.gitCalls ||= []).push(["commit", a]);
          if (a.branch) Object.assign(w.git, { branch: a.branch, upstream: null });
          Object.assign(w.git, { changes: 0, ahead: w.git.ahead + 1 });
          return "abc1234";
        }
        if (cmd === "git_push") {
          (w.gitCalls ||= []).push(["push", a]);
          Object.assign(w.git, { ahead: 0, upstream: "origin/" + w.git.branch });
          return null;
        }
        if (cmd === "git_create_pr") {
          (w.gitCalls ||= []).push(["pr", a]);
          Object.assign(w.git, { ahead: 0, upstream: "origin/" + w.git.branch });
          w.git.pr = {
            number: 42,
            url: "https://github.com/ada/site/pull/42",
            title: a.title,
            state: "OPEN",
            draft: a.draft,
            checks: { passed: 2, failed: 0, pending: 1 },
          };
          return w.git.pr.url;
        }
        if (cmd === "git_pr_feedback") {
          (w.gitCalls ||= []).push(["feedback", a]);
          return a.kind === "checks"
            ? "# Failing checks on pull request #42\n\n## test (failure)\n```\nexpected 2, got 3\n```"
            : "# Review comments on pull request #42\n\n## ada on src/app.ts:4\nRename this.";
        }
        if (cmd === "git_diff" && w.noGit) throw "fatal: not a git repository (or any of the parent directories): .git";
        if (cmd === "git_diff")
          return " M welcome.txt\ndiff --git a/welcome.txt b/welcome.txt\n--- a/welcome.txt\n+++ b/welcome.txt\n@@ -1 +1,2 @@\n-Hi\n+Hello, Ditto!\n+Welcome";
        if (cmd === "project_files") return ["welcome.txt"];
        if (cmd === "read_file" && a.path === ".claude/launch.json") return w.launchJson ?? null;
        if (cmd === "read_file") return "Original\n";
        if (cmd === "apply_edit") {
          w.applied = a;
          return;
        }
        if (cmd === "float_pet") {
          w.activePet = a.kind;
          return;
        }
        if (cmd === "pet_choose") {
          w.desktopPetChoice = a.kind;
          w.fire("pet-kind", a.kind);
          return;
        }
        if (cmd === "pet_open_settings") {
          w.openedPetSettings = true;
          return;
        }
        if (["pet_reset_position", "pet_remember_position", "pet_hide"].includes(cmd)) {
          (w.petWindowCalls ||= []).push(cmd);
          return;
        }
        if (cmd === "pet_move") {
          w.petMoveDirection = a.direction;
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
          if (a.turn.inference === "account") {
            const now = Math.floor(Date.now() / 1000);
            push({
              planLimits: {
                unifiedWindows: {
                  five_hour: { utilization: 0.6, resetsAt: now + 3600 },
                  seven_day: { utilization: 0.22, resetsAt: now + 4 * 86400 },
                },
              },
            });
          }
          push({ text: "Done on the custom model." });
          push({
            cost: {
              usd: 0,
              turns: 2,
              input: 11800,
              output: 200,
              cacheRead: 9000,
              cacheWrite: 2000,
              context: 12000,
              contextWindow: 200000,
              maxOutput: 32000,
              model: a.turn.model,
              durationMs: 3000,
            },
          });
          push({ complete: true });
          return;
        }
        if (cmd === "agent_turn" && a.turn.engine === "claude") {
          w.agentTurn = a.turn;
          const cb = callbacks.get(a.events.id)!;
          let index = 0;
          const push = (message: unknown) => cb({ index: index++, message });
          push({
            session: "claude-session",
            init: { model: "claude-opus-5-5", slashCommands: ["compact", "tidy", "from-init"] },
            activity: "Claude Code 2.1 · claude-opus-5-5",
          });
          push({
            todos: [
              { content: "Read the notes", status: "completed" },
              { content: "Write summary.md", status: "in_progress", activeForm: "Writing summary.md" },
            ],
          });
          push({ text: "Reading the notes first." });
          push({ activity: "Read · notes.md" });
          push({ activity: "Bash · List the folder" });
          push({ text: "Reading the notes first.\n\nNow writing the summary." });
          push({ activity: "Write · summary.md" });
          push({
            approval: {
              id: "ask-1",
              name: "AskUserQuestion",
              input: {
                questions: [
                  {
                    question: "Which format?",
                    header: "Format",
                    options: [{ label: "Markdown", description: "A .md file" }, { label: "CSV" }],
                  },
                ],
              },
            },
          });
          const stopped = await new Promise<boolean>((resolve) => {
            w.allowTool = () => resolve(false);
            w.stopTurn = () => resolve(true);
          });
          if (stopped) {
            push({ complete: true });
            return;
          }
          push({ text: "Reading the notes first.\n\nNow writing the summary.\n\nSummary written." });
          push({
            cost: {
              usd: 0.0123,
              turns: 3,
              input: 900,
              output: 100,
              durationMs: 4000,
              ...(w.ctxUsed ? { context: w.ctxUsed, contextWindow: w.ctxWindow, model: "claude-opus-5-5" } : {}),
            },
          });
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
          cb({
            index: 2,
            message: {
              text: String(a.turn.prompt).includes("I write in British English")
                ? "Codex finished.\n<remember>Writes in British English</remember>"
                : "Codex finished.",
            },
          });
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
        if (cmd === "mcp") {
          (w.mcpCalls ||= []).push({ url: a.server.url, auth: a.server.auth, tool: a.tool, arguments: a.arguments });
          if (a.server.url && w.mcpFail) throw Error(w.mcpFail);
          if (a.server.auth === "oauth" && !(w.signedIn ?? []).includes(a.server.id))
            throw Error("This connector needs you to sign in.");
          if (!a.tool)
            return {
              tools: [
                { name: "get_me", description: "Your GitHub profile", inputSchema: { type: "object", properties: {} } },
                {
                  name: "search_issues",
                  description: "Search issues",
                  inputSchema: { type: "object", properties: {} },
                },
              ],
            };
          return { content: [{ type: "text", text: JSON.stringify({ login: "octo-fixture" }) }] };
        }
        if (cmd === "pick_extension")
          return {
            path: "/fixture/notes.mcpb",
            name: "notes",
            displayName: "Notes",
            version: "1.0.0",
            description: "Search your notes folder",
            author: "Ada",
            icon: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnLz4=",
            fields: [
              {
                key: "key",
                title: "API key",
                description: "",
                type: "string",
                required: true,
                sensitive: true,
                default: null,
              },
              {
                key: "folder",
                title: "Folder",
                description: "Where your notes are",
                type: "directory",
                required: false,
                sensitive: false,
                default: "${HOME}/Notes",
              },
            ],
          };
        if (cmd === "install_extension") {
          (w.installs ||= []).push(a);
          if (!a.values.key) throw Error("Fill in API key.");
          return {
            name: "Notes",
            command: "/fixture/extensions/notes/server",
            args: ["${user_config.folder}"],
            env: { NOTES_KEY: "${user_config.key}" },
            extension: "notes",
          };
        }
        if (cmd === "connector_sign_in") {
          (w.signIns ||= []).push(a.url);
          if (w.signInFail) throw Error(w.signInFail);
          (w.signedIn ||= []).push(a.id);
          return;
        }
        if (cmd === "set_connector_token") {
          (w.tokens ||= []).push(a);
          return;
        }
        if (cmd === "agent_decision") {
          w.decision = a;
          w.allowTool();
          return;
        }
        if (cmd === "chat") {
          w.chats = [...(w.chats ?? []), a.body.messages.map((m: any) => m.content)];
          (w.chatModels ||= []).push(a.body.model);
          (w.chatProviders ||= []).push(a.provider.id);
          (w.chatBodies ||= []).push(a.body);
          const cb = callbacks.get(a.events.id)!;
          let index = 0;
          const push = (message: unknown) => cb({ index: index++, message });
          if (String(a.body.messages[0].content).includes("companion inside Ditto")) {
            // The companion: tests script its replies with window.duoReply(lastMessage).
            const last = String(a.body.messages.at(-1).content);
            (w.duoAsks ||= []).push({ last, system: a.body.messages[0].content });
            if (
              last === "Look up the release checklist" &&
              a.body.tools?.some((t: any) => t.function.name === "mcp__Fixture__search_issues")
            ) {
              push({
                choices: [
                  {
                    delta: {
                      tool_calls: [
                        {
                          index: 0,
                          id: "release-checklist",
                          function: { name: "mcp__Fixture__search_issues", arguments: '{"query":"release checklist"}' },
                        },
                      ],
                    },
                  },
                ],
              });
              push({ ditto_complete: true });
              cb({ index, end: true });
              return;
            }
            const reply: string =
              typeof w.duoReply === "function"
                ? w.duoReply(last, a.body)
                : last.startsWith("[check-in]")
                  ? "NOTHING"
                  : last.startsWith("[briefing]")
                    ? 'Good morning! One thing matters today.\n<duo-task title="Review the launch post" important="yes">It goes out Friday.</duo-task>'
                    : "Got it: " + last;
            // Two chunks, so a tag can arrive half-written mid-stream.
            const cut = Math.floor(reply.length / 2);
            push({ choices: [{ delta: { content: reply.slice(0, cut) } }] });
            await new Promise((r) => setTimeout(r, w.duoDelay ?? 60));
            push({ choices: [{ delta: { content: reply.slice(cut) } }] });
            push({ ditto_complete: true });
            cb({ index, end: true });
            return;
          }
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
          } else if (
            a.body.tools?.some((t: any) => t.function.name === "web_search") &&
            a.body.messages.findLast((m: any) => m.role === "user")?.content === "What changed in Kokoro this year?"
          ) {
            // Search, then read the top result, then answer with a citation.
            const steps = a.body.messages.filter((m: any) => m.role === "tool").length;
            if (steps === 0)
              push({
                choices: [
                  {
                    delta: {
                      tool_calls: [
                        {
                          index: 0,
                          id: "s1",
                          function: { name: "web_search", arguments: '{"query":"Kokoro TTS 2026"}' },
                        },
                      ],
                    },
                  },
                ],
              });
            else if (steps === 1)
              push({
                choices: [
                  {
                    delta: {
                      tool_calls: [
                        {
                          index: 0,
                          id: "f1",
                          function: { name: "fetch_page", arguments: '{"url":"https://kokoro.example/news"}' },
                        },
                      ],
                    },
                  },
                ],
              });
            else
              push({
                choices: [
                  {
                    delta: {
                      content:
                        "Kokoro added British voices [1].\n\n**Sources**\n\n1. [Kokoro news](https://kokoro.example/news)",
                    },
                  },
                ],
              });
          } else if (
            a.body.tools?.some((t: any) => t.function.name === "mcp__GitHub__get_me") &&
            a.body.messages.findLast((m: any) => m.role === "user")?.content === "Who am I on GitHub?"
          ) {
            // Only a result for this question counts, not one from an earlier turn.
            const lastUser = a.body.messages.findLastIndex((m: any) => m.role === "user");
            const result = a.body.messages.slice(lastUser).findLast((m: any) => m.role === "tool");
            if (!result)
              push({
                choices: [
                  {
                    delta: {
                      tool_calls: [{ index: 0, id: "gh1", function: { name: "mcp__GitHub__get_me", arguments: "{}" } }],
                    },
                  },
                ],
              });
            else
              push({
                choices: [
                  {
                    delta: {
                      content: result.content.includes("octo-fixture")
                        ? "You're signed in as octo-fixture."
                        : "I couldn't check: " + result.content,
                    },
                  },
                ],
              });
          } else if (String(a.body.messages[0].content).startsWith("You design tiny pixel-art pets")) {
            // Settings → Create a pet: answer with a design (wrapped in prose, as models do).
            const content = a.body.messages.at(-1).content;
            const text = typeof content === "string" ? content : content[0].text;
            (w.petRequests ||= []).push({ text, image: Array.isArray(content) });
            if (text.includes("nonsense")) push({ choices: [{ delta: { content: "I can't draw that, sorry." } }] });
            else {
              const changed = text.includes("Change this") && text.includes("crown");
              const design = {
                name: "Pip",
                body: changed ? "#e08a3c" : "#8e8e9a",
                belly: "#e6e3ea",
                marking: "#5b5b66",
                accent: "#c98b9a",
                eye: "#222222",
                outline: "#33333d",
                ears: "round",
                tail: "fluffy",
                markings: "stripes",
                accessory: changed ? "crown" : "glasses",
                accessoryColor: changed ? "#f2c94c" : "#2f6f4f",
                extra: "ignored",
              };
              push({
                choices: [{ delta: { content: "Here's your pet!\n```json\n" + JSON.stringify(design) + "\n```" } }],
              });
            }
          } else if (a.body.messages.at(-1).content === "Cut off midway") {
            push({ choices: [{ delta: { content: "The first half of the answer, " } }] });
            throw Error("Connection reset");
          } else if (String(a.body.messages.at(-1).content).startsWith("Your previous reply was cut off")) {
            push({ choices: [{ delta: { content: "and the second half." } }] });
          } else if (a.body.messages.at(-1).content === "I write in British English") {
            push({ choices: [{ delta: { content: "Noted, I'll use British spelling.\n<remem" } }] });
            push({ choices: [{ delta: { content: "ber>Writes in British English</remember>" } }] });
          } else if (a.body.messages.at(-1).content === "Draw the flow") {
            push({
              choices: [
                {
                  delta: {
                    content:
                      "Your key sk-or-v1-abcdefghijklmnopqrstuvwx1234 is set.\n\n```mermaid\nflowchart LR\n  Ask --> Plan --> Ship\n```\n\n```bash\nexport KEY=sk-or-v1-abcdefghijklmnopqrstuvwx1234\necho done\n```",
                  },
                },
              ],
            });
          } else if (a.body.messages.at(-1).content === "Count for a long time") {
            // Streams until stopped; Stop rejects the call, as the Rust side does.
            await new Promise<void>((resolve, reject) => {
              let n = 0;
              const tick = setInterval(() => push({ choices: [{ delta: { content: ++n + " " } }] }), 50);
              w.stopTurn = () => {
                clearInterval(tick);
                reject(new Error("Stopped"));
              };
              setTimeout(() => {
                clearInterval(tick);
                resolve();
              }, 20000);
            });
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
                    content: 'Here is the greeting.\n\n```python\nprint("Hello, Ditto!")\n```',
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

/** Opens Settings the way Claude does from the keyboard: ⌘, from the app menu. */
export async function openSettings(page: Page) {
  await page.evaluate(() => (window as any).fire("menu-action", { id: "settings", to: "main" }));
}
