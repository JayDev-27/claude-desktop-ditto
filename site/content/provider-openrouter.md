## 1. Get an OpenRouter API key

1. Sign in at [openrouter.ai](https://openrouter.ai) and open [Keys](https://openrouter.ai/keys).
2. Click **Create API Key**, give it a name, and copy the `sk-or-v1-...` key.
3. No paid credit is required if you use **OpenRouter · Free** with `:free` models.

## 2. Configure Settings → Providers

1. Open **Settings → Providers** in Ditto.
2. Choose a preset:
   - **OpenRouter · Free** (`https://openrouter.ai/api/v1`) — filters discovery to zero-priced models and enforces zero price ceilings so you never incur charges.
   - **OpenRouter** (`https://openrouter.ai/api/v1`) — gives access to all paid and free OpenRouter models.
3. Paste your `sk-or-v1-...` API key.
4. Click **Discover models** and select a working model ID:
   - **Free**: `nvidia/nemotron-3-super-vl:free` or `nvidia/nemotron-3-ultra-550b-a55b:free`
   - **Paid**: `anthropic/claude-sonnet-4` or `openai/gpt-4.1`
5. Click **Save**.

## 3. Check the connection in Chat

Switch to **Chat**, choose the model you saved, and send a short prompt (`Reply with OK`). If you see a rate-limit notice on a `:free` route, wait a moment or pick another `:free` model from discovery.

## 4. Compatible coding harnesses

| Harness | Support | Notes |
| --- | --- | --- |
| **OpenCode** | Works | Verified end-to-end with `nvidia/nemotron-3-super-vl:free`. |
| **Ditto Code** | Works | Lowest token overhead; verified with `:free` Nemotron routes. |
| **DeepSeek Harness** | Works | Verified end-to-end with `nvidia/nemotron-3-super-vl:free`. |
| **Claude Code** | Works | Supported through Ditto's gateway; paid models give the most reliable tool calls. |
| **Direct model** | Works | Works on both free and paid OpenRouter routes. |
| **Codex** | Route-dependent | Works when paired with Responses-capable OpenAI routes. |
