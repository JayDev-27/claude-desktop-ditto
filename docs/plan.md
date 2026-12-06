# Desktop implementation plan

Ditto is an independent macOS app with two workspace layouts. Rust owns model requests, credentials and filesystem operations. React renders the desktop interface in the system WebView.

| Milestone | Acceptance check |
| --- | --- |
| Study the installed apps | Observe Claude home and settings, Codex home and settings. Record documented capabilities and dependencies separately in the research notes. |
| Build the shared workspace | Switch between Chat and Code, create and search conversations, reopen a project, and restore state after relaunch. |
| Connect providers | Discover a local model, send a multi-turn chat, render streamed output and cancel a running request. Configure custom endpoints and Keychain-backed credentials. |
| Add project work | Select a folder, inspect files and working-tree changes, and review a model-proposed edit before applying it. |
| Add extensibility and personalization | Load skill instructions, connect a local MCP server, inspect tool requests, configure application settings and select a companion. |
| Verify and publish | Test the distribution build on this Mac, exercise a real provider, document coverage and publish the source on GitHub. |

## Design observations

On the inspected Mac the Codex workspace lives inside the ChatGPT application. Its narrow activity rail and project navigator flank a dark canvas, with a project-centered welcome and a composer near the bottom edge. Claude uses a wider navigation column without an activity rail, a serif greeting above the centered composer and a settings dialog with category navigation. The two layouts share Ditto's local conversation and project store. All product imagery and companion designs in Ditto are original.

## Further parity work

Track cloud identity and sync, hosted task execution, background jobs while Ditto is quit, voice conversations, remote computer control, team administration, worktrees, third-party marketplace entitlement handling and additional transports individually. Verify each feature on both reference apps before claiming equivalent behavior.

## December 6 desktop pass

The installed Claude Code view showed recent folders in the middle of a new session, an instructions action, and folder and worktree controls beneath the composer. Ditto now offers this layout alongside the Codex layout. Its instructions action edits AGENTS.md for Codex and CLAUDE.md for the combined harness. Both operations compare the reviewed contents before writing.

Codex App Server is the default coding engine. Direct chat uses the provider's Chat Completions endpoint. The alternate combined harness launches Claude Code with a local stdio MCP adapter that runs Codex for read-only investigations. The nested tool needs working inference over both Messages and Responses. The floating pet now reuses its existing window when the character changes, restores the user's floating preference, and exposes a quick-chat input.
