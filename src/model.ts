export type Mode = "chat" | "code" | "cowork";
export type Engine = "direct" | "codex" | "claude-codex";
export type Page =
  "home" | "projects" | "artifacts" | "scheduled" | "plugins" | "archive";
export type Provider = {
  id: string;
  name: string;
  base: string;
  modelsUrl?: string;
  freeOnly: boolean;
  local?: boolean;
};
export const providers: Provider[] = [
  {
    id: "ollama",
    name: "Ollama",
    base: "http://127.0.0.1:11434/v1",
    local: true,
  },
  {
    id: "lmstudio",
    name: "LM Studio",
    base: "http://127.0.0.1:1234/v1",
    local: true,
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    base: "https://openrouter.ai/api/v1",
  },
  {
    id: "free",
    name: "OpenRouter · Free",
    base: "https://openrouter.ai/api/v1",
    freeOnly: true,
  },
  {
    id: "nim",
    name: "NVIDIA NIM",
    base: "https://integrate.api.nvidia.com/v1",
  },
  {
    id: "gemini",
    name: "Gemini",
    base: "https://generativelanguage.googleapis.com/v1beta/openai",
  },
  { id: "deepseek", name: "DeepSeek", base: "https://api.deepseek.com" },
  {
    id: "opencode",
    name: "OpenCode",
    base: "https://opencode.ai/inference/openai/v1",
    modelsUrl: "https://opencode.ai/inference/v1/models",
  },
  {
    id: "custom",
    name: "Custom endpoint",
    base: "http://127.0.0.1:8080/v1",
    local: true,
  },
].map((v) => ({ ...v, freeOnly: v.freeOnly ?? false }));
export type Attachment = { name: string; content: string; mime?: string };
export type Skill = { id: string; name: string; content: string };
export type ToolCall = {
  id: string;
  type: "function";
  extra_content?: unknown;
  function: { name: string; arguments: string };
};
export type TokenUsage = {
  last: { totalTokens: number; inputTokens: number; outputTokens: number };
  total: { totalTokens: number; inputTokens: number; outputTokens: number };
  modelContextWindow?: number | null;
};
export type Message = {
  usage?: TokenUsage;
  id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  files?: Attachment[];
  model?: string;
  provider?: string;
  reasoning?: string;
  error?: string;
  calls?: ToolCall[];
  callId?: string;
  skill?: string;
  activity?: string[];
};
export type Thread = {
  id: string;
  title: string;
  mode: Mode;
  engine?: Engine;
  harnessSession?: string;
  sessionTag?: string;
  root: string;
  at: number;
  messages: Message[];
  pinned?: boolean;
  archived?: boolean;
};
export type Server = {
  id: string;
  name: string;
  command: string;
  args: string[];
};
export type Schedule = {
  id: string;
  name: string;
  prompt: string;
  interval: number;
  next: number;
  active: boolean;
  provider: string;
  model: string;
};
export type Settings = {
  interfaceFont: "system" | "sans" | "serif";
  responseFont: "default" | "sans" | "serif" | "mono";
  transcriptWidth: "standard" | "narrow" | "wide";
  reduceMotion: boolean;
  persistentPopups: boolean;
  projectOrder: "recent" | "name";
  sidebarWidth: number;
  dismissedInstructions: string[];
  codeLayout: "claude" | "codex";
  engine: Engine;
  planOnly: boolean;
  floatingPet: boolean;
  theme: "system" | "light" | "dark";
  size: "compact" | "standard" | "large";
  sendEnter: boolean;
  instructions: string;
  pet: string;
  petSize: number;
  customPets: { id: string; name: string }[];
  provider: string;
  models: Record<string, string>;
  bases: Record<string, string>;
  tools: boolean;
  showRecents: boolean;
};
export type Store = {
  version: 1;
  settings: Settings;
  threads: Thread[];
  active: string | null;
  projects: string[];
  root: string;
  mode: Mode;
  skills: Skill[];
  servers: Server[];
  schedules: Schedule[];
};
export const uid = () => crypto.randomUUID();
export const defaults: Store = {
  version: 1,
  threads: [],
  active: null,
  projects: [],
  root: "",
  mode: "code",
  servers: [],
  schedules: [],
  settings: {
    interfaceFont: "system",
    responseFont: "default",
    transcriptWidth: "standard",
    reduceMotion: false,
    persistentPopups: false,
    projectOrder: "recent",
    sidebarWidth: 254,
    dismissedInstructions: [],
    codeLayout: "claude",
    engine: "codex",
    planOnly: false,
    floatingPet: false,
    theme: "system",
    size: "standard",
    sendEnter: true,
    instructions: "",
    pet: "none",
    petSize: 56,
    customPets: [],
    provider: "ollama",
    models: {},
    bases: {},
    tools: true,
    showRecents: true,
  },
  skills: [
    {
      id: "review",
      name: "Code review",
      content:
        "Review the supplied work for correctness, regressions and missing edge cases. Lead with specific findings and include file references where available.",
    },
    {
      id: "plan",
      name: "Implementation plan",
      content:
        "Create an implementation plan grounded in the supplied project. Identify dependencies, reversible steps and acceptance checks.",
    },
    {
      id: "write",
      name: "Writing partner",
      content:
        "Edit the supplied text for clarity while preserving its intent and voice. Explain substantive changes briefly.",
    },
  ],
};
export const activeProvider = (
  s: Store,
  id = s.settings.provider,
): Provider => {
  const p = providers.find((v) => v.id === id) ?? providers[0];
  return {
    ...p,
    base: s.settings.bases[p.id] || p.base,
    modelsUrl:
      s.settings.bases[p.id] && s.settings.bases[p.id] !== p.base
        ? undefined
        : p.modelsUrl,
  };
};
export const leaf = (v: string) =>
  v.split("/").filter(Boolean).at(-1) ?? "Workspace";
export function artifacts(threads: Thread[]) {
  return threads.flatMap((t) =>
    t.messages
      .filter((m) => m.role === "assistant")
      .flatMap((m) =>
        [...m.content.matchAll(/^```([^\n`]*)\n([\s\S]*?)^```[ \t]*$/gm)].map(
          (b, i) => ({
            id: m.id + "-" + i,
            thread: t.id,
            title: t.title,
            language: b[1].trim() || "text",
            content: b[2],
            date: t.at,
          }),
        ),
      ),
  );
}
export const codeTools = [
  {
    type: "function",
    function: {
      name: "read_project_file",
      description:
        "Request a user-reviewed read of a UTF-8 file in the selected project.",
      parameters: {
        type: "object",
        properties: { path: { type: "string" } },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_file",
      description:
        "Propose the complete contents of one project file. The user reviews the diff before applying.",
      parameters: {
        type: "object",
        properties: { path: { type: "string" }, content: { type: "string" } },
        required: ["path", "content"],
      },
    },
  },
];
export function wireMessages(messages: Message[], provider?: string) {
  return messages
    .filter(
      (m) =>
        m.content || m.files?.length || m.calls?.length || m.role === "tool",
    )
    .map((m) => {
      const content = [
        m.skill ? "Requested skill instructions:\n" + m.skill : "",
        m.content,
        ...(m.files || [])
          .filter((f) => !f.mime)
          .map((f) => "Attached file " + f.name + "\n" + f.content),
      ]
        .filter(Boolean)
        .join("\n\n");
      const images = (m.files || []).filter((f) => f.mime);
      const parts = images.length
        ? [
            ...(content ? [{ type: "text", text: content }] : []),
            ...images.map((f) => ({
              type: "image_url",
              image_url: { url: "data:" + f.mime + ";base64," + f.content },
            })),
          ]
        : content;
      return {
        role: m.role,
        content: parts,
        ...(m.reasoning && m.provider === provider
          ? { reasoning_content: m.reasoning }
          : {}),
        ...(m.calls?.length ? { tool_calls: m.calls } : {}),
        ...(m.callId ? { tool_call_id: m.callId } : {}),
      };
    });
}
