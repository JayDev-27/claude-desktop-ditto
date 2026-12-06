## Choose a runtime

Select the harness in the Code composer. Install the applicable CLI and make sure Ditto can find it.

| Harness | What runs |
| --- | --- |
| Codex | The installed [Codex CLI](https://github.com/openai/codex) through App Server, with native sessions and approvals. |
| Claude Code | The installed [Claude Code CLI](https://code.claude.com/docs/en/overview) with its user and project settings. |
| Claude Code + Codex | Claude Code with a local MCP adapter that delegates read-only investigation to Codex. Install both CLIs. |
| Direct | A model connection with individually reviewed workspace operations. |

## Inspect approvals

The harness in use determines its available permission modes. Review file changes and tool approvals in the conversation, and use plan or review mode when looking through a new codebase.

## Keep model and runtime compatible

The runtime manages sessions and tools. The chosen model supplies inference. See [Providers](../providers/) for the required endpoint protocols. Free models can vary in tool reliability and availability.
