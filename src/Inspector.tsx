import { keyLabel } from "./shortcuts";
import { Fragment, lazy, Suspense, useEffect, useRef, useState } from "react";
import { diffLines } from "diff";
const BrowserPanel = lazy(() => import("./BrowserPanel").then((v) => ({ default: v.BrowserPanel })));
const TerminalPanel = lazy(() => import("./TerminalPanel"));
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
  GitBranch,
  Brain,
  Smartphone,
  Square,
  Target,
  ChevronRight,
  Laptop,
  Pin,
  Plus,
  Folder,
  LayoutGrid,
} from "lucide-react";
import { TodoList, type Todo } from "./ClaudeCode";
import { GitBar } from "./GitBar";
import { SimulatorPanel } from "./SimulatorPanel";
import { native } from "./bridge";
import { IconButton, Modal } from "./UI";
import type { Attachment, ToolCall } from "./model";
export function Inspector({
  root,
  close,
  attach,
  claudeLayout,
  outputs,
  pinned,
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
  review,
  autoFix,
  place = "This computer",
  memory,
  remote,
  sideChat,
  background,
  goal,
  simulator,
  part,
  openInPanel,
  initialFile,
}: {
  /** From session details: opens Changes, or a file, in the side panel. */
  openInPanel?: (tab: "diff" | "files", file?: string) => void;
  /** A file the side panel opens first. */
  initialFile?: string;
  /** Claude Code splits the rail in two: "details" (its list button) and "panel" (its side panel button). */
  part?: "details" | "panel";
  /** Whether the iOS Simulator panel is offered (on a Mac). */
  simulator?: boolean;
  /** Where the session runs: "This computer" or a cloud machine. */
  place?: string;
  /** Saved memory items, and a way to see them. */
  memory?: { count: number; open: () => void };
  /** This session's Remote Control switch. */
  remote?: { on: boolean; set: (on: boolean) => void };
  /** Opens a side chat beside this session, with its context. */
  sideChat?: () => void;
  /** Sessions working right now, for Background tasks. */
  background?: { id: string; title: string; since: number; open: () => void; stop: () => void }[];
  /** The session's Auto-fix switch, when the session works in this folder. */
  autoFix?: { on: boolean; set: (on: boolean) => void };
  /** Puts a prompt and an attachment in the composer for you to send. */
  ask?: (text: string, file: Attachment) => void;
  /** Comments left on diff lines, sent to the composer as one message. */
  review?: (text: string) => void;
  /** The session's title, to suggest a commit message. */
  sessionTitle?: string;
  notify?: (s: string) => void;
  context?: {
    used: number;
    total: number;
    /** An estimate of what fills the context, largest first. */
    parts?: { label: string; tokens: number }[];
    /** Auto-compact level in percent (0 is off), when the session supports it. */
    autoCompact?: { at: number; set: (at: number) => void };
  } | null;
  /** The session's /goal. */
  goal?: { text: string; turns: number; status: "working" | "met" | "stopped"; last?: string; clear: () => void };
  /** The latest task list of the session, for the Tasks card. */
  todos?: Todo[];
  /** Connector names and a way to manage them, for the Connectors card. */
  connectors?: { names: string[]; manage: () => void };
  /** Replies pinned from their actions; each scrolls to its message. */
  pinned?: { id: string; text: string; open: () => void }[];
  /** Files the session wrote, for Claude Code's Outputs section. */
  outputs?: string[];
  /** Rail cards turned off by right-clicking a card header. */
  hiddenCards?: string[];
  setHiddenCards?: (v: string[]) => void;
  instructions?: { file: string; edit: () => void };
  root: string;
  claudeLayout: boolean;
  openTerminal: () => void;
  chooseProject: () => void;
  initialTab: "home" | "files" | "browser" | "diff" | "tasks" | "simulator" | "terminal";
  close: () => void;
  attach: (v: Attachment) => void;
}) {
  const [tab, setTab] = useState<"home" | "files" | "diff" | "browser" | "tasks" | "simulator" | "terminal">(
      initialTab,
    ),
    // Claude's terminal is a side panel tab that keeps its shell until you close the tab.
    [terminalOn, setTerminalOn] = useState(initialTab === "terminal"),
    [branch, setBranch] = useState(""),
    [now, setNow] = useState(Date.now()),
    [list, setList] = useState<string[]>([]),
    [query, setQuery] = useState(""),
    [path, setPath] = useState(""),
    [content, setContent] = useState(""),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0),
    [busy, setBusy] = useState(false),
    [stats, setStats] = useState<{ files: number; add: number; del: number } | null>(null),
    /** Why there are no line counts (not a git repository, git missing …). */
    [statsError, setStatsError] = useState(""),
    [cardMenu, setCardMenu] = useState<{ x: number; y: number } | null>(null),
    /** Where the browser puts its tabs in Claude's side panel row. */
    [tabSlot, setTabSlot] = useState<HTMLElement | null>(null);
  // Right-click a card header to choose which cards the rail shows, like Claude's.
  const cards: [string, string][] = [
    ["changes", "Changes"],
    ["goal", "Goal"],
    ["context", "Context"],
    ["tasks", "Tasks"],
    ["connectors", "Connectors"],
    ["outputs", "Outputs"],
    ["pinned", "Pinned"],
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
    setStatsError("");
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
      .catch((e) => {
        if (!live) return;
        setStats(null);
        setStatsError(/not a git repository/i.test(String(e)) ? "Not a git repository" : "Couldn't read changes");
      });
    return () => {
      live = false;
    };
  }, [root, tab, refresh]);
  // Session details stay open beside the work, so they look again every few seconds.
  useEffect(() => {
    if (!(claudeLayout && part === "details")) return;
    const t = setInterval(() => document.visibilityState === "visible" && setRefresh((n) => n + 1), 3000);
    return () => clearInterval(t);
  }, [claudeLayout, part]);
  // The branch for the Environment section.
  useEffect(() => {
    if (tab !== "home" || !root) return setBranch("");
    let live = true;
    native<{ branch: string }>("git_info", { root })
      .then((v) => live && setBranch(v?.branch || ""))
      .catch(() => live && setBranch(""));
    return () => {
      live = false;
    };
  }, [root, tab, refresh]);
  // Background tasks show how long each has been working.
  useEffect(() => {
    if (tab !== "tasks") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [tab]);
  // A file picked from Outputs opens once the Files tab has loaded.
  const openNext = useRef(initialFile ?? "");
  useEffect(() => {
    let live = true;
    setPath(openNext.current);
    openNext.current = "";
    setContent("");
    setError("");
    setList([]);
    if (!root || tab === "home" || tab === "browser" || tab === "tasks" || tab === "terminal" || tab === "simulator") {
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
  const details = claudeLayout && part === "details",
    panelOnly = claudeLayout && part === "panel";
  const closeTerminal = () => {
    setTerminalOn(false);
    if (tab === "terminal") setTab("home");
  };
  const tabName =
    tab === "files"
      ? "Files"
      : tab === "browser"
        ? "Browser"
        : tab === "tasks"
          ? "Background tasks"
          : tab === "simulator"
            ? "iOS Simulator"
            : tab === "terminal"
              ? "Terminal"
              : "Changes";
  const tabIcon =
    tab === "files" ? (
      <Folder />
    ) : tab === "browser" ? (
      <Globe />
    ) : tab === "tasks" ? (
      <TasksIcon />
    ) : tab === "simulator" ? (
      <AppleMark />
    ) : tab === "terminal" ? (
      <Terminal />
    ) : (
      <ChangesIcon />
    );
  return (
    <aside
      className={
        "inspector" +
        (claudeLayout ? " claude" : "") +
        (tab === "home" ? " home" : "") +
        (details ? " session-details" : "") +
        (panelOnly ? " side-panel" : "")
      }
      aria-label={details ? "Session details" : undefined}
    >
      {panelOnly ? (
        // Claude's side panel: a tab for what is open, "+" for the list, and the panel's own buttons.
        <div className="panel-title panel-tabs" data-tauri-drag-region>
          {/* The browser's own tabs sit in this row, as in Claude. */}
          <span className="panel-tab-slot" ref={setTabSlot} hidden={tab !== "browser"} />
          {terminalOn && tab !== "terminal" && (
            <span className="panel-tab idle">
              <button className="panel-tab-open" onClick={() => setTab("terminal")}>
                <Terminal />
                Terminal
              </button>
              <button className="panel-tab-close" aria-label="Close Terminal" onClick={closeTerminal}>
                <X />
              </button>
            </span>
          )}
          {tab !== "home" && tab !== "browser" && (
            <span className="panel-tab">
              {tabIcon}
              {tabName}
              <button
                className="panel-tab-close"
                aria-label={"Close " + tabName}
                onClick={() => (tab === "terminal" ? closeTerminal() : setTab("home"))}
              >
                <X />
              </button>
            </span>
          )}
          {tab !== "browser" && (
            <IconButton label={tab === "home" ? "New tab" : "Back to side panel"} onClick={() => setTab("home")}>
              <Plus />
            </IconButton>
          )}
          <b />
          {tab === "browser" && (
            <IconButton label="Back to side panel" onClick={() => setTab("home")}>
              <LayoutGrid />
            </IconButton>
          )}
          {tab !== "home" &&
            tab !== "browser" &&
            tab !== "tasks" &&
            tab !== "simulator" &&
            tab !== "terminal" &&
            root && (
              <IconButton onClick={() => setRefresh((n) => n + 1)} label="Refresh project">
                <RefreshCw />
              </IconButton>
            )}
          <IconButton onClick={close} label="Close project panel">
            <PanelRightIcon />
          </IconButton>
        </div>
      ) : details ? null : (
        <div className="panel-title">
          {claudeLayout && tab !== "home" && (
            <IconButton label="Back to side panel" onClick={() => setTab("home")}>
              <ArrowLeft />
            </IconButton>
          )}
          <b>{claudeLayout ? (tab === "home" ? "Open in side panel" : tabName) : "Project"}</b>
          {tab !== "home" &&
            tab !== "browser" &&
            tab !== "tasks" &&
            tab !== "simulator" &&
            tab !== "terminal" &&
            root && (
              <IconButton onClick={() => setRefresh((n) => n + 1)} label="Refresh project">
                <RefreshCw />
              </IconButton>
            )}
          <IconButton onClick={close} label="Close project panel">
            <X />
          </IconButton>
        </div>
      )}
      {tab === "home" && !panelOnly && (
        <div className="session-cards" onContextMenu={pickCards}>
          {root && shows("changes") && (
            <button
              className="session-card"
              data-card="changes"
              onClick={() => (openInPanel && part === "details" ? openInPanel("diff") : setTab("diff"))}
            >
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
                <span className="card-body quiet">{stats ? "No changes" : statsError || "Checking…"}</span>
              )}
            </button>
          )}
          {goal && shows("goal") && (
            <div className="session-card" data-card="goal" aria-label="Goal">
              <span className="card-title">
                <Target />
                Goal
              </span>
              <span className="card-body goal-text">{goal.text}</span>
              <small className="goal-meta">
                {goal.turns} {goal.turns === 1 ? "turn" : "turns"}
                {goal.last ? " · last check: " + goal.last : goal.status === "working" ? " · working" : ""}
              </small>
              <button className="card-link" onClick={goal.clear}>
                {goal.status === "working" ? "Stop goal" : "Clear goal"}
              </button>
            </div>
          )}
          {context && context.total > 0 && shows("context") && (
            <div className="session-card" data-card="context" aria-label="Context">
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
                className="meter context-split"
                role="meter"
                aria-label="Context used"
                aria-valuemin={0}
                aria-valuemax={context.total}
                aria-valuenow={context.used}
              >
                {context.parts?.length ? (
                  context.parts.map((p, i) => (
                    <i
                      key={p.label}
                      className={"part-" + i}
                      style={{ width: Math.min(100, (p.tokens / context.total) * 100) + "%" }}
                    />
                  ))
                ) : (
                  <i style={{ width: Math.min(100, (context.used / context.total) * 100) + "%" }} />
                )}
              </span>
              {context.autoCompact && (
                <label className="env-row compact-row">
                  Auto-compact at
                  <select
                    aria-label="Auto-compact at"
                    value={context.autoCompact.at}
                    onChange={(e) => context.autoCompact!.set(Number(e.target.value))}
                  >
                    <option value={0}>Off</option>
                    <option value={75}>75%</option>
                    <option value={90}>90%</option>
                  </select>
                </label>
              )}
              {!!context.parts?.length && (
                <ul className="context-parts" aria-label="Context breakdown">
                  {context.parts.map((p, i) => (
                    <li key={p.label}>
                      <i className={"part-" + i} />
                      {p.label}
                      <span>{p.tokens >= 1000 ? (p.tokens / 1000).toFixed(1) + "K" : p.tokens}</span>
                      <span>{((p.tokens / context.total) * 100).toFixed(1)}%</span>
                    </li>
                  ))}
                  <li className="free">
                    <i />
                    Free space
                    <span>
                      {(() => {
                        const f = Math.max(0, context.total - context.used);
                        return f >= 1000 ? (f / 1000).toFixed(1) + "K" : f;
                      })()}
                    </span>
                    <span>{Math.max(0, ((context.total - context.used) / context.total) * 100).toFixed(1)}%</span>
                  </li>
                  <li className="context-note">Estimated from the conversation</li>
                </ul>
              )}
            </div>
          )}
          {!!todos?.length && shows("tasks") && (
            <div className="session-card" data-card="tasks" aria-label="Tasks">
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
            <div className="session-card" data-card="connectors" aria-label="Connectors">
              {claudeLayout ? (
                // Claude Code's: one heading row that opens connectors, with a count on the right.
                <button className="card-title connectors-head" onClick={connectors.manage} title="Manage connectors">
                  Connectors
                  <ChevronRight />
                  <small>{connectors.names.length ? connectors.names.length + " added" : "None added"}</small>
                </button>
              ) : (
                <>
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
                </>
              )}
            </div>
          )}
          {claudeLayout && pinned?.length && shows("pinned") ? (
            <div className="session-card" data-card="pinned" aria-label="Pinned">
              <span className="card-title">Pinned</span>
              {pinned.map((v) => (
                <button key={v.id} className="env-row env-link" title={v.text} onClick={v.open}>
                  <Pin />
                  <span className="env-text">{v.text || "Reply"}</span>
                </button>
              ))}
            </div>
          ) : null}
          {claudeLayout && root && outputs?.length && shows("outputs") ? (
            <div className="session-card" data-card="outputs" aria-label="Outputs">
              <span className="card-title">Outputs</span>
              {outputs.map((f) => (
                <button
                  key={f}
                  className="env-row env-link"
                  title={f}
                  onClick={() => {
                    if (openInPanel && part === "details") return openInPanel("files", f);
                    openNext.current = f;
                    setTab("files");
                  }}
                >
                  <File />
                  {f.split("/").at(-1)}
                </button>
              ))}
            </div>
          ) : null}
          {shows("environment") && (root || remote) && (
            <div className="session-card env-card" data-card="environment" aria-label="Environment">
              <span className="card-title">
                <FolderOpen />
                Environment
              </span>
              <span className="env-row">
                <Laptop />
                {place}
              </span>
              {root && (
                <span className="env-row" title={root}>
                  <FolderOpen />
                  {root.split("/").filter(Boolean).at(-1)}
                </span>
              )}
              {branch && (
                <span className="env-row" aria-label={"Branch " + branch}>
                  <GitBranch />
                  {branch}
                </span>
              )}
              {instructions && (
                <button className="env-row env-link" onClick={instructions.edit}>
                  <BookOpen />
                  Instructions <small>{instructions.file}</small>
                </button>
              )}
              {memory && (
                <button className="env-row env-link" onClick={memory.open}>
                  <Brain />
                  Memory <small>{memory.count ? memory.count + " saved" : "None yet"}</small>
                </button>
              )}
              {remote && (
                <label className="env-row env-switch">
                  <Smartphone />
                  Remote Control
                  <input
                    type="checkbox"
                    role="switch"
                    aria-label="Remote Control for this session"
                    checked={remote.on}
                    onChange={(e) => remote.set(e.target.checked)}
                  />
                </label>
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
      {tab === "home" && !details && (
        <div className="panel-launcher" aria-label="Open in side panel">
          {claudeLayout && !panelOnly && <span className="card-title launcher-title">Open in side panel</span>}
          <button onClick={() => setTab("diff")}>
            <ChangesIcon />
            Changes
            {stats && (stats.add || stats.del) ? (
              <span className="launch-stat" aria-hidden="true">
                <span className="diff-add">+{stats.add.toLocaleString()}</span>
                <span className="diff-del">-{stats.del.toLocaleString()}</span>
              </span>
            ) : null}
            <kbd aria-hidden="true">{keyLabel("⇧⌘D")}</kbd>
          </button>
          <button onClick={() => setTab("browser")}>
            <Globe />
            Browser
            <kbd aria-hidden="true">{keyLabel("⇧⌘B")}</kbd>
          </button>
          <button onClick={() => setTab("files")}>
            <Folder />
            Files
            <kbd aria-hidden="true">{keyLabel("⇧⌘F")}</kbd>
          </button>
          <button
            onClick={() => {
              if (panelOnly && root) {
                setTerminalOn(true);
                setTab("terminal");
              } else openTerminal();
            }}
          >
            <Terminal />
            Terminal
            <kbd aria-hidden="true">{keyLabel("⌘J")}</kbd>
          </button>
          {sideChat && (
            <button onClick={sideChat}>
              <SideChatIcon />
              Side chat
              <kbd aria-hidden="true">{keyLabel("⌘;")}</kbd>
            </button>
          )}
          {background && (
            <button onClick={() => setTab("tasks")}>
              <TasksIcon />
              Background tasks
              {background.length > 0 && (
                <span className="launch-count" aria-hidden="true">
                  {background.length}
                </span>
              )}
            </button>
          )}
          {simulator && (
            <button onClick={() => setTab("simulator")}>
              <AppleMark />
              iOS Simulator
            </button>
          )}
        </div>
      )}
      {tab === "tasks" && (
        <div className="bg-tasks" aria-label="Background tasks">
          {background?.length ? (
            background.map((t) => (
              <div key={t.id} className="bg-task">
                <button className="bg-task-open" onClick={t.open}>
                  <span className="bg-task-dot" />
                  <span className="bg-task-title">{t.title}</span>
                  <small>{elapsed(now - t.since)}</small>
                </button>
                <IconButton label={"Stop " + t.title} onClick={t.stop}>
                  <Square className="stop-glyph" fill="currentColor" />
                </IconButton>
              </div>
            ))
          ) : (
            <p className="muted">Nothing is running in the background.</p>
          )}
        </div>
      )}
      {simulator && <SimulatorPanel visible={tab === "simulator"} notify={notify} />}
      {panelOnly && terminalOn && root && (
        <Suspense fallback={<small>Opening terminal…</small>}>
          <TerminalPanel docked root={root} visible={tab === "terminal"} close={closeTerminal} />
        </Suspense>
      )}
      {claudeLayout && (
        <Suspense fallback={<small>Opening browser…</small>}>
          <BrowserPanel visible={tab === "browser"} root={root} tabSlot={panelOnly ? tabSlot : undefined} />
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
      {root && tab === "diff" && content && !error && !busy && review ? (
        <DiffReview content={content} send={review} />
      ) : (
        root &&
        (path || tab === "diff") &&
        !error &&
        !busy && (
          <pre className={"filetext" + (tab === "diff" && content ? " git-diff" : "")}>
            {tab === "diff" && content
              ? content.split("\n").map((line, i) => (
                  <span key={i} className={diffClass(line)}>
                    {line || " "}
                  </span>
                ))
              : content || (tab === "diff" ? "Working tree is clean." : "Empty file.")}
          </pre>
        )
      )}
    </aside>
  );
}
/** Where each diff line is: its file and line number (new side, or old side for removed lines). */
export function diffPlaces(content: string) {
  let file = "",
    oldLine = 0,
    newLine = 0;
  return content.split("\n").map((line) => {
    const kind = diffClass(line);
    if (line.startsWith("+++ ")) file = line.slice(4).replace(/^b\//, "");
    else if (line.startsWith("--- ") && !file) file = line.slice(4).replace(/^a\//, "");
    if (line.startsWith("diff --git")) file = "";
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      return { line, kind, file, at: 0 };
    }
    if (kind === "meta" || !file || (!oldLine && !newLine)) return { line, kind, file, at: 0 };
    if (kind === "add") return { line, kind, file, at: newLine++ };
    if (kind === "remove") return { line, kind, file, at: oldLine++ };
    oldLine++;
    return { line, kind, file, at: newLine++ };
  });
}

/** Changes with comments: click a line to comment on it, as in Claude's diff review. */
function DiffReview({ content, send }: { content: string; send: (text: string) => void }) {
  const places = diffPlaces(content);
  const [comments, setComments] = useState<Record<number, string>>({}),
    [open, setOpen] = useState<number | null>(null),
    [text, setText] = useState("");
  const saved = Object.entries(comments).filter(([, v]) => v.trim());
  const save = () => {
    if (open === null) return;
    setComments((c) => ({ ...c, [open]: text }));
    setOpen(null);
    setText("");
  };
  return (
    <div className="diff-review">
      <pre className="filetext git-diff">
        {places.map((p, i) => {
          const can = !!p.at;
          return (
            <Fragment key={i}>
              <span
                className={diffClass(p.line) + (can ? " commentable" : "") + (comments[i]?.trim() ? " commented" : "")}
                role={can ? "button" : undefined}
                tabIndex={can ? 0 : undefined}
                aria-label={can ? `Comment on ${p.file} line ${p.at}` : undefined}
                onClick={() => {
                  if (!can) return;
                  setOpen(i);
                  setText(comments[i] ?? "");
                }}
                onKeyDown={(e) => {
                  if (can && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    setOpen(i);
                    setText(comments[i] ?? "");
                  }
                }}
              >
                {p.line || " "}
              </span>
              {open === i ? (
                <span className="diff-comment-box">
                  <textarea
                    autoFocus
                    aria-label={`Comment on ${p.file} line ${p.at}`}
                    placeholder="Leave a comment for Claude"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                        e.preventDefault();
                        save();
                      }
                      if (e.key === "Escape") setOpen(null);
                    }}
                  />
                  <span className="actions end">
                    <button onClick={() => setOpen(null)}>Cancel</button>
                    <button className="primary" disabled={!text.trim()} onClick={save}>
                      Comment
                    </button>
                  </span>
                </span>
              ) : comments[i]?.trim() ? (
                <span className="diff-comment">{comments[i]}</span>
              ) : null}
            </Fragment>
          );
        })}
      </pre>
      {saved.length > 0 && (
        <div className="diff-review-bar">
          <span>
            {saved.length} comment{saved.length === 1 ? "" : "s"}
          </span>
          <button onClick={() => setComments({})}>Discard</button>
          <button
            className="primary"
            onClick={() => {
              send(
                "Please address these review comments:\n\n" +
                  saved
                    .map(([i, v]) => {
                      const p = places[Number(i)];
                      return `- ${p.file}:${p.at} (\`${p.line.slice(1).trim().slice(0, 80)}\`): ${v.trim()}`;
                    })
                    .join("\n"),
              );
              setComments({});
            }}
          >
            Send to chat
          </button>
        </div>
      )}
    </div>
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

/** "9m 52s", like Claude's running steps. */
export function elapsed(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : m ? `${m}m ${s % 60}s` : `${s}s`;
}

/** An apple outline, the mark Claude's side panel uses for the iOS Simulator. */
function AppleMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* An apple with its bite on the right and a leaf above, like Claude's mark. */}
      <path d="M12.1 7.6c-.9-.6-1.9-1-3-1C6.4 6.6 4.6 9 4.6 12.2c0 3.7 2.3 8.3 4.5 8.3.9 0 1.6-.6 2.9-.6s2 .6 2.9.6c1.6 0 3.1-2.3 3.9-4.8-1.6-.6-2.7-2.1-2.7-3.9 0-1.5.8-2.8 2-3.5-.8-1.1-2.1-1.7-3.4-1.7-1.3 0-2.6.4-3.6 1Z" />
      <path d="M12.3 6.1c0-1.9 1.3-3.4 3.1-3.6.1 1.9-1.2 3.5-3.1 3.6Z" />
    </svg>
  );
}

const iconProps = {
  viewBox: "0 0 24 24",
  width: 16,
  height: 16,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};
/** Claude's Changes mark: a plus over a minus in a rounded square. */
function ChangesIcon() {
  return (
    <svg {...iconProps}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
      <path d="M12 7.5v6M9 10.5h6M9 16.5h6" />
    </svg>
  );
}
/** Claude's Side chat mark: a speech bubble with a small magnifier. */
function SideChatIcon() {
  return (
    <svg {...iconProps}>
      <path d="M11 19.5H5.5a1 1 0 0 1-.8-1.6l.9-1.2A8 8 0 1 1 19.5 11" />
      <circle cx="16.5" cy="16.5" r="3" />
      <path d="m18.7 18.7 2 2" />
    </svg>
  );
}
/** Claude's Background tasks mark: two overlapping diamonds. */
function TasksIcon() {
  return (
    <svg {...iconProps}>
      <path d="m8.5 5-6 7 6 7 6-7z" />
      <path d="m13 7.6 3.5-2.6 6 7-6 7-3.5-2.6" />
    </svg>
  );
}

/** Claude's side panel button: a window with a bar on its right. */
function PanelRightIcon() {
  return (
    <svg {...iconProps}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <path d="M15.5 9v6" />
    </svg>
  );
}
