import { WorkspaceSearch } from "./WorkspaceSearch";
import artifactTemplates from "./artifactTemplates.json";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  BriefcaseBusiness,
  Archive,
  ArrowDownToLine,
  ArrowUp,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Code2,
  Copy,
  Ellipsis,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  House,
  LayoutGrid,
  MessageCircle,
  Monitor,
  Gauge,
  PanelLeft,
  PanelRight,
  Paperclip,
  PawPrint,
  Pin,
  Plug,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  ListFilter,
  Square,
  SquarePen,
  Terminal,
  X,
} from "lucide-react";
import {
  activeProvider,
  artifacts,
  codeTools,
  leaf,
  uid,
  wireMessages,
  providers,
  type Attachment,
  type Message,
  type Mode,
  type Engine,
  type Page,
  type Schedule,
  type Settings as Prefs,
  type Skill,
  type Store,
  type Thread,
  type ToolCall,
} from "./model";
import {
  desktop,
  native,
  persist,
  stream,
  agentTurn,
  type Approval,
} from "./bridge";
import { Settings, type SettingTab } from "./Settings";
import { Extensions } from "./Extensions";
import { Inspector, Review } from "./Inspector";
import { Pet, floatPet } from "./Pet";
import { Choice, Empty, IconButton, Mark, Modal, Toggle } from "./UI";
const TerminalPanel = lazy(() => import("./TerminalPanel"));
type Model = { id: string; name: string };
type Dialog =
  | "search"
  | "settings"
  | "models"
  | "project"
  | "attach"
  | "schedule"
  | "thread"
  | "skill"
  | "permissions"
  | "usage"
  | "templates"
  | "project-order"
  | "more"
  | "engine"
  | null;
const navItems = [
  ["search", "Search", Search],
  ["projects", "Projects", FolderOpen],
  ["artifacts", "Artifacts", Box],
  ["scheduled", "Scheduled", Clock3],
  ["plugins", "Plugins", Plug],
] as const;
function timeLabel(date: number) {
  const diff = Math.max(0, Date.now() - date);
  return diff < 60000
    ? "now"
    : diff < 3600000
      ? Math.floor(diff / 60000) + "m"
      : diff < 86400000
        ? Math.floor(diff / 3600000) + "h"
        : new Date(date).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          });
}
export function App({ initial }: { initial: Store }) {
  const [s, setS] = useState(initial),
    ref = useRef(s);
  const update = useCallback((fn: (v: Store) => Store) => {
    const v = fn(ref.current);
    ref.current = v;
    setS(v);
  }, []);
  const patch = (v: Partial<Prefs>) =>
    update((a) => ({ ...a, settings: { ...a.settings, ...v } }));
  const [page, setPage] = useState<Page>("home"),
    [dialog, setDialog] = useState<Dialog>(null),
    [setting, setSetting] = useState<SettingTab>("General"),
    [sidebar, setSidebar] = useState(true),
    [inspector, setInspector] = useState<"files" | "home" | null>(null),
    [draft, setDraft] = useState(""),
    [files, setFiles] = useState<Attachment[]>([]),
    [skill, setSkill] = useState<Skill | null>(null),
    [toast, setToast] = useState(""),
    [running, setRunning] = useState<Record<string, string>>({}),
    [catalogs, setCatalogs] = useState<Record<string, Model[]>>({}),
    [loading, setLoading] = useState(false),
    [modelError, setModelError] = useState(""),
    [modelFilter, setModelFilter] = useState(""),
    [review, setReview] = useState<ToolCall | null>(null),
    [rename, setRename] = useState(""),
    [selectedThread, setSelectedThread] = useState(""),
    [art, setArt] = useState<ReturnType<typeof artifacts>[number] | null>(null),
    [collapsed, setCollapsed] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<Record<string, Approval[]>>(
      {},
    ),
    [bins, setBins] = useState<{ claude?: string; codex?: string }>({});
  const [worktree, setWorktree] = useState(false),
    [starting, setStarting] = useState(false),
    [instructions, setInstructions] = useState<string | null>(null),
    [initialInstructions, setInitialInstructions] = useState<string | null>(
      null,
    );
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [schedName, setSchedName] = useState(""),
    [schedPrompt, setSchedPrompt] = useState(""),
    [interval, setIntervalM] = useState("1440");
  const jobs = useRef<Record<string, string>>({}),
    timer = useRef<number>(0),
    draftInput = useRef<HTMLTextAreaElement>(null),
    end = useRef<HTMLDivElement>(null),
    scrollBox = useRef<HTMLDivElement>(null),
    follow = useRef(true);
  const notify = useCallback((v: string) => {
    setToast(v);
    clearTimeout(timer.current);
    if (!ref.current.settings.persistentPopups)
      timer.current = window.setTimeout(() => setToast(""), 5500);
  }, []);
  const thread = s.threads.find((t) => t.id === s.active),
    root = thread?.root ?? s.root,
    mode = s.mode,
    code = mode === "code",
    p = activeProvider(s),
    model = s.settings.models[p.id] || "",
    busy = !!(thread && running[thread.id]);
  const location = { page, mode, active: s.active, root: s.root };
  const [history, setHistory] = useState({ entries: [location], index: 0 });
  useEffect(() => {
    setHistory((previous) => {
      const last = previous.entries[previous.index];
      if (
        last.page === page &&
        last.mode === mode &&
        last.active === s.active &&
        last.root === s.root
      )
        return previous;
      const entries = previous.entries.slice(0, previous.index + 1);
      entries.push({ page, mode, active: s.active, root: s.root });
      return { entries, index: entries.length - 1 };
    });
  }, [page, mode, s.active, s.root]);
  const navigateHistory = (offset: number) => {
    const index = history.index + offset;
    const entry = history.entries[index];
    if (!entry) return;
    setHistory({ ...history, index });
    setDialog(null);
    setReview(null);
    if (s.active !== entry.active || s.root !== entry.root) clearComposer();
    setPage(entry.page);
    update((store) => ({
      ...store,
      mode: entry.mode,
      root: entry.root,
      active: store.threads.some((t) => t.id === entry.active && !t.archived)
        ? entry.active
        : null,
    }));
  };
  const library = artifacts(s.threads),
    recent = s.threads.filter((t) => !t.archived).sort((a, b) => b.at - a.at);
  const pending = (t?: Thread) =>
    t?.messages
      .flatMap((m) => m.calls || [])
      .filter((c) => !t.messages.some((m) => m.callId === c.id)) || [];
  const requests = pending(thread);
  const engine: Engine =
    mode === "chat" ? "direct" : (thread?.engine ?? s.settings.engine);
  const engineName = (e: Engine) =>
    ({
      direct: "Direct model",
      codex: "Codex",
      "claude-codex": "Claude Code + Codex",
    })[e];
  const chooseEngine = () => {
    setDialog("engine");
    native<typeof bins>("harness_status")
      .then(setBins)
      .catch(() => {});
  };
  const settings = (t: SettingTab = "General") => {
    setDialog("settings");
    setSetting(t);
  };
  const discover = async (id: string, base?: string) => {
    const snapshot = ref.current;
    const provider = activeProvider(snapshot, id);
    if (base) {
      if (provider.base !== base) provider.modelsUrl = undefined;
      provider.base = base;
    }
    const list = await native<Model[]>("list_models", { provider });
    if (activeProvider(ref.current, id).base !== provider.base) return list;
    setCatalogs((v) => ({ ...v, [id]: list }));
    if (!ref.current.settings.models[id] && list[0])
      update((a) => ({
        ...a,
        settings: {
          ...a.settings,
          models: { ...a.settings.models, [id]: list[0].id },
        },
      }));
    return list;
  };
  const refresh = async () => {
    setLoading(true);
    setModelError("");
    try {
      await discover(p.id);
    } catch (e) {
      setModelError(String(e));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    if (desktop && activeProvider(ref.current).local)
      discover(ref.current.settings.provider).catch(() => {});
  }, []);
  useEffect(() => {
    const id = window.setTimeout(
      () =>
        persist(s).catch((e) =>
          notify("Could not save workspace. " + String(e)),
        ),
      220,
    );
    return () => clearTimeout(id);
  }, [s, notify]);
  useEffect(() => {
    if (!desktop) return;
    const un = getCurrentWindow().onCloseRequested(async (ev) => {
      ev.preventDefault();
      try {
        await persist(ref.current);
        if (ref.current.settings.floatingPet) await getCurrentWindow().hide();
        else await getCurrentWindow().destroy();
      } catch (e) {
        notify(String(e));
      }
    });
    return () => {
      un.then((f) => f());
    };
  }, [notify]);
  useEffect(() => {
    Object.assign(document.documentElement.dataset, {
      theme: s.settings.theme,
      size: s.settings.size,
      interfaceFont: s.settings.interfaceFont,
      responseFont: s.settings.responseFont,
      transcriptWidth: s.settings.transcriptWidth,
      motion: s.settings.reduceMotion ? "reduce" : "system",
    });
  }, [s.settings]);
  useEffect(() => {
    if (follow.current) end.current?.scrollIntoView({ block: "end" });
  }, [thread?.messages, thread?.id]);
  useEffect(() => {
    if (desktop) emit("pet-status", petStatus.current).catch(() => {});
  }, [running, s.threads, thread, permissions]);
  const petStatus = useRef("Ready");
  petStatus.current =
    Object.values(permissions).some((v) => v.length) || requests.length
      ? "Needs input"
      : Object.keys(running).length
        ? "Working"
        : thread?.messages.at(-1)?.error
          ? "Blocked"
          : "Ready";
  useEffect(() => {
    if (!desktop) return;
    const off = [
      listen("pet-ready", () => emit("pet-status", petStatus.current)),
      listen("pet-hidden", () =>
        update((a) => ({
          ...a,
          settings: { ...a.settings, floatingPet: false },
        })),
      ),
    ];
    return () => {
      off.forEach((p) => p.then((f) => f()));
    };
  }, [update]);
  useEffect(() => {
    if (desktop && s.settings.floatingPet)
      floatPet(s.settings.pet).catch((e) => notify(String(e)));
    else if (desktop && s.settings.pet === "none")
      floatPet("none").catch(() => {});
  }, [s.settings.pet, s.settings.floatingPet, notify]);
  const clearComposer = () => {
    setDraft("");
    setFiles([]);
    setSkill(null);
    follow.current = true;
  };
  const newChat = (m?: Mode, folder?: string) => {
    clearComposer();
    setDialog(null);
    setPage("home");
    setReview(null);
    update((a) => ({
      ...a,
      mode: m ?? a.mode,
      active: null,
      root: folder ?? a.root,
      projects:
        folder && a.projects.includes(folder)
          ? [...a.projects.filter((path) => path !== folder), folder]
          : a.projects,
    }));
    setTimeout(() => draftInput.current?.focus(), 50);
  };
  const go = (t: Thread) => {
    setDialog(null);
    setReview(null);
    setPage("home");
    clearComposer();
    update((a) => ({ ...a, active: t.id, root: t.root, mode: t.mode }));
  };
  const addProject = async () => {
    try {
      const folder = await native<string | null>("pick_project");
      if (folder) {
        update((a) => ({
          ...a,
          projects: a.projects.includes(folder)
            ? a.projects
            : [...a.projects, folder],
        }));
        newChat(ref.current.mode, folder);
        return folder;
      }
    } catch (e) {
      notify(String(e));
    }
  };
  const upload = async () => {
    setDialog(null);
    try {
      const v = await native<Attachment[]>("attach_text");
      setFiles((a) => [...a, ...v]);
      draftInput.current?.focus();
    } catch (e) {
      notify(String(e));
    }
  };
  const setMode = (m: Mode) => {
    setPage("home");
    update((a) => ({
      ...a,
      mode: m,
      threads: a.threads.map((t) =>
        t.id === a.active
          ? {
              ...t,
              mode: m,
              engine: m === "chat" ? "direct" : a.settings.engine,
            }
          : t,
      ),
    }));
  };
  const nav = (v: string) => {
    if (v === "search") {
      setDialog("search");
    } else {
      setDialog(null);
      setPage(v as Page);
    }
  };
  const copy = async (v: string) => {
    try {
      await navigator.clipboard.writeText(v);
      notify("Copied to clipboard");
    } catch (e) {
      notify(String(e));
    }
  };
  const modifyThread = (id: string, fn: (t: Thread) => Thread) =>
    update((a) => ({
      ...a,
      threads: a.threads.map((t) => (t.id === id ? fn(t) : t)),
    }));
  const chooseModel = () => {
    setModelError("");
    setModelFilter("");
    setDialog("models");
    if (!catalogs[p.id]) refresh();
  };
  const generate = async (
    t: Thread,
    providerId = ref.current.settings.provider,
    selected = ref.current.settings.models[providerId],
  ) => {
    if (jobs.current[t.id]) return;
    const a = ref.current,
      provider = activeProvider(a, providerId),
      rid = uid(),
      mid = uid();
    jobs.current[t.id] = rid;
    setRunning({ ...jobs.current });
    modifyThread(t.id, (v) => ({
      ...v,
      at: Date.now(),
      messages: [
        ...v.messages,
        {
          id: mid,
          role: "assistant",
          content: "",
          model: selected,
          provider: provider.id,
          error: "Interrupted before the reply finished.",
        },
      ],
    }));
    const change = (data: Partial<Message>) =>
      modifyThread(t.id, (v) => ({
        ...v,
        messages: v.messages.map((m) => (m.id === mid ? { ...m, ...data } : m)),
      }));
    try {
      const selectedEngine =
        t.mode === "chat" ? "direct" : (t.engine ?? a.settings.engine);
      if (selectedEngine !== "direct") {
        const tag = [selectedEngine, provider.id, provider.base, selected].join(
          "|",
        );
        const session = t.sessionTag === tag ? t.harnessSession : undefined;
        const messages = session ? t.messages.slice(-1) : t.messages;
        if (messages.some((m) => m.files?.some((f) => f.mime)))
          throw Error(
            "Image attachments in this release use the Direct model connection.",
          );
        const prompt = [
          a.settings.instructions,
          ...messages
            .filter((m) => m.role !== "tool")
            .map((m) =>
              [
                m.role + ": " + m.content,
                m.skill,
                ...(m.files ?? []).map((f) => f.name + "\n" + f.content),
              ]
                .filter(Boolean)
                .join("\n"),
            ),
        ]
          .filter(Boolean)
          .join("\n\n");
        let sid = session;
        const activity: string[] = [];
        await agentTurn(
          rid,
          provider,
          {
            planOnly: a.settings.planOnly,
            engine: selectedEngine,
            root: t.root,
            model: selected,
            prompt,
            session,
          },
          (ev) => {
            if (ev.session) sid = ev.session;
            if (ev.usage) change({ usage: ev.usage });
            if (ev.text !== undefined) change({ content: ev.text });
            if (ev.activity) {
              activity.push(ev.activity);
              change({ activity: [...activity] });
            }
            if (ev.approval)
              setPermissions((v) => ({
                ...v,
                [t.id]: [...(v[t.id] || []), ev.approval!],
              }));
          },
        );
        modifyThread(t.id, (v) => ({
          ...v,
          engine: selectedEngine,
          harnessSession: sid,
          sessionTag: tag,
        }));
        change({ error: undefined });
        return;
      }
      let projectInfo = "";
      const tools = t.mode === "code" && t.root && a.settings.tools;
      if (tools) {
        const paths = await native<string[]>("project_files", { root: t.root });
        projectInfo =
          "\nSelected project: " +
          leaf(t.root) +
          ". Project file names:\n" +
          paths.slice(0, 350).join("\n") +
          "\nUse project tools for file contents and edits. The user reviews each request.";
      }
      const system = [
        "You are Ditto, a desktop assistant. Respond clearly and use Markdown where helpful.",
        a.settings.instructions,
        projectInfo,
      ]
        .filter(Boolean)
        .join("\n");
      const body = {
        model: selected,
        messages: [
          { role: "system", content: system },
          ...wireMessages(t.messages, provider.id),
        ],
        stream: true,
        ...(tools ? { tools: codeTools } : {}),
      };
      await stream(rid, provider, body, (content, calls, reasoning) =>
        change({ content, calls, reasoning }),
      );
      change({ error: undefined });
    } catch (e) {
      change({ error: String(e).replace(/^Error: /, "") });
    } finally {
      delete jobs.current[t.id];
      setRunning({ ...jobs.current });
      setPermissions((v) => ({ ...v, [t.id]: [] }));
    }
  };
  const send = async () => {
    if ((!draft.trim() && !files.length) || busy || starting || requests.length)
      return;
    if (!model) {
      settings("Providers");
      return;
    }
    let destination = root;
    if (worktree && !thread && root && mode === "code") {
      setStarting(true);
      try {
        destination = await native<string>("new_worktree", { root });
        const folder = destination;
        update((a) => ({
          ...a,
          root: folder,
          projects: [...a.projects, folder],
        }));
        setWorktree(false);
      } catch (e) {
        notify(String(e));
        return;
      } finally {
        setStarting(false);
      }
    }
    const msg: Message = {
      id: uid(),
      role: "user",
      content: draft.trim(),
      files,
      skill: skill?.content,
    };
    const t: Thread = thread
      ? { ...thread, messages: [...thread.messages, msg], at: Date.now() }
      : {
          id: uid(),
          title: (draft.trim() || files[0]?.name || "New chat").slice(0, 72),
          root: destination,
          mode,
          engine,
          at: Date.now(),
          messages: [msg],
        };
    update((a) => ({
      ...a,
      active: t.id,
      threads: [t, ...a.threads.filter((x) => x.id !== t.id)],
    }));
    clearComposer();
    void generate(t);
  };
  const retry = () => {
    if (!thread || busy || !model) return;
    const t = { ...thread, messages: thread.messages.slice(0, -1) };
    modifyThread(t.id, () => t);
    void generate(t);
  };
  const finishReview = (result: string) => {
    if (!thread || !review) return;
    const t = {
      ...thread,
      messages: [
        ...thread.messages,
        {
          role: "tool" as const,
          id: uid(),
          callId: review.id,
          content: result,
        },
      ],
    };
    modifyThread(t.id, () => t);
    setReview(null);
    if (!pending(t).length) void generate(t);
  };
  const stop = () => {
    if (thread && running[thread.id])
      Promise.all([
        native("stop_run", { id: running[thread.id] }),
        native("stop_agent", { id: running[thread.id] }),
      ]).catch((e) => notify(String(e)));
  };
  const runSchedule = (sc: Schedule) => {
    const t: Thread = {
      id: uid(),
      title: sc.name,
      mode: "chat",
      root: "",
      at: Date.now(),
      messages: [{ role: "user", id: uid(), content: sc.prompt }],
    };
    update((a) => ({
      ...a,
      threads: [t, ...a.threads],
      schedules: a.schedules.map((v) =>
        v.id === sc.id ? { ...v, next: Date.now() + v.interval * 60000 } : v,
      ),
    }));
    void generate(t, sc.provider, sc.model);
  };
  const quick = useRef<(text: string) => void>(() => {});
  quick.current = (text) => {
    if (!model) {
      newChat("chat", "");
      setDraft(text);
      settings("Providers");
      return;
    }
    const t: Thread = {
      id: uid(),
      title: text.slice(0, 72),
      mode: "chat",
      root: "",
      at: Date.now(),
      messages: [{ id: uid(), role: "user", content: text }],
    };
    update((a) => ({ ...a, threads: [t, ...a.threads] }));
    go(t);
    void generate(t);
  };
  useEffect(() => {
    if (!desktop) return;
    const off = listen<string>("pet-request", (e) => quick.current(e.payload));
    return () => {
      off.then((f) => f());
    };
  }, []);
  const scheduleRef = useRef(runSchedule);
  scheduleRef.current = runSchedule;
  useEffect(() => {
    const timer = window.setInterval(() => {
      for (const sc of ref.current.schedules)
        if (sc.active && sc.next <= Date.now()) scheduleRef.current(sc);
    }, 5000);
    return () => clearInterval(timer);
  }, []);
  const shortcuts = useRef<(v: string) => void>(() => {});
  shortcuts.current = (v) => {
    if (v === "settings") settings();
    else if (v === "new") newChat();
    else if (v === "search") nav("search");
    else if (v === "sidebar") setSidebar((b) => !b);
    else if (v === "project") void addProject();
  };
  useEffect(() => {
    const off = desktop
      ? listen<string>("menu-action", (e) => shortcuts.current(e.payload))
      : null;
    const key = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || desktop) return;
      const action = (
        {
          k: "search",
          n: "new",
          b: "sidebar",
          o: "project",
          ",": "settings",
        } as Record<string, string>
      )[e.key.toLowerCase()];
      if (action) {
        e.preventDefault();
        shortcuts.current(action);
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      off?.then((f) => f());
      window.removeEventListener("keydown", key);
    };
  }, []);
  const threadMenu = (t: Thread) => {
    setSelectedThread(t.id);
    setRename(t.title);
    setDialog("thread");
  };
  const picked = s.threads.find((t) => t.id === selectedThread);
  const threadRow = (t: Thread) => (
    <div
      key={t.id}
      className={
        "thread-row " +
        (thread?.id === t.id && page === "home" ? "selected" : "")
      }
    >
      <button onClick={() => go(t)}>
        {running[t.id] && <i className="live" />}
        {t.title}
      </button>
      <IconButton
        label={"Options for " + t.title}
        onClick={() => threadMenu(t)}
      >
        <Ellipsis />
      </IconButton>
    </div>
  );
  const selectSkill = (v: Skill) => {
    setSkill(v);
    setPage("home");
    setDialog(null);
    setTimeout(() => draftInput.current?.focus(), 40);
  };
  const projectChoose = (folder: string) => {
    newChat(mode, folder);
  };
  const instructionsFile =
    engine === "claude-codex" ? "CLAUDE.md" : "AGENTS.md";
  const editInstructions = async () => {
    try {
      const original = await native<string | null>("read_file", {
        root,
        path: instructionsFile,
      });
      setInitialInstructions(original);
      setInstructions(original ?? "");
    } catch (e) {
      notify(String(e));
    }
  };
  const claudeCode = code && s.settings.codeLayout === "claude";
  const latestUsage = thread?.messages
    .slice()
    .reverse()
    .find((m) => m.usage);
  const usage = latestUsage?.usage;
  const footerControls = (
    <>
      {code && (
        <button
          className="tool-mode"
          onClick={() =>
            engine === "direct" ? settings("General") : setDialog("permissions")
          }
        >
          <SlidersHorizontal />
          {engine === "direct"
            ? s.settings.tools
              ? "Review edits"
              : "Chat only"
            : s.settings.planOnly
              ? "Plan mode"
              : "Workspace edits"}
        </button>
      )}
      {mode !== "chat" && (
        <button className="tool-mode engine-picker" onClick={chooseEngine}>
          {engineName(engine)}
          <ChevronDown />
        </button>
      )}

      {code && (
        <button className="modelbtn" onClick={chooseModel}>
          {model || p.name}
          <ChevronDown />
        </button>
      )}
    </>
  );
  const composer = (
    <div className={"composer-wrap " + (code ? "code-composer" : "")}>
      {code && (
        <div className="environment">
          <button onClick={() => setDialog("project")}>
            <Monitor />
            This computer
            <ChevronDown />
          </button>
          <button onClick={() => setDialog("project")}>
            <Folder />
            {root ? leaf(root) : "Select project"}
            <ChevronDown />
          </button>
          {!thread && root && (
            <label className="worktree-choice">
              <input
                type="checkbox"
                checked={worktree}
                onChange={(e) => setWorktree(e.target.checked)}
              />
              Worktree
            </label>
          )}
          {claudeCode && (
            <>
              <span className="spacer" />
              {footerControls}
              {engine === "codex" && (
                <IconButton
                  label="Session usage"
                  onClick={() => setDialog("usage")}
                >
                  <Gauge />
                </IconButton>
              )}
            </>
          )}
        </div>
      )}
      <div className="composer">
        {(files.length > 0 || skill) && (
          <div className="attachments">
            {skill && (
              <button onClick={() => setSkill(null)}>
                <BookOpen />
                {skill.name}
                <X />
              </button>
            )}
            {files.map((f, i) => (
              <button
                key={i}
                onClick={() => setFiles((a) => a.filter((_, n) => n !== i))}
              >
                <FileText />
                {f.name}
                <X />
              </button>
            ))}
          </div>
        )}
        <textarea
          ref={draftInput}
          rows={claudeCode ? Math.min(5, draft.split("\n").length) : 2}
          aria-label="Message"
          placeholder={
            code
              ? claudeCode
                ? "Describe a task or ask a question"
                : "Do anything"
              : mode === "cowork"
                ? "Describe a task or choose a project…"
                : "How can I help you today?"
          }
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.nativeEvent.isComposing &&
              !e.shiftKey &&
              (s.settings.sendEnter || e.metaKey || e.ctrlKey)
            ) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className="composer-bar">
          <IconButton label="Add context" onClick={() => setDialog("attach")}>
            <Plus />
          </IconButton>
          {!claudeCode && footerControls}
          <button
            className={"send " + (busy ? "stop" : "")}
            aria-label={busy ? "Stop generating" : "Send message"}
            onClick={busy ? stop : send}
            disabled={
              !busy && ((!draft.trim() && !files.length) || requests.length > 0)
            }
          >
            {busy ? (
              <Square size={13} fill="currentColor" />
            ) : (
              <ArrowUp size={19} />
            )}
          </button>
        </div>
      </div>
      {!code && (
        <div className="composer-meta">
          <button onClick={() => setDialog("project")}>
            {root ? leaf(root) : "Project or folder"}
            <ChevronDown />
          </button>
          <span className="spacer" />
          <button onClick={chooseModel}>
            {model || "Select model"}
            <ChevronDown />
          </button>
        </div>
      )}
    </div>
  );
  return (
    <div
      className={
        "app " +
        mode +
        " " +
        (claudeCode ? "claude-code " : "") +
        (sidebar ? "with-nav" : "no-nav")
      }
    >
      {code && !claudeCode && sidebar && (
        <aside className="rail">
          <button
            aria-label="New Code chat"
            className="rail-home"
            onClick={() => newChat()}
          >
            <House />
          </button>
          <IconButton label="Projects" onClick={() => nav("projects")}>
            <Folder />
          </IconButton>
          <IconButton label="Scheduled" onClick={() => nav("scheduled")}>
            <Clock3 />
          </IconButton>
          <IconButton label="Plugins" onClick={() => nav("plugins")}>
            <LayoutGrid />
          </IconButton>
          <div className="spacer" />
          <IconButton
            label="Companion settings"
            onClick={() => settings("Mini & Pets")}
          >
            <PawPrint />
          </IconButton>
        </aside>
      )}
      {sidebar && (
        <aside
          className="sidebar"
          style={claudeCode ? { width: s.settings.sidebarWidth } : undefined}
        >
          {claudeCode && (
            <div
              className="sidebar-divider"
              role="separator"
              aria-label="Resize sidebar"
              aria-orientation="vertical"
              aria-valuemin={218}
              aria-valuemax={420}
              aria-valuenow={s.settings.sidebarWidth}
              tabIndex={0}
              onPointerDown={(e) =>
                e.currentTarget.setPointerCapture(e.pointerId)
              }
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId))
                  patch({
                    sidebarWidth: Math.min(420, Math.max(218, e.clientX)),
                  });
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  e.preventDefault();
                  patch({
                    sidebarWidth: Math.min(
                      420,
                      Math.max(
                        218,
                        s.settings.sidebarWidth +
                          (e.key === "ArrowLeft" ? -8 : 8),
                      ),
                    ),
                  });
                }
              }}
            />
          )}
          <div className="traffic-space" data-tauri-drag-region>
            <IconButton label="Hide sidebar" onClick={() => setSidebar(false)}>
              <PanelLeft />
            </IconButton>
            {claudeCode && (
              <>
                <IconButton
                  label="Go back"
                  disabled={history.index === 0}
                  onClick={() => navigateHistory(-1)}
                >
                  <ArrowLeft />
                </IconButton>
                <IconButton
                  label="Go forward"
                  disabled={history.index >= history.entries.length - 1}
                  onClick={() => navigateHistory(1)}
                >
                  <ArrowRight />
                </IconButton>
              </>
            )}
            {claudeCode && (
              <div className="title-modes">
                <IconButton label="Chat" onClick={() => setMode("chat")}>
                  <MessageCircle />
                </IconButton>
                <IconButton label="Code" active onClick={() => setMode("code")}>
                  <Code2 />
                </IconButton>
              </div>
            )}
          </div>
          <div className="sidebar-scroll">
            {!claudeCode && (
              <div className="switcher">
                <button
                  className={mode === "chat" ? "current" : ""}
                  onClick={() => setMode("chat")}
                >
                  <MessageCircle />
                  Chat
                </button>
                <button
                  className={mode === "cowork" ? "current" : ""}
                  onClick={() => setMode("cowork")}
                >
                  <BriefcaseBusiness />
                  Cowork
                </button>
                <button
                  className={code ? "current" : ""}
                  onClick={() => setMode("code")}
                >
                  <Code2 />
                  Code
                </button>
              </div>
            )}
            <nav>
              <button
                className={page === "home" && !thread ? "selected" : ""}
                onClick={() => newChat()}
              >
                {code && !claudeCode ? <SquarePen /> : <Plus />}
                {code && !claudeCode ? "New chat" : "New"}
              </button>
              {navItems
                .filter(([key]) => !claudeCode || key !== "scheduled")
                .map(([key, label, I]) => (
                  <div key={key} className="navitem">
                    <button
                      className={page === key ? "selected" : ""}
                      onClick={() => nav(key)}
                    >
                      <I />
                      {label}
                    </button>
                    {claudeCode && key === "artifacts" && (
                      <IconButton
                        label="New from a template"
                        onClick={() => setDialog("templates")}
                      >
                        <Plus />
                      </IconButton>
                    )}
                    {claudeCode && key === "projects" && (
                      <IconButton
                        label="Open a project folder"
                        onClick={addProject}
                      >
                        <Plus />
                      </IconButton>
                    )}
                  </div>
                ))}
              {claudeCode && (
                <button onClick={() => setDialog("more")}>
                  <Ellipsis />
                  More
                </button>
              )}
            </nav>
            {recent.some((t) => t.pinned) && (
              <>
                <div className="sectionlabel">
                  <Pin />
                  Pinned
                </div>
                {recent.filter((t) => t.pinned).map(threadRow)}
              </>
            )}
            {code && s.projects.length > 0 && (
              <>
                <div className="sectionlabel">
                  Projects
                  {claudeCode && (
                    <IconButton
                      label="Sort projects"
                      onClick={() => setDialog("project-order")}
                    >
                      <ListFilter />
                    </IconButton>
                  )}
                  <button aria-label="Add project" onClick={addProject}>
                    <FolderPlus />
                  </button>
                </div>
                {(claudeCode
                  ? s.settings.projectOrder === "recent"
                    ? [...s.projects].reverse()
                    : [...s.projects].sort((a, b) =>
                        leaf(a).localeCompare(leaf(b)),
                      )
                  : s.projects
                ).map((path) => (
                  <div key={path}>
                    <div className="projectrow">
                      <button
                        onClick={() =>
                          setCollapsed((a) =>
                            a.includes(path)
                              ? a.filter((x) => x !== path)
                              : [...a, path],
                          )
                        }
                      >
                        {collapsed.includes(path) ? (
                          <ChevronRight />
                        ) : (
                          <ChevronDown />
                        )}
                        <Folder />
                        {leaf(path)}
                      </button>
                      <IconButton
                        label={"New chat in " + leaf(path)}
                        onClick={() => newChat("code", path)}
                      >
                        <Plus />
                      </IconButton>
                    </div>
                    {!collapsed.includes(path) && (
                      <div className="nested">
                        {recent
                          .filter((t) => t.root === path && !t.pinned)
                          .slice(0, 12)
                          .map(threadRow)}
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
            {s.settings.showRecents &&
              (!claudeCode || recent.some((t) => !t.root)) && (
                <>
                  <div className="sectionlabel">
                    Recents <ChevronDown />
                  </div>
                  {recent
                    .filter((t) => !t.pinned && (!code || !t.root))
                    .slice(0, 60)
                    .map(threadRow)}
                  {!recent.length && (
                    <small className="quiet">No conversations yet</small>
                  )}
                </>
              )}
          </div>
          <button className="profile" onClick={() => settings()}>
            <span className="avatar">
              <Mark size={17} />
            </span>
            <span>
              Local workspace<small>Ditto Desktop</small>
            </span>
            <Settings2 />
          </button>
        </aside>
      )}
      <main>
        <header data-tauri-drag-region>
          {claudeCode && !thread && page === "home" && (
            <small>New session</small>
          )}
          {!sidebar && (
            <IconButton label="Show sidebar" onClick={() => setSidebar(true)}>
              <PanelLeft />
            </IconButton>
          )}
          {page === "home" && thread && (
            <button className="header-title" onClick={() => threadMenu(thread)}>
              {thread.title}
              <ChevronDown />
            </button>
          )}
          <span className="spacer" data-tauri-drag-region />
          {page === "home" && root && !claudeCode && (
            <IconButton
              label="Open terminal"
              active={terminalOpen}
              onClick={() => setTerminalOpen((v) => !v)}
            >
              <Terminal />
            </IconButton>
          )}
          {page === "home" && (claudeCode || root) && (
            <IconButton
              label={claudeCode ? "Open side panel" : "Inspect project"}
              active={!!inspector}
              onClick={() =>
                setInspector((v) => (v ? null : claudeCode ? "home" : "files"))
              }
            >
              <PanelRight />
            </IconButton>
          )}
          <IconButton label="Open settings" onClick={() => settings()}>
            <Settings2 />
          </IconButton>
        </header>
        <div className="work-area">
          <div className="canvas">
            {page === "home" &&
              (!thread ? (
                <div
                  className={
                    "welcome " + (code ? "welcome-code" : "welcome-chat")
                  }
                >
                  {claudeCode ? (
                    <div className="new-session">
                      <div className="session-folder-stack">
                        <div className="session-mascot">
                          <Pet
                            kind={
                              s.settings.pet === "none"
                                ? "ember"
                                : s.settings.pet
                            }
                            size={40}
                          />
                        </div>
                        <div className="folder-menu">
                          {s.projects
                            .slice(-3)
                            .reverse()
                            .map((f) => (
                              <button key={f} onClick={() => projectChoose(f)}>
                                <Folder />
                                {leaf(f)}
                              </button>
                            ))}
                          <button onClick={() => setDialog("project")}>
                            Choose environment <ChevronDown />
                          </button>
                        </div>
                      </div>
                      {root &&
                        !s.settings.dismissedInstructions.includes(root) && (
                          <div className="instruction-card">
                            <button
                              className="instructions-btn"
                              onClick={editInstructions}
                            >
                              <BookOpen />
                              Add instructions <small>{instructionsFile}</small>
                            </button>
                            <IconButton
                              label="Dismiss adding instructions"
                              onClick={() =>
                                patch({
                                  dismissedInstructions: [
                                    ...s.settings.dismissedInstructions,
                                    root,
                                  ],
                                })
                              }
                            >
                              <X />
                            </IconButton>
                          </div>
                        )}
                    </div>
                  ) : (
                    <div className="welcome-intro">
                      {code ? (
                        <div className="code-mark">
                          <Terminal />
                        </div>
                      ) : (
                        <Mark size={40} />
                      )}
                      <h1>
                        {code ? (
                          <>
                            What should we work on
                            {root ? (
                              <>
                                {" "}
                                in{" "}
                                <button onClick={() => setDialog("project")}>
                                  {leaf(root)}
                                </button>
                              </>
                            ) : (
                              ""
                            )}
                            ?
                          </>
                        ) : mode === "cowork" ? (
                          "What would you like to get done?"
                        ) : (
                          "What shall we think through?"
                        )}
                      </h1>
                    </div>
                  )}
                  {composer}
                  {!code && library.length > 0 && (
                    <div className="recent-art">
                      <div>
                        Recent artifacts
                        <button onClick={() => nav("artifacts")}>
                          View all
                        </button>
                      </div>
                      <div className="art-grid">
                        {library
                          .slice(-3)
                          .reverse()
                          .map((x) => (
                            <button key={x.id} onClick={() => setArt(x)}>
                              <FileCode2 />
                              {x.title}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div
                    className="messages"
                    ref={scrollBox}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      follow.current =
                        el.scrollHeight - el.scrollTop - el.clientHeight < 100;
                    }}
                  >
                    <div className="message-inner">
                      {thread.messages.map((m, i) =>
                        m.role === "tool" ? (
                          <div className="tool-note" key={m.id}>
                            <Check size={14} /> Tool result added
                          </div>
                        ) : (
                          <article className={"message " + m.role} key={m.id}>
                            {m.role === "assistant" && (
                              <div className="assistant-label">
                                <Mark size={21} />
                                Ditto <span>{m.model}</span>
                              </div>
                            )}
                            <div className="message-text">
                              {m.role === "user" ? (
                                m.content
                              ) : (
                                <Markdown
                                  remarkPlugins={[remarkGfm]}
                                  components={{
                                    a: ({ children, href }) => (
                                      <a
                                        href={
                                          /^https?:\/\//.test(href || "")
                                            ? href
                                            : undefined
                                        }
                                        onClick={(e) => {
                                          e.preventDefault();
                                          if (href)
                                            native("open_link", {
                                              url: href,
                                            }).catch((err) =>
                                              notify(String(err)),
                                            );
                                        }}
                                      >
                                        {children}
                                      </a>
                                    ),
                                  }}
                                >
                                  {m.content}
                                </Markdown>
                              )}
                              {m.role === "assistant" &&
                                busy &&
                                i === thread.messages.length - 1 &&
                                !m.content && (
                                  <span className="thinking">
                                    <i />
                                    <i />
                                    <i />
                                  </span>
                                )}
                            </div>
                            {m.files?.map((f, n) => (
                              <span className="filetag" key={n}>
                                {f.mime ? (
                                  <img
                                    alt={f.name}
                                    src={
                                      "data:" + f.mime + ";base64," + f.content
                                    }
                                  />
                                ) : (
                                  <Paperclip />
                                )}
                                {f.name}
                              </span>
                            ))}
                            {m.calls?.map((c) => (
                              <button
                                className="tool-request"
                                key={c.id}
                                disabled={!requests.some((r) => r.id === c.id)}
                                onClick={() => setReview(c)}
                              >
                                <FileCode2 />
                                {c.function.name === "propose_file"
                                  ? "Review proposed edit"
                                  : "Review file request"}
                                <ChevronRight />
                              </button>
                            ))}
                            {m.activity?.length && (
                              <details className="activity-log">
                                <summary>
                                  {m.activity.length} harness events
                                </summary>
                                {m.activity.map((v, i) => (
                                  <div key={i}>
                                    <Terminal size={13} />
                                    {v}
                                  </div>
                                ))}
                              </details>
                            )}
                            {i === thread.messages.length - 1 &&
                              (permissions[thread.id] || []).map((req) => (
                                <div className="approval-card" key={req.id}>
                                  <strong>
                                    Permission requested · {req.name}
                                  </strong>
                                  <pre>
                                    {JSON.stringify(req.input, null, 2)}
                                  </pre>
                                  <div className="actions">
                                    {[false, true].map((allow) => (
                                      <button
                                        key={String(allow)}
                                        className={allow ? "primary" : ""}
                                        onClick={async () => {
                                          try {
                                            await native("agent_decision", {
                                              id: running[thread.id],
                                              request: req.id,
                                              allow,
                                            });
                                            setPermissions((v) => ({
                                              ...v,
                                              [thread.id]: (
                                                v[thread.id] || []
                                              ).filter((x) => x.id !== req.id),
                                            }));
                                          } catch (e) {
                                            notify(String(e));
                                          }
                                        }}
                                      >
                                        {allow ? "Allow once" : "Deny"}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            {m.error &&
                              !(i === thread.messages.length - 1 && busy) && (
                                <div className="notice">
                                  {m.error}{" "}
                                  {i === thread.messages.length - 1 && (
                                    <button onClick={retry}>Retry</button>
                                  )}
                                </div>
                              )}
                            {m.role === "assistant" && m.content && !busy && (
                              <IconButton
                                label="Copy response"
                                onClick={() => copy(m.content)}
                              >
                                <Copy />
                              </IconButton>
                            )}
                          </article>
                        ),
                      )}
                      <div ref={end} />
                    </div>
                  </div>
                  <div className="bottom-composer">{composer}</div>
                </>
              ))}
            {page === "plugins" && (
              <Extensions
                s={s}
                update={update}
                useSkill={selectSkill}
                notify={notify}
                attach={(v) => {
                  setFiles((a) => [...a, v]);
                  setPage("home");
                }}
              />
            )}
            {page === "projects" && (
              <div className="library">
                <div className="page-kicker">
                  <FolderOpen />
                  Workspace
                </div>
                <div className="page-title">
                  <h1>Projects</h1>
                  <button onClick={addProject}>
                    <FolderPlus />
                    Open folder
                  </button>
                </div>
                {!s.projects.length ? (
                  <Empty icon={<FolderOpen />} title="Open a project folder">
                    <p>Keep chats, files, and code changes together.</p>
                  </Empty>
                ) : (
                  <div className="cards">
                    {s.projects.map((v) => (
                      <button
                        className="card project-card"
                        key={v}
                        onClick={() => newChat("code", v)}
                      >
                        <Folder />
                        <h3>{leaf(v)}</h3>
                        <p>{v}</p>
                        <small>
                          {s.threads.filter((t) => t.root === v).length} chats
                        </small>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {page === "artifacts" && (
              <div className="library">
                <div className="page-kicker">
                  <Box />
                  Workspace
                </div>
                <div className="page-title">
                  <h1>Artifacts</h1>
                  <button onClick={() => setDialog("templates")}>
                    <LayoutGrid /> Templates
                  </button>
                </div>
                {!library.length ? (
                  <Empty icon={<FileCode2 />} title="No artifacts yet">
                    <p>Code blocks from your conversations appear here.</p>
                  </Empty>
                ) : (
                  <div className="cards">
                    {[...library].reverse().map((v) => (
                      <button
                        className="card artifact"
                        key={v.id}
                        onClick={() => setArt(v)}
                      >
                        <pre>{v.content.slice(0, 240)}</pre>
                        <h3>{v.title}</h3>
                        <small>{v.language}</small>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {page === "scheduled" && (
              <div className="library">
                <div className="page-kicker">
                  <Clock3 />
                  Workspace
                </div>
                <div className="page-title">
                  <h1>Scheduled</h1>
                  <button
                    onClick={() => {
                      if (!model) {
                        settings("Providers");
                        return;
                      }
                      setDialog("schedule");
                    }}
                  >
                    <Plus />
                    Schedule task
                  </button>
                </div>
                <p className="muted">
                  Recurring prompts run while Ditto is open, using the model
                  selected when you create the task.
                </p>
                {!s.schedules.length ? (
                  <Empty icon={<Clock3 />} title="No scheduled tasks" />
                ) : (
                  s.schedules.map((v) => (
                    <div
                      className="listrow"
                      key={v.id}
                      id={"schedule-" + v.id}
                      tabIndex={-1}
                    >
                      <Clock3 />
                      <div>
                        <strong>{v.name}</strong>
                        <small>
                          {v.model} ·{" "}
                          {v.active
                            ? "Next " + new Date(v.next).toLocaleString()
                            : "Paused"}
                        </small>
                      </div>
                      <button onClick={() => runSchedule(v)}>Run now</button>
                      <Toggle
                        label={"Enable " + v.name}
                        value={v.active}
                        onChange={(active) =>
                          update((a) => ({
                            ...a,
                            schedules: a.schedules.map((sc) =>
                              sc.id === v.id
                                ? {
                                    ...sc,
                                    active,
                                    next: Date.now() + sc.interval * 60000,
                                  }
                                : sc,
                            ),
                          }))
                        }
                      />
                      <IconButton
                        label={"Remove " + v.name}
                        onClick={() =>
                          update((a) => ({
                            ...a,
                            schedules: a.schedules.filter(
                              (sc) => sc.id !== v.id,
                            ),
                          }))
                        }
                      >
                        <X />
                      </IconButton>
                    </div>
                  ))
                )}
              </div>
            )}
            {terminalOpen && root && page === "home" && (
              <Suspense fallback={<small>Opening terminal…</small>}>
                <TerminalPanel
                  root={root}
                  close={() => setTerminalOpen(false)}
                />
              </Suspense>
            )}
          </div>
          {(root || claudeCode) && inspector && page === "home" && (
            <Inspector
              root={root}
              key={inspector + String(claudeCode)}
              initialTab={claudeCode ? inspector : "files"}
              claudeLayout={claudeCode}
              chooseProject={addProject}
              openTerminal={async () => {
                if (!root && !(await addProject())) return;
                setTerminalOpen(true);
                setInspector(null);
              }}
              close={() => setInspector(null)}
              attach={(v) => {
                setFiles((a) => [...a, v]);
                notify("Attached " + v.name);
              }}
            />
          )}
        </div>
        {s.settings.pet !== "none" &&
          !(claudeCode && page === "home" && !thread) && (
            <div className="workspace-pet">
              <Pet
                kind={s.settings.pet}
                size={s.settings.petSize}
                busy={busy}
              />
            </div>
          )}
      </main>
      {instructions !== null && (
        <Modal title={instructionsFile} close={() => setInstructions(null)}>
          <div className="form">
            <label>
              Project instructions
              <textarea
                rows={10}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
              />
            </label>
            <button
              className="primary"
              onClick={async () => {
                try {
                  await native("apply_edit", {
                    root,
                    path: instructionsFile,
                    before: initialInstructions,
                    after: instructions,
                  });
                  setInstructions(null);
                  notify("Project instructions saved");
                } catch (e) {
                  notify(String(e));
                }
              }}
            >
              Save instructions
            </button>
          </div>
        </Modal>
      )}
      {dialog === "permissions" && (
        <Modal title="Session permissions" close={() => setDialog(null)}>
          <div className="form">
            {[true, false].map((v) => (
              <Choice
                key={String(v)}
                checked={s.settings.planOnly === v}
                onClick={() => {
                  patch({ planOnly: v });
                  setDialog(null);
                }}
              >
                <span>
                  {v ? "Plan mode" : "Workspace edits"}
                  <small>
                    {v
                      ? "Investigate files and propose a plan."
                      : "Let the harness edit the selected project and request additional permissions."}
                  </small>
                </span>
              </Choice>
            ))}
          </div>
        </Modal>
      )}
      {dialog === "usage" && (
        <Modal title="Session usage" close={() => setDialog(null)}>
          <div className="form">
            {usage ? (
              <>
                <strong>{latestUsage?.model}</strong>
                <dl className="usage-details">
                  <dt>Latest turn</dt>
                  <dd>{usage.last.totalTokens.toLocaleString()} tokens</dd>
                  <dt>Session input</dt>
                  <dd>{usage.total.inputTokens.toLocaleString()} tokens</dd>
                  <dt>Session output</dt>
                  <dd>{usage.total.outputTokens.toLocaleString()} tokens</dd>
                  <dt>Session total</dt>
                  <dd>{usage.total.totalTokens.toLocaleString()} tokens</dd>
                  {usage.modelContextWindow != null && (
                    <>
                      <dt>Context window</dt>
                      <dd>
                        {usage.modelContextWindow.toLocaleString()} tokens
                      </dd>
                    </>
                  )}
                </dl>
              </>
            ) : (
              <p>
                Usage appears when Codex reports token counts for this session.
              </p>
            )}
          </div>
        </Modal>
      )}
      {dialog === "templates" && (
        <Modal title="Artifact templates" close={() => setDialog(null)}>
          <div className="form">
            {artifactTemplates.map(({ title, prompt }) => (
              <button
                className="listrow"
                key={title}
                onClick={() => {
                  newChat(mode);
                  setDraft(prompt);
                }}
              >
                <FileText />
                {title}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {dialog === "project-order" && (
        <Modal title="Sort projects" close={() => setDialog(null)}>
          <div className="form">
            {(["recent", "name"] as const).map((order) => (
              <Choice
                key={order}
                checked={s.settings.projectOrder === order}
                onClick={() => {
                  patch({ projectOrder: order });
                  setDialog(null);
                }}
              >
                {order === "recent" ? "Recently opened" : "Name"}
              </Choice>
            ))}
          </div>
        </Modal>
      )}
      {dialog === "more" && (
        <Modal title="More" close={() => setDialog(null)}>
          <div className="form">
            <button className="listrow" onClick={() => nav("scheduled")}>
              <Clock3 />
              Scheduled
            </button>
            <button
              className="listrow"
              onClick={() => {
                setDialog(null);
                setMode("cowork");
              }}
            >
              <BriefcaseBusiness />
              Cowork
            </button>
            <button className="listrow" onClick={() => settings()}>
              <Settings2 />
              Settings
            </button>
          </div>
        </Modal>
      )}
      {dialog === "engine" && (
        <Modal title="Coding harness" close={() => setDialog(null)}>
          <div className="form">
            {(["claude-codex", "codex", "direct"] as const).map((e) => (
              <Choice
                key={e}
                checked={engine === e}
                onClick={() => {
                  patch({ engine: e });
                  if (thread)
                    modifyThread(thread.id, (t) => ({
                      ...t,
                      engine: e,
                      harnessSession: undefined,
                      sessionTag: undefined,
                    }));
                  setDialog(null);
                }}
              >
                <span>
                  {engineName(e)}
                  <small>
                    {e === "direct"
                      ? "Chat Completions with reviewed file tools"
                      : e === "codex"
                        ? "OpenAI Codex App Server · " +
                          (bins.codex ? "installed" : "CLI required")
                        : "Claude Code with a delegated Codex review tool · " +
                          (bins.codex && bins.claude
                            ? "both installed"
                            : "CLIs required")}
                  </small>
                </span>
              </Choice>
            ))}
          </div>
        </Modal>
      )}
      {dialog === "settings" && (
        <Settings
          s={s}
          patch={patch}
          initial={setting}
          close={() => setDialog(null)}
          notify={notify}
          catalogs={catalogs}
          discover={discover}
          restore={(id) => modifyThread(id, (t) => ({ ...t, archived: false }))}
        />
      )}
      {dialog === "search" && (
        <WorkspaceSearch
          threads={recent}
          library={artifacts(recent)}
          projects={s.projects}
          schedules={s.schedules}
          close={() => setDialog(null)}
          openThread={go}
          openProject={(folder) => newChat("code", folder)}
          openArtifact={(artifact) => {
            setDialog(null);
            setArt(artifact);
          }}
          openSchedule={(schedule) => {
            nav("scheduled");
            requestAnimationFrame(() =>
              document.getElementById("schedule-" + schedule.id)?.focus(),
            );
          }}
        />
      )}
      {dialog === "models" && (
        <Modal title="Choose a model" close={() => setDialog(null)}>
          <div className="form">
            <label>
              Provider
              <select
                value={p.id}
                onChange={(e) => {
                  const id = e.target.value;
                  patch({ provider: id });
                  setModelError("");
                  setModelFilter("");
                  setLoading(true);
                  discover(id)
                    .catch((e) => setModelError(String(e)))
                    .finally(() => setLoading(false));
                }}
              >
                {providers.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="searchmini">
              <Search />
              <input
                placeholder="Find a model"
                value={modelFilter}
                onChange={(e) => setModelFilter(e.target.value)}
              />
            </label>
            <div className="choices">
              {(catalogs[p.id] || [])
                .filter((v) =>
                  (v.name + " " + v.id)
                    .toLowerCase()
                    .includes(modelFilter.toLowerCase()),
                )
                .map((v) => (
                  <Choice
                    key={v.id}
                    checked={model === v.id}
                    onClick={() => {
                      patch({ models: { ...s.settings.models, [p.id]: v.id } });
                      setDialog(null);
                    }}
                  >
                    <span>
                      {v.name}
                      {v.name !== v.id && <small>{v.id}</small>}
                    </span>
                  </Choice>
                ))}
            </div>
            {loading && <small>Discovering models…</small>}
            {modelError && <p className="notice">{modelError}</p>}
            {!loading && !modelError && !(catalogs[p.id] || []).length && (
              <small>
                No compatible models discovered. Enter a model ID in settings.
              </small>
            )}
            <div className="actions">
              <button onClick={refresh} disabled={loading}>
                Refresh catalog
              </button>
              <button onClick={() => settings("Providers")}>
                <Settings2 />
                Provider settings
              </button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === "project" && (
        <Modal title="Project or folder" close={() => setDialog(null)}>
          <div className="form">
            <Choice checked={!root} onClick={() => projectChoose("")}>
              <MessageCircle />
              No project
            </Choice>
            {s.projects.map((v) => (
              <Choice
                key={v}
                checked={root === v}
                onClick={() => projectChoose(v)}
              >
                <Folder />
                <span>
                  {leaf(v)}
                  <small>{v}</small>
                </span>
              </Choice>
            ))}
            <button onClick={addProject}>
              <FolderPlus />
              Open a folder…
            </button>
            {root && (
              <button
                onClick={async () => {
                  try {
                    const folder = await native<string>("new_worktree", {
                      root,
                    });
                    update((a) => ({
                      ...a,
                      projects: [...a.projects, folder],
                    }));
                    newChat("code", folder);
                  } catch (e) {
                    notify(String(e));
                  }
                }}
              >
                <GitBranch />
                Create worktree from HEAD
              </button>
            )}
          </div>
        </Modal>
      )}
      {dialog === "attach" && (
        <Modal title="Add context" close={() => setDialog(null)}>
          <div className="form">
            <button className="listrow" onClick={upload}>
              <Paperclip />
              <div>
                <strong>Attach files</strong>
                <small>Include text, code, or images in this message</small>
              </div>
            </button>
            <button className="listrow" onClick={() => setDialog("skill")}>
              <BookOpen />
              <div>
                <strong>Use a skill</strong>
                <small>Add a reusable set of instructions</small>
              </div>
            </button>
            <button
              className="listrow"
              onClick={() => {
                if (root) {
                  setInspector("files");
                  setDialog(null);
                } else setDialog("project");
              }}
            >
              <Folder />
              <div>
                <strong>Project files</strong>
                <small>Browse the selected workspace</small>
              </div>
            </button>
          </div>
        </Modal>
      )}
      {dialog === "skill" && (
        <Modal title="Choose a skill" close={() => setDialog(null)}>
          <div className="form">
            {s.skills.map((v) => (
              <button
                className="listrow"
                key={v.id}
                onClick={() => selectSkill(v)}
              >
                <BookOpen />
                {v.name}
              </button>
            ))}
            <button onClick={() => nav("plugins")}>
              <Plug />
              Manage skills
            </button>
          </div>
        </Modal>
      )}
      {dialog === "schedule" && (
        <Modal title="Schedule a task" close={() => setDialog(null)}>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              const sc = {
                id: uid(),
                name: schedName.trim(),
                prompt: schedPrompt.trim(),
                interval: Number(interval),
                next: Date.now() + Number(interval) * 60000,
                active: true,
                provider: p.id,
                model,
              };
              update((a) => ({ ...a, schedules: [...a.schedules, sc] }));
              setDialog(null);
              setSchedName("");
              setSchedPrompt("");
            }}
          >
            <label>
              Task name
              <input
                required
                value={schedName}
                onChange={(e) => setSchedName(e.target.value)}
              />
            </label>
            <label>
              Prompt
              <textarea
                required
                value={schedPrompt}
                onChange={(e) => setSchedPrompt(e.target.value)}
              />
            </label>
            <label>
              Repeat every
              <select
                value={interval}
                onChange={(e) => setIntervalM(e.target.value)}
              >
                <option value="15">15 minutes</option>
                <option value="60">Hour</option>
                <option value="1440">Day</option>
                <option value="10080">Week</option>
              </select>
            </label>
            <small>
              {p.name} · {model}
            </small>
            <button className="primary">Create schedule</button>
          </form>
        </Modal>
      )}
      {dialog === "thread" && picked && (
        <Modal title="Chat options" close={() => setDialog(null)}>
          <div className="form">
            <label>
              Title
              <input
                value={rename}
                onChange={(e) => setRename(e.target.value)}
              />
            </label>
            <div className="actions">
              <button
                className="primary"
                disabled={!rename.trim()}
                onClick={() => {
                  modifyThread(picked.id, (t) => ({
                    ...t,
                    title: rename.trim(),
                  }));
                  setDialog(null);
                }}
              >
                Save title
              </button>
              <button
                onClick={() => {
                  modifyThread(picked.id, (t) => ({ ...t, pinned: !t.pinned }));
                  setDialog(null);
                }}
              >
                <Pin />
                {picked.pinned ? "Unpin" : "Pin"}
              </button>
              <button
                disabled={!!running[picked.id]}
                onClick={() => {
                  modifyThread(picked.id, (t) => ({
                    ...t,
                    archived: true,
                    pinned: false,
                  }));
                  if (s.active === picked.id) newChat();
                  else setDialog(null);
                }}
              >
                <Archive />
                Archive
              </button>
            </div>
            <button
              onClick={() =>
                native("export_text", {
                  name: "conversation.md",
                  content:
                    "# " +
                    picked.title +
                    "\n\n" +
                    picked.messages
                      .map((m) => "## " + m.role + "\n\n" + m.content)
                      .join("\n\n"),
                }).catch((e) => notify(String(e)))
              }
            >
              <ArrowDownToLine />
              Export Markdown
            </button>
          </div>
        </Modal>
      )}
      {review && (
        <Review
          root={root}
          call={review}
          close={() => setReview(null)}
          finish={finishReview}
        />
      )}
      {art && (
        <Modal title={art.title} close={() => setArt(null)} wide>
          <div className="form">
            <small>{art.language}</small>
            {["markdown", "md"].includes(art.language.toLowerCase()) && (
              <details className="artifact-preview" open>
                <summary>Preview</summary>
                <div className="message-text">
                  <Markdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      img: ({ alt }) => <span>{alt}</span>,
                      a: ({ children }) => <span>{children}</span>,
                    }}
                  >
                    {art.content}
                  </Markdown>
                </div>
              </details>
            )}
            <pre>{art.content}</pre>
            <div className="actions">
              <button onClick={() => copy(art.content)}>
                <Copy />
                Copy
              </button>
              <button
                onClick={() =>
                  native("export_text", {
                    name:
                      "artifact." +
                      ({
                        javascript: "js",
                        typescript: "ts",
                        python: "py",
                        markdown: "md",
                      }[art.language] ||
                        art.language.replace(/[^a-z0-9]/gi, "").slice(0, 10) ||
                        "txt"),
                    content: art.content,
                  }).catch((e) => notify(String(e)))
                }
              >
                <ArrowDownToLine />
                Save file
              </button>
              <button
                onClick={() => {
                  const t = s.threads.find((t) => t.id === art.thread);
                  if (t) go(t);
                  setArt(null);
                }}
              >
                Open chat
              </button>
            </div>
          </div>
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
          <IconButton label="Dismiss notification" onClick={() => setToast("")}>
            <X />
          </IconButton>
        </div>
      )}
    </div>
  );
}
