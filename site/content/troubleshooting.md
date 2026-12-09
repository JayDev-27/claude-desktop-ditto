## macOS won't open Ditto

Ditto 0.1.0 isn't signed or notarized yet. Right-click Ditto in **Applications**, choose **Open**, then confirm. If macOS says the app is damaged and can't be opened, run this once and open it again:

```sh
xattr -dr com.apple.quarantine /Applications/Ditto.app
```

## Model list is empty

Verify that the server is running, check the base URL and key, and confirm the model is installed or enabled on the provider. Try the exact model ID if discovery is unavailable.

## Chat works, Code fails

Open **Settings → Code** and check that the harness shows as installed and, for Claude Code and Codex, signed in. Make sure your endpoint supports the harness's protocol, and try a small task with a model known to support tool calls. A free route may return a rate limit or temporarily leave the catalog.

## A cloud session won't start

In **Settings → Cloud**, choose **Check** next to the server or codespace. It lists anything missing, such as tmux, git, or the agent CLI. For an SSH server, confirm that `ssh <host>` works in Terminal without a password prompt. For Codespaces, run `gh auth status`.

## My phone can't connect

Remote Control works over your local network. Put your phone on the same Wi-Fi as your Mac, then scan a fresh code. Guest networks that isolate devices block the connection.

## The microphone does not record

In **System Settings → Privacy & Security → Microphone**, check that Ditto has access. On a source checkout, run `npm run prepare:voice` before trying again.

## Report a problem

Open an [issue on GitHub](https://github.com/JayDev-27/claude-desktop-ditto/issues). Include your macOS version, Ditto version (shown in **Settings → General**), selected harness, provider, and steps to reproduce. Remove API keys, private prompts, and sensitive file paths first.
