import { lazy, Suspense, useEffect, useState } from "react";
import { diffLines } from "diff";
const BrowserPanel = lazy(() => import("./BrowserPanel").then((v) => ({ default: v.BrowserPanel })));
import {
  ArrowLeft,
  Terminal,
  File,
  Files,
  GitPullRequest,
  Globe,
  Paperclip,
  RefreshCw,
  Search,
  X,
  Gauge,
  FolderOpen,
  BookOpen,
  ListTodo,
  Plug,
} from "lucide-react";
import { TodoList, type Todo } from "./ClaudeCode";
import { GitBar } from "./GitBar";
import { native } from "./bridge";
import { IconButton, Modal } from "./UI";
import type { Attachment, ToolCall } from "./model";
export function Inspector({
  root,
  close,
  attach,
  claudeLayout,
  openTerminal,
  chooseProject,
  initialTab,
  context,
  instructions,
  todos,
  connectors,
  hiddenCards = [],
  setHiddenCards,
  sessionTitle,
  notify,
  ask,
  autoFix,
}: {
  /** The session's Auto-fix switch, when the session works in this folder. */
  autoFix?: { on: boolean; set: (on: boolean) => void };
  /** Puts a prompt and an attachment in the composer for you to send. */
  ask?: (text: string, file: Attachment) => void;
  /** The session's title, to suggest a commit message. */
  sessionTitle?: string;
  notify?: (s: string) => void;
  context?: { used: number; total: number } | null;
  /** The latest task list of the session, for the Tasks card. */
  todos?: Todo[];
  /** Connector names and a way to manage them, for the Connectors card. */
  connectors?: { names: string[]; manage: () => void };
  /** Rail cards turned off by right-clicking a card header. */
  hiddenCards?: string[];
  setHiddenCards?: (v: string[]) => void;
  instructions?: { file: string; edit: () => void };
  root: string;
  claudeLayout: boolean;
  openTerminal: () => void;
  chooseProject: () => void;
  initialTab: "home" | "files" | "browser" | "diff";
  close: () => void;
  attach: (v: Attachment) => void;
}) {
  const [tab, setTab] = useState<"home" | "files" | "diff" | "browser">(initialTab),
    [list, setList] = useState<string[]>([]),
    [query, setQuery] = useState(""),
    [path, setPath] = useState(""),
    [content, setContent] = useState(""),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0),
    [busy, setBusy] = useState(false),
    [stats, setStats] = useState<{ files: number; add: number; del: number } | null>(null),
    [cardMenu, setCardMenu] = useState<{ x: number; y: number } | null>(null);
  // Right-click a card header to choose which cards the rail shows, like Claude's.
  const cards: [string, string][] = [
    ["changes", "Changes"],
    ["context", "Context"],
    ["tasks", "Tasks"],
    ["connectors", "Connectors"],
    ["environment", "Environment"],
  ];
  const shows = (id: string) => !hiddenCards.includes(id);
  const pickCards = (e: React.MouseEvent) => {
    if (!setHiddenCards) return;
    e.preventDefault();
    setCardMenu({ x: e.clientX, y: e.clientY });
  };
  // Session details: line counts for the Changes card, like Claude's session rail.
  useEffect(() => {
    if (tab !== "home" || !root) return setStats(null);
    let live = true;
    native<string>("git_diff", { root })
      .then((v) => {
        if (!live) return;
        const lines = v.split("\n");
        setStats({
          files: lines.filter((l) => /^[ MADRCU?!]{2} \S/.test(l)).length,
          add: lines.filter((l) => l.startsWith("+") && !l.startsWith("+++")).length,
          del: lines.filter((l) => l.startsWith("-") && !l.startsWith("---")).length,
        });
      })
      .catch(() => live && setStats(null));
    return () => {
      live = false;
    };
  }, [root, tab, refresh]);
  useEffect(() => {
    let live = true;
    setPath("");
    setContent("");
    setError("");
    setList([]);
    if (!root || tab === "home" || tab === "browser") {
      setBusy(false);
      return;
    }
    setBusy(true);
    const load =
      tab === "files"
        ? native<string[]>("project_files", { root }).then((v) => live && setList(v))
        : native<string>("git_diff", { root }).then((v) => live && setContent(v));
    load.catch((e) => live && setError(String(e))).finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [root, tab, refresh]);
  useEffect(() => {
    if (!path) return;
    let live = true;
    setContent("");
    setError("");
    setBusy(true);
    native<string | null>("read_file", { root, path })
      .then((v) => {
        if (live) {
          if (v === null) setError("File no longer exists.");
          else setContent(v);
        }
      })
      .catch((e) => live && setError(String(e)))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [path, root]);
  return (
    <aside className="inspector">
      <div className="panel-title">
        {claudeLayout && tab !== "home" && (
          <IconButton label="Back to side panel" onClick={() => setTab("home")}>
            <ArrowLeft />
          </IconButton>
        )}
        <b>
          {claudeLayout
            ? tab === "home"
              ? "Open in side panel"
              : tab === "files"
                ? "Files"
                : tab === "browser"
                  ? "Browser"
                  : "Changes"
            : "Project"}
        </b>
        {tab !== "home" && tab !== "browser" && root && (
          <IconButton onClick={() => setRefresh((n) => n + 1)} label="Refresh project">
            <RefreshCw />
          </IconButton>
        )}
        <IconButton onClick={close} label="Close project panel">
          <X />
        </IconButton>
      </div>
      {tab === "home" && (
        <div className="session-cards" onContextMenu={pickCards}>
          {root && shows("changes") && (
            <button className="session-card" onClick={() => setTab("diff")}>
              <span className="card-title">
                <GitPullRequest />
                Changes
              </span>
              {stats && (stats.files || stats.add || stats.del) ? (
                <span className="card-body">
                  {stats.files} {stats.files === 1 ? "file" : "files"}
                  <span className="diff-add">+{stats.add}</span>
                  <span className="diff-del">-{stats.del}</span>
                </span>
              ) : (
                <span className="card-body quiet">{stats ? "No changes" : "Checking…"}</span>
              )}
            </button>
          )}
          {context && context.total > 0 && shows("context") && (
            <div className="session-card">
              <span className="card-title">
                <Gauge />
                Context
              </span>
              <span className="card-body">
                {Math.min(100, Math.round((context.used / context.total) * 100))}% used
                <small>
                  {context.used.toLocaleString()} / {context.total.toLocaleString()} tokens
                </small>
              </span>
              <span
                className="meter"
                role="meter"
                aria-label="Context used"
                aria-valuemin={0}
                aria-valuemax={context.total}
                aria-valuenow={context.used}
              >
                <i style={{ width: Math.min(100, (context.used / context.total) * 100) + "%" }} />
              </span>
            </div>
          )}
          {!!todos?.length && shows("tasks") && (
            <div className="session-card" aria-label="Tasks">
              <span className="card-title">
                <ListTodo />
                Tasks
                <small>
                  {todos.filter((t) => t.status === "completed").length} / {todos.length}
                </small>
              </span>
              <TodoList todos={todos} />
            </div>
          )}
          {connectors && shows("connectors") && (
            <div className="session-card" aria-label="Connectors">
              <span className="card-title">
                <Plug />
                Connectors
              </span>
              <span className="card-body">
                {connectors.names.length ? connectors.names.join(", ") : <span className="quiet">None added</span>}
              </span>
              <button className="card-link" onClick={connectors.manage}>
                Manage connectors
              </button>
            </div>
          )}
          {root && shows("environment") && (
            <div className="session-card">
              <span className="card-title">
                <FolderOpen />
                Environment
              </span>
              <span className="card-body" title={root}>
                This computer · {root.split("/").filter(Boolean).at(-1)}
              </span>
              {instructions && (
                <button className="card-link" onClick={instructions.edit}>
                  <BookOpen />
                  Instructions <small>{instructions.file}</small>
                </button>
              )}
            </div>
          )}
          {cardMenu && setHiddenCards && (
            <>
              <div
                className="card-menu-scrim"
                onClick={() => setCardMenu(null)}
                onContextMenu={(e) => (e.preventDefault(), setCardMenu(null))}
              />
              <div
                className="card-menu"
                role="menu"
                aria-label="Rail cards"
                style={{ left: cardMenu.x, top: cardMenu.y }}
              >
                {cards.map(([id, name]) => (
                  <button
                    key={id}
                    role="menuitemcheckbox"
                    aria-checked={shows(id)}
                    onClick={() =>
                      setHiddenCards(shows(id) ? [...hiddenCards, id] : hiddenCards.filter((x) => x !== id))
                    }
                  >
                    <span className="check">{shows(id) ? "✓" : ""}</span>
                    {name}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
      {tab === "home" && (
        <div className="panel-launcher">
          <button onClick={() => setTab("diff")}>
            <GitPullRequest />
            Changes
          </button>
          <button onClick={() => setTab("browser")}>
            <Globe />
            Browser
          </button>
          <button onClick={() => setTab("files")}>
            <Files />
            Files
          </button>
          <button onClick={openTerminal}>
            <Terminal />
            Terminal
          </button>
        </div>
      )}
      {claudeLayout && (
        <Suspense fallback={<small>Opening browser…</small>}>
          <BrowserPanel visible={tab === "browser"} />
        </Suspense>
      )}
      {!claudeLayout && (
        <div className="tabs">
          <button className={tab === "files" ? "current" : ""} onClick={() => setTab("files")}>
            <Files />
            Files
          </button>
          <button className={tab === "diff" ? "current" : ""} onClick={() => setTab("diff")}>
            <GitPullRequest />
            Changes
          </button>
        </div>
      )}
      {!root && (tab === "files" || tab === "diff") && (
        <button onClick={chooseProject}>
          <Files /> Choose a project folder
        </button>
      )}
      {root && tab === "diff" && (
        <GitBar
          root={root}
          refresh={refresh}
          changed={() => setRefresh((r) => r + 1)}
          suggestion={sessionTitle}
          notify={notify}
          ask={ask}
          autoFix={autoFix}
        />
      )}
      {busy && <small>Loading…</small>}
      {error && <p className="notice">{error}</p>}
      {root && tab === "files" && !path && (
        <>
          <label className="searchmini">
            <Search />
            <input placeholder="Find file" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className="filelist">
            {list
              .filter((v) => v.toLowerCase().includes(query.toLowerCase()))
              .map((v) => (
                <button key={v} onClick={() => setPath(v)}>
                  <File />
                  {v}
                </button>
              ))}
          </div>
        </>
      )}
      {path && (
        <>
          <button className="subtle" onClick={() => setPath("")}>
            ← All files
          </button>
          <strong className="filepath">{path}</strong>
          {!error && !busy && (
            <button onClick={() => attach({ name: path, content })}>
              <Paperclip />
              Attach to message
            </button>
          )}
        </>
      )}
      {root && (path || tab === "diff") && !error && !busy && (
        <pre className={"filetext" + (tab === "diff" && content ? " git-diff" : "")}>
          {tab === "diff" && content
            ? content.split("\n").map((line, i) => (
                <span key={i} className={diffClass(line)}>
                  {line || " "}
                </span>
              ))
            : content || (tab === "diff" ? "Working tree is clean." : "Empty file.")}
        </pre>
      )}
    </aside>
  );
}
/** How a line of `git status` + `git diff` output is coloured in Changes. */
function diffClass(line: string) {
  if (/^(diff --git|index |--- |\+\+\+ )/.test(line)) return "meta";
  if (line.startsWith("@@")) return "hunk";
  if (line.startsWith("+")) return "add";
  if (line.startsWith("-")) return "remove";
  return "";
}
export function Review({
  root,
  call,
  close,
  finish,
}: {
  root: string;
  call: ToolCall;
  close: () => void;
  finish: (result: string) => void;
}) {
  const [before, setBefore] = useState<string | null>(null),
    [error, setError] = useState(""),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false);
  let args: { path?: string; content?: string } = {};
  try {
    args = JSON.parse(call.function.arguments);
  } catch {
    /* Invalid arguments are shown by the validation below. */
  }
  const path = args?.path,
    after = args?.content,
    write = call.function.name === "propose_file";
  useEffect(() => {
    let live = true;
    if (
      typeof path !== "string" ||
      (write && typeof after !== "string") ||
      !["propose_file", "read_project_file"].includes(call.function.name)
    ) {
      setError("Unsupported tool or invalid arguments.");
      return;
    }
    native<string | null>("read_file", { root, path })
      .then((v) => {
        if (live) {
          setBefore(v);
          if (v === null && !write) setError("File does not exist.");
          else setReady(true);
        }
      })
      .catch((e) => live && setError(String(e)));
    return () => {
      live = false;
    };
  }, [root, path, write, after, call.function.name]);
  const rows = diffLines(before || "", after || "").flatMap((part) =>
    part.value
      .replace(/\n$/, "")
      .split("\n")
      .map((text) => ({ text, kind: part.added ? "add" : part.removed ? "remove" : "" })),
  );
  const stats = {
    added: rows.filter((r) => r.kind === "add").length,
    removed: rows.filter((r) => r.kind === "remove").length,
  };
  const approve = async () => {
    setBusy(true);
    try {
      if (write) await native("apply_edit", { root, path, before, after });
      finish(write ? "Applied the reviewed edit to " + path : (before ?? ""));
    } catch (e) {
      setError(String(e));
      setReady(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={write ? "Review file edit" : "Review file read"} close={close} wide>
      <div className="form">
        <div className="review-head">
          <strong>{path}</strong>
          {ready && write && (
            <span className="diff-stats">
              {before === null && <span className="diff-new">New file</span>}
              <span className="diff-plus">+{stats.added}</span>
              <span className="diff-minus">−{stats.removed}</span>
            </span>
          )}
        </div>
        <small>
          {write
            ? "Applying writes this change to the selected project."
            : "Approving sends this file to the selected model."}
        </small>
        {error && <p className="notice">{error}</p>}
        {ready &&
          (write ? (
            // Like Claude Code's diff: one row per line, with a + or − in the gutter.
            <pre className="diff diff-gutter">
              {rows.map((r, i) => (
                <span key={i} className={r.kind}>
                  <i aria-hidden="true">{r.kind === "add" ? "+" : r.kind === "remove" ? "−" : " "}</i>
                  {r.text || " "}
                </span>
              ))}
            </pre>
          ) : (
            <pre>{before}</pre>
          ))}
        <div className="actions end">
          <button disabled={busy} onClick={() => finish("User declined this request.")}>
            Decline
          </button>
          <button disabled={!ready || busy} className="primary" onClick={approve}>
            {write ? "Apply edit" : "Allow read"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
