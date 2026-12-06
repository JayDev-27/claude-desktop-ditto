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
