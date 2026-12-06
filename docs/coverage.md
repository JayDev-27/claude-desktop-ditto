# Desktop coverage

The December 6 macOS pass compared the installed Claude and Codex interfaces against Ditto. This table distinguishes an implemented control from a live end-to-end check.

| Workflow | Ditto implementation | Verification or remaining difference |
| --- | --- | --- |
| Claude new session | Recent folders, environment picker, project instructions, worktree checkbox and bottom composer | Inspected the installed Claude Code session screen. Ditto offers local projects and worktrees. Remote environments remain open. |
| Codex session | Codex App Server, session IDs, streaming, permissions and cancellation | The installed Codex CLI returned a random marker read from a local project using the selected OpenRouter free model. |
| Claude Code delegation | Claude Code starts a local MCP adapter that invokes Codex in a read-only sandbox | A live session connected the adapter, called the review tool and returned the isolated project's marker. |
| Direct chat | Local and remote streaming, model discovery, text and image attachments, skills and history | Live text completion checked on Ollama and OpenRouter. Image support and tool behavior depend on the selected model. |
| Pets | Workspace companion, pop-out, quick chat, character switching, size controls and imported sprite sheets | Opened Miso and Ember as floating windows on macOS. Appshots, voice and the vendor pet library remain open. |
| Projects | Folder picker, file browser, terminal, working-tree changes, instructions and detached worktrees | Path-boundary tests cover hidden files, traversal and symlinks. Renderer tests exercise the file edit approval flow. |
| Plugins | Local skill and manifest import, stdio MCP tool discovery and calls | Checked discovery and invocation against a local test server. Remote OAuth connectors, vendor marketplaces and hooks remain open. |
| Artifacts | Extract, view, copy and export fenced code from chats | Rich interactive artifact hosting and revision history remain open. |
| Scheduled work | Repeated prompts, pause, run now and local history | Runs while the main application is open. |
| Settings | Provider URL, model, Keychain credential, theme, layout, instructions, pet selection and storage export | Upstream account, team, subscription, voice and billing settings remain open. |

## Claude Desktop screen comparison for 0.1.1

The macOS comparison on December 6 opened Claude and Ditto side by side. The Code homepage, Projects, Artifacts, Plugins, Search and all twelve top-level Claude settings sections were inspected. The observations below refer to the installed Claude build. Some controls depend on account, platform or organization configuration.

![Ditto Code homepage with sample local projects](images/code-home.png)

| Claude screen | Working in Ditto | Remaining differences |
| --- | --- | --- |
| Code home | A fresh workspace starts in Code. Title-bar mode switch, navigation history, resizable sidebar, sorted project groups, recent folders, project instructions, worktrees, compact composer, model selector, permissions, project mascot and Codex-reported token usage. | Voice input, remote environments and upstream profile menu. |
| Code side panel | Changes, searchable files, attachment of project files and a local interactive terminal. | Embedded browser and iOS Simulator. The terminal opens below the conversation. |
| Workspace search | Search across sessions, code, projects, artifacts and scheduled tasks. Result selection opens the item. | Local workspace data only. |
| Claude chat and projects | Persistent conversations, attachments, skills, artifact templates, search, archive and real project folders. | Document knowledge indexing, cloud sync and shared projects. |
| Artifacts | Generated fenced artifacts, Markdown preview, editable starter prompts for a project brief, decision log or schema, copy and export. | App hosting, executable previews, revision history and collaborative publishing. |
| Account | Local workspace and provider credentials. | Claude identity, organization and device management. |
| Billing | Provider selection includes free-only OpenRouter routing. | Subscription, invoices and payment portal. |
| Usage | Session totals and latest-turn tokens from Codex in the Code composer. | Weekly account limits, usage credits and billing information. |
| Appearance | Theme, UI font, response font, transcript width, conversation size, reduced motion and persistent popups. | Contrast preferences, message virtualization, scroll-on-send, code themes and separate code typography. |
| Your Claude | Workspace-wide instructions, project instruction files and reusable skills. | Managed memory and per-user profile sync. |
| Capabilities | Local files, project tools, Markdown artifacts and terminal. | Voice, Chrome integration, computer-use connectors and interactive charts. |
| Notifications | In-app status and dismissible popups. | macOS push delivery, per-event toggles, email and attention settings. |
| Privacy | Local history, export and credentials in macOS Keychain. | Hosted retention, training and location settings. |
| Wellbeing | — | Time limits, focus reminders and reflection settings. |
| Plugins | All, Connectors and Skills filters, local manifest import and MCP stdio tools. | Vendor catalog, remote OAuth connectors and organization policies. |
| Code | Codex App Server, optional Claude Code with nested Codex, editable project instructions, review permissions, worktrees and terminal. | Managed cloud sessions, PR workflows, automatic memory and remote control. |
| Desktop app | Native window, app menu shortcuts, file pickers and companion windows. | Login launch, menu bar configuration, keep-awake and download/browser preferences. |

The free OpenRouter run used `nvidia/nemotron-3-ultra-550b-a55b:free`. Both Codex App Server and Claude Code with nested Codex returned a marker from a temporary project. A separate read-only Codex turn used the same Project brief starter as the desktop UI, read a unique project name from a file and included a second tag supplied by AGENTS.md inside the generated Markdown artifact. The homepage, search, preferences, permission flow and pet-switching controls have separate renderer checks.
