## 1. Get an NVIDIA NIM API key

1. Sign in at [build.nvidia.com](https://build.nvidia.com).
2. Open any hosted model page (for example, `meta/llama-3.3-70b-instruct`).
3. Click **Get API Key** and copy your `nvapi-...` key.

## 2. Configure Settings → Providers

1. Open **Settings → Providers** in Ditto.
2. Select the **NVIDIA NIM** preset (base URL `https://integrate.api.nvidia.com/v1`).
3. Paste your `nvapi-...` API key.
4. Click **Discover models** or enter a working model ID such as `meta/llama-3.3-70b-instruct` (or `nvidia/llama-3.3-nemotron-super-49b-v1`).
5. Click **Save**.

## 3. Check the connection in Chat

Open **Chat**, select `meta/llama-3.3-70b-instruct` in the composer, and send a short test prompt (`Reply with OK`).

## 4. Compatible coding harnesses

| Harness | Support | Notes |
| --- | --- | --- |
| **OpenCode** | Works | Connects via Chat Completions through Ditto's local gateway. |
| **Ditto Code** | Works | Compact prompt footprint; works well with Llama 3.3 and Nemotron NIM models. |
| **DeepSeek Harness** | Works | Runs via `dsh acp` against your selected NIM model. |
| **Claude Code** | Works | Routed through Ditto's gateway; pick a tool-capable model like `meta/llama-3.3-70b-instruct`. |
| **Direct model** | Works | Uses Ditto's built-in file and command approvals. |
| **Codex** | Not supported | Codex requires Responses API semantics. |
