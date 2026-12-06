## 1. Build and run Ditto

Install the Xcode Command Line Tools, Node.js 22.12 or newer, and stable Rust on macOS. Clone the source you have access to and start the desktop app.

```sh
git clone https://github.com/JayDev-27/claude-desktop-ditto.git
cd claude-desktop-ditto
npm ci
npm run desktop
```

The source repository requires access while it is private. See [Installation](../installation/) for bundle and dictation requirements.

## 2. Connect a model

Open **Settings → Providers**. For local inference, start Ollama with a model installed, select **Ollama**, and discover models. For hosted inference, choose a preset such as **OpenRouter Free**, enter your own key in Settings, and choose a model.

Start in **Chat** and send a short prompt to verify the connection. Hosted models receive the prompt and context selected for the turn.

## 3. Open a Code session

Install the CLI for your chosen [harness](../harness/), switch to **Code**, and select a local folder. Choose the harness in the composer. Start in a review or plan mode when exploring a project, then give Ditto a small task with a clear expected result.
