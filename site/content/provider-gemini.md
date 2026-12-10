## 1. Get a Gemini API key

1. Open [Google AI Studio API Keys](https://aistudio.google.com/apikey) and sign in with your Google account.
2. Click **Create API key**, choose or create a project, and copy the key (`AIza...`).

## 2. Configure Settings → Providers

1. Open **Settings → Providers** in Ditto.
2. Select the **Gemini** preset (base URL `https://generativelanguage.googleapis.com/v1beta/openai`).
3. Paste your Gemini API key.
4. Click **Discover models** or enter a working model ID such as `gemini-3.5-flash-lite` (fast) or `gemini-4-carbon` (strongest reasoning).
5. Click **Save connection**.

## 3. Check the connection in Chat

Open **Chat**, select `gemini-3.5-flash-lite` in the composer, and send a short prompt (`Reply with OK`).

## 4. Compatible coding harnesses

| Harness | Support | Notes |
| --- | --- | --- |
| **OpenCode** | Works | Uses Gemini's OpenAI-compatible Chat Completions endpoint via Ditto's gateway. |
| **Ditto Code** | Works | Fast tool-calling loop with `gemini-3.5-flash-lite` and `gemini-4-carbon`. |
| **DeepSeek Harness** | Works | Runs via `dsh acp` on your selected Gemini model. |
| **Direct model** | Works | Supports text, image attachments, and tool approvals. |
| **Claude Code** | Not supported | Gemini's OpenAI-compatible endpoint serves Chat Completions only; Claude Code needs Anthropic Messages. |
| **Codex** | Not supported | Gemini's OpenAI-compatible endpoint serves Chat Completions only; Codex needs the Responses API. |
