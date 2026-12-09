/**
 * Cloud sessions run Claude Code (`claude -p --output-format stream-json`) or
 * Codex (`codex exec --json`) on another machine. These read their event
 * streams into what the transcript shows: the reply's words, the steps it
 * took, its session id (to continue later) and any error.
 */
export type CloudAgent = "claude" | "codex";
export type CloudTarget = { kind: "ssh" | "codespace"; name: string; label?: string };
export type CloudTurn = { text: string; steps: string[]; session?: string; error?: string };

const leaf = (p: unknown) =>
  String(p ?? "")
    .split("/")
    .filter(Boolean)
    .at(-1) ?? "";
const clip = (v: string, n = 60) => (v.length > n ? v.slice(0, n - 1) + "…" : v);

/** A tool call as one short line, like the steps Claude lists. */
export function claudeStep(name: string, input: Record<string, unknown> = {}): string {
  switch (name) {
    case "Bash":
      return "Ran " + clip(String(input.command ?? "a command").split("\n")[0]);
    case "Read":
      return "Read " + leaf(input.file_path);
    case "Write":
      return "Created " + leaf(input.file_path);
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
      return "Edited " + leaf(input.file_path ?? input.notebook_path);
    case "Grep":
      return "Searched for " + clip(JSON.stringify(String(input.pattern ?? "")), 40);
    case "Glob":
      return "Found files matching " + clip(String(input.pattern ?? ""), 40);
    case "WebSearch":
      return "Searched the web";
    case "WebFetch":
      try {
        return "Read " + new URL(String(input.url)).hostname;
      } catch {
        return "Read a web page";
      }
    case "TodoWrite":
      return "Updated the plan";
    case "Task":
    case "Agent":
      return "Asked a subagent";
    default:
      return name.startsWith("mcp__") ? "Used " + name.split("__").slice(1).join(" · ") : "Used " + name;
  }
}

/** Fold new event lines into the turn so far. Unknown or broken lines are skipped. */
export function readEvents(agent: CloudAgent, lines: string[], turn: CloudTurn): CloudTurn {
  let { text, session, error } = turn;
  const steps = [...turn.steps];
  const add = (t: string) => {
    if (t.trim()) text = text ? text + "\n\n" + t.trim() : t.trim();
  };
  for (const line of lines) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped agent events
    let e: Record<string, any>;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (!e || typeof e !== "object") continue;
    if (agent === "claude") {
      if (e.session_id) session = String(e.session_id);
      if (e.type === "assistant")
        for (const b of e.message?.content ?? []) {
          if (b?.type === "text") add(String(b.text ?? ""));
          else if (b?.type === "tool_use") steps.push(claudeStep(String(b.name), b.input ?? {}));
        }
      else if (e.type === "result") {
        if (e.is_error || (e.subtype && e.subtype !== "success"))
          error = String(e.result || e.error || "The agent stopped: " + e.subtype);
        else if (!text && e.result) add(String(e.result));
      }
    } else {
      if (e.type === "thread.started" && e.thread_id) session = String(e.thread_id);
      else if (e.type === "item.completed" && e.item) {
        const it = e.item;
        if (it.type === "agent_message") add(String(it.text ?? ""));
        else if (it.type === "command_execution") steps.push("Ran " + clip(String(it.command ?? "a command")));
        else if (it.type === "file_change")
          for (const c of it.changes ?? []) steps.push((c.kind === "add" ? "Created " : "Edited ") + leaf(c.path));
        else if (it.type === "web_search") steps.push("Searched the web");
        else if (it.type === "mcp_tool_call") steps.push("Used " + [it.server, it.tool].filter(Boolean).join(" · "));
      } else if (e.type === "turn.failed" || e.type === "error")
        error = String(e.error?.message ?? e.message ?? "The agent stopped with an error.");
    }
  }
  return { text, steps, session, error };
}

/** How the environment reads in menus and the header. */
export const targetLabel = (t: CloudTarget) => t.label || t.name;
