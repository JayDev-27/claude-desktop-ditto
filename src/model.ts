export type Mode = "chat" | "code";
export type Engine = "direct" | "codex" | "claude-codex" | "claude" | "opencode" | "deepseek" | "ditto";
export type Page =
  "home" | "projects" | "project" | "artifacts" | "explore" | "scheduled" | "duo" | "plugins" | "archive";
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
  /** When the message was added (missing on history from before timestamps). */
  at?: number;
  files?: Attachment[];
  model?: string;
  provider?: string;
  reasoning?: string;
  /** Pinned from Claude Code's reply actions; listed under Pinned in the side panel. */
  pinned?: boolean;
  /** Thumbs up or down on a reply, with an optional note. Kept on this Mac. */
  feedback?: "up" | "down";
  feedbackNote?: string;
  /** Every version of a retried reply, like Claude's ‹ 2 / 2 ›; altAt is the one shown. */
  alts?: (Omit<Message, "id" | "alts" | "altAt"> & { tail?: Message[] })[];
  altAt?: number;
  /** How long the model thought before answering. */
  thoughtMs?: number;
  error?: string;
  calls?: ToolCall[];
  callId?: string;
  skill?: string;
  activity?: string[];
  /** Tool steps and where they fell in the reply text, to show them inline like Claude. */
  steps?: { at: number; text: string }[];
  todos?: import("./ClaudeCode").Todo[];
  /** Code sessions: a snapshot of the project's files taken just before this message ran. */
  checkpoint?: string;
  /** Sent by Ditto rather than typed (a companion check-in or approval): kept for the model, not shown. */
  hidden?: boolean;
  cost?: import("./bridge").Cost;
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
  /** Incognito chat: never saved to disk or shown in history. */
  incognito?: boolean;
  /** Like Claude's per-chat Memory switch: this chat neither uses nor adds memory. */
  noMemory?: boolean;
  /** Finished while you were looking at another session. */
  unread?: boolean;
  /** Marked done: listed under Done until you send in it again. */
  done?: boolean;
  /** Auto-fix: when the open pull request's checks fail, send the failures to this session (up to 3 times). */
  autoFix?: { on: boolean; tries: number; last?: string; comments?: number };
  /** A sidebar section you made; the session is listed there. */
  section?: string;
  /** The companion's own conversation ("main") or one of its channels (the channel's id). Never listed in Recents. */
  duo?: string;
  /** A coding session the companion started for one of its tasks. */
  duoTask?: string;
  /** Remote Control: follow and steer this session from your phone. */
  remote?: boolean;
  /** /goal: the session keeps working until the agent says the goal is met. */
  goal?: {
    text: string;
    turns: number;
    status: "working" | "met" | "stopped";
    /** What the last check found. */
    last?: string;
    /** The reply already checked, so each turn is checked once. */
    checked?: string;
  };
  /** A cloud session: the agent runs on your server or a Codespace and keeps going while this Mac sleeps. */
  cloud?: {
    kind: "ssh" | "codespace";
    name: string;
    label?: string;
    agent: "claude" | "codex";
    /** Folder on the machine; empty means the session's own clone of `repo`. */
    dir: string;
    repo: string;
    /** The agent's own session id, for follow-ups. */
    session?: string;
    /** How far into the event log the transcript has read. */
    offset: number;
    /** A turn is running there. */
    active: boolean;
  };
};
export type Server = {
  id: string;
  name: string;
  /** A local server's program; empty for a remote connector. */
  command: string;
  args: string[];
  env?: Record<string, string>;
  /** The desktop extension it came from. */
  extension?: string;
  /** A remote connector's Streamable HTTP address. */
  url?: string;
  /** How a remote connector signs in. */
  auth?: "none" | "token" | "github" | "oauth";
  /** The company's site, for its icon. */
  site?: string;
  /** A desktop extension's own icon (data URL). */
  icon?: string;
  /** Offered to chats (default on). */
  enabled?: boolean;
  /** Tools you chose “Always allow” for. */
  allowed?: string[];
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
  interfaceFont: "system" | "sans" | "figtree" | "serif" | "opendyslexic" | "atkinson";
  responseFont: "default" | "sans" | "serif" | "mono";
  /** Stronger text and borders, like macOS Increase contrast. */
  contrast?: "standard" | "high";
  /** Typeface for code blocks and inline code. */
  codeFont?: "default" | "menlo" | "monaco" | "courier";
  /** Syntax colours for code blocks. */
  codeTheme?: "ditto" | "github" | "plain";
  /** Jump to the newest message when you send (on unless turned off). */
  scrollOnSend?: boolean;
  fontRev?: number;
  transcriptWidth: "standard" | "narrow" | "wide";
  reduceMotion: boolean;
  persistentPopups: boolean;
  /** "custom" keeps the order projects were dragged into. */
  projectOrder: "recent" | "name" | "custom";
  sidebarWidth: number;
  /** Sidebar destinations kept under More instead of in the list, as in Claude. */
  sidebarHidden: string[];
  /** Code's own choice, since Claude Code starts with Scheduled and Explore under More. */
  codeSidebarHidden: string[];
  duoSidebarWidth: number;
  panelWidth: number;
  dismissedInstructions: string[];
  codeLayout: "claude" | "codex";
  engine: Engine;
  planOnly: boolean;
  permissionMode: string;
  /** Settings → Code: show Bypass permissions in the mode menu. */
  allowBypass: boolean;
  /** Notify when a session finishes while Ditto is in the background. */
  notifications: boolean;
  /** Which events send that notification; each is on unless turned off. */
  notifyOn?: { done?: boolean; error?: boolean; approval?: boolean };
  /** Email notices through Mail to this address when you've been away from Ditto. */
  emailTo?: string;
  emailAfter?: number;
  /** Keep the Mac from sleeping while a session is running. */
  keepAwake?: boolean;
  /** Menu bar icon; on unless turned off, like Claude. */
  menuBar?: boolean;
  bounceDock?: boolean;
  /** Exports: ask where to save each time, or save straight into a folder. */
  downloads?: "ask" | "folder";
  /** Empty means ~/Downloads. */
  downloadFolder?: string;
  /** Browser app for links; empty means the Mac's default browser. */
  browser?: string;
  /** Wellbeing: minutes of active use before a break reminder; 0 or unset is off. */
  breakReminder?: number;
  /** Read aloud: which of the Mac's voices, how fast, and whether replies are read when they finish. */
  /** Research: many web searches in a row, then a report with citations. */
  research?: boolean;
  voice?: "female" | "male";
  /** Which natural voice reads aloud, once they're downloaded (e.g. "bf_emma"). */
  naturalVoice?: string;
  voiceRate?: number;
  autoRead?: boolean;
  /** Voice conversation: dictation sends itself and replies are read aloud. */
  voiceMode?: boolean;
  /** Compact a Claude Code session on its own once context is this full (percent); 0 or unset is off. */
  autoCompactAt?: number;
  /** Claude Code output style: default, Explanatory or Learning. */
  outputStyle?: string;
  /** Claude Code fast mode. */
  fastMode?: boolean;
  /** Wellbeing: minutes of active use a day before Ditto says so; 0 or unset is off. */
  dailyLimit?: number;
  /** The Claude plan's own limits as Claude Code last reported them (0–1 used, reset in Unix seconds). */
  planLimits?: { at: number; windows: Record<string, { utilization?: number; resetsAt?: number }> };
  /** Wellbeing: quiet hours ("HH:MM" local times) pause notifications and the Dock bounce. */
  quietHours?: boolean;
  quietFrom?: string;
  quietTo?: string;
  /** Days quiet hours start on (0 = Sunday), like Claude's day picker; every day when unset. */
  quietDays?: number[];
  /** Quick write, like Claude's: hold ⌃⌥Space in any app, speak, and Ditto types it. */
  quickWrite?: boolean;
  /** Transcript view: Normal hides steps, Focus shows only the words, Thinking shows reasoning, Verbose shows everything. */
  transcriptView: "normal" | "focus" | "thinking" | "verbose";
  /** Settings → Code: prefix for new worktree branches. */
  branchPrefix: string;
  claudeInference: "auto" | "account" | "provider";
  /** Codex: its own login (auto/account) or Ditto's provider. */
  codexInference?: "auto" | "account" | "provider";
  /** Codex model when signed in; empty uses Codex's default. */
  codexModel?: string;
  /** OpenCode: "account" uses OpenCode's own models (free Zen models included). */
  opencodeInference?: "account" | "provider";
  opencodeModel?: string;
  /** Chat asks reasoning models to think longer before answering. */
  extendedThinking?: boolean;
  webSearch?: boolean;
  /** Claude's response styles for Chat: a built-in one or the id of a custom style. */
  chatStyle?: string;
  /** Styles you wrote, like Claude's "Create & edit styles". */
  customStyles?: { id: string; name: string; prompt: string }[];
  /** Project folders starred in Chat; they sit under Starred in the sidebar, like Claude's. */
  starredProjects?: string[];
  /** Cloud environments: your SSH servers and saved Codespaces, and which agent runs there. */
  cloudHosts?: { name: string; dir?: string }[];
  cloudSpaces?: { name: string; label: string; repository: string }[];
  cloudAgent?: "claude" | "codex";
  /** Remote Control for every session, not only the ones you turn it on for. */
  remoteAll?: boolean;
  /** Interface zoom, like ⌘+ / ⌘− in Claude Desktop (1 = 100%). */
  zoom?: number;
  claudeModel: string;
  effort: string;
  displayName: string;
  /** Account profile, like Claude's Settings → Account. */
  fullName: string;
  avatar: string;
  work: string;
  inferenceRev?: number;
  /** Bumped when Ditto moves everyone to Claude Desktop's layout. */
  layoutRev?: number;
  engineRev?: number;
  floatingPet: boolean;
  theme: "system" | "light" | "dark";
  size: "compact" | "standard" | "large";
  sendEnter: boolean;
  /** Ids of shortcuts turned off in Settings → Keyboard shortcuts. */
  disabledShortcuts?: string[];
  /** Session rail cards turned off by right-clicking a card header. */
  hiddenCards?: string[];
  instructions: string;
  /** Memory: things Ditto keeps in mind across chats. */
  memory?: string[];
  /** Memory is used unless this is false. */
  useMemory?: boolean;
  /** Let the model save lasting facts to memory itself. */
  autoMemory?: boolean;
  pet: string;
  petSize: number;
  desktopPetSize?: number;
  customPets: { id: string; name: string }[];
  provider: string;
  models: Record<string, string>;
  bases: Record<string, string>;
  tools: boolean;
  showRecents: boolean;
};
export type ExploreVersion = {
  id: string;
  starterId: string;
  title: string;
  content: string;
  updated: number;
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
  /** Your own sidebar sections, in order. */
  sections?: Section[];
  /** Older Explore working copies, migrated to saved versions when the workspace loads. */
  exploreDrafts?: Record<string, string>;
  exploreVersions?: ExploreVersion[];
  /** Your companion: a proactive agent with your pet as its face. */
  duo?: import("./companion").Duo;
};
export type Section = { id: string; name: string };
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
    fontRev: 1,
    transcriptWidth: "standard",
    reduceMotion: false,
    persistentPopups: false,
    projectOrder: "recent",
    sidebarWidth: 272,
    // Claude's chat sidebar shows every destination until you move some under More.
    sidebarHidden: [],
    codeSidebarHidden: ["scheduled", "explore"],
    duoSidebarWidth: 218,
    panelWidth: 320,
    dismissedInstructions: [],
    codeLayout: "claude",
    // New workspaces are already migrated.
    layoutRev: 1,
    inferenceRev: 2,
    engineRev: 1,
    engine: "opencode",
    planOnly: false,
    permissionMode: "manual",
    allowBypass: false,
    notifications: true,
    transcriptView: "normal",
    branchPrefix: "ditto/",
    claudeInference: "auto",
    claudeModel: "default",
    effort: "",
    displayName: "",
    fullName: "",
    avatar: "",
    work: "",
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
/** Automatic memory: the model marks lasting facts with <remember> tags. */
export const autoMemoryPrompt =
  "When the user shares a lasting fact or preference about themselves that would help in future chats, add it at the very end of your reply as <remember>short fact in third person</remember>. Never do this for passing details, and don't mention it.";
/** The reply without <remember> tags (also hides a tag still streaming in). Other text is left exactly as is. */
export const stripMemory = (text: string) =>
  text.includes("<r")
    ? text
        .replace(/\s*<remember>[\s\S]*?(?:<\/remember>|$)/g, "")
        .replace(/<r(?:e(?:m(?:e(?:m(?:b(?:er?)?)?)?)?)?)?$/, "")
    : text;
/** The facts a finished reply asked to remember. */
export const memoriesIn = (text: string) =>
  [...text.matchAll(/<remember>([\s\S]*?)<\/remember>/g)]
    .map((m) => m[1].trim().replace(/\s+/g, " ").slice(0, 500))
    .filter(Boolean);
/** Custom instructions plus memory, as sent with each model request. */
export const guidance = (prefs: Settings) =>
  [
    prefs.instructions,
    // Like Claude, what you do stays private in the sidebar and only shapes answers.
    prefs.work ? "The user's work: " + prefs.work + "." : "",
    prefs.useMemory !== false && prefs.memory?.length
      ? "Things to remember about the user:\n" + prefs.memory.map((m) => "- " + m).join("\n")
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
export const activeProvider = (s: Store, id = s.settings.provider): Provider => {
  const p = providers.find((v) => v.id === id) ?? providers[0];
  return {
    ...p,
    base: s.settings.bases[p.id] || p.base,
    modelsUrl: s.settings.bases[p.id] && s.settings.bases[p.id] !== p.base ? undefined : p.modelsUrl,
  };
};
export const leaf = (v: string) => v.split("/").filter(Boolean).at(-1) ?? "Workspace";
/** How much two versions of a block share, by distinct non-empty lines (0 to 1). */
function overlap(a: string, b: string) {
  const lines = (v: string) =>
    new Set(
      v
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
    );
  const x = lines(a),
    y = lines(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  x.forEach((l) => y.has(l) && shared++);
  return shared / Math.min(x.size, y.size);
}

export type Artifact = {
  id: string;
  thread: string;
  title: string;
  language: string;
  content: string;
  /** When its latest version was written. */
  date: number;
  /** Every version, oldest first; content is the latest. */
  versions: string[];
};

/** Code blocks from replies. A later block in the same chat and language that
 * shares most of an earlier one's lines (or its first line) is a new version
 * of it, like an artifact Claude revises. */
export function artifacts(threads: Thread[]): Artifact[] {
  return threads.flatMap((t) => {
    const groups: Artifact[] = [];
    t.messages
      .filter((m) => m.role === "assistant")
      .forEach((m) =>
        [...m.content.matchAll(/^```([^\n`]*)\n([\s\S]*?)^```[ \t]*$/gm)].forEach((b, i) => {
          const language = b[1].trim() || "text";
          const content = b[2];
          const first = content.split("\n")[0].trim();
          const same = [...groups]
            .reverse()
            .find(
              (g) =>
                g.language === language &&
                g.content !== content &&
                ((first.length > 8 && g.content.split("\n")[0].trim() === first) || overlap(g.content, content) >= 0.5),
            );
          if (same) {
            same.versions.push(content);
            same.content = content;
            same.date = m.at ?? same.date;
          } else if (!groups.some((g) => g.language === language && g.content === content))
            groups.push({
              id: m.id + "-" + i,
              thread: t.id,
              title: t.title,
              language,
              content,
              // When the reply that made it arrived; older history has no message times.
              date: m.at ?? t.at,
              versions: [content],
            });
        }),
      );
    return groups;
  });
}
/** Web tools Ditto runs itself (no approval needed: they only read public pages). */
export const webTools = [
  {
    type: "function",
    function: {
      name: "web_search",
      description: "Search the web. Returns titles, URLs and snippets. Use short, specific queries.",
      parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
    },
  },
  {
    type: "function",
    function: {
      name: "fetch_page",
      description: "Read a web page as text, to check details or quote it. Use URLs from search results.",
      parameters: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
    },
  },
];
export const isWebCall = (c: ToolCall) => c.function.name === "web_search" || c.function.name === "fetch_page";
export const webPrompt = (research: boolean, today: string) =>
  research
    ? `Research mode is on. Today is ${today}. Investigate the question thoroughly before answering: run several web_search queries from different angles, read the most relevant pages with fetch_page, and keep going until you can answer with confidence (you have up to 20 tool steps). Then write a well-organised report in Markdown: a short summary first, then sections with the details. Cite sources inline as [n] and end with a numbered Sources list of titles and URLs. Say where sources disagree or information is uncertain.`
    : `You can search the web with web_search and read pages with fetch_page (up to 5 steps). Today is ${today}. Search when the answer depends on recent or specific facts. Cite the pages you used as Markdown links.`;
export const codeTools = [
  {
    type: "function",
    function: {
      name: "read_project_file",
      description: "Request a user-reviewed read of a UTF-8 file in the selected project.",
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
      description: "Propose the complete contents of one project file. The user reviews the diff before applying.",
      parameters: {
        type: "object",
        properties: { path: { type: "string" }, content: { type: "string" } },
        required: ["path", "content"],
      },
    },
  },
];
export function wireMessages(messages: Message[], provider?: string) {
  // A web search stopped partway leaves a call with no result; providers reject that.
  const answered = new Set(messages.map((m) => m.callId).filter(Boolean));
  return messages
    .map((m) =>
      m.calls?.some((c) => isWebCall(c) && !answered.has(c.id))
        ? { ...m, calls: m.calls.filter((c) => !isWebCall(c) || answered.has(c.id)) }
        : m,
    )
    .filter((m) => m.content || m.files?.length || m.calls?.length || m.role === "tool")
    .map((m) => {
      const content = [
        m.skill ? "Requested skill instructions:\n" + m.skill : "",
        m.content,
        ...(m.files || []).filter((f) => !f.mime).map((f) => "Attached file " + f.name + "\n" + f.content),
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
        ...(m.reasoning && m.provider === provider ? { reasoning_content: m.reasoning } : {}),
        ...(m.calls?.length ? { tool_calls: m.calls } : {}),
        ...(m.callId ? { tool_call_id: m.callId } : {}),
      };
    });
}

/** A fresh greeting for each new session, varied by time of day like Claude Desktop. */
export function greeting(name: string, now = new Date(), pick = Math.random()) {
  const n = name.trim();
  const h = now.getHours();
  const day = now.toLocaleDateString(undefined, { weekday: "long" });
  const part = h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 22 ? "evening" : "night";
  const you = (a: string, b: string) => (n ? a.replace("{n}", n) : b);
  const options = [
    part === "night"
      ? you("Burning the midnight oil, {n}?", "Burning the midnight oil?")
      : you(`Good ${part}, {n}`, `Good ${part}`),
    you(`Happy ${day}, {n}`, `Happy ${day}`),
    you("Back at it, {n}", "Back at it"),
    you("{n} returns!", "Welcome back"),
    part === "morning" ? "Coffee and Claude time?" : "What's on your mind?",
    you("How can I help, {n}?", "How can I help you today?"),
    "What shall we think through?",
  ];
  return options[Math.floor(pick * options.length) % options.length];
}

/** A short session title from the first message, cut at a word like Claude's titles. */
export const titleFrom = (text: string, fallback = "New chat") => {
  const line = text
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .split("\n")
    .map((v) => v.trim())
    .find(Boolean);
  if (!line) return fallback;
  const clean = line.replace(/\s+/g, " ").replace(/^[#>*\-\s]+/, "");
  if (clean.length <= 48) return clean;
  const cut = clean.slice(0, 48);
  const space = cut.lastIndexOf(" ");
  return (space > 24 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?-]+$/, "") + "…";
};

/**
 * A short, readable model name for the composer, like Claude's "Opus 4.5":
 * "nvidia/nemotron-3-ultra-550b-a55b:free" becomes "Nemotron 3 Ultra 550b".
 */
export function modelLabel(id: string) {
  const base = id.split("/").pop()!.replace(/:.*$/, "");
  const claude = /^claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2}))?(?:-|$)/.exec(base);
  if (claude)
    return claude[1][0].toUpperCase() + claude[1].slice(1) + " " + claude[2] + (claude[3] ? "." + claude[3] : "");
  if (/^gpt-/i.test(base)) return "GPT-" + base.slice(4);
  const words = base
    .split(/[-_\s]+/)
    .filter(Boolean)
    .filter((w, i) => i < 2 || !/^a\d+b$|^\d{6,}$|^(instruct|chat|preview|latest|it)$/i.test(w));
  return words
    .slice(0, 4)
    .map((w) => (/^[a-z]/.test(w) && !/^\d/.test(w) && w.length > 2 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

/** Whether a time falls in quiet hours; a range like 22:00 to 07:00 crosses midnight. */
export function inQuietHours(
  prefs: Pick<Settings, "quietHours" | "quietFrom" | "quietTo" | "quietDays">,
  at = new Date(),
) {
  if (!prefs.quietHours) return false;
  const minutes = (v: string) => {
    const [h, m] = v.split(":").map(Number);
    return h * 60 + (m || 0);
  };
  const from = minutes(prefs.quietFrom ?? "22:00"),
    to = minutes(prefs.quietTo ?? "07:00"),
    now = at.getHours() * 60 + at.getMinutes();
  // A night that crosses midnight belongs to the day it started on.
  const on = (day: number) => !prefs.quietDays || prefs.quietDays.includes((day + 7) % 7);
  if (from <= to) return now >= from && now < to && on(at.getDay());
  if (now >= from) return on(at.getDay());
  return now < to && on(at.getDay() - 1);
}
