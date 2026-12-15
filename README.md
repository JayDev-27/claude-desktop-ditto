<div align="center">

<a href="#readme-top" id="readme-top"><img src="assets/readme/logo-animated.svg" width="132" alt="The Ditto mark: four peach pills that hop in turn on a dark card"></a>

# Ditto

**Chat with local or hosted models, run coding agents in your projects, and review their work in one macOS app.**

[![Download Ditto 0.1.0](https://img.shields.io/badge/download-v0.1.0-F2AA87?style=for-the-badge&logo=github&logoColor=22201E&labelColor=22201E)](https://github.com/JayDev-27/claude-desktop-ditto/releases/tag/v0.1.0)
[![macOS](https://img.shields.io/badge/macOS-Apple%20silicon-22201E?style=for-the-badge&logo=apple&logoColor=F2AA87)](#-quick-start)
[![Tauri 2](https://img.shields.io/badge/Tauri-2-22201E?style=for-the-badge&logo=tauri&logoColor=F2AA87)](https://tauri.app)
[![React + TypeScript](https://img.shields.io/badge/React-TypeScript-22201E?style=for-the-badge&logo=react&logoColor=F2AA87)](src)
[![Rust](https://img.shields.io/badge/Rust-backend-22201E?style=for-the-badge&logo=rust&logoColor=F2AA87)](src-tauri)
[![Benchmark: 30 runs across three harnesses](https://img.shields.io/badge/benchmark-30%2F30%20passed-22201E?style=for-the-badge&logoColor=F2AA87)](#-the-harness-showdown)
[![License: MIT](https://img.shields.io/badge/license-MIT-22201E?style=for-the-badge)](LICENSE)

[![CI](https://github.com/JayDev-27/claude-desktop-ditto/actions/workflows/ci.yml/badge.svg)](https://github.com/JayDev-27/claude-desktop-ditto/actions/workflows/ci.yml)
[![CodeQL](https://github.com/JayDev-27/claude-desktop-ditto/actions/workflows/codeql.yml/badge.svg)](https://github.com/JayDev-27/claude-desktop-ditto/actions/workflows/codeql.yml)
[![Playwright tests: 247](https://img.shields.io/badge/Playwright-247%20tests-2EAD33?logo=playwright&logoColor=white)](tests/desktop.spec.ts)
[![Code style: Prettier](https://img.shields.io/badge/code%20style-prettier-F7B93E?logo=prettier&logoColor=white)](.prettierrc.json)
[![Dependabot](https://img.shields.io/badge/Dependabot-enabled-025E8C?logo=dependabot&logoColor=white)](.github/dependabot.yml)

[**Download**](https://github.com/JayDev-27/claude-desktop-ditto/releases/download/v0.1.0/Ditto_0.1.0_aarch64.dmg) · [**Website**](https://jaydev-27.github.io/claude-desktop-ditto/) · [**Docs**](https://jaydev-27.github.io/claude-desktop-ditto/docs/) · [**Quick start**](#-quick-start) · [**Tour**](#-take-the-tour) · [**Benchmark**](#-the-harness-showdown) · [**Roadmap**](#%EF%B8%8F-roadmap) · [**Contributing**](CONTRIBUTING.md) · [**Coverage**](docs/coverage.md)

</div>

<br>

<p align="center">
  <img src="assets/readme/demo.gif" width="100%" alt="Typing a task into Ditto's Code mode: Claude Code reads src/cat.ts, edits it, runs npm test, ticks off its task list and ends with a recap box asking whether to commit">
</p>
<p align="center"><sub>A sample Code session: file edits, test output, a live task list, and the end-of-turn recap whose buttons answer the agent.</sub></p>

## ✨ Why Ditto?

| | |
|:--|:--|
| **Five coding harnesses** | Use OpenCode, Claude Code, Codex, DeepSeek Harness, or Ditto Code. Each session remembers its harness. |
| **Free models through OpenCode** | Install OpenCode, then choose **Free models** in the Code composer. That catalog can be used without an account. |
| **Connect your own models** | Choose Ollama, LM Studio, OpenRouter, NVIDIA NIM, Gemini, DeepSeek, or a compatible custom endpoint. Coding harness support depends on the provider and protocol. |
| **Review like a pro** | Comment on diff lines and send them to the chat as a review, restore code to before any message, and keep files, a browser tab and a terminal in the side panel. |
| **Recaps that ask** | Each working turn ends with a short recap of what changed. When the next move is yours, one question with buttons answers it. |
| **Cloud & Remote Control** | Run Code sessions on your SSH server or a GitHub Codespace, and steer a running session from your phone. |
| **Keep each project organized** | Chat and Code keep separate sessions. File them into your own sidebar sections, mark them done, Shift-click to act on several at once, and drag projects into the order you like. |
| **Voice & pixel pets** | On-device dictation, natural read-aloud voices, and a pet that types, cooks or naps as the workspace changes. Import a Codex pet atlas too. |

## 🎬 Take the tour

<table>
  <tr>
    <td width="50%"><img src="assets/readme/hero.png" alt="A finished Code session with tool steps, a code block, a completed task list and a recap box asking Commit this change? with Commit it and Not yet buttons"></td>
    <td width="50%"><img src="assets/readme/review-comments.png" alt="The same session with the Changes panel open on the diff of src/cat.ts and a comment pinned to line 2, ready to send to the chat"></td>
  </tr>
  <tr>
    <td align="center"><b>💻 Code</b><br><sub>Tool steps inline, a live task list and a recap box that asks</sub></td>
    <td align="center"><b>🔍 Review</b><br><sub>⌘⇧D opens the diff; comment on any line and send the review to the chat</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="assets/readme/opencode-models.png" alt="The OpenCode model menu listing free models, custom Ollama models and an Effort submenu"></td>
    <td width="50%"><img src="assets/readme/chat.png" alt="Chat mode with a serif reply containing a haiku about shipping on a Friday"></td>
  </tr>
  <tr>
    <td align="center"><b>🆓 Free models</b><br><sub>OpenCode's free lineup, your custom models and an Effort dial</sub></td>
    <td align="center"><b>💬 Chat</b><br><sub>Streaming replies in a reading serif, incognito, artifacts and projects</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="assets/readme/settings-harness.png" alt="Ditto Code settings with the harness picker and setup rows for Claude Code, Codex, OpenCode, DeepSeek Harness, and Ditto Code"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><b>⚙️ Coding harnesses</b><br><sub>Choose a runtime in Settings → Code and install the CLI you want to use</sub></td>
  </tr>
</table>

## 🌐 Website

<p align="center">
  <a href="https://jaydev-27.github.io/claude-desktop-ditto/"><img src="assets/readme/website-workshop.gif" width="100%" alt="Ditto's pixel-art homepage: a blocky Your models. Your workspace. headline over a three.js room of voxel cats, whose rugs and lamps light up as the pointer sweeps across"></a>
</p>

The homepage is a pixel-art world drawn live in three.js. Eleven blocky voxel cats cook, read, nap, write code and water plants in a cosy room. Move the mouse and the rugs, lamps and the pixel grid behind the page light up in colour; click a cat to hear it meow and say hello. Further down, **What’s new in source** introduces Ditto Duet, Explore and the rest of what’s landed since 0.1.0, and at the very bottom five cats sit on a voxel DITTO wordmark that ripples as you hover.

<details>
<summary><b>Mobile preview and local build</b></summary>

<p align="center">
  <a href="https://jaydev-27.github.io/claude-desktop-ditto/"><img src="assets/readme/website-mobile.webp" width="340" alt="Ditto's homepage on a phone: the pixel headline, the download buttons and a cropped view of the voxel cat room"></a>
</p>

```sh
npm run site:build
npm run site:preview
```

The preview is available at `http://127.0.0.1:4173/claude-desktop-ditto/`. GitHub Pages publishes the site from `site/dist/`. For installation and model setup, see the [published documentation](https://jaydev-27.github.io/claude-desktop-ditto/docs/).

</details>

## Coding harnesses

| Harness | How Ditto uses it |
| --- | --- |
| **OpenCode** (default) | Agent Client Protocol, with its free models and compatible provider routes. |
| **Claude Code** | Native CLI streaming, with its settings, skills, and commands. |
| **Codex** | Codex App Server sessions, streaming, and approval prompts. |
| **DeepSeek Harness** | `dsh acp`, using the model selected in Ditto. |
| **Ditto Code** | Pi in RPC mode, with a bundled extension for approval cards, read-only plan mode, and trimmed tool output. |

**More harnesses** includes Claude Code + Codex for read-only Codex review and Direct model for individually approved workspace actions.

## 🏁 The harness showdown

This benchmark covered Claude Code, Codex, and OpenCode on 6 December 2026. Each ran the same five tasks twice with a fresh Git checkout and a hidden correctness check, for 30 runs on Apple silicon. The tested versions were Claude Code 2.1.337, Codex CLI 0.174.0, and OpenCode 2.3.0.

```text
Median time per task (lower is better)
Claude Code  ███████████▏                  19.2 s   🥇
Codex        ███████████████▎              26.1 s   🥈
OpenCode     ████████████████████          34.3 s   🥉  ← and it cost $0
```

| | Claude Code | Codex | OpenCode |
|---|---|---|---|
| Model | claude-opus-5-5 | gpt-6.2-astra | opencode/tinsel-alpha-free |
| Tasks passed | **10/10** | **10/10** | **10/10** |
| Median time per task | **19.2 s** | **26.1 s** | **34.3 s** |
| Mean time per task | 21.5 s | 30.3 s | 49.0 s |
| Median time to first output | 2.5 s | 4.8 s | 3.8 s |
| Mean tool calls per task | 2.3 | 7.8 | 8.1 |
| Mean input tokens per task | 136,743 | 115,829 | 44,569 |
| …of which cached | 81% | 92% | 0% |
| Mean output tokens per task | 1,239 | 984 | 686 |
| Mean lines changed per task | 22.8 | 17.1 | 28.4 |
| Reported cost per task | $0.254 (API-equivalent; billed to the subscription) | not reported (ChatGPT plan) | **$0** (free model) |

<details>
<summary><b>Per-task times</b></summary>

| Task | Claude Code (s) | Codex (s) | OpenCode (s) | Passed (Claude Code / Codex / OpenCode) |
|---|---|---|---|---|
| bugfix | 14.4 / 19.7 | 24.9 / 41.4 | 23.6 / 25.2 | 2/2 · 2/2 · 2/2 |
| cli | 26.6 / 32.3 | 39.5 / 50.0 | 116.1 / 125.2 | 2/2 · 2/2 · 2/2 |
| failing-test | 15.7 / 13.7 | 21.8 / 20.2 | 31.4 / 19.8 | 2/2 · 2/2 · 2/2 |
| feature | 18.7 / 18.4 | 25.7 / 26.5 | 40.9 / 34.3 | 2/2 · 2/2 · 2/2 |
| refactor | 33.0 / 22.2 | 30.7 / 22.3 | 38.9 / 34.2 | 2/2 · 2/2 · 2/2 |

</details>

**What the numbers say**

- 🎯 **Correctness: a three-way tie.** Every harness passed all 10 runs. These are everyday tasks (a bug fix, a new function, a three-file rename, a failing test and a small CLI), so they don't separate the harnesses on hard problems.
- ⚡ **Speed: Claude Code.** Its median task took 19.2 s, against 26.1 s for Codex and 34.3 s for OpenCode, and its first output arrived in 2.5 s. OpenCode was close on most tasks but spent about two minutes on the CLI task.
- 🪙 **Price: OpenCode.** It ran on a free model at $0, read about a third of the input tokens of the others and changed the most lines.
- 🛠️ **Working style.** Claude Code finished in about 2 tool calls per task (read, then edit). Codex and OpenCode took about 8 smaller steps: list, read, edit, re-run.

Claude Code was fastest in this sample, and OpenCode finished all ten runs on the free model. Timings can vary with the chosen model and server load. To reproduce the benchmark, run:

```sh
node bench/run.mjs --trials 2   # add --only opencode to run one harness
node bench/summarize.mjs
```

Method and tasks: [`bench/README.md`](bench/README.md). Raw data: [`bench/results.json`](bench/results.json).

<details>
<summary><b>How each harness works inside Ditto</b></summary>

| | Claude Code | Codex | OpenCode |
|---|---|---|---|
| Protocol | stream-json | App Server JSON-RPC | Agent Client Protocol (`opencode acp`) |
| Uses the CLI's own login and models | Yes (Opus, Sonnet, Haiku) | Yes (GPT-6.2-Sol, GPT-6.2-Astra and others) | Yes, including free models with no account |
| Custom models from Ditto's providers | Yes | Yes | Yes |
| Effort levels | Yes | Yes | Yes |
| Streaming text and reasoning | Yes | Yes | Yes |
| Tool steps shown inline | Yes, with summaries | Yes, as activity steps | Yes, as activity steps |
| Permission prompts in the app | Yes | Yes | Yes |
| Plan mode | Permission mode | Build / Plan menu (read-only sandbox) | Build / Plan menu |
| Skills, plugins, hooks, slash commands, `CLAUDE.md`, MCP | Loaded and usable from `/` | Plugins and skills on the Plugins page | OpenCode's own config |
| `/btw` side questions | Forked session | Separate plan-only turn | — |
| Per-turn cost | Yes | No | Yes |
| Session resume | Yes | Yes | Yes |

</details>

## 🚀 Quick start

### Download

Get **[Ditto 0.1.0 for Apple silicon](https://github.com/JayDev-27/claude-desktop-ditto/releases/download/v0.1.0/Ditto_0.1.0_aarch64.dmg)** (77 MB disk image, [release notes](https://github.com/JayDev-27/claude-desktop-ditto/releases/tag/v0.1.0)), open it, and drag Ditto into Applications.

> [!IMPORTANT]
> This first build isn't signed or notarized yet, so macOS warns you the first time. Right-click Ditto in Applications, choose **Open**, then confirm. If macOS says the app is damaged, run `xattr -dr com.apple.quarantine /Applications/Ditto.app` once.

### Build from source

You need macOS with the Xcode Command Line Tools, **Node.js 22.12+**, and stable **Rust**. Windows support is under development.

```sh
git clone https://github.com/JayDev-27/claude-desktop-ditto.git
cd claude-desktop-ditto
npm ci
npm run desktop
```

Choose a runtime or model in Settings:

| I want to… | Do this |
|:--|:--|
| 🆓 Try a free coding model | Settings → Code → **Install** OpenCode, then pick a model under **Free models** in the Code composer |
| 🧡 Use my Claude subscription | Settings → Code → **Install** and **Sign in** for [Claude Code](https://code.claude.com/docs/en/overview) |
| 💚 Use my ChatGPT plan | Settings → Code → **Install** and **Sign in** for [Codex](https://github.com/openai/codex) |
| 🏠 Stay fully local | Start [Ollama](https://ollama.com), then Settings → Providers → Ollama → discover models |

Run `npm run bundle` to build `src-tauri/target/release/bundle/macos/Ditto.app`. Install CMake if you are building the bundled Whisper dictation engine. See the [installation guide](https://jaydev-27.github.io/claude-desktop-ditto/docs/installation/) for details.

> [!TIP]
> Install the runtime you want under **Settings → Code**. Compatible hosted and local model connections live under **Settings → Providers**.

## 🧰 Everything it does

<details>
<summary><b>💬 Chat</b></summary>

- Streaming replies with readable code blocks and a Copy button.
- Attach text, images and folders, `@`-mention project files, search history, pin, export to Markdown.
- Edit an earlier message to branch the conversation, retry with another model, or continue a cut-off reply. Earlier versions remain available in the transcript.
- Queue messages while a turn is running and use ⌘F to find text in the conversation.
- Use incognito for a conversation that stays out of saved history.
- A chat with a project folder sends the folder's text files to the model as context.
- Artifacts for text and code live in the sidebar.
- ` ```mermaid ` blocks render as diagrams, with a Diagram / Code switch.
- API keys and tokens in replies are masked, with an eye button to reveal one.
- Click a staged image to mark it up before sending: pen and box tools, four colours, undo.
- A banner warns when the context window is 75% full, with a one-click Compact for Claude Code.
- **Send now** jumps a queued message ahead of the running turn. ⌘G and ⌘⇧G step through ⌘F matches.
- A conversation outline at the right edge: hover a tick to read what you asked, click to jump there.
- Read aloud any reply in a natural voice.

</details>

<details>
<summary><b>💻 Code</b></summary>

- **OpenCode** is the default for new workspaces. **Claude Code** loads your user, project, and local settings. Type `/` for supported built-ins, skills, and plugin commands. `/btw <question>` answers a side question from a forked session.
- **Codex** through its App Server, with its Build / Plan menu and effort levels.
- **OpenCode** through the Agent Client Protocol: free models, Build / Plan modes, effort, permission cards and session resume. OpenCode keeps its free models for its own client, so Ditto only uses them through the OpenCode harness.
- **DeepSeek Harness** and **Ditto Code** use the compatible provider you select in Ditto.
- **Claude Code + Codex**: Claude Code with a read-only Codex review tool. **Direct model**: any provider's model with individually reviewed file reads and edits.
- Permission modes (Manual, Accept edits, Plan, Auto, Bypass), question and plan-approval cards, live task lists.
- Reasoning shows as a quiet "Thinking" timer, then "Thought for Ns". The trail stays collapsed until you open it.
- One model menu per harness: your account's models, then custom models from any provider (routed through Ditto's gateway), then **Effort**.
- The context ring next to the composer fills with the session, and its dialog shows the real window from the provider's catalog.
- Each working turn ends in a recap box: what changed, what isn't done, and, when the decision is yours, one question whose buttons send the answer.
- In Changes, comment on any diff line, then **Send to chat** to hand the agent a review with file and line. **Restore code** rewinds the files to before any message.
- Run sessions on an SSH server or a GitHub Codespace, and steer them from your phone with Remote Control.

</details>

<details>
<summary><b>🪟 Sessions and windows</b></summary>

- Right-click a session (or use … or the title menu) to pin, rename inline, mark unread or done, move to a section, change transcript view, fork, copy, export, open in Finder or Terminal, archive or delete.
- **Sections:** make your own sidebar sections and drag sessions onto them. Sections fold, rename and delete; deleting one puts its sessions back.
- **Done:** sessions marked done fold under a Done heading and come back when you send in them again.
- **Shift-click** several sessions to pin, mark read or done, move, archive or delete them together.
- **Keyboard:** ↑ ↓ move between sidebar sessions, F2 renames, Delete or ⌘⌫ asks to delete.
- Recents are grouped by day (Today, Yesterday, Previous 7 days…), and long projects show 12 sessions with **Show more**.
- Sort projects by recent use or name, or drag them into a custom order.
- **View all** opens chat history with search, multi-select, archive, delete and an Archived tab.
- Split view (⌥-click) and session-only windows (⌘-click).
- Background sessions get an unread dot and an optional macOS notification.
- Chat and Code each keep their own sessions, so Code never drops you into Chat.
- Only one copy of Ditto runs at a time, and a save that would drop sessions keeps a backup first.

</details>

<details>
<summary><b>🧑‍💻 Projects, Ditto Duet and tools</b></summary>

- Open a project to browse files, review Git changes, run a local terminal, edit instructions or start a session in a detached worktree.
- **Ditto Duet** is a companion with channels, tasks, scheduled check-ins, voice calls and a Plugins sheet; connector calls wait for your OK.
- A native WebKit browser in the side panel, with no access to project tools.
- Hold the mic to dictate with local Whisper (`npm run prepare:voice`; CMake needed for source builds).
- Use the macOS screenshot picker from the composer to attach part of your screen.
- Plugins page with Claude Code and Codex tabs and the plugins' real logos.
- Local SKILL.md folders, plugin manifests, stdio MCP tools and scheduled prompts.
- ⌘/ lists every shortcut: ⌘W, ⌘⇧[ ], ⌃Tab, ⌘⇧M/I/E, ⌘⇧D, ⌘⇧B, ⌃`, ⌘\, ⌃O, Esc. Each one Ditto handles can be turned off in Settings → Keyboard shortcuts.
- Settings → Device storage shows how much disk Ditto uses, with Clear for backups and harness history.

</details>

<details>
<summary><b>🐈 Mini and pets</b></summary>

- Built-in characters type on a laptop while Claude Code works, cook while a reply streams, read when a turn finishes and doze after 90 seconds idle.
- Import a Codex pet atlas (v1 8×9 or v2 8×11, 192×208 cells) or your hatched pets from `~/.codex/pets`.
- The floating companion is transparent, faces where you drag it and shows a status bubble. Pop it out for a quick chat.

</details>

## 🔌 Model connections

| Connection | Direct chat | Coding harness |
| --- | --- | --- |
| Ollama, LM Studio | Local model discovery and Chat Completions | Needs a model that handles the harness protocol |
| OpenRouter, OpenRouter Free | Catalog selection and streaming | Codex uses Responses, Claude Code uses Messages. Free mode applies zero price ceilings. |
| NVIDIA NIM, Gemini, DeepSeek, OpenCode | Provider presets and explicit model IDs | Depends on the endpoint and protocol |
| OpenCode free models | — | Through the OpenCode harness, no account |
| Custom endpoint | Any Chat Completions base URL and model | Through Ditto's Messages / Responses gateway |

> [!NOTE]
> API keys live in a file only your user can read (`~/Library/Application Support/dev.ditto.workspace/credentials.json`, mode 0600), so rebuilding the app never asks for your login password. Each harness gets a temporary loopback token, and the gateway pins the model you chose.

## 🏗️ How it fits together

```mermaid
flowchart LR
  UI["React + TypeScript UI"] -- Tauri commands --> Core["Rust core"]
  Core -- stream-json --> CC["Claude Code CLI"]
  Core -- JSON-RPC --> CX["Codex App Server"]
  Core -- ACP --> OC["OpenCode · DeepSeek Harness"]
  Core -- Pi RPC --> DC["Ditto Code"]
  Core -- Chat Completions --> P["Providers: Ollama · OpenRouter · NIM · custom"]
  CC & CX & OC & DC -. custom models .-> GW["Ditto gateway"] --> P
```

## 🧪 Verification

```sh
npx playwright install chromium
npm run check                                             # Prettier, ESLint, TypeScript and 157 Playwright tests
cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test --locked
npx playwright test --config playwright.capture.config.ts # refreshes the desktop gallery screenshots and demo video
```

Every push and pull request runs the same checks in [CI](.github/workflows/ci.yml): formatting, lint, types, the production build and the Playwright suite on Linux, and rustfmt, clippy and the Rust tests on macOS. [CodeQL](.github/workflows/codeql.yml) scans the TypeScript, Rust and workflow code weekly and on every pull request, and [dependency review](.github/workflows/dependency-review.yml) blocks new dependencies with high-severity advisories.

| Repo bot | What it does |
| --- | --- |
| [Dependabot](.github/dependabot.yml) | Weekly grouped updates for npm, Cargo and GitHub Actions |
| [CodeQL](.github/workflows/codeql.yml) | Security and quality scanning |
| [Labeler](.github/labeler.yml) | Labels pull requests from branches in this repo by the area they touch (frontend, rust, harness, website…) |
| [Release Drafter](.github/release-drafter.yml) | Keeps a draft of the next release's notes from merged pull requests |
| [Stale](.github/workflows/stale.yml) | Nudges, then closes, issues and pull requests idle for 60 days (milestoned ones are exempt) |
| [Greetings](.github/workflows/greetings.yml) | Welcomes people opening their first issue |

Recorded live checks cover Ollama and OpenRouter chat, Codex App Server, and OpenCode's free Big Pickle route. On December 7, the harness self-check (`Ditto --check-free-harness`) had Ditto Code, DeepSeek Harness and OpenCode each read a file marker through OpenRouter's free `nvidia/nemotron-3.5-super-vl` model; Ditto Code and DeepSeek Harness also passed on a local Ollama `qwen3.5:4b`. The website captures show the deployed homepage. The desktop gallery uses sample data.

Ditto is an independent implementation. Live voice, hosted VMs, vendor account sync and billing, team workspaces, marketplace entitlements and full artifact hosting are still open. See the [plan](docs/plan.md), [protocol research](docs/research.md) and [feature coverage](docs/coverage.md).

## 🗺️ Roadmap

Progress is tracked on [GitHub milestones](https://github.com/JayDev-27/claude-desktop-ditto/milestones):

- [x] **v0.1 — First release:** [Ditto 0.1.0](https://github.com/JayDev-27/claude-desktop-ditto/releases/tag/v0.1.0) for Apple silicon, December 9, 2026
- [ ] **v0.2 — Claude Desktop parity:** sidebar, session and composer features (mostly built; verifying in the packaged app)
- [ ] **v0.3 — Harness reliability:** all five harnesses passing the self-check on free and local models
- [ ] **v0.4 — Distribution:** signed and notarized builds, auto-update and release notes
- [ ] **v1.0 — Stable release**

## 🤝 Contributing

Ditto is young and there's lots to build, so every contribution counts, from a typo fix to a whole harness.

- 🌱 **New here?** Pick a [good first issue](https://github.com/JayDev-27/claude-desktop-ditto/labels/good%20first%20issue), such as adding a connector or writing a provider guide.
- 🙋 **Want something bigger?** See [help wanted](https://github.com/JayDev-27/claude-desktop-ditto/labels/help%20wanted): an Intel Mac build and Windows support.
- 💬 **Have an idea or a question?** Start a thread in [Discussions](https://github.com/JayDev-27/claude-desktop-ditto/discussions).
- ⭐ **Like it?** Star the repo; it helps others find Ditto.

[CONTRIBUTING.md](CONTRIBUTING.md) covers setup and the checks to run, the [code of conduct](CODE_OF_CONDUCT.md) keeps things friendly, and [SECURITY.md](SECURITY.md) says how to report a vulnerability privately.

## 📜 License

[MIT](LICENSE). External runtimes and providers keep their own licenses and terms. Claude Code, Codex and OpenCode belong to their respective owners; Ditto just gives them a nice place to live.

<br>

<div align="center">

<a href="https://jaydev-27.github.io/claude-desktop-ditto/"><img src="assets/readme/website-footer.gif" width="100%" alt="Five voxel cats sit on Ditto's blocky DITTO wordmark; the letters ripple with colour as the pointer passes, and Tofu pops up a speech bubble"></a>

[Download 0.1.0](https://github.com/JayDev-27/claude-desktop-ditto/releases/download/v0.1.0/Ditto_0.1.0_aarch64.dmg) · [Visit the website](https://jaydev-27.github.io/claude-desktop-ditto/) · [Star Ditto](https://github.com/JayDev-27/claude-desktop-ditto) · [Back to top](#readme-top)

</div>
