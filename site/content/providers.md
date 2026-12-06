## Connect a provider

In **Settings → Providers**, choose a preset, enter a key if required, discover models or enter the exact model ID, and save. Confirm the connection in Chat before starting a coding session.

| Provider | Connection |
| --- | --- |
| Ollama | A running local Ollama instance and an installed model. |
| LM Studio | Start its local API server and load a model. |
| OpenRouter / Free | An OpenRouter key and model ID. Free mode checks catalog prices and sets zero price ceilings. |
| NVIDIA NIM, Gemini, DeepSeek, OpenCode | A provider preset and the model ID enabled for that endpoint. |
| Custom | Your own API base URL and a compatible model. |

## Match the harness protocol

Direct Chat uses Chat Completions. Codex App Server needs Responses semantics. Claude Code needs Messages semantics. Model support for tools, images, or reasoning depends on the provider and route. A successful Chat request confirms that connection alone.

## Credentials and data

Enter credentials in Ditto's Settings. The macOS app keeps them in a file restricted to your user. Hosted models receive the conversation and context selected for the turn. Local endpoints keep inference on the configured machine.
