<div align="center">
<img src="src-tauri/icons/icon.png" width="80" alt="Ditto icon">

# Ditto

A macOS workspace for chatting with local models and coding with the real Codex harness.

[Quick start](#quick-start) · [Model connections](#model-connections) · [Feature coverage](docs/coverage.md) · [Research](docs/research.md)
</div>

<img src="docs/images/code-home.png" width="100%" alt="Ditto Code homepage with recent local projects, session instructions and the Codex composer">

## Working in Ditto

- **Chat** with a streaming model, attach text or images, search history, pin conversations and export Markdown. Text and code artifacts are available from the sidebar.
- **Code** with OpenAI's installed Codex App Server. The desktop client starts and resumes native harness sessions, displays streamed messages and sends approval decisions back to Codex. The independent model you select supplies inference.
- **Claude Code** is the default Code harness. Ditto runs the installed Claude Code CLI with your user, project and local settings, so your skills, plugins, hooks, custom slash commands, `CLAUDE.md` and MCP servers load as they do in the terminal. Type `/` in the composer to pick a built-in command, skill or plugin command. Claude Code's built-ins are all there: prompt commands such as `/compact`, `/init` and `/review` go to Claude Code, and the ones that open a menu or pane (`/model`, `/effort`, `/permissions`, `/plan`, `/mcp`, `/memory`, `/resume`, `/fork`, `/rename`, `/export`, `/copy`, `/status` and more) run in the app. `/btw <question>` answers a side question in a card above the composer from a forked session, without adding it to the conversation. Permission modes (Manual, Accept edits, Plan, Auto, and Bypass once allowed in Settings → Claude Code), model and effort, question and plan-approval cards, task lists and per-turn cost are shown in the session. There is no sign-in step: inference uses your existing Claude Code login when the CLI has one, otherwise the provider you configured in Ditto (any OpenAI- or Anthropic-compatible endpoint, including free OpenRouter models).
- **Sessions work like Claude Desktop.** Right-click a session (or use its … button or the title menu) to pin, rename inline, mark unread, switch transcript view, fork, copy, export, open the folder in Finder or Terminal, archive or delete it. Sessions that finish in the background get an unread dot and an optional macOS notification. **View all** opens your chat history with search, multi-select, archive, delete and an Archived tab. Split view (⌥-click or Open in → Split view) shows a second session beside the current one, and Open in → New window (⌘-click) gives a session its own window. Replies have no name or model header: while one is in progress the Ditto mark animates below it, changing motion every couple of seconds, and the latest reply keeps a still mark beside its copy and retry buttons. In Claude Code sessions, tool calls appear inline where they happened ("Read a file, ran a command", expandable), between the text before and after them. The composer shows short model names ("Nemotron 3 Ultra 550b", "Opus 5.5"). The traffic lights sit inset in the title row with the sidebar, back, forward and mode buttons, and that row stays when the sidebar is collapsed. Replies stream in smoothly at a steady pace rather than in network-sized jumps, and chat answers use Source Serif 4, the closest open font to Claude's proprietary Anthropic Serif. Reasoning shows as "Thinking" with a timer and a peek at the latest thought, then "Thought for Ns", which you can expand. Messages can be copied, edited (the reply is regenerated) and retried.
- **Account:** the button at the bottom of the sidebar shows your photo or initials and opens a menu (Settings, Account, Usage, Help, providers and companions). Settings → Account keeps your photo, full name, what Ditto calls you and your work. Settings → Code chooses the coding harness, Claude Code by default or Codex; the composer has no harness button. While Claude Code works, the reply shows a spinner word with elapsed time and "esc to interrupt". Only one copy of Ditto runs at a time, so two copies can't overwrite each other's chats, and a save that would drop sessions first keeps a backup in `backups/`. Drag the terminal's top edge to resize it.
- **Composer:** the + menu adds files or photos, folders, skills, plugins, connectors and slash commands; drop or paste files and images; type `@` in Code to mention project files. Permission mode and model/effort are dropdown menus. Press ⌘/ for every keyboard shortcut (⌘W, ⌘⇧[ and ], ⌃Tab, ⌘⇧M/I/E, ⌘⇧D, ⌘⇧B, ⌃`, ⌘\, ⌃O, Esc).
- **Cowork** runs tasks on Claude Code in a folder you pick, with starter tasks and a side panel for progress, files Claude touched and active plugins.
- **Choose a harness** in the composer. Claude Code + Codex starts the installed Claude Code CLI and registers a local MCP tool that delegates read-only investigation to the actual Codex CLI. Direct model mode offers individually reviewed file reads and diffs.
- **Open a project** to inspect files, review Git changes, start a local terminal, edit project instructions or launch a session in a detached worktree. Settings → Appearance switches between Claude Desktop and Codex Desktop code layouts.
- **Extend the workspace** with local SKILL.md folders, supported plugin manifests and stdio MCP tools. Schedule recurring prompts while the app is running.
- **Choose a companion** in Settings → Mini & Pets. Select an included character, import a Codex pet atlas (v1 8×9 or v2 8×11, 192×208 cells) or import pets hatched in Codex from `~/.codex/pets`. Pets play the Codex state rows: idle, working, waiting for input, review when a turn finishes, failed, a jump when clicked and a wave on hover. The included characters also act out what Ditto is doing: they type on a laptop while Claude Code works, cook while a Chat or Cowork reply is coming, read a book when a turn finishes and fall asleep after 90 seconds idle. Settings → Mini & Pets has an animation preview. The floating companion is transparent, faces the direction you drag it, and shows a status bubble. Pop out the companion to see activity and start a quick chat.

## Quick start

On macOS, install Apple's command-line developer tools, Node.js 22.12 or newer, and a current stable Rust toolchain.

```sh
git clone https://github.com/JayDev-27/ditto-desktop.git
cd ditto-desktop
npm ci
npm run desktop
```

For local inference, start Ollama with an installed chat model. Open Settings → Providers, select Ollama and discover models. For coding sessions install the [Codex CLI](https://github.com/openai/codex). The combined harness also needs the [Claude Code CLI](https://code.claude.com/docs/en/overview).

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
