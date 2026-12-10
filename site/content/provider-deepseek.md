## 1. Get a DeepSeek API key

1. Sign in at [platform.deepseek.com](https://platform.deepseek.com).
2. Open **API Keys** in the sidebar, click **Create new API key**, and copy the `sk-...` key.

## 2. Configure Settings → Providers

1. Open **Settings → Providers** in Ditto.
2. Select the **DeepSeek** preset (base URL `https://api.deepseek.com`).
3. Paste your `sk-...` API key.
4. Click **Discover models** or enter a working model ID:
   - `deepseek-chat` for general chat and coding tool calls.
   - `deepseek-reasoner` for step-by-step reasoning tasks.
5. Click **Save**.

## 3. Check the connection in Chat

Switch to **Chat**, select `deepseek-chat` in the composer, and send a quick prompt (`Reply with OK`).

## 4. Compatible coding harnesses

| Harness | Support | Notes |
| --- | --- | --- |
| **DeepSeek Harness** | Works | Built for DeepSeek models via `dsh acp`. |
| **OpenCode** | Works | Runs `deepseek-chat` through Ditto's local gateway. |
| **Ditto Code** | Works | Compact RPC loop with `deepseek-chat`. |
| **Claude Code** | Works | Routed through Ditto's gateway; use `deepseek-chat` for tool calling. |
| **Direct model** | Works | Uses Ditto's built-in file read/edit approvals. |
| **Codex** | Not supported | Codex requires Responses API semantics. |
