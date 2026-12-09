import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  BookOpen,
  Bot,
  Check,
  ChevronRight,
  Circle,
  CircleDot,
  Command,
  FileCode2,
  FileText,
  FilePen,
  Globe,
  ListTodo,
  Search,
  Wrench,
  Plug,
  Puzzle,
  Terminal,
} from "lucide-react";
import type { Approval } from "./bridge";
import { ConnectorLogo } from "./Connectors";

/**
 * Claude's thinking row: "Thinking" shimmers with a running timer, then
 * settles to "Thought for 6s". The thought itself stays hidden until you
 * click the row, so raw reasoning never streams across the screen.
 */
export function ThinkingBlock({
  text,
  active,
  ms,
  open,
}: {
  text: string;
  active: boolean;
  ms?: number;
  open: boolean;
}) {
  const start = useRef(Date.now());
  const [now, setNow] = useState(Date.now());
  const [shown, setShown] = useState(open);
  useEffect(() => setShown(open), [open]);
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  const secs = Math.max(1, Math.round((active ? now - start.current : (ms ?? 0)) / 1000));
  const label = active
    ? "Thinking"
    : ms
      ? "Thought for " + (secs < 60 ? secs + "s" : Math.floor(secs / 60) + "m " + (secs % 60) + "s")
      : "Thought process";
  return (
    <div className={"thinking-block" + (active ? " active" : "") + (shown ? " open" : "")}>
      <button type="button" className="thinking-toggle" aria-expanded={shown} onClick={() => setShown((v) => !v)}>
        <span className={active ? "shimmer" : ""}>{label}</span>
        {active && <small>{secs}s</small>}
        <ChevronRight className="chev" />
      </button>
      {shown && <div className="thinking-text">{text}</div>}
    </div>
  );
}

/** One tool step as the harness reports it: "Read · App.tsx". */
const stepParts = (text: string) => {
  const i = text.indexOf(" · ");
  return i < 0 ? { tool: text, detail: "" } : { tool: text.slice(0, i), detail: text.slice(i + 3) };
};
const stepKind = (tool: string) =>
  tool === "Read" || tool === "NotebookRead"
    ? "read"
    : ["Write", "Edit", "MultiEdit", "NotebookEdit"].includes(tool)
      ? "edit"
      : tool === "Bash" || tool === "BashOutput"
        ? "run"
        : ["Grep", "Glob", "LS", "WebSearch"].includes(tool)
          ? "search"
          : tool === "WebFetch"
            ? "fetch"
            : tool === "TodoWrite"
              ? "todo"
              : tool === "Task" || tool === "Agent"
                ? "agent"
                : "other";
const stepIcon = {
  read: FileText,
  edit: FilePen,
  run: Terminal,
  search: Search,
  fetch: Globe,
  todo: ListTodo,
  agent: Bot,
  other: Wrench,
} as const;
const stepVerb = (tool: string) =>
  ({
    Read: "Read",
    Write: "Wrote",
    Edit: "Edited",
    MultiEdit: "Edited",
    NotebookEdit: "Edited",
    Bash: "Ran",
    Grep: "Searched for",
    Glob: "Found files",
    WebSearch: "Searched the web for",
    WebFetch: "Fetched",
    Task: "Agent",
    Agent: "Agent",
    Skill: "Used skill",
    TodoWrite: "Updated tasks",
  })[tool] ?? (tool.startsWith("mcp__") ? tool.split("__").slice(1).join(" · ") : tool);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : n + " " + many);
/** Claude's summary of a run of tool calls: "Read 3 files, ran a command". */
export function stepSummary(steps: string[]) {
  const count: Record<string, number> = {};
  for (const s of steps) {
    const k = stepKind(stepParts(s).tool);
    count[k] = (count[k] ?? 0) + 1;
  }
  const parts = [
    count.read && "read " + plural(count.read, "a file", "files"),
    count.edit && "edited " + plural(count.edit, "a file", "files"),
    count.run && "ran " + plural(count.run, "a command", "commands"),
    count.search && "searched " + plural(count.search, "once", "times"),
    count.fetch && "fetched " + plural(count.fetch, "a page", "pages"),
    count.agent && "ran " + plural(count.agent, "an agent", "agents"),
    count.todo && "updated tasks",
    count.other && "used " + plural(count.other, "a tool", "tools"),
  ].filter(Boolean) as string[];
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
/**
 * Tool calls shown inline where they happened in the reply, like Claude Code
 * in Claude Desktop: one row per step, or a collapsible summary for a run.
 */
export function ToolSteps({ steps, live, open }: { steps: string[]; live: boolean; open: boolean }) {
  const [shown, setShown] = useState(open);
  useEffect(() => setShown(open), [open]);
  const row = (s: string, i: number, last: boolean) => {
    const { tool, detail } = stepParts(s);
    const Icon = stepIcon[stepKind(tool)];
    return (
      <div className={"tool-step" + (live && last ? " running" : "")} key={i}>
        <Icon />
        <span className={live && last ? "shimmer" : ""}>{stepVerb(tool)}</span>
        {detail && <code>{detail}</code>}
      </div>
    );
  };
  if (steps.length === 1) return <div className="tool-steps">{row(steps[0], 0, true)}</div>;
  return (
    <div className={"tool-steps group" + (shown ? " open" : "")}>
      <button type="button" className="tool-summary" aria-expanded={shown} onClick={() => setShown((v) => !v)}>
        <span className={live ? "shimmer" : ""}>{stepSummary(steps)}</span>
        <ChevronRight className="chev" />
      </button>
      {shown ? (
        <div className="tool-list">{steps.map((s, i) => row(s, i, i === steps.length - 1))}</div>
      ) : (
        live && row(steps[steps.length - 1], steps.length - 1, true)
      )}
    </div>
  );
}

export type SlashItem = {
  name: string;
  kind: "builtin" | "skill" | "command" | "plugin-skill" | "plugin-command" | "ditto" | "file" | "connector";
  source: string;
  description: string;
  argumentHint?: string | null;
  /** A picture in place of the kind's icon, such as a connector's logo. */
  logo?: ReactNode;
};
export type ClaudePlugin = {
  id: string;
  name: string;
  marketplace: string;
  version: string;
  description: string;
  enabled: boolean;
  skills: number;
  commands: number;
  agents: number;
  mcpServers: string[];
  hooks: boolean;
  developer?: string;
  authorUrl?: string | null;
  logo?: string | null;
};
export type CodexPlugin = {
  id: string;
  name: string;
  marketplace: string;
  version: string;
  description: string;
  developer: string;
  authorUrl?: string | null;
  brandColor?: string | null;
  logo?: string | null;
  enabled: boolean;
  skills: number;
  mcpServers: number;
};
export type CodexCatalog = { skills: SlashItem[]; plugins: CodexPlugin[] };
export type ClaudeCatalog = {
  commands: SlashItem[];
  agents: { name: string; description: string; source: string }[];
  plugins: ClaudePlugin[];
  mcpServers: string[];
  model?: string | null;
};
export type Todo = {
  content: string;
  status: "pending" | "in_progress" | "completed";
  activeForm?: string;
};

/**
 * Claude Code's built-in commands that Ditto runs in the app, as Claude
 * Desktop does, because they open a menu, a pane or a dialog instead of
 * sending a prompt. Prompt-style built-ins (/compact, /init, /review …) come
 * from the harness catalog and go to Claude Code unchanged.
 */
const local = (name: string, description: string, argumentHint?: string): SlashItem => ({
  name,
  kind: "ditto",
  source: "Claude Code",
  description,
  argumentHint,
});
export const dittoCommands: SlashItem[] = [
  local("agents", "Manage agent configurations"),
  local("btw", "Ask a quick side question without interrupting the main conversation", "<question>"),
  local("clear", "Clear conversation history and start a new session"),
  local("config", "Open settings"),
  local("copy", "Copy Claude's last response to the clipboard"),
  local("doctor", "Check the health of your Claude Code installation"),
  local("effort", "Set the effort level for the model"),
  local("export", "Export the current conversation to a file"),
  local("fast", "Turn fast mode on or off", "[on|off]"),
  local("fork", "Fork this conversation into a new session"),
  local("goal", "Keep working until a goal is met; /goal clear stops", "<what done looks like>"),
  local("help", "Show help and available commands"),
  local("hooks", "Manage hook configurations for tool events"),
  local("mcp", "Manage MCP server connections"),
  local("memory", "Edit Claude memory files (CLAUDE.md)"),
  local("model", "Set the AI model for Claude Code"),
  local("output-style", "Set the output style: default, Explanatory or Learning", "[style]"),
  local("permissions", "Change the permission mode"),
  local("plan", "Switch to plan mode: explore and plan without making changes"),
  local("plugin", "Manage Claude Code plugins"),
  local("rename", "Rename the current session"),
  local("resume", "Resume a previous session"),
  local("skills", "Browse available skills"),
  local("status", "Show Claude Code status: version, model, account and connectivity"),
  local("terminal", "Open the terminal pane"),
  local("theme", "Change the color theme"),
  local("todos", "Show the current task list"),
  local("usage", "Show usage and cost for this session"),
];

/** Chat's own commands, like Claude's: they flip a chat setting or open a pane. */
const chatCommand = (name: string, description: string, argumentHint?: string): SlashItem => ({
  name,
  kind: "ditto",
  source: "Ditto",
  description,
  argumentHint,
});
const chatCommandList = [
  chatCommand("research", "Turn Research on or off: Claude searches widely and writes a report"),
  chatCommand("web", "Turn web search on or off"),
  chatCommand("think", "Turn extended thinking on or off"),
  chatCommand("style", "Choose how Claude writes", "[style]"),
  chatCommand("connectors", "Manage connectors and their tools"),
];
const chatShared = [
  "clear",
  "config",
  "copy",
  "export",
  "fork",
  "help",
  "rename",
  "resume",
  "skills",
  "theme",
  "usage",
];
export const chatCommands: SlashItem[] = [
  ...chatCommandList,
  ...dittoCommands.filter((v) => chatShared.includes(v.name)),
].sort((a, b) => a.name.localeCompare(b.name));

export const permissionModes = [
  ["manual", "Manual", "Claude asks before editing files or running commands."],
  ["acceptEdits", "Accept edits", "File edits are applied without asking. Commands still ask."],
  ["plan", "Plan", "Claude explores and proposes a plan without making changes."],
  ["auto", "Auto", "A safety classifier approves routine actions and asks about risky ones."],
  ["bypassPermissions", "Bypass permissions", "Everything runs without asking. Use only in trusted, isolated folders."],
] as const;
export type PermissionMode = (typeof permissionModes)[number][0];
export const modeName = (m: string) => permissionModes.find((v) => v[0] === m)?.[1] ?? "Manual";

export const claudeModels = [
  ["default", "Default", "Use the model from your Claude Code settings"],
  ["opus", "Opus", "Most capable for complex work"],
  ["sonnet", "Sonnet", "Fast and capable for everyday tasks"],
  ["haiku", "Haiku", "Fastest for quick answers"],
] as const;
export const efforts = ["", "low", "medium", "high", "xhigh", "max"] as const;

const icon = (k: SlashItem["kind"]) =>
  k === "skill" || k === "plugin-skill" ? (
    <BookOpen />
  ) : k === "plugin-command" ? (
    <Plug />
  ) : k === "ditto" ? (
    <Command />
  ) : k === "builtin" ? (
    <Terminal />
  ) : k === "connector" ? (
    <Plug />
  ) : (
    <FileCode2 />
  );
export const kindLabel = (k: SlashItem["kind"]) =>
  ({
    builtin: "Built-in",
    skill: "Skill",
    command: "Command",
    "plugin-skill": "Plugin skill",
    file: "File",
    "plugin-command": "Plugin command",
    ditto: "Built-in",
    connector: "Connector",
  })[k];

const groupOf = (k: SlashItem["kind"]) =>
  k === "skill" || k === "plugin-skill" ? 2 : k === "command" || k === "plugin-command" ? 1 : 0;
const groupNames = ["Built-in commands", "Custom commands", "Skills"];

/** Items matching a draft that starts with "/" and has no space yet. */
export function slashMatches(draft: string, items: SlashItem[]) {
  const m = /^\/([^\s]*)$/.exec(draft);
  if (!m) return null;
  const q = m[1].toLowerCase();
  const score = (v: SlashItem) => {
    const n = v.name.toLowerCase();
    const short = n.split(":").at(-1)!;
    return !q || n.startsWith(q) || short.startsWith(q)
      ? 0
      : n.includes(q)
        ? 1
        : v.description.toLowerCase().includes(q)
          ? 2
          : 3;
  };
  return items
    .map((v) => [score(v), v] as const)
    .filter(([s]) => s < 3)
    .sort(([sa, a], [sb, b]) =>
      q
        ? sa - sb || groupOf(a.kind) - groupOf(b.kind) || a.name.localeCompare(b.name)
        : groupOf(a.kind) - groupOf(b.kind) || a.name.localeCompare(b.name),
    )
    .map(([, v]) => v)
    .slice(0, 80);
}

export function SlashMenu({
  items,
  active,
  choose,
  hover,
  grouped,
}: {
  items: SlashItem[];
  active: number;
  choose: (v: SlashItem) => void;
  hover: (i: number) => void;
  grouped: boolean;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [active]);
  // Above a composer in the middle of a new chat there is less room: stay under the title bar.
  useLayoutEffect(() => {
    const el = list.current,
      box = el?.parentElement?.parentElement;
    if (!el || !box) return;
    const room = box.getBoundingClientRect().top - 8 - 52 - 34;
    el.style.maxHeight = Math.max(140, Math.min(340, room, window.innerHeight * 0.46)) + "px";
  }, [items.length]);
  return (
    <div className="slash-menu">
      <div
        className="slash-list"
        role="listbox"
        aria-label={items[0]?.kind === "file" ? "Files" : items[0]?.kind === "connector" ? "Mentions" : "Commands"}
        ref={list}
      >
        {items.length ? (
          items.map((v, i) => (
            <div key={v.kind + v.name} role="presentation">
              {grouped && (i === 0 || groupOf(items[i - 1].kind) !== groupOf(v.kind)) && (
                <div className="slash-group" role="presentation">
                  {groupNames[groupOf(v.kind)]}
                </div>
              )}
              <button
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseMove={() => i !== active && hover(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(v);
                }}
              >
                {v.logo ?? icon(v.kind)}
                <span className="slash-name">
                  {v.kind === "file" || v.kind === "connector" ? "@" : "/"}
                  {v.name}
                  {v.argumentHint && <em> {v.argumentHint}</em>}
                </span>
                <span className="slash-desc">{v.description}</span>
                {!["ditto", "builtin", "file"].includes(v.kind) && v.source && <small>{v.source}</small>}
              </button>
            </div>
          ))
        ) : (
          <div className="slash-empty">No commands match</div>
        )}
      </div>
      <div className="slash-foot" aria-hidden="true">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> navigate
        </span>
        <span>
          <kbd>↵</kbd> select
        </span>
        <span>
          <kbd>esc</kbd> dismiss
        </span>
      </div>
    </div>
  );
}

export function TodoList({ todos }: { todos: Todo[] }) {
  const done = todos.filter((t) => t.status === "completed").length;
  return (
    <div className="todo-list">
      <div className="todo-head">
        Tasks{" "}
        <span>
          {done}/{todos.length}
        </span>
      </div>
      {todos.map((t, i) => (
        <div key={i} className={"todo " + t.status}>
          {t.status === "completed" ? (
            <Check size={13} />
          ) : t.status === "in_progress" ? (
            <CircleDot size={13} />
          ) : (
            <Circle size={13} />
          )}
          <span>{t.status === "in_progress" ? t.activeForm || t.content : t.content}</span>
        </div>
      ))}
    </div>
  );
}

type Question = {
  question: string;
  header?: string;
  multiSelect?: boolean;
  options: { label: string; description?: string }[];
};
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** A permission request from the harness, shown like Claude Desktop's cards. */
/** get_me → "Get me", searchIssues → "Search issues". */
export const toolLabel = (tool: string) => {
  const words = tool
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export function ApprovalCard({
  req,
  decide,
}: {
  req: Approval;
  decide: (allow: boolean, input?: unknown, always?: boolean) => Promise<void>;
}) {
  const input = (req.input ?? {}) as Record<string, unknown>;
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [other, setOther] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const act = async (allow: boolean, updated?: unknown, always?: boolean) => {
    setSending(true);
    try {
      await decide(allow, updated, always);
    } finally {
      setSending(false);
    }
  };
  if (req.name === "AskUserQuestion" && Array.isArray(input.questions)) {
    const qs = input.questions as Question[];
    const ready = qs.every((q) => answers[q.question]?.length || other[q.question]?.trim());
    return (
      <div className="approval-card question-card">
        {qs.map((q) => (
          <fieldset key={q.question}>
            {q.header && <small className="chip">{q.header}</small>}
            <legend>{q.question}</legend>
            {q.options.map((o) => {
              const picked = answers[q.question]?.includes(o.label);
              return (
                <button
                  type="button"
                  key={o.label}
                  className={"option " + (picked ? "picked" : "")}
                  aria-pressed={picked}
                  onClick={() =>
                    setAnswers((a) => {
                      const cur = a[q.question] ?? [];
                      return {
                        ...a,
                        [q.question]: q.multiSelect
                          ? picked
                            ? cur.filter((x) => x !== o.label)
                            : [...cur, o.label]
                          : [o.label],
                      };
                    })
                  }
                >
                  <b>{o.label}</b>
                  {o.description && <span>{o.description}</span>}
                </button>
              );
            })}
            <input
              aria-label={"Other answer for " + q.question}
              placeholder="Other…"
              value={other[q.question] ?? ""}
              onChange={(e) => setOther((o) => ({ ...o, [q.question]: e.target.value }))}
            />
          </fieldset>
        ))}
        <div className="actions">
          <button disabled={sending} onClick={() => act(false)}>
            Skip
          </button>
          <button
            className="primary"
            disabled={!ready || sending}
            onClick={() =>
              act(true, {
                ...input,
                answers: Object.fromEntries(
                  qs.map((q) => [
                    q.question,
                    [...(answers[q.question] ?? []), other[q.question]?.trim()].filter(Boolean).join(", "),
                  ]),
                ),
              })
            }
          >
            Submit
          </button>
        </div>
      </div>
    );
  }
  if (req.name === "ExitPlanMode") {
    return (
      <div className="approval-card plan-card">
        <strong>Ready to code?</strong>
        <div className="plan-body">
          <Markdown remarkPlugins={[remarkGfm]}>{str(input.plan)}</Markdown>
        </div>
        <div className="actions">
          <button disabled={sending} onClick={() => act(false)}>
            Keep planning
          </button>
          <button className="primary" disabled={sending} onClick={() => act(true)}>
            Approve plan
          </button>
        </div>
      </div>
    );
  }
  const title =
    req.name === "Bash"
      ? "Run command?"
      : ["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(req.name)
        ? (req.name === "Write" ? "Create " : "Edit ") +
          (str(input.file_path) || str(input.notebook_path)).split("/").pop() +
          "?"
        : req.connector
          ? "Use " + toolLabel(req.connector.tool) + " from " + req.connector.server.name + "?"
          : req.name.startsWith("mcp__")
            ? "Use " + req.name.split("__").slice(1).join(" · ") + "?"
            : req.name.includes("/")
              ? "Codex · " + req.name.split("/").slice(1, -1).join(" ")
              : "Allow " + req.name + "?";
  const body =
    req.name === "Bash" ? (
      <>
        {str(input.description) && <p>{str(input.description)}</p>}
        <pre className="command">$ {str(input.command)}</pre>
      </>
    ) : req.name === "Edit" ? (
      <pre className="diff">
        {str(input.old_string)
          .split("\n")
          .map((l) => "- " + l)
          .join("\n") +
          "\n" +
          str(input.new_string)
            .split("\n")
            .map((l) => "+ " + l)
            .join("\n")}
      </pre>
    ) : req.name === "Write" ? (
      <pre className="diff">
        {str(input.content)
          .split("\n")
          .slice(0, 40)
          .map((l) => "+ " + l)
          .join("\n")}
      </pre>
    ) : req.input && typeof req.input === "object" && !Object.keys(req.input).length ? null : (
      <pre>{JSON.stringify(req.input, null, 2)}</pre>
    );
  return (
    <div className="approval-card">
      <strong>
        {req.connector ? (
          <ConnectorLogo server={req.connector.server} size={18} />
        ) : req.name.startsWith("mcp__") ? (
          <Puzzle size={14} />
        ) : req.name === "Task" ? (
          <Bot size={14} />
        ) : (
          <Terminal size={14} />
        )}
        {title}
      </strong>
      {body}
      <div className="actions">
        <button disabled={sending} onClick={() => act(false)}>
          Deny
        </button>
        {req.always && (
          <button disabled={sending} onClick={() => act(true, undefined, true)}>
            Always allow
          </button>
        )}
        <button className="primary" disabled={sending} onClick={() => act(true)}>
          Allow once
        </button>
      </div>
    </div>
  );
}
