<div align="center">

<a href="#readme-top" id="readme-top"><img src="assets/readme/logo-animated.svg" width="132" alt="The Ditto mark: four peach pills that hop in turn on a dark card"></a>

# Ditto

<a href="https://github.com/JayDev-27/claude-desktop-ditto"><img src="https://readme-typing-svg.demolab.com?font=Figtree&weight=600&size=22&duration=2600&pause=900&color=F2AA87&center=true&vCenter=true&width=560&lines=Chat+with+any+model.;Code+with+Claude+Code%2C+Codex+or+OpenCode.;Free+models+included.+No+account+needed.;Now+with+cats.+Obviously.+%F0%9F%90%BE" alt="Chat with any model. Code with Claude Code, Codex or OpenCode. Free models included. Now with cats."></a>

**One cozy macOS workspace for chatting with any model and coding with the *real* agent harnesses.**

[![macOS](https://img.shields.io/badge/macOS-Apple%20silicon-22201E?style=for-the-badge&logo=apple&logoColor=F2AA87)](#-quick-start)
[![Tauri 2](https://img.shields.io/badge/Tauri-2-22201E?style=for-the-badge&logo=tauri&logoColor=F2AA87)](https://tauri.app)
[![React + TypeScript](https://img.shields.io/badge/React-TypeScript-22201E?style=for-the-badge&logo=react&logoColor=F2AA87)](src)
[![Rust](https://img.shields.io/badge/Rust-backend-22201E?style=for-the-badge&logo=rust&logoColor=F2AA87)](src-tauri)
[![Benchmark](https://img.shields.io/badge/benchmark-30%2F30%20passed-22201E?style=for-the-badge&logoColor=F2AA87)](#-the-harness-showdown)
[![License: MIT](https://img.shields.io/badge/license-MIT-22201E?style=for-the-badge)](LICENSE)

[**Quick start**](#-quick-start) · [**Tour**](#-take-the-tour) · [**Benchmark**](#-the-harness-showdown) · [**Website**](https://jaydev-27.github.io/claude-desktop-ditto/) · [**Coverage**](docs/coverage.md)

</div>

<br>

<p align="center">
  <img src="assets/readme/demo.gif" width="100%" alt="Typing a task into Ditto's Code mode: Claude Code reads src/cat.ts, edits it, runs npm test and ticks off its task list">
</p>
<p align="center"><sub>☝️ A real Ditto session (sample data): Claude Code reads, edits, runs the tests and checks off its own task list.</sub></p>

## ✨ Why Ditto?

> **TL;DR:** Claude Desktop's polish + Codex's brains + OpenCode's free models, in one window, with a pet cat watching you work.

| | |
|:--|:--|
| 🧠 **Real harnesses, not imitations** | Ditto drives the Claude Code, Codex and OpenCode CLIs you already have. Your skills, plugins, hooks, slash commands, `CLAUDE.md` and MCP servers just work. |
| 🆓 **Free models out of the box** | Pick OpenCode, open the model menu and choose from **Free models**. No account, no API key, no credit card. |
| 🔌 **Bring any model** | Ollama, LM Studio, OpenRouter, NVIDIA NIM, Gemini, DeepSeek or any OpenAI- or Anthropic-compatible endpoint. Any harness can run on any of them. |
| 📊 **Honest usage numbers** | A context ring fills as the session fills: tokens used out of the model's real window, cache reads and writes, output, time and cost. |
| 🪟 **Feels like Claude Desktop** | Right-click sessions, split view, pop-out windows, ⌘/ shortcuts, inline tool steps, a thinking trail that stays tucked away until you open it. |
| 🐈 **Companions** | Pixel pets that type while Claude codes, cook while chats stream, and nap when you go quiet. Import your Codex pets too. |

## 🎬 Take the tour

<table>
  <tr>
    <td width="50%"><img src="assets/readme/hero.png" alt="A finished Code session with tool steps, a code block and a completed task list"></td>
    <td width="50%"><img src="assets/readme/hero-diff.png" alt="The same session with the side panel open on the Git diff of src/cat.ts"></td>
  </tr>
  <tr>
    <td align="center"><b>💻 Code</b><br><sub>Tool steps inline, a live task list and per-turn usage</sub></td>
    <td align="center"><b>🔍 Review</b><br><sub>⌘⇧D opens the diff, terminal, files and browser beside the chat</sub></td>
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
    <td colspan="2"><img src="assets/readme/settings-harness.png" alt="Settings, Code: Claude Code, Codex and OpenCode installed and ready, and the coding harness picker"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><b>⚙️ One-click harnesses</b><br><sub>Settings → Code installs each CLI with the vendor's official installer, signs in and picks your harness</sub></td>
  </tr>
</table>

## 🏁 The harness showdown

Same five coding tasks, same protocols Ditto uses, a fresh git copy every run and a hidden check the agent never sees. Two trials per task, 30 runs in total, on 6 December 2026 (Apple silicon, Claude Code 2.1.337, Codex CLI 0.174.0, OpenCode 2.3.0).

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

**Verdict.** 🥇 **Claude Code** is the best default: fastest, and Ditto uses the most of it (skills, plugins, hooks, slash commands, `/btw` and permission modes). 🥈 Pick **Codex** if you live on a ChatGPT plan or care most about token efficiency. 🥉 Pick **OpenCode** when you want a capable agent that costs nothing. Ten runs per harness is a small sample and timings move with server load, so run it yourself:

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

You need macOS with Apple's command-line developer tools, **Node.js 22.12+** and a current stable **Rust** toolchain.

```sh
git clone https://github.com/JayDev-27/claude-desktop-ditto.git
cd claude-desktop-ditto
npm ci
npm run desktop
```

Then pick your brain:

| I want to… | Do this |
|:--|:--|
| 🆓 Code for free, right now | Settings → Code → **Install** OpenCode, choose the OpenCode harness, pick a model under **Free models** |
| 🧡 Use my Claude subscription | Settings → Code → **Install** and **Sign in** for [Claude Code](https://code.claude.com/docs/en/overview) |
| 💚 Use my ChatGPT plan | Settings → Code → **Install** and **Sign in** for [Codex](https://github.com/openai/codex) |
| 🏠 Stay fully local | Start [Ollama](https://ollama.com), then Settings → Providers → Ollama → discover models |

Build the app bundle with `npm run bundle`. It lands in `src-tauri/target/release/bundle/macos/Ditto.app`.

> [!TIP]
> Ditto doesn't ship the CLIs inside the app. Claude Code can't be redistributed, and the Codex binaries alone are about 400 MB. Installed with the vendors' own installers, they keep themselves up to date.

## 🧰 Everything it does

<details>
<summary><b>💬 Chat</b></summary>

- Streaming replies in Source Serif 4, with a Figtree interface: the closest open fonts to Claude's own.
- Attach text, images and folders, `@`-mention project files, search history, pin, export to Markdown.
- Copy, edit (the reply regenerates), retry, and **Continue** a reply that was cut off without rewriting it.
- Claude's incognito ghost: incognito chats are never saved or shown in history.
- A chat with a project folder sends the folder's text files to the model as context.
- Artifacts for text and code live in the sidebar.

</details>

<details>
<summary><b>💻 Code</b></summary>

- **Claude Code** (default) runs with your user, project and local settings. Type `/` for built-ins, skills and plugin commands. `/compact`, `/init` and `/review` go to Claude Code; `/model`, `/effort`, `/permissions`, `/plan`, `/mcp`, `/memory`, `/resume`, `/fork`, `/rename`, `/export`, `/copy`, `/status` and more run in the app. `/btw <question>` answers a side question from a forked session.
- **Codex** through its App Server, with its Build / Plan menu and effort levels.
- **OpenCode** through the Agent Client Protocol: free models, Build / Plan modes, effort, permission cards and session resume. OpenCode keeps its free models for its own client, so Ditto only uses them through the OpenCode harness.
- **Claude Code + Codex**: Claude Code with a read-only Codex review tool. **Direct model**: any provider's model with individually reviewed file reads and edits.
- Permission modes (Manual, Accept edits, Plan, Auto, Bypass), question and plan-approval cards, live task lists.
- Reasoning shows as a quiet "Thinking" timer, then "Thought for Ns". The trail stays collapsed until you open it.
- One model menu per harness: your account's models, then custom models from any provider (routed through Ditto's gateway), then **Effort**.
- The context ring next to the composer fills with the session, and its dialog shows the real window from the provider's catalog.

</details>

<details>
<summary><b>🪟 Sessions and windows</b></summary>

- Right-click a session (or use … or the title menu) to pin, rename inline, mark unread, change transcript view, fork, copy, export, open in Finder or Terminal, archive or delete.
- **View all** opens chat history with search, multi-select, archive, delete and an Archived tab.
- Split view (⌥-click) and session-only windows (⌘-click).
- Background sessions get an unread dot and an optional macOS notification.
- Chat, Cowork and Code each keep their own sessions, so Code never drops you into Chat.
- Only one copy of Ditto runs at a time, and a save that would drop sessions keeps a backup first.

</details>

<details>
<summary><b>🧑‍💻 Projects, Cowork and tools</b></summary>

- Open a project to browse files, review Git changes, run a local terminal, edit instructions or start a session in a detached worktree.
- **Cowork** runs tasks on Claude Code in a folder, with progress, touched files and active plugins in a side panel.
- A built-in browser side panel (native WebKit, sandboxed from your project tools).
- Hold the mic to dictate with local Whisper (`npm run prepare:voice`; CMake needed for source builds).
- Plugins page with Claude Code and Codex tabs and the plugins' real logos.
- Local SKILL.md folders, plugin manifests, stdio MCP tools and scheduled prompts.
- ⌘/ lists every shortcut: ⌘W, ⌘⇧[ ], ⌃Tab, ⌘⇧M/I/E, ⌘⇧D, ⌘⇧B, ⌃`, ⌘\, ⌃O, Esc.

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
  Core -- ACP --> OC["OpenCode"]
  Core -- Chat Completions --> P["Providers: Ollama · OpenRouter · NIM · custom"]
  CC & CX & OC -. custom models .-> GW["Ditto gateway"] --> P
```

## 🧪 Verification

```sh
npm run build
npx playwright install chromium
npm test                                                  # renderer, against a mocked native bridge
cargo test --locked --manifest-path src-tauri/Cargo.toml
npx playwright test --config playwright.capture.config.ts # regenerates the README screenshots
```

Live checks used Ollama with Qwen, OpenRouter's free Nemotron Ultra route, the Codex App Server reading a random marker from an isolated project, and OpenCode's free Big Pickle model writing a file over ACP.

Ditto is an independent implementation. Live voice, hosted VMs, vendor account sync and billing, team workspaces, marketplace entitlements and full artifact hosting are still open. See the [plan](docs/plan.md), [protocol research](docs/research.md) and [feature coverage](docs/coverage.md).

## 🌐 Website

```sh
npm run site:build && npm run site:preview   # http://127.0.0.1:4173/claude-desktop-ditto/
```

Guides live in `site/content/`. GitHub Pages publishes only `site/dist/`.

## 📜 License

[MIT](LICENSE). External runtimes and providers keep their own licenses and terms. Claude Code, Codex and OpenCode belong to their respective owners; Ditto just gives them a nice place to live.

<br>

<div align="center">

<a href="https://jaydev-27.github.io/claude-desktop-ditto/"><img src="assets/readme/footer-cats.svg" width="100%" alt="Five voxel cats (Miso, Tofu, Ember, Pebble and Moss) bobbing on top of giant DITTO letters"></a>

**Miso, Tofu, Ember, Pebble and Moss approve this repo.** 🐾

If Ditto made you smile, **[give it a ⭐](https://github.com/JayDev-27/claude-desktop-ditto)**. Each star buys the cats one treat.

<sub>Made with 🧡, too much coffee and three very real coding agents · <a href="#readme-top">⬆ Back to top</a></sub>

</div>
