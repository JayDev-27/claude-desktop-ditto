## 1. Load a model and start the LM Studio server

1. Download and open [LM Studio](https://lmstudio.ai).
2. Search for and download an instruction-tuned model with tool support (for example, `qwen2.5-coder-7b-instruct` or `qwen3-8b`).
3. Open the **Developer** (Local Server) tab, load the model, and set **Context Length** to at least `16384` (or `32768` for coding sessions).
4. Click **Start Server**. By default, LM Studio listens on `http://127.0.0.1:1234`.

## 2. Configure Settings → Providers

1. Open **Settings → Providers** in Ditto.
2. Select the **LM Studio** preset (base URL `http://127.0.0.1:1234/v1`).
3. Leave the **API key** field blank unless you enabled authentication in LM Studio's server settings.
4. Click **Discover models** to pull the loaded model ID from LM Studio, then **Save connection**.

## 3. Check the connection in Chat

Open **Chat**, select your loaded LM Studio model in the composer, and send a short prompt like `Reply with OK`. Watch LM Studio's server log to confirm the request arrives locally.

## 4. Compatible coding harnesses

| Harness | Support | Notes |
| --- | --- | --- |
| **OpenCode** | Works | Uses Chat Completions through Ditto's local gateway. |
| **Ditto Code** | Works | Lightweight RPC loop suited for local quantization sizes. |
| **DeepSeek Harness** | Works | Runs via `dsh acp` on your loaded LM Studio model. |
| **Direct model** | Works | Uses Ditto's built-in file and command approvals. |
| **Claude Code** | Works | Uses LM Studio's Anthropic Messages endpoint (needs a recent LM Studio). Pick a model with strong tool calling and 32K+ context. |
| **Codex** | Works | Uses LM Studio's Responses endpoint. Same model advice as Claude Code. |
