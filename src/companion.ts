import type { Store } from "./model";

/** Your companion: a proactive agent that wears your pet's face.
 *
 * It keeps one ongoing conversation with you, checks in on your connected apps
 * every few hours while Ditto is open, suggests and works through tasks, starts
 * coding sessions, keeps its own notes, and asks before anything you haven't
 * told it to do on its own. This file holds the parts that don't need React:
 * the data, the prompt, and reading what the model asked for. */

export type DuoAction = "message" | "email" | "calendar" | "files" | "code" | "browse" | "purchase" | "delete";
/** What the companion does when it wants to take an action of a kind. */
export type DuoRule = "auto" | "ask" | "wait" | "handoff";
export type DuoTaskStatus = "suggested" | "todo" | "working" | "waiting" | "yours" | "done" | "dismissed";
export type DuoTask = {
  id: string;
  title: string;
  detail?: string;
  status: DuoTaskStatus;
  important?: boolean;
  /** Where it came from: the app it noticed it in, "you", or "check-in". */
  source?: string;
  at: number;
  updated?: number;
  /** Repeats every this many minutes (a scheduled task). */
  every?: number;
  next?: number;
  /** The reply that suggested it, to show it under that reply. */
  message?: string;
  /** The coding session working on it. */
  session?: string;
  /** What the companion reported when it finished. */
  result?: string;
};
export type DuoApproval = {
  id: string;
  action: DuoAction;
  title: string;
  /** Who receives it. */
  to?: string;
  /** Which app it goes through (Gmail, Slack, a project folder…). */
  app?: string;
  content: string;
  at: number;
  status: "pending" | "approved" | "declined";
  /** The conversation it was asked in, and the reply that asked. */
  thread: string;
  message?: string;
};
export type DuoChannel = { id: string; name: string; at: number };
export type Duo = {
  name: string;
  /** Which pet is its face. */
  pet: string;
  /** A model selected independently from the rest of Ditto. */
  model?: { provider: string; id: string };
  /** Uses the app natural voice or Heart until a call voice is selected. */
  callVoice?: string;
  /** Hours between check-ins; 0 turns them off. */
  checkEvery: number;
  lastCheck?: number;
  /** When you last wrote to it; check-ins pause after a week of silence. */
  lastSeen: number;
  /** The "check-ins will pause" note was posted for this stretch of silence. */
  pauseNoted?: boolean;
  /** The day (YYYY-MM-DD) the morning briefing was last given. */
  briefed?: string;
  tasks: DuoTask[];
  approvals: DuoApproval[];
  notes: string[];
  rules: Partial<Record<DuoAction, DuoRule>>;
  channels: DuoChannel[];
  /** The ongoing conversation's thread id. */
  thread?: string;
};

export function companionModel(store: Store) {
  const provider = store.duo?.model?.provider ?? store.settings.provider;
  return { provider, id: store.duo?.model?.id ?? store.settings.models[provider] };
}

export const actions: { id: DuoAction; label: string; hint: string; rule: DuoRule; locked?: boolean }[] = [
  { id: "browse", label: "Research and read", hint: "Search the web, read pages and your apps", rule: "auto" },
  { id: "code", label: "Start coding sessions", hint: "Open a session in one of your projects", rule: "ask" },
  { id: "files", label: "Write documents", hint: "Create or change files and docs", rule: "ask" },
  { id: "message", label: "Send messages", hint: "Slack, Discord and other chats", rule: "ask" },
  { id: "email", label: "Send email", hint: "Replies and new emails", rule: "ask" },
  { id: "calendar", label: "Change your calendar", hint: "Create, move or cancel events", rule: "ask" },
  { id: "purchase", label: "Spend money", hint: "Purchases and payments always ask", rule: "ask", locked: true },
  { id: "delete", label: "Delete things", hint: "Deleting always asks", rule: "ask", locked: true },
];
export const ruleLabels: Record<DuoRule, { label: string; hint: string }> = {
  auto: { label: "Just do it", hint: "Acts without asking" },
  ask: { label: "Ask first", hint: "Shows you an approval card" },
  wait: { label: "Wait for me", hint: "Holds it until you say go" },
  handoff: { label: "Hand it to me", hint: "Drafts it, you do it yourself" },
};
export const isAction = (v: string): v is DuoAction => actions.some((a) => a.id === v);
export function ruleFor(duo: Pick<Duo, "rules">, action: DuoAction): DuoRule {
  const a = actions.find((v) => v.id === action);
  if (!a) return "ask";
  if (a.locked) return "ask";
  return duo.rules[action] ?? a.rule;
}

export const checkOptions = [
  { hours: 1, label: "Every hour" },
  { hours: 3, label: "Every 3 hours" },
  { hours: 6, label: "Every 6 hours" },
  { hours: 24, label: "Once a day" },
  { hours: 0, label: "Off" },
];
const DAY = 86_400_000;
/** Check-ins pause after this long without a message from you, like Duet. */
export const PAUSE_AFTER = 7 * DAY;
export const NOTICE_AFTER = 6 * DAY;

export function newDuo(pet: string, name: string, now = Date.now()): Duo {
  return {
    name: name.trim() || "Miso",
    pet,
    checkEvery: 3,
    lastSeen: now,
    tasks: [],
    approvals: [],
    notes: [],
    rules: {},
    channels: [],
  };
}

const ymd = (d: Date) =>
  d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");

/** What the companion should do on its own right now, if anything. */
export function due(duo: Duo, now = Date.now()): "briefing" | "check-in" | "pause-notice" | null {
  const quiet = now - duo.lastSeen;
  if (quiet >= PAUSE_AFTER) return null;
  if (quiet >= NOTICE_AFTER && !duo.pauseNoted && duo.checkEvery) return "pause-notice";
  if (!duo.checkEvery) return null;
  const d = new Date(now);
  // The morning briefing: the first look of the day, from 6 am.
  if (d.getHours() >= 6 && duo.briefed !== ymd(d)) return "briefing";
  if (now - (duo.lastCheck ?? 0) >= duo.checkEvery * 3_600_000) return "check-in";
  return null;
}
export const today = (now = Date.now()) => ymd(new Date(now));
export const paused = (duo: Duo, now = Date.now()) => !!duo.checkEvery && now - duo.lastSeen >= PAUSE_AFTER;

/** Tasks whose repeat time has come. */
export const dueTasks = (duo: Duo, now = Date.now()) =>
  duo.tasks.filter((t) => t.every && t.next && t.next <= now && t.status !== "dismissed" && t.status !== "working");

/** The note posted when check-ins are about to pause. Written by Ditto, not the model. */
export const pauseNote = () =>
  "My check-ins here will pause in about a day, since you haven't written here in six days.\n\nThey start again as soon as you send me a message.";

export const NOTHING = "NOTHING";

/** The companion's system prompt. */
export function duoSystem(
  duo: Duo,
  ctx: { user: string; now: Date; apps: string[]; projects: string[]; channel?: string },
): string {
  const open = duo.tasks.filter((t) => !["done", "dismissed"].includes(t.status));
  const rules = actions.map((a) => `- ${a.id} (${a.label}): ${ruleLabels[ruleFor(duo, a.id)].label}`).join("\n");
  return [
    `You are ${duo.name}, ${ctx.user ? ctx.user + "'s" : "the user's"} companion inside Ditto, a desktop app. You appear as their pixel pet. You are a proactive colleague: warm, brief and specific. You keep one ongoing conversation with them, notice what needs their attention, suggest tasks and get them done.`,
    `It is ${ctx.now.toLocaleString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })}.`,
    ctx.channel ? `This conversation is your "${ctx.channel}" channel: stay on that topic.` : "",
    ctx.apps.length
      ? `Connected apps you can use through tools: ${ctx.apps.join(", ")}.`
      : "No apps are connected yet. When it helps, suggest connecting the apps they use (Settings → Connectors) so you can watch them.",
    ctx.projects.length ? `Their code projects: ${ctx.projects.join(", ")}.` : "",
    duo.notes.length ? "Your notes about them (keep these in mind):\n" + duo.notes.map((n) => "- " + n).join("\n") : "",
    open.length
      ? "Open tasks:\n" +
        open
          .slice(0, 25)
          .map((t) => `- [${t.id.slice(0, 8)}] ${t.title} (${t.status}${t.important ? ", important" : ""})`)
          .join("\n")
      : "There are no open tasks.",
    "Write normal Markdown for them. To act, put these tags in your reply; Ditto turns them into cards and removes them from the text:",
    '- <duo-task title="Short title" important="yes">One or two sentences on why and what you\'d do.</duo-task> suggests a task. Use important only for things with a deadline or real cost.',
    '- <duo-ask action="email" app="Gmail" to="ada@example.com" title="Reply to Ada">The exact text you\'d send.</duo-ask> asks to take an action. action is one of: ' +
      actions.map((a) => a.id).join(", ") +
      ". Never take an action of these kinds without this tag first; Ditto applies their rules:\n" +
      rules,
    '- <duo-code project="folder name" title="Short title">Instructions for a coding agent.</duo-code> starts a coding session in one of their projects.',
    "- <duo-note>A lasting fact about them or their work.</duo-note> saves to your notes.",
    "When they ask you to make something (a web page, document, slides, spreadsheet or diagram), reply with the finished thing in one fenced block: html for pages and slides (one self-contained file), markdown for documents, csv for spreadsheets, mermaid for diagrams. Ditto shows it on their Make page.",
    '- <duo-done task="task id">What you did and the result.</duo-done> marks a task done.',
    "Messages that start with [check-in], [briefing], [task] or [approved] come from Ditto, not from them. For [check-in]: look at their connected apps and open tasks, and tell them only what is new and needs them, in a few lines. If nothing does, reply with exactly " +
      NOTHING +
      ". For [briefing]: greet them and give a short morning briefing: what to focus on today and up to three suggested tasks.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export type DuoAsk = { action: DuoAction; title: string; to?: string; app?: string; content: string };
export type Parsed = {
  text: string;
  tasks: { title: string; detail: string; important: boolean }[];
  asks: DuoAsk[];
  notes: string[];
  done: { task: string; result: string }[];
  code: { project: string; title: string; prompt: string }[];
};

const attrs = (raw: string) => {
  const out: Record<string, string> = {};
  for (const m of raw.matchAll(/([a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi))
    out[m[1].toLowerCase()] = (m[2] ?? m[3] ?? m[4] ?? "").trim();
  return out;
};
const TAG = /<duo-(task|ask|code|note|done)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/duo-\1\s*>)/gi;

/** Read what a reply asked for, and the text without the tags. */
export function parseDuo(reply: string): Parsed {
  const out: Parsed = { text: "", tasks: [], asks: [], notes: [], done: [], code: [] };
  const text = reply.replace(TAG, (_m, kind: string, raw: string, inner = "") => {
    const a = attrs(raw);
    const body = String(inner).trim();
    switch (kind.toLowerCase()) {
      case "task": {
        const title = a.title || body.split("\n")[0].slice(0, 80);
        if (title)
          out.tasks.push({
            title,
            detail: a.title ? body : body.split("\n").slice(1).join("\n").trim(),
            important: /^(yes|true|1)$/i.test(a.important ?? ""),
          });
        break;
      }
      case "ask": {
        const action = (a.action || "").toLowerCase();
        out.asks.push({
          action: isAction(action) ? action : "message",
          title: a.title || action || "Take an action",
          ...(a.to ? { to: a.to } : {}),
          ...(a.app ? { app: a.app } : {}),
          content: body,
        });
        break;
      }
      case "code":
        if (body) out.code.push({ project: a.project || "", title: a.title || body.slice(0, 60), prompt: body });
        break;
      case "note":
        if (body) out.notes.push(body.replace(/\s+/g, " "));
        break;
      case "done":
        out.done.push({ task: a.task || "", result: body });
        break;
    }
    return "";
  });
  out.text = text.replace(/\n{3,}/g, "\n\n").trim();
  return out;
}

/** Text to show while a reply streams: finished tags removed, a half-written one hidden. */
export const visible = (streaming: string) =>
  parseDuo(streaming)
    .text.replace(/<duo-[\s\S]*$/i, "")
    .replace(/<\/?d?u?o?-?$/i, "")
    .trim();

/** Find a task by the id the model gave (it sees the first 8 characters) or by title. */
export function findTask(tasks: DuoTask[], ref: string): DuoTask | undefined {
  const r = ref.trim().replace(/^\[|\]$/g, "");
  if (!r) return undefined;
  return (
    tasks.find((t) => t.id === r || t.id.startsWith(r)) ??
    tasks.find((t) => t.title.toLowerCase() === r.toLowerCase()) ??
    tasks.find((t) => t.status === "working" && t.title.toLowerCase().includes(r.toLowerCase()))
  );
}

/** Pick the project a model named ("ditto", "~/code/ditto", "/Users/a/ditto"). */
export function findProject(projects: string[], name: string): string | undefined {
  const n = name.trim().replace(/[\\/]+$/, "");
  if (!n) return projects.length === 1 ? projects[0] : undefined;
  const normalize = (path: string) => path.replace(/\\/g, "/").replace(/\/+$/, "");
  if (/[\\/]/.test(n)) return projects.find((p) => normalize(p) === normalize(n));
  const leaf = (p: string) => normalize(p).split("/").at(-1)?.toLowerCase();
  const matches = projects.filter((p) => leaf(p) === n.toLowerCase());
  return matches.length === 1 ? matches[0] : undefined;
}

/** "Today", "Yesterday", "Wednesday", "9 Dec". */
export function dayLabel(at: number, now = Date.now()): string {
  const d = new Date(at),
    n = new Date(now);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(n) - start(d)) / DAY);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() !== n.getFullYear() ? { year: "numeric" } : {}),
  });
}
/** "Yesterday 8:23 am", like Duet's separators. */
export const stamp = (at: number, now = Date.now()) =>
  dayLabel(at, now) +
  " " +
  new Date(at)
    .toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    // Claude Duet writes "1:37 pm".
    .replace(/\s?([AP])\.?M\.?$/i, (_, h: string) => " " + h.toLowerCase() + "m");

export function ago(at: number | undefined, now = Date.now()): string {
  if (!at) return "Not active yet";
  const m = Math.floor((now - at) / 60000);
  if (m < 1) return "Active now";
  if (m < 60) return `Active ${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `Active ${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.floor(h / 24);
  return `Active ${d} day${d === 1 ? "" : "s"} ago`;
}

/** Group by day, newest day first. */
export function byDay<T>(items: T[], at: (v: T) => number, now = Date.now()): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const v of [...items].sort((a, b) => at(b) - at(a))) {
    const k = ymd(new Date(at(v)));
    groups.set(k, [...(groups.get(k) ?? []), v]);
  }
  return [...groups.values()].map((group) => [dayLabel(at(group[0]), now), group]);
}

export const everyOptions = [
  { minutes: 0, label: "Doesn't repeat" },
  { minutes: 1440, label: "Every day" },
  { minutes: 10080, label: "Every week" },
];

/** "just now", "5 min ago", "3 days ago", "last wk", "2 mo ago": how long since, the way Make shows it. */
export function since(at: number, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - at) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return m + " min ago";
  const h = Math.round(m / 60);
  if (h < 24) return h + (h === 1 ? " hr ago" : " hrs ago");
  const d = Math.round(h / 24);
  if (d === 1) return "yesterday";
  if (d < 7) return d + " days ago";
  if (d < 14) return "last wk";
  if (d < 31) return Math.round(d / 7) + " wks ago";
  const mo = Math.round(d / 30);
  if (mo <= 1) return "last mo";
  if (mo < 12) return mo + " mo ago";
  const y = Math.round(d / 365);
  return y <= 1 ? "last yr" : y + " yrs ago";
}
