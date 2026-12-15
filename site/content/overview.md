Ditto is an open source macOS workspace for talking to models and working on local code. Pick a provider for inference and a coding harness for the tools that run inside a project. Version 0.1.0, the first release, is [available to download](https://github.com/JayDev-27/claude-desktop-ditto/releases/download/v0.1.0/Ditto_0.1.0_aarch64.dmg) for Apple silicon.

## What you can do

| Workspace | Use it for |
| --- | --- |
| Chat | Stream a conversation, attach files, images or a screenshot, branch and retry replies, search history, and export Markdown. |
| Code | Open a project with one of five coding harnesses, review the diff line by line, and answer the recap at the end of each turn. |
| Ditto Duet | Talk to a companion in channels, hand off tasks, schedule check-ins, make documents together and call it by voice. |

Artifacts, plugins, skills, MCP tools, on-device dictation, read-aloud voices and pixel pets work across all of them.

## Where things run

The desktop app, workspace files, and conversation history live on your Mac. With Ollama or another local endpoint, inference also runs locally. With a hosted provider, Ditto sends that turn's prompt and selected context to the configured endpoint. A [cloud session](cloud/) runs its agent on your own SSH server or a GitHub Codespace instead of your Mac.

## Start here

Follow the [Quickstart](quickstart/) to install Ditto, connect a model, and open a Code session. Use the [provider guide](providers/) to check what each connection supports, and the [release notes](release-notes/) for what is new.
