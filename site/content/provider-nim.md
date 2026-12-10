## 1. Get an NVIDIA NIM API key

1. Sign in at [build.nvidia.com](https://build.nvidia.com).
2. Open any hosted model page (for example, `nvidia/nemotron-3.5-super-vl-120b-a12b`).
3. Click **Get API Key** and copy your `nvapi-...` key.

## 2. Configure Settings → Providers

1. Open **Settings → Providers** in Ditto.
2. Select the **NVIDIA NIM** preset (base URL `https://integrate.api.nvidia.com/v1`).
3. Paste your `nvapi-...` API key.
4. Click **Discover models** or enter a working model ID such as `nvidia/nemotron-3.5-super-vl-120b-a12b` (or `nvidia/nemotron-3-ultra-550b-a55b`).
5. Click **Save connection**.

## 3. Check the connection in Chat

Open **Chat**, select `nvidia/nemotron-3.5-super-vl-120b-a12b` in the composer, and send a short test prompt (`Reply with OK`).

## 4. Compatible coding harnesses

| Harness | Support | Notes |
| --- | --- | --- |
| **OpenCode** | Works | Connects via Chat Completions through Ditto's local gateway. |
| **Ditto Code** | Works | Compact prompt footprint; works well with Nemotron NIM models. |
| **DeepSeek Harness** | Works | Runs via `dsh acp` against your selected NIM model. |
| **Direct model** | Works | Uses Ditto's built-in file and command approvals. |
| **Claude Code** | Not supported | The hosted NIM API serves Chat Completions only; Claude Code needs Anthropic Messages. |
| **Codex** | Not supported | The hosted NIM API serves Chat Completions only; Codex needs the Responses API. |
