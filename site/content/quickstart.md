## 1. Install Ditto

[Download Ditto 0.1.0](https://github.com/JayDev-27/claude-desktop-ditto/releases/download/v0.1.0/Ditto_0.1.0_aarch64.dmg) (77 MB, Apple silicon), open the disk image, and drag Ditto into **Applications**.

This first build isn't signed or notarized yet, so macOS warns you the first time. Right-click Ditto in Applications, choose **Open**, then confirm. If macOS says the app is damaged, run this once:

```sh
xattr -dr com.apple.quarantine /Applications/Ditto.app
```

On an Intel Mac, or to work on Ditto itself, [build from source](../installation/) instead.

## 2. Connect a model

The fastest start needs no account: open **Settings → Code**, click **Install** next to OpenCode, and pick a model under **Free models** in the Code composer.

To use your own models, open **Settings → Providers**. For local inference, start Ollama with a model installed, select **Ollama**, and discover models. For hosted inference, choose a preset such as **OpenRouter Free**, enter your own key, and choose a model. Send a short prompt in **Chat** to check the connection. Hosted models receive the prompt and context selected for the turn.

## 3. Open a Code session

Switch to **Code** and choose a local folder. Pick the [harness](../harness/) and model in the composer; OpenCode is the default. Start in **Plan** mode when exploring a new project, then give Ditto a small task with a clear expected result.

When the turn finishes, Ditto shows a short recap. If the agent needs a decision, the recap ends with a question and buttons that answer it. Press **⌘⇧D** to review the diff.
