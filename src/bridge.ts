import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import { defaults, type Server, type Store, type Provider, type ToolCall, type TokenUsage } from "./model";
export const desktop = isTauri();
export async function native<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!desktop) throw new Error("Open the Ditto app to use this Mac feature.");
  return invoke<T>(cmd, args);
}
export type Model = { id: string; name: string; context?: number };
export const listModels = (provider: Provider) => native<Model[]>("list_models", { provider });
export async function loadStore(): Promise<Store> {
  const data: Store | null = desktop
    ? await native<Store | null>("load_state")
    : JSON.parse(localStorage.getItem("ditto-state") || "null");
  if (!data) return structuredClone(defaults);
  if (data.version !== 1) throw new Error("This workspace uses an unsupported storage version.");
  const versions = data.exploreVersions ?? [];
  const drafts = Object.entries(data.exploreDrafts ?? {}).flatMap(([starterId, content]) => {
    if (versions.some((version) => version.starterId === starterId && version.content === content)) return [];
    const title = /^#\s+(.+)$/m.exec(content)?.[1].trim() || starterId.replace(/-/g, " ");
    return [{ id: "explore-draft-" + starterId, starterId, title, content, updated: 0 }];
  });
  // Cowork was removed, as in Claude: its saved tasks open as chats.
  const plain = (m: string) => (m === "cowork" ? "chat" : m) as Store["mode"];
  return {
    ...structuredClone(defaults),
    ...data,
    mode: plain(data.mode ?? defaults.mode),
    threads: (data.threads ?? []).map((t) => ({ ...t, mode: plain(t.mode) })),
    exploreDrafts: undefined,
    exploreVersions: drafts.length ? [...versions, ...drafts] : data.exploreVersions,
    settings: {
      ...defaults.settings,
      ...data.settings,
      // Older builds defaulted to the Claude account; automatic picks the
      // account only when Claude Code is signed in.
      ...(data.settings?.inferenceRev !== 2
        ? {
            claudeInference: data.settings?.claudeInference === "provider" ? "provider" : "auto",
            inferenceRev: 2,
          }
        : {}),
      // Ditto now matches Claude Desktop's layout: move saved Codex layouts over
      // once. The Codex layout stays available in Settings → Appearance.
      ...(data.settings?.layoutRev !== 1 ? { codeLayout: "claude", layoutRev: 1 } : {}),
      // Earlier builds saved a default as an explicit sans-serif choice.
      ...(data.settings?.fontRev !== 1 ? { responseFont: "default", fontRev: 1 } : {}),
      ...(data.settings?.engineRev !== 1
        ? {
            // Keep a valid saved harness; anything else starts on OpenCode, the default.
            engine: ["opencode", "claude", "codex", "deepseek", "ditto", "claude-codex", "direct"].includes(
              data.settings?.engine,
            )
              ? data.settings.engine
              : "opencode",
            engineRev: 1,
          }
        : {}),
    },
  };
}
let saveQueue = Promise.resolve();
export function persist(full: Store) {
  // Incognito chats live only in memory.
  const state = full.threads.some((t) => t.incognito)
    ? {
        ...full,
        threads: full.threads.filter((t) => !t.incognito),
        active: full.threads.some((t) => t.id === full.active && t.incognito) ? null : full.active,
      }
    : full;
  const write = () =>
    desktop
      ? native<void>("save_state", { state })
      : Promise.resolve(localStorage.setItem("ditto-state", JSON.stringify(state)));
  saveQueue = saveQueue.catch(() => {}).then(write);
  return saveQueue;
}
export type Delta = {
  content?: string;
  reasoning_content?: string;
  tool_calls?: {
    index?: number;
    id?: string;
    extra_content?: unknown;
    function?: { name?: string; arguments?: string };
  }[];
};
type Response = {
  ditto_complete?: boolean;
  choices?: { delta?: Delta; message?: Delta }[];
};
export async function stream(
  id: string,
  provider: Provider,
  body: Record<string, unknown>,
  update: (text: string, calls: ToolCall[], reasoning?: string) => void,
) {
  const channel = new Channel<Response>();
  let text = "",
    reasoning = "";
  let complete!: () => void;
  const delivered = new Promise<void>((res) => {
    complete = res;
  });
  const calls: ToolCall[] = [];
  channel.onmessage = (data) => {
    if (data.ditto_complete) {
      complete();
      return;
    }
    const choice = data.choices?.[0];
    const d = choice?.delta ?? choice?.message;
    if (!d) return;
    reasoning += d.reasoning_content ?? "";
    text += d.content ?? "";
    d.tool_calls?.forEach((v, i) => {
      const ix = v.index ?? i;
      const item = (calls[ix] ??= {
        id: "",
        type: "function",
        function: { name: "", arguments: "" },
      });
      if (v.id) item.id = v.id;
      if (v.extra_content) item.extra_content = v.extra_content;
      item.function.name += v.function?.name ?? "";
      item.function.arguments += v.function?.arguments ?? "";
    });
    if (d.content) update(text, []);
  };
  await native("chat", { id, provider, body, events: channel });
  await delivered;
  update(text, calls.filter(Boolean), reasoning || undefined);
  if (!text && !calls.length) throw new Error("The selected model returned an empty reply.");
}

/** `always`: offer “Always allow” (connector tools in chats). */
export type Approval = {
  id: string;
  name: string;
  input: unknown;
  always?: boolean;
  /** A chat connector's tool: the card shows its logo and a readable name, like Claude's. */
  connector?: { server: Server; tool: string };
};
export type DictationPartial = { owner: string | null; text: string };
export type AgentEvent = {
  usage?: TokenUsage;
  text?: string;
  reasoning?: string;
  session?: string;
  activity?: string;
  approval?: Approval;
  complete?: boolean;
  todos?: import("./ClaudeCode").Todo[];
  cost?: Cost;
  /** Claude Code's rate_limit_event: the plan's 5-hour and weekly windows. */
  planLimits?: {
    unifiedWindows?: Record<string, { utilization?: number; resetsAt?: number; status?: string }>;
    rateLimitType?: string;
    resetsAt?: number;
  };
  init?: {
    model?: string;
    permissionMode?: string;
    slashCommands?: string[];
    skills?: string[];
    agents?: string[];
    plugins?: string[];
    version?: string;
  };
};
export type Cost = {
  usd?: number;
  turns?: number;
  durationMs?: number;
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
  /** Tokens in the context window after the turn's last model call. */
  context?: number | null;
  contextWindow?: number | null;
  maxOutput?: number | null;
  model?: string | null;
};
export async function agentTurn(
  id: string,
  provider: Provider,
  turn: {
    planOnly: boolean;
    engine: string;
    root: string;
    model: string;
    prompt: string;
    session?: string;
    permissionMode?: string;
    inference?: "account" | "provider";
    effort?: string;
    outputStyle?: string;
    fast?: boolean;
    images?: { mime: string; data: string }[];
    fork?: boolean;
  },
  receive: (v: AgentEvent) => void,
) {
  let done!: () => void;
  const allDelivered = new Promise<void>((resolve) => {
    done = resolve;
  });
  const channel = new Channel<AgentEvent>((v) => {
    receive(v);
    if (v.complete) done();
  });
  await native("agent_turn", { id, provider, turn, events: channel });
  await allDelivered;
}
