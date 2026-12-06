# Desktop coverage

The December 6 macOS pass compared the installed Claude and Codex interfaces against Ditto. This table distinguishes an implemented control from a live end-to-end check.

| Workflow | Ditto implementation | Verification or remaining difference |
| --- | --- | --- |
| Claude new session | Recent folders, environment picker, project instructions, worktree checkbox and bottom composer | Inspected the installed Claude Code session screen. Ditto offers local projects and worktrees. Remote environments remain open. |
| Claude Code session | Native Claude Code CLI with user, project and local settings; slash-command menu from discovered skills, commands and plugins plus the commands Claude Code reports at start; permission modes, model and effort; AskUserQuestion, ExitPlanMode, Bash and edit cards; TodoWrite tasks; turn cost | Live check on December 6: `--check-free-harness claude` started Claude Code 2.1.335 through the OpenRouter free route, used Read on an isolated project and returned the marker. `/context` returned its report over stream-json. No sign-in prompt: Ditto uses the Claude Code login when present, otherwise the configured provider. |
| Cowork | Task mode on Claude Code with folder choice, starter tasks and a progress, files and context panel | Renderer test with a controlled bridge. |
| Codex session | Codex App Server, session IDs, streaming, permissions and cancellation | The installed Codex CLI returned a random marker read from a local project using the selected OpenRouter free model. |
| Claude Code delegation | Claude Code starts a local MCP adapter that invokes Codex in a read-only sandbox | With the 0.1.2 free model, the adapter connected and invoked the review tool, but the model did not return the verification marker on two retries. The nested check is inconclusive; a 0.1.1 run passed. |
| Direct chat | Local and remote streaming, model discovery, text and image attachments, skills and history | Live text completion checked on Ollama and OpenRouter. Image support and tool behavior depend on the selected model. |
| Chat styles, code blocks, zoom | Use style (Normal, Concise, Explanatory, Formal) in the + menu with a chip to reset; code blocks show the language and a Copy button; ⌘+ / ⌘− / ⌘0 zoom the interface and remember the level | Renderer test checks the style reaches the system prompt, the copied text and the saved zoom. |
| Message queue | Typing while a turn runs turns Send into Queue (⌘Enter too); queued messages show above the composer with Edit and Remove, go out in order when the turn ends, and return to the composer if you stop the turn | Renderer tests queue two messages during a Claude Code turn, edit one back, check the next turn's prompt, and check Stop restores the draft. |
| Find in conversation | ⌘F opens a find bar over the transcript: all matches highlighted, the current one brighter, "n of m", Enter / ⇧Enter to step, Esc to close; it updates as replies stream | Renderer test steps forward and back through matches and checks No results and Esc. |
| Retry with another model | In Chat, the arrow beside Retry lists the provider's models and regenerates the last reply on the one you pick, leaving the composer's model unchanged | Renderer test checks the second request used the chosen model. |
| Feedback and Extended thinking | Thumbs up/down under each reply (down asks what went wrong; kept locally with the conversation). The + menu toggles Extended thinking in Chat, sending a high reasoning effort to the provider, with a chip to turn it off | Renderer test checks thumbs state, the feedback note dialog and the reasoning parameter in the request. |
| Quick entry and Web search | ⌥Space from any app opens a floating prompt (global shortcut); Enter starts a new chat in the main window, Esc or clicking away hides it. Chat's + menu has Web search (OpenRouter web plugin), disabled with a note on other providers, plus an on-chip | Renderer tests drive the quick-entry event and the floating window; Rust compiles with the global-shortcut plugin. The real ⌥Space press has not been tried in a built app yet. |
| Response versions | Retrying a reply keeps the earlier answers, and editing an earlier message keeps the old wording with its replies as a branch; ‹ n / N › arrows beside Retry switch between them, each version keeping its own feedback, and versions survive a reload. Only the shown version is sent back to the model | Renderer test retries twice, steps through versions, checks per-version thumbs and reload. |
| Take a screenshot | macOS + menu item hides Ditto, opens the system area picker (screencapture -i) and attaches the capture as an image; Esc cancels. Large captures are scaled down | Renderer test checks the attachment reaches the request as an image; Rust compiles. The live picker has not been tried. |
| Five harnesses | Settings → Code lists OpenCode (default), Claude Code, Codex, DeepSeek Harness and Ditto Code; Claude Code + Codex and Direct model sit under More harnesses. DeepSeek Harness runs `dsh acp` with a per-turn profile patch pointing at Ditto's gateway. Ditto Code runs Pi (`pi --mode rpc`) with a bundled extension for permission cards, read-only plan mode and tool-output trimming | Live end-to-end checks (`--check-free-harness ditto|deepseek|opencode` against a local OpenAI-compatible stand-in model, because the free OpenRouter quota was spent) read an isolated file marker through each harness. Renderer tests cover the list, defaults and Ditto Code's approval card. |
| Session menu | Right-click or … on a session, and the title menu: Pin, Rename (inline), Mark as unread, Transcript view (Normal, Thinking, Verbose), Fork session, Copy (session ID, transcript, project path), Export transcript, Open in Finder or Terminal, Archive, Delete with confirmation. | Renderer test covers rename, unread, fork, delete, next/previous session, Split view and New window (the new window test loads `?session=`). |
| Chat history | View all page with search, Select, bulk Archive/Unarchive/Delete and Archived tab. Settings → Archived chats can unarchive or delete. | Renderer test. |
| Slash commands | Claude Code's built-ins grouped as Built-in commands, Custom commands and Skills. Prompt commands go to Claude Code; menu and pane commands run in the app. `/btw` asks a side question in a forked session (`--resume … --fork-session`, plan mode) and shows the answer in a dismissible card. | Renderer test covers the groups, every app-run command name and `/btw` (forked session, plan mode, transcript unchanged). Claude Code's own live `/btw` has not been compared. |
| Replies and thinking | No name/model header. The animated Ditto mark under a reply in progress cycles through orbit, swap, pulse, fold, spin, ripple, hop and breathe. Thinking is forwarded from Claude Code (`thinking_delta`) and Codex (reasoning deltas) and shown as Thinking → Thought for Ns. | Renderer tests check the mark's motion changes, the thinking toggle and the mark beside the latest reply. Not compared side by side with Claude Desktop screenshots: Ditto cannot operate the Claude app. |
| Title row and tool steps | Inset traffic lights (18, 24) in a 44 px row with sidebar, back, forward and mode buttons, kept when the sidebar collapses. Saved Codex layouts move to Claude's once. Tool calls render inline in reply order with Claude-style summaries. | Checked in the built Ditto.app on December 6: traffic lights aligned with the row icons, no switcher, short model label. Renderer test checks inline step order and the collapsed row. Also checked in the built app: collapsing keeps the row beside the traffic lights, and a live chat reply shows no header, the mark, the disclaimer and the short model label. |
| Composer | + menu, drag-and-drop and paste attachments with image thumbnails, `@` file mentions in Code, permission and model/effort menus with Claude's names, starter chips on the chat home, model picker inside the composer. | Renderer tests. |
| Keyboard shortcuts | ⌘/ dialog and Settings list; ⌘N, ⌘K, ⌘W (close session), ⌘⇧[ ], ⌃Tab, ⌘⇧M/I/E, ⌘⇧D, ⌘⇧B, ⌃`, ⌘\, ⌃O, Esc, 1–9 in menus. | Renderer tests cover ⌘/, ⌘⇧], ⌘⇧M, ⌘⇧D and ⌃O. |
| Pets | Codex atlas contract (v1 and v2, per-row frame counts), state rows driven by workspace status, Codex pet import from `~/.codex/pets`, transparent floating companion with drag direction, status bubble and quick chat; built-in characters type on a laptop (Code), cook (Chat/Cowork), read (done) and sleep (idle 90 s) | Renderer tests check state changes, the coding/cooking scenes and that imported v2 sheets only play each row's frames. The vendor pet library remains open. |
| Claude Code plugins | Installed plugins from `~/.claude/plugins` with enable switches written to `~/.claude/settings.json`, plus skills and commands to insert in the composer | Rust unit test over a fixture plugin tree; renderer test for the toggle. |
| Projects | Folder picker, file browser, terminal, working-tree changes, instructions and detached worktrees | Path-boundary tests cover hidden files, traversal and symlinks. Renderer tests exercise the file edit approval flow. |
| Plugins | Local skill and manifest import, stdio MCP tool discovery and calls | Checked discovery and invocation against a local test server. Remote OAuth connectors, vendor marketplaces and hooks remain open. |
| Artifacts | Extract, view, copy and export fenced code from chats | Rich interactive artifact hosting and revision history remain open. |
| Scheduled work | Repeated prompts, pause, run now and local history | Runs while the main application is open. |
| Settings | Provider URL, model, saved provider key (private 0600 file), theme, layout, instructions, pet selection and storage export | Upstream account, team, subscription, voice and billing settings remain open. |

## Claude Desktop screen comparison for 0.1.1

The macOS comparison on December 6 opened Claude and Ditto side by side. The Code homepage, Projects, Artifacts, Plugins, Search and all twelve top-level Claude settings sections were inspected. The observations below refer to the installed Claude build. Some controls depend on account, platform or organization configuration.

![Ditto Code homepage with sample local projects](images/code-home.png)

| Claude screen | Working in Ditto | Remaining differences |
| --- | --- | --- |
| Code home | A fresh workspace starts in Code. Title-bar mode switch, navigation history, resizable sidebar and side panel in Chat, Cowork and Code, rotating time-of-day greetings with your name, sorted project groups, recent folders, project instructions, worktrees, compact composer, model selector, permissions, project mascot and Codex-reported token usage. Hold the composer microphone to record. Ditto transcribes with a locally bundled CPU Whisper model and inserts the draft on this Mac. | Remote environments and upstream profile menu. |
| Code side panel | Native WebKit browser tabs with address, reload, back/forward and shared session cookies, plus Changes, searchable files, attachments and a local terminal. | iOS Simulator. The browser web view has no Ditto file or harness bridge. |
| Workspace search | Search across sessions, code, projects, artifacts and scheduled tasks. Result selection opens the item. | Local workspace data only. |
| Claude chat and projects | Persistent conversations, attachments, skills, artifact templates, search, archive and real project folders. | Document knowledge indexing, cloud sync and shared projects. |
| Artifacts | Generated fenced artifacts, Markdown preview, editable starter prompts for a project brief, decision log or schema, copy and export. | App hosting, executable previews, revision history and collaborative publishing. |
| Account | Local workspace and provider credentials. | Claude identity, organization and device management. |
| Billing | Provider selection includes free-only OpenRouter routing. | Subscription, invoices and payment portal. |
| Usage | Session totals and latest-turn tokens from Codex in the Code composer. | Weekly account limits, usage credits and billing information. |
| Appearance | Theme, UI font (SF Pro; Claude's Anthropic Sans is proprietary and not bundled), response font (New York serif), transcript width, conversation size, reduced motion and persistent popups. | Contrast preferences, message virtualization, scroll-on-send, code themes and separate code typography. |
| Your Claude | Workspace-wide instructions, project instruction files and reusable skills. | Managed memory and per-user profile sync. |
| Capabilities | Local files, project tools, Markdown artifacts and terminal. | Voice, Chrome integration, computer-use connectors and interactive charts. |
| Notifications | In-app status, dismissible popups, unread dots on sessions that finish in the background and an optional macOS notification (Settings → General). | Per-event toggles, email and attention settings. |
| Privacy | Local history, export and credentials in a private 0600 file. | Hosted retention, training and location settings. |
| Wellbeing | — | Time limits, focus reminders and reflection settings. |
| Plugins | All, Connectors and Skills filters, local manifest import and MCP stdio tools. | Vendor catalog, remote OAuth connectors and organization policies. |
| Code | Codex App Server, optional Claude Code with nested Codex, editable project instructions, review permissions, worktrees and terminal. | Managed cloud sessions, PR workflows, automatic memory and remote control. |
| Desktop app | Native window, app menu shortcuts, file pickers and companion windows. | Login launch, menu bar configuration, keep-awake and download/browser preferences. |

The free OpenRouter run used `nvidia/nemotron-3-ultra-550b-a55b:free`. Direct Codex returned the marker from a temporary project. In the 0.1.2 Claude Code run, the nested Codex MCP review tool was called, but the free model did not echo the marker on two retries, so that check is inconclusive (the same nested check passed on 0.1.1). A separate read-only Codex turn used the same Project brief starter as the desktop UI, read a unique project name from a file and included a second tag supplied by AGENTS.md inside the generated Markdown artifact. The homepage, search, preferences, permission flow and pet-switching controls have separate renderer checks.

## Harness request size (December 6)

Same task (read `verification.txt` and repeat it) through Ditto's gateway to a local stand-in model, measuring the bytes each harness sends. Roughly four bytes make a token.

| Harness | Largest single request | Whole task |
| --- | --- | --- |
| Ditto Code (Pi) | 10.9 KB | 21.6 KB in 2 requests |
| DeepSeek Harness | 26.8 KB | 53.1 KB in 2 requests |
| OpenCode | 42.7 KB | 87.3 KB in 3 requests |
| Claude Code | 51.0 KB | did not finish on the stand-in model |
| Codex | 226.0 KB | did not finish (Responses API, which the stand-in does not serve) |
