import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  BookOpen,
  Bot,
  Check,
  Circle,
  CircleDot,
  Command,
  FileCode2,
  Plug,
  Puzzle,
  Terminal,
} from "lucide-react";
import type { Approval } from "./bridge";

export type SlashItem = {
  name: string;
  kind:
    | "builtin"
    | "skill"
    | "command"
    | "plugin-skill"
    | "plugin-command"
    | "ditto"
    | "file";
  source: string;
  description: string;
  argumentHint?: string | null;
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
};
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

/** Commands Ditto handles itself, matching Claude Desktop's composer. */
export const dittoCommands: SlashItem[] = [
  { name: "clear", kind: "ditto", source: "Ditto", description: "Start a new session" },
  { name: "model", kind: "ditto", source: "Ditto", description: "Choose the model and effort" },
  { name: "permissions", kind: "ditto", source: "Ditto", description: "Change the permission mode" },
  { name: "plugins", kind: "ditto", source: "Ditto", description: "Manage plugins and skills" },
  { name: "usage", kind: "ditto", source: "Ditto", description: "Show session usage and cost" },
  { name: "help", kind: "ditto", source: "Ditto", description: "Show available commands" },
];

export const permissionModes = [
  ["manual", "Manual", "Claude asks before editing files or running commands."],
  ["acceptEdits", "Accept edits", "File edits are applied without asking. Commands still ask."],
  ["plan", "Plan", "Claude explores and proposes a plan without making changes."],
  ["auto", "Auto", "A safety classifier approves routine actions and asks about risky ones."],
  ["bypassPermissions", "Bypass permissions", "Everything runs without asking. Use only in trusted, isolated folders."],
] as const;
export type PermissionMode = (typeof permissionModes)[number][0];
export const modeName = (m: string) =>
  permissionModes.find((v) => v[0] === m)?.[1] ?? "Manual";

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
    ditto: "App",
  })[k];

const groupOf = (k: SlashItem["kind"]) =>
  k === "skill" || k === "plugin-skill"
    ? 2
    : k === "command" || k === "plugin-command"
      ? 1
      : k === "builtin"
        ? 3
        : 0;
const groupNames = ["App", "Commands", "Skills", "Claude Code"];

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
    list.current
      ?.querySelector<HTMLElement>("[aria-selected=true]")
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <div className="slash-menu">
      <div
        className="slash-list"
        role="listbox"
        aria-label={items[0]?.kind === "file" ? "Files" : "Commands"}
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
                {icon(v.kind)}
                <span className="slash-name">
                  {v.kind === "file" ? "@" : "/"}
                  {v.name}
                  {v.argumentHint && <em> {v.argumentHint}</em>}
                </span>
                <span className="slash-desc">{v.description}</span>
                {v.kind.startsWith("plugin") && <small>{v.source}</small>}
              </button>
            </div>
          ))
        ) : (
          <div className="slash-empty">No commands match</div>
        )}
      </div>
      <div className="slash-foot" aria-hidden="true">
        <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
        <span><kbd>↵</kbd> select</span>
        <span><kbd>esc</kbd> dismiss</span>
      </div>
    </div>
  );
}

export function TodoList({ todos }: { todos: Todo[] }) {
  const done = todos.filter((t) => t.status === "completed").length;
  return (
    <div className="todo-list">
      <div className="todo-head">
        Tasks <span>{done}/{todos.length}</span>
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
export function ApprovalCard({
  req,
  decide,
}: {
  req: Approval;
  decide: (allow: boolean, input?: unknown) => Promise<void>;
}) {
  const input = (req.input ?? {}) as Record<string, unknown>;
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [other, setOther] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const act = async (allow: boolean, updated?: unknown) => {
    setSending(true);
    try {
      await decide(allow, updated);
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
                    [...(answers[q.question] ?? []), other[q.question]?.trim()]
                      .filter(Boolean)
                      .join(", "),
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
      <pre className="diff">{str(input.content).split("\n").slice(0, 40).map((l) => "+ " + l).join("\n")}</pre>
    ) : (
      <pre>{JSON.stringify(req.input, null, 2)}</pre>
    );
  return (
    <div className="approval-card">
      <strong>
        {req.name.startsWith("mcp__") ? <Puzzle size={14} /> : req.name === "Task" ? <Bot size={14} /> : <Terminal size={14} />}
        {title}
      </strong>
      {body}
      <div className="actions">
        <button disabled={sending} onClick={() => act(false)}>
          Deny
        </button>
        <button className="primary" disabled={sending} onClick={() => act(true)}>
          Allow once
        </button>
      </div>
    </div>
  );
}
