## 1. Install and start Ollama

Download Ollama from [ollama.com](https://ollama.com) and install it. Pull a model that supports tool calling before connecting Ditto:

```sh
ollama pull qwen3.5:4b
```

Ollama normally runs in the background after installation. If it is not running, start the local server:

```sh
ollama serve
```

The server listens on `http://127.0.0.1:11434`.

## 2. Configure Settings → Providers

1. Open **Settings → Providers** in Ditto.
2. Select the **Ollama** preset (base URL `http://127.0.0.1:11434/v1`).
3. Leave the **API key** field blank.
4. Click **Discover models** and pick `qwen3.5:4b` (or type `qwen3.5:4b` if you want to pin it manually), then **Save connection**.

## 3. Check the connection in Chat

Switch to **Chat**, select `qwen3.5:4b` in the composer's model menu, and send a short prompt such as `Reply with OK`. A quick reply confirms Ditto can reach your local Ollama server.

## 4. Compatible coding harnesses

| Harness | Support | Notes |
| --- | --- | --- |
| **OpenCode** | Works | Runs over Ditto's local gateway with Chat Completions. |
| **Ditto Code** | Works | Verified with `qwen3.5:4b`; uses minimal prompt overhead. |
| **DeepSeek Harness** | Works | Verified with `qwen3.5:4b` via `dsh acp`. |
| **Direct model** | Works | Uses Ditto's built-in file read/edit approvals. |
| **Claude Code** | Works | Ollama serves Anthropic Messages. Small models finish simple tasks; use a tool-capable model with a 32K+ context window for multi-file work. |
| **Codex** | Works | Ollama serves the Responses API. Same model advice as Claude Code. |

> **Tip:** Local models default to small context windows in Ollama. For multi-file coding sessions, increase `num_ctx` (for example, 32768) in your Ollama model settings.
