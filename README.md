<div align="center">
<img src="src-tauri/icons/icon.png" width="80" alt="Ditto Desktop icon">

# Ditto Desktop

A macOS workspace for chatting with local models and coding with the real Codex harness.

[Quick start](#quick-start) · [Model connections](#model-connections) · [Feature coverage](docs/coverage.md) · [Research](docs/research.md)
</div>

<img src="docs/images/code-home.png" width="100%" alt="Ditto Code homepage with recent local projects, session instructions and the Codex composer">

## Working in Ditto

- **Chat** with a streaming model, attach text or images, search history, pin conversations and export Markdown. Text and code artifacts are available from the sidebar.
- **Code** with OpenAI's installed Codex App Server. The desktop client starts and resumes native harness sessions, displays streamed messages and sends approval decisions back to Codex. The independent model you select supplies inference.
- **Choose a harness** in the composer. Claude Code + Codex starts the installed Claude Code CLI and registers a local MCP tool that delegates read-only investigation to the actual Codex CLI. Direct model mode offers individually reviewed file reads and diffs.
- **Open a project** to inspect files, review Git changes, start a local terminal, edit project instructions or launch a session in a detached worktree. Settings → Appearance switches between Claude Desktop and Codex Desktop code layouts.
- **Extend the workspace** with local SKILL.md folders, supported plugin manifests and stdio MCP tools. Schedule recurring prompts while the app is running.
- **Choose a companion** in Settings → Mini & Pets. Select an included character or import an eight-column, nine-row sprite sheet. Pop out the companion to see activity and start a quick chat.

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

API keys live in macOS Keychain. Each harness receives a temporary loopback token. The gateway pins the selected upstream model. Conversation data is stored under the app's Application Support directory. Requests to a hosted provider include the conversation and context selected for that turn. Claude Code and Codex maintain their own local session records.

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
