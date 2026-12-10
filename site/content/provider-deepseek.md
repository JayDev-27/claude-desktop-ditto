## 1. Get a DeepSeek API key

1. Sign in at [platform.deepseek.com](https://platform.deepseek.com).
2. Open **API Keys** in the sidebar, click **Create new API key**, and copy the `sk-...` key.

## 2. Configure Settings → Providers

1. Open **Settings → Providers** in Ditto.
2. Select the **DeepSeek** preset (base URL `https://api.deepseek.com`).
3. Paste your `sk-...` API key.
4. Click **Discover models** or enter a working model ID:
   - `deepseek-flash` for general chat and coding tool calls.
   - `deepseek-v4-pro` for harder reasoning and long coding tasks.

   The older `deepseek-chat` and `deepseek-reasoner` names were retired in July 2026.
5. Click **Save connection**.

## 3. Check the connection in Chat

Switch to **Chat**, select `deepseek-flash` in the composer, and send a quick prompt (`Reply with OK`).

## 4. Compatible coding harnesses

| Harness | Support | Notes |
| --- | --- | --- |
| **DeepSeek Harness** | Works | Built for DeepSeek models via `dsh acp`. |
| **OpenCode** | Works | Runs `deepseek-flash` through Ditto's local gateway. |
| **Ditto Code** | Works | Compact RPC loop with `deepseek-flash`. |
| **Claude Code** | Works | Ditto sends Claude Code's Messages requests to DeepSeek's Anthropic-compatible endpoint. |
| **Direct model** | Works | Uses Ditto's built-in file read/edit approvals. |
| **Codex** | Untested | DeepSeek documents a Responses endpoint, but Codex hasn't been verified on it yet. |
