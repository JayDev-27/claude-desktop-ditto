## Model list is empty

Verify that the server is running, check the base URL and key, and confirm the model is installed or enabled on the provider. Try the exact model ID if discovery is unavailable.

## Chat works, Code fails

Check that the selected CLI runs in a terminal and that your endpoint supports its protocol. Try a small coding task with a model known to support tool calls. A free route may return a rate limit or temporarily leave the catalog.

## The microphone does not record

In **System Settings → Privacy & Security → Microphone**, check that Ditto has access. Use a build with the Whisper resources prepared. On a source checkout, run `npm run prepare:voice` before trying again.

## Report a problem

Open an [issue on GitHub](https://github.com/JayDev-27/claude-desktop-ditto/issues) if you have access. Include your macOS version, Ditto version, selected harness, provider, and steps to reproduce. Remove API keys, private prompts, and sensitive file paths first.
