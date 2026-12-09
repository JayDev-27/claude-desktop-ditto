## Choose a runtime

Install a harness in **Settings → Code**, then pick it in the Code composer. Each session remembers its harness.

| Harness | What runs |
| --- | --- |
| OpenCode (default) | [OpenCode](https://opencode.ai) over the Agent Client Protocol, with its free models (no account) and compatible provider routes. |
| Claude Code | The installed [Claude Code CLI](https://code.claude.com/docs/en/overview) with your user, project and local settings, skills, plugins, hooks and slash commands. |
| Codex | The installed [Codex CLI](https://github.com/openai/codex) through App Server, with native sessions, Build / Plan modes, effort levels and approvals. |
| DeepSeek Harness | `dsh acp`, DeepSeek AI's plugin-based agent, on the model you select in Ditto. |
| Ditto Code | Ditto's own agent on Pi in RPC mode: approval cards, a read-only plan mode and trimmed tool output, on your selected provider. |

**More harnesses** in Settings adds two more. **Claude Code + Codex** runs Claude Code with a read-only Codex review tool and needs both CLIs. **Direct model** uses any provider's model with individually approved file reads and edits.

## Permissions and approvals

Permission modes depend on the harness: Manual, Accept edits, Plan, Auto and Bypass for Claude Code; Build and Plan for Codex and OpenCode. Risky steps appear as approval cards in the conversation, and plan approvals and questions get their own cards. Use Plan mode when looking through a new codebase.

## End-of-turn recaps

Claude Code sessions close a working turn with a short recap: what changed, and what is not done or not verified. When the next move is yours, the recap ends with one question and buttons that send the answer.

## Keep model and runtime compatible

The runtime manages sessions and tools; the chosen model supplies inference. Custom models from any provider reach Claude Code, Codex and OpenCode through Ditto's local gateway, which pins the model you chose. See [Providers](../providers/) for the protocols each harness needs. Free models vary in tool reliability and availability.
