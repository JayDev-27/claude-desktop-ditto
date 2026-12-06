<div align="center">
<img src="src-tauri/icons/icon.png" width="80" alt="Ditto icon">

# Ditto

A macOS workspace for chatting with any model and coding with the real Claude Code, Codex and OpenCode harnesses.

[Quick start](#quick-start) · [Claude Code vs Codex](#claude-code-vs-codex-benchmark) · [Model connections](#model-connections) · [Feature coverage](docs/coverage.md) · [Research](docs/research.md)
</div>

<img src="docs/images/code-home.png" width="100%" alt="Ditto Code homepage with recent local projects, session instructions and the Codex composer">

## Working in Ditto

- **Chat** with a streaming model, attach text or images, search history, pin conversations and export Markdown. Text and code artifacts are available from the sidebar.
- **Code** with OpenAI's Codex App Server. The desktop client starts and resumes native harness sessions, displays streamed messages and sends approval decisions back to Codex. When the Codex CLI is signed in (ChatGPT or an API key), Ditto uses that login and its models, as the terminal does; otherwise the custom model you select in Ditto supplies inference.
- **Code** with [OpenCode](https://github.com/anomalyco/opencode), including its free models. Ditto drives the installed `opencode` CLI over the Agent Client Protocol (`opencode acp`): replies and thinking stream in, each tool step shows in the transcript, permission requests appear as cards, Plan and Build modes follow the permission mode, and sessions resume. The model button lists OpenCode's own models with the free ones (Big Pickle, DeepSeek V4.1 Flash Free, Nemotron 3.5 and others) under **Free models**; no account is needed for them. OpenCode keeps those free models for its own client, so Ditto only uses them through the OpenCode harness, never through its own HTTP calls. Custom models from Ditto's providers work too, through the gateway.
- **Install and sign in from Ditto.** Settings → Code shows whether Claude Code, Codex and OpenCode are installed and signed in. **Install** runs the vendor's official installer (`curl -fsSL https://claude.ai/install.sh | bash` for Claude Code, `curl -fsSL https://chatgpt.com/codex/install.sh | sh` for Codex, `curl -fsSL https://opencode.ai/install | bash` for OpenCode) and **Sign in** opens each CLI's own browser sign-in. Ditto does not ship either CLI inside the app: Claude Code is proprietary and can't be redistributed, and the Codex binaries alone are about 400 MB; installed this way, both keep updating themselves.
- **One model menu for both harnesses.** In Code, the model button lists the models of your signed-in account (Opus, Sonnet and Haiku for Claude Code; GPT-6.2-Sol, GPT-6.2-Astra and the rest of Codex's list for Codex) and, below them, custom models from any provider you added in Ditto. Picking a custom model routes that harness through Ditto's provider gateway; picking an account model goes back to the CLI's own login.
- **Usage and context window.** In Code, the gauge next to the composer fills as the session's context fills, and its dialog shows tokens in the context window out of the model's window (for example 10,476 / 200,000 · 5%), plus session input, cache reads and writes, output, time and cost. For a custom model the window comes from the provider's catalog, since Claude Code would otherwise assume 200,000.
- **Each mode keeps its own sessions.** Chat, Cowork and Code each list only their own sessions in the sidebar, so opening a session from Code never switches you to Chat, even when a chat uses the same project folder. A chat with a project folder sends the folder's text files to the model as context.
- **Plugins and skills from both CLIs.** The Plugins page has Claude Code and Codex tabs listing every installed plugin and personal skill. Plugins show their real logos: the image the plugin ships (Codex's Chrome, Documents, PDF, Spreadsheets and other plugins include theirs), the Claude mark for Anthropic's official marketplace (from Simple Icons, CC0), or the author's GitHub avatar.
- **Claude Code** is the default Code harness. Ditto runs the installed Claude Code CLI with your user, project and local settings, so your skills, plugins, hooks, custom slash commands, `CLAUDE.md` and MCP servers load as they do in the terminal. Type `/` in the composer to pick a built-in command, skill or plugin command. Claude Code's built-ins are all there: prompt commands such as `/compact`, `/init` and `/review` go to Claude Code, and the ones that open a menu or pane (`/model`, `/effort`, `/permissions`, `/plan`, `/mcp`, `/memory`, `/resume`, `/fork`, `/rename`, `/export`, `/copy`, `/status` and more) run in the app. `/btw <question>` answers a side question in a card above the composer from a forked session, without adding it to the conversation. Permission modes (Manual, Accept edits, Plan, Auto, and Bypass once allowed in Settings → Claude Code), model and effort, question and plan-approval cards, task lists and per-turn cost are shown in the session. There is no sign-in step: inference uses your existing Claude Code login when the CLI has one, otherwise the provider you configured in Ditto (any OpenAI- or Anthropic-compatible endpoint, including free OpenRouter models).
- **Sessions work like Claude Desktop.** Right-click a session (or use its … button or the title menu) to pin, rename inline, mark unread, switch transcript view, fork, copy, export, open the folder in Finder or Terminal, archive or delete it. Sessions that finish in the background get an unread dot and an optional macOS notification. **View all** opens your chat history with search, multi-select, archive, delete and an Archived tab. Split view (⌥-click or Open in → Split view) shows a second session beside the current one, and Open in → New window (⌘-click) gives a session its own window. Replies have no name or model header: while one is in progress the Ditto mark animates below it, changing motion every couple of seconds, and the latest reply keeps a still mark beside its copy and retry buttons. In Claude Code sessions, tool calls appear inline where they happened ("Read a file, ran a command", expandable), between the text before and after them. The composer shows short model names ("Nemotron 3 Ultra 550b", "Opus 5.5"). The traffic lights sit inset in the title row with the sidebar, back, forward and mode buttons, and that row stays when the sidebar is collapsed. Replies stream in smoothly at a steady pace rather than in network-sized jumps, and chat answers use Source Serif 4 and the interface Figtree, the closest open fonts to Claude's proprietary Anthropic Serif and Anthropic Sans. Reasoning shows as "Thinking" with a timer and a peek at the latest thought, then "Thought for Ns", which you can expand. Messages can be copied, edited (the reply is regenerated) and retried; a reply that stopped partway shows **Continue**, which keeps the text and picks up where it stopped. Chat has Claude's incognito ghost (incognito chats are never saved or shown in history), and new chats start with no project: the **Project or folder** button under the composer searches projects, creates a new one in Documents/Ditto or adds a folder. Right-click a project folder in the sidebar to start a session, show it in Finder or Terminal, or remove it (its sessions are archived or deleted; files stay on disk). Chat, Cowork and Code each keep their own sessions: switching mode opens that mode's new session.
- **Account:** the button at the bottom of the sidebar shows your photo or initials and opens a menu (Settings, Account, Usage, Help, providers and companions). Settings → Account keeps your photo, full name, what Ditto calls you and your work. Settings → Code chooses the coding harness, Claude Code by default or Codex; the composer has no harness button. While Claude Code works, the reply shows a spinner word with elapsed time and "esc to interrupt". Only one copy of Ditto runs at a time, so two copies can't overwrite each other's chats, and a save that would drop sessions first keeps a backup in `backups/`. Drag the terminal's top edge to resize it.
- **Composer:** the + menu adds files or photos, folders, skills, plugins, connectors and slash commands; drop or paste files and images; type `@` in Code to mention project files. Permission mode and model/effort are dropdown menus. Press ⌘/ for every keyboard shortcut (⌘W, ⌘⇧[ and ], ⌃Tab, ⌘⇧M/I/E, ⌘⇧D, ⌘⇧B, ⌃`, ⌘\, ⌃O, Esc).
- **Cowork** runs tasks on Claude Code in a folder you pick, with starter tasks and a side panel for progress, files Claude touched and active plugins.
- **Choose a harness** in Settings → Code. Claude Code + Codex starts the installed Claude Code CLI and registers a local MCP tool that delegates read-only investigation to the actual Codex CLI. Direct model mode offers individually reviewed file reads and diffs.
- **Open a project** to inspect files, review Git changes, start a local terminal, edit project instructions or launch a session in a detached worktree. Settings → Appearance switches between Claude Desktop and Codex Desktop code layouts.
- **Extend the workspace** with local SKILL.md folders, supported plugin manifests and stdio MCP tools. Schedule recurring prompts while the app is running.
- **Choose a companion** in Settings → Mini & Pets. Select an included character, import a Codex pet atlas (v1 8×9 or v2 8×11, 192×208 cells) or import pets hatched in Codex from `~/.codex/pets`. Pets play the Codex state rows: idle, working, waiting for input, review when a turn finishes, failed, a jump when clicked and a wave on hover. The included characters also act out what Ditto is doing: they type on a laptop while Claude Code works, cook while a Chat or Cowork reply is coming, read a book when a turn finishes and fall asleep after 90 seconds idle. Settings → Mini & Pets has an animation preview. The floating companion is transparent, faces the direction you drag it, and shows a status bubble. Pop out the companion to see activity and start a quick chat.

## Claude Code vs Codex benchmark

Both harnesses work in Ditto. To compare them, [`bench/run.mjs`](bench/run.mjs) gives each one the same five coding tasks over the same protocols Ditto uses: Claude Code's stream-json and the Codex App Server's JSON-RPC. Every run starts in a fresh git copy, and a hidden check the agent never sees decides pass or fail. Each harness used its own login and default model, twice per task: 20 runs on 6 December 2026, Apple silicon, Claude Code 2.1.337, Codex CLI 0.174.0. Method and tasks: [`bench/README.md`](bench/README.md). Raw data: [`bench/results.json`](bench/results.json).

| | Claude Code | Codex |
|---|---|---|
| Model (CLI default, own login) | claude-opus-5-5 | gpt-6.2-astra |
| Tasks passed | **10/10** | **10/10** |
| Median time per task | **19.2 s** | **26.1 s** |
| Mean time per task | 21.5 s | 30.3 s |
| Total time, all 10 runs | 215 s | 303 s |
| Median time to first output | 2.5 s | 4.8 s |
| Mean tool calls per task | 2.3 | 7.8 |
| Mean input tokens per task | 136,743 | 115,829 |
| …of which cached | 81% | 92% |
| Mean output tokens per task | 1,239 | 984 |
| Mean lines changed per task | 22.8 | 17.1 |
| Reported cost per task | $0.254 (API-equivalent; billed to the subscription) | not reported (ChatGPT plan) |

| Task | Claude Code time (s) | Codex time (s) | Claude Code tools | Codex tools | Passed (Claude Code / Codex) |
|---|---|---|---|---|---|
| bugfix | 14.4 / 19.7 | 24.9 / 41.4 | 2 / 2 | 8 / 9 | 2/2 · 2/2 |
| cli | 26.6 / 32.3 | 39.5 / 50.0 | 2 / 2 | 7 / 6 | 2/2 · 2/2 |
| failing-test | 15.7 / 13.7 | 21.8 / 20.2 | 2 / 2 | 10 / 10 | 2/2 · 2/2 |
| feature | 18.7 / 18.4 | 25.7 / 26.5 | 2 / 2 | 6 / 7 | 2/2 · 2/2 |
| refactor | 33.0 / 22.2 | 30.7 / 22.3 | 3 / 4 | 9 / 6 | 2/2 · 2/2 |

**What the numbers say**

- **Correctness: a tie.** Both passed all 10 runs. These are everyday tasks: a bug fix, a new function, a three-file rename, a failing test and a small CLI. They don't separate the two on hard problems.
- **Speed: Claude Code.** Its median task took 19.2 s against 26.1 s for Codex, about 26% less. The first output arrived in 2.5 s against 4.8 s. Claude Code was faster on four of the five tasks; the refactor was a tie.
- **Working style.** Claude Code finished in about 2 tool calls per task, reading the file and then editing it. Codex worked through about 8 smaller shell steps per task, listing, reading, editing and re-running.
- **Tokens: Codex.** It read about 15% fewer input tokens per task, 92% of them from cache against 81%, and wrote about 20% fewer output tokens.
- **Cost.** Claude Code reports an API-equivalent cost of about $0.25 per task; on a Claude subscription it counts against your plan's usage limits rather than being billed. Codex on a ChatGPT plan reports no cost.

**How each harness works inside Ditto**

| | Claude Code | Codex |
|---|---|---|
| Uses the CLI's own login and models | Yes (Opus, Sonnet, Haiku) | Yes (GPT-6.2-Sol, GPT-6.2-Astra and others) |
| Custom models from Ditto's providers | Yes | Yes |
| Streaming text and reasoning | Yes | Yes |
| Tool steps shown inline | Yes, with summaries ("Read a file, ran a command") | Yes, as activity steps |
| Permission prompts in the app | Yes | Yes |
| Plan mode | Yes | Read-only sandbox |
| Your skills, plugins, hooks, slash commands, CLAUDE.md, MCP | Loaded and usable from `/` | Plugins and skills listed on the Plugins page |
| `/btw` side questions | Forked session | Separate plan-only turn |
| Per-turn cost | Yes | No |
| Session resume | Yes | Yes |

**Verdict.** On this run, Claude Code is the better default for Ditto. It was about a quarter faster per task, started output twice as fast, matched Codex on correctness, and Ditto uses more of it: skills, plugins, hooks, slash commands, `/btw` and permission modes. Pick Codex when you'd rather use a ChatGPT plan, or when token efficiency matters most. Both can also run on any custom model from Settings → Providers. Ten runs per harness is a small sample, and timings vary with server load, so rerun `node bench/run.mjs` to check the numbers on your own machine and plan.

## Quick start

On macOS, install Apple's command-line developer tools, Node.js 22.12 or newer, and a current stable Rust toolchain.

```sh
git clone https://github.com/JayDev-27/ditto-desktop.git
cd ditto-desktop
npm ci
npm run desktop
```

For local inference, start Ollama with an installed chat model. Open Settings → Providers, select Ollama and discover models. For coding sessions, open Settings → Code and press **Install** and **Sign in** for [Claude Code](https://code.claude.com/docs/en/overview) and/or [Codex](https://github.com/openai/codex), or install them yourself.

Build the macOS application with `npm run bundle`. The bundle is written to `src-tauri/target/release/bundle/macos/Ditto.app`. The release build has been exercised on Apple silicon.

## Model connections

| Connection | Direct chat | Coding harness |
| --- | --- | --- |
| Ollama, LM Studio | Local model discovery and Chat Completions | Requires the selected runtime and model to implement the harness protocol |
| OpenRouter, OpenRouter Free | Catalog selection and streaming | Codex uses Responses. Claude Code uses Messages. Free mode checks current catalog pricing and applies zero input and output price ceilings. |
| NVIDIA NIM, Gemini, DeepSeek, OpenCode | Provider presets and explicit model IDs | Availability depends on the endpoint and protocol |
| Custom endpoint | Configurable Chat Completions base URL and model | Compatible Messages or Responses gateway required |

API keys are stored in a private file readable only by your user (`~/Library/Application Support/dev.ditto.workspace/credentials.json`, mode 0600), like Claude Code's own credentials, so rebuilding the app never asks for your login password. Each harness receives a temporary loopback token. The gateway pins the selected upstream model. Conversation data is stored under the app's Application Support directory. Requests to a hosted provider include the conversation and context selected for that turn. Claude Code and Codex maintain their own local session records.

## Verification and scope

```sh
npm run build
npx playwright install chromium
npm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

Live verification used Ollama with Qwen and OpenRouter's free NVIDIA Nemotron Ultra route. A Codex App Server integration check asked the model to read a random marker from an isolated project and checked the returned value. A live Claude Code session connected the Codex MCP adapter, invoked the review tool and returned the isolated project marker. The renderer tests use a controlled native bridge. They run separately from live provider checks.

Ditto is an independent implementation. Feature coverage includes local chat, project work, skills, MCP, companion controls and scheduling while the app is open. Live voice, hosted VMs, vendor account sync and billing, team workspaces, marketplace entitlements and full artifact hosting remain open parity work. The [implementation plan](docs/plan.md) and [protocol research](docs/research.md) describe the boundaries.

## License

[MIT](LICENSE). External runtimes and providers retain their own licenses and access terms.

### Dictation and browser

In the Claude style Code layout, hold the microphone beside the composer and release to insert a local Whisper transcription into the draft. Ditto asks macOS for microphone access only when recording starts. The recording is stored temporarily and removed after transcription. Build the bundled, CPU-only Whisper command and model with `npm run prepare:voice`. For a source build, install CMake first with `brew install cmake`.

Open the side panel and choose Browser to add tabs, navigate HTTP or HTTPS pages, reload, and move back or forward. Each page runs in its own native WebKit view without access to Ditto's project file tools or harness commands. Cookies are shared by browser tabs for the current app session.

## Website and documentation

Run `npm run site:build` followed by `npm run site:preview` to preview the static site at `http://127.0.0.1:4173/claude-desktop-ditto/`. Edit the guides in `site/content/`. The GitHub Pages workflow publishes only the generated `site/dist/` directory.
