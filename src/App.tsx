import { WorkspaceSearch } from "./WorkspaceSearch";
import { pickKnowledge, type KnowledgeFile } from "./knowledge";
import type { GitInfo } from "./GitBar";
import { keyLabel, shortcutGroups } from "./shortcuts";
import { History, ago } from "./History";
import { SplitPane } from "./SplitPane";
import { FindBar } from "./FindBar";
import { ImageMarkup } from "./ImageMarkup";
import { highlightCode } from "./highlight";
import { Secret, hasSecret, maskSecrets, rehypeSecrets, useMermaid } from "./richText";
import { Chart, chartPrompt, parseChart } from "./Chart";
import { speak } from "./speech";
import { ArtifactThumb, ArtifactView, previewKind } from "./ArtifactView";
import { Explore } from "./Explore";
import { ExploreVersionCard, SavedExplore } from "./SavedExplore";
import ProjectPicker from "./ProjectPicker";
import { Menu, anchorBelow, anchorAbove, anchorRoomy, type MenuItem, type MenuAnchor } from "./Menu";
import { ContextPopover, type ContextReport } from "./ContextPopover";
import { TurnChanges } from "./TurnChanges";
import artifactTemplates from "./artifactTemplates.json";
import { UsageRing, midnight, spentToday, tokens, type UsageLimit, planLimitRows } from "./UsagePopover";
import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Markdown from "react-markdown";
import { DuoPage } from "./Duo";
import {
  companionModel,
  due,
  dueTasks,
  duoSystem,
  findProject,
  findTask,
  newDuo,
  NOTHING,
  parseDuo,
  pauseNote,
  ruleFor,
  today,
  type Duo,
  type DuoAsk,
} from "./companion";
import remarkGfm from "remark-gfm";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Archive,
  ArrowDownToLine,
  ArrowUp,
  ArrowLeft,
  BookOpen,
  Box,
  Check,
  ChevronDown,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Code2,
  Copy,
  Ellipsis,
  FileCode2,
  FileText,
  LibraryBig,
  Folder,
  Ghost,
  FolderOpen,
  FolderPlus,
  GitBranch,
  CornerDownLeft,
  Laptop,
  House,
  LayoutGrid,
  MessageCircle,
  Mic,
  AudioLines,
  Cloud,
  Gauge,
  CircleHelp,
  Share,
  KeyRound,
  MonitorSmartphone,
  Megaphone,
  PanelRight,
  Paperclip,
  PawPrint,
  Smartphone,
  Pin,
  Split,
  Star,
  StarOff,
  Plug,
  Plus,
  Search,
  Settings2,
  Settings as GearIcon,
  SlidersHorizontal,
  ListFilter,
  Square,
  SquarePen,
  Terminal,
  X,
  Pencil,
  Trash2,
  GitFork,
  CircleDot,
  CheckCircle2,
  FolderInput,
  PinOff,
  Slash,
  RotateCcw,
  CircleAlert,
  ThumbsUp,
  ThumbsDown,
  Globe,
  Telescope,
  Lightbulb,
  Eye,
  EyeOff,
  ArrowDown,
  PenLine,
  GraduationCap,
  Coffee,
  Compass,
  Dices,
  Brain,
  Volume2,
  Newspaper,
  Inbox,
  CalendarDays,
  Play,
  History as HistoryIcon,
  TriangleAlert,
  SquareTerminal,
  BookMarked,
} from "lucide-react";
import {
  activeProvider,
  guidance,
  autoMemoryPrompt,
  memoriesIn,
  stripMemory,
  artifacts,
  codeTools,
  webTools,
  isWebCall,
  webPrompt,
  greeting,
  leaf,
  titleFrom,
  uid,
  wireMessages,
  modelLabel,
  providers,
  type Attachment,
  type Message,
  type Mode,
  type Engine,
  type Page,
  type Schedule,
  type Server,
  type Settings as Prefs,
  type Skill,
  type Store,
  type Thread,
  type ToolCall,
  inQuietHours,
  defaults,
} from "./model";
import {
  desktop,
  native,
  persist,
  stream,
  agentTurn,
  listModels,
  type Approval,
  type DictationPartial,
  type Model,
} from "./bridge";
import { Avatar, Settings, duration, safeImage, usageToday, type SettingTab } from "./Settings";
import { Extensions, type PluginTab } from "./Extensions";
import { ConnectorLogo, GITHUB_MCP, connectDirectoryEntry, disconnectServer } from "./Connectors";
type ConnectorTool = { name: string; description?: string; inputSchema?: unknown };
import { Inspector, Review } from "./Inspector";
import { RemoteDialog, useRemoteControl } from "./RemoteControl";
import { readEvents, targetLabel, type CloudTarget } from "./cloud";
import { Pet, defaultDesktopPetSize, floatPet, stateFor } from "./Pet";
import { builtInPets, deleteDesign } from "./petDesign";
import {
  Choice,
  Divider,
  DotSpinner,
  Empty,
  IconButton,
  Elapsed,
  LiveMark,
  Mark,
  Modal,
  Smooth,
  Toggle,
  Verb,
} from "./UI";
import {
  ApprovalCard,
  SlashMenu,
  ThinkingBlock,
  TodoList,
  ToolSteps,
  claudeModels,
  dittoCommands,
  chatCommands,
  efforts,
  kindLabel,
  modeName,
  permissionModes,
  slashMatches,
  type ClaudeCatalog,
  type SlashItem,
} from "./ClaudeCode";
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const isWindows = /\bWin/i.test(navigator.platform) || /\bWindows\b/i.test(navigator.userAgent);
const revealLabel = isWindows ? "Show in Explorer" : "Show in Finder";
/** How many messages a chat renders at first, and how many each "Show earlier" adds. */
const MESSAGE_WINDOW = 60;
/** Claude's new-chat starter chips and the prompts each one suggests. */
const starters: Record<string, [typeof PenLine, string[]]> = {
  Write: [
    PenLine,
    [
      "Help me write a clear, friendly email to reschedule a meeting",
      "Edit this paragraph so it reads more naturally",
      "Write a short bio for my portfolio site",
      "Draft a toast for a friend's wedding",
    ],
  ],
  Learn: [
    GraduationCap,
    [
      "Explain how vaccines train the immune system",
      "Teach me the basics of personal budgeting",
      "What caused the fall of the Roman Republic?",
      "Quiz me on Spanish verbs in the past tense",
    ],
  ],
  Code: [
    Code2,
    [
      "Review this function for bugs and edge cases",
      "Explain what this regular expression matches",
      "Write a Python script that renames files by date",
      "Help me design a database schema for a small shop",
    ],
  ],
  "Life stuff": [
    Coffee,
    [
      "Plan a relaxed weekend itinerary for a new city",
      "Suggest a weekly meal plan on a budget",
      "Help me prepare for a difficult conversation",
      "Build a simple morning routine I can stick to",
    ],
  ],
  "Ditto's choice": [
    Dices,
    [
      "Tell me something surprising about octopuses",
      "Give me a creative writing prompt and a first line",
      "Recommend a thought experiment to think about today",
      "Suggest a small skill I could learn in an hour",
    ],
  ],
};
const TerminalPanel = lazy(() => import("./TerminalPanel"));
type Dialog =
  | "search"
  | "settings"
  | "models"
  | "project"
  | "attach"
  | "schedule"
  | "delete-thread"
  | "delete-threads"
  | "section"
  | "shortcuts"
  | "skill"
  | "permissions"
  | "usage"
  | "about"
  | "templates"
  | "project-order"
  | "engine"
  | "claude-model"
  | "commands"
  | "remove-project"
  | "edit-sidebar"
  | null;
/** Claude's sidebar order. Search, Projects and Artifacts always show; the rest can move under More. */
/** "Dec 11", or "Dec 11, 2025" for another year, like Claude's recent cards. */
const shortDate = (at: number) =>
  new Date(at).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }),
  });
const chatNavItems = [
  ["search", "Search", Search],
  ["projects", "Projects", ProjectsIcon],
  ["artifacts", "Your library", LibraryBig],
  ["scheduled", "Scheduled", Clock3],
  ["duo", "Ditto Duet", DuetIcon],
  ["explore", "Explore", ExploreIcon],
  ["plugins", "Plugins", PluginsIcon],
] as const;
const fixedNav = ["search", "projects", "artifacts"];
const navBadge: Record<string, string> = { explore: "Beta" };
// Claude Code also marks Projects as Beta.
const codeNavBadge: Record<string, string> = { projects: "Beta", explore: "Beta" };
// Claude Code's sidebar: the same places as Chat, without the companion.
const codeNavItems = [
  ["search", "Search", Search],
  ["projects", "Projects", ProjectsIcon],
  ["artifacts", "Your library", LibraryBig],
  ["scheduled", "Scheduled", Clock3],
  ["explore", "Explore", ExploreIcon],
  ["plugins", "Plugins", PluginsIcon],
] as const;
/** Claude's response styles; each adds an instruction to Chat's system prompt. */
const DITTO_REPO = "https://github.com/JayDev-27/claude-desktop-ditto";
const DITTO_SITE = "https://jaydev-27.github.io/claude-desktop-ditto/";
const DITTO_VERSION: string = import.meta.env.VITE_APP_VERSION ?? "";
const chatStyles = {
  normal: { label: "Normal", description: "Default responses", prompt: "" },
  concise: {
    label: "Concise",
    description: "Shorter responses and more messages",
    prompt: "Style: be concise. Answer directly in as few words as clarity allows; skip preamble, recaps and filler.",
  },
  explanatory: {
    label: "Explanatory",
    description: "Educational responses for learning",
    prompt:
      "Style: be explanatory. Teach as you answer: explain the reasoning, define terms and give a small example where it helps.",
  },
  formal: {
    label: "Formal",
    description: "Clear and well-structured responses",
    prompt: "Style: be formal. Write in clear, precise, professional prose with a logical structure and no slang.",
  },
} as const;
/** The style Chat uses: a built-in one, or one you wrote. */
const styleOf = (st: Prefs) => {
  const id = st.chatStyle ?? "normal";
  if (id in chatStyles) return chatStyles[id as keyof typeof chatStyles];
  const c = st.customStyles?.find((x) => x.id === id);
  return c
    ? { label: c.name, description: c.prompt.slice(0, 60), prompt: `Style: ${c.name}. ${c.prompt}` }
    : chatStyles.normal;
};

/** A fenced code block with its language and a Copy button, like Claude's.
 * Mermaid blocks render as diagrams, secrets are masked until revealed, and a
 * triple-click selects the whole block. */
function CodeBlock({ children }: { children?: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const code = React.Children.toArray(children)[0] as
    React.ReactElement<{ className?: string; children?: React.ReactNode }> | undefined;
  const language = /language-([\w+#-]+)/.exec(code?.props?.className ?? "")?.[1] ?? "";
  const text = String(code?.props?.children ?? "").replace(/\n$/, "");
  const isMermaid = language === "mermaid",
    isChart = language === "chart";
  const [view, setView] = useState<"diagram" | "code">("diagram");
  const diagram = useMermaid(text, isMermaid);
  const chart = useMemo(() => (isChart ? parseChart(text) : {}), [text, isChart]);
  const drawable = (isMermaid && !!diagram.svg) || !!chart.spec;
  const secret = hasSecret(text);
  const [shown, setShown] = useState(false);
  const showDiagram = drawable && view === "diagram";
  // A web page or SVG opens in the artifact viewer, like Claude's artifact card.
  const kind = previewKind({ language, content: text });
  const previewable = kind === "web" || kind === "svg";
  // Shell commands get a Run button, as in Claude.
  const runnable = /^(bash|sh|zsh|shell|console|terminal)$/i.test(language) && !!text.trim() && text.length < 4000;
  const visible = secret && !shown ? maskSecrets(text) : text;
  const html = useMemo(
    () => (isMermaid ? undefined : highlightCode(visible, language.toLowerCase())),
    [visible, language, isMermaid],
  );
  return (
    <div className={"code-block" + (showDiagram ? " is-diagram" : "")}>
      <div className="code-block-head">
        <span>{language || "text"}</span>
        <div className="code-block-actions">
          {drawable && (
            <div className="segmented" role="group" aria-label="Diagram view">
              <button type="button" aria-pressed={view === "diagram"} onClick={() => setView("diagram")}>
                {isChart ? "Chart" : "Diagram"}
              </button>
              <button type="button" aria-pressed={view === "code"} onClick={() => setView("code")}>
                Code
              </button>
            </div>
          )}
          {secret && (
            <button
              type="button"
              aria-label={shown ? "Hide secrets" : "Show secrets"}
              title={shown ? "Hide secrets" : "Show secrets"}
              onClick={() => setShown((v) => !v)}
            >
              {shown ? <EyeOff /> : <Eye />}
            </button>
          )}
          {runnable && (
            <button
              type="button"
              aria-label="Run in terminal"
              title="Run in the terminal"
              onClick={() => window.dispatchEvent(new CustomEvent("ditto:run", { detail: text }))}
            >
              <Play />
              Run
            </button>
          )}
          {previewable && (
            <button
              type="button"
              aria-label="Preview"
              title="Open a live preview"
              onClick={() => window.dispatchEvent(new CustomEvent("ditto:preview", { detail: text }))}
            >
              <Eye />
              Preview
            </button>
          )}
          <button
            type="button"
            aria-label={copied ? "Copied" : "Copy code"}
            title="Copy code"
            onClick={() => {
              void navigator.clipboard.writeText(text).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              });
            }}
          >
            {copied ? <Check /> : <Copy />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
      {showDiagram && chart.spec ? (
        <Chart spec={chart.spec} />
      ) : showDiagram ? (
        <div
          className="mermaid-diagram"
          role="img"
          aria-label="Mermaid diagram"
          dangerouslySetInnerHTML={{ __html: diagram.svg! }}
        />
      ) : (
        <pre
          onClick={(e) => {
            // Triple-click selects the whole block, not just one line.
            if (e.detail !== 3) return;
            const range = document.createRange();
            range.selectNodeContents(e.currentTarget);
            const sel = getSelection();
            sel?.removeAllRanges();
            sel?.addRange(range);
          }}
        >
          {html !== undefined ? (
            <code className={(code?.props?.className ?? "") + " hljs"} dangerouslySetInnerHTML={{ __html: html }} />
          ) : secret && !shown ? (
            <code className={code?.props?.className}>{maskSecrets(text)}</code>
          ) : (
            children
          )}
        </pre>
      )}
      {chart.error && <p className="diagram-error">Couldn't draw this chart: {chart.error}</p>}
      {isMermaid && diagram.error && view === "diagram" && (
        <p className="diagram-error">Couldn't draw this diagram: {diagram.error}</p>
      )}
    </div>
  );
}

/** Splits sessions (newest first) into Today, Yesterday, Previous 7 days, Previous 30 days and Older. */
function byDay(list: Thread[], now = new Date()): [string, Thread[]][] {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 864e5;
  const name = (at: number) =>
    at >= midnight
      ? "Today"
      : at >= midnight - day
        ? "Yesterday"
        : at >= midnight - 7 * day
          ? "Previous 7 days"
          : at >= midnight - 30 * day
            ? "Previous 30 days"
            : "Older";
  const out: [string, Thread[]][] = [];
  for (const t of list) {
    const n = name(t.at);
    if (out.at(-1)?.[0] === n) out.at(-1)![1].push(t);
    else out.push([n, [t]]);
  }
  return out;
}

/** Gives messages that weren't in the previous state the current time. Older history stays unstamped. */
function stampNew(prev: Store, next: Store): Store {
  if (prev.threads === next.threads) return next;
  const before = new Map(prev.threads.map((t) => [t.id, t]));
  const now = Date.now();
  let changed = false;
  const threads = next.threads.map((t) => {
    const old = before.get(t.id);
    if (old?.messages === t.messages) return t;
    // A new thread with history (a fork or import) keeps it unstamped.
    if (!old && t.messages.length > 2) return t;
    // New messages arrive at the end, so only the tail needs checking.
    const known = new Set((old?.messages ?? []).slice(-8).map((m) => m.id));
    let touched = false;
    const messages = t.messages.map((m, i) => {
      if (m.at || known.has(m.id) || i < t.messages.length - 8) return m;
      touched = true;
      return { ...m, at: now };
    });
    if (!touched) return t;
    changed = true;
    return { ...t, messages };
  });
  return changed ? { ...next, threads } : next;
}
/** "3:42 PM" today, "Yesterday 3:42 PM", or "Dec 5, 3:42 PM". */
/** Claude Code's relative time under a reply: "just now", "5 minutes ago", "3 days ago". */
function timeAgo(at: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - at) / 1000));
  const unit = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"} ago`;
  if (s < 60) return "just now";
  if (s < 3600) return unit(Math.floor(s / 60), "minute");
  if (s < 86400) return unit(Math.floor(s / 3600), "hour");
  if (s < 30 * 86400) return unit(Math.floor(s / 86400), "day");
  if (s < 365 * 86400) return unit(Math.floor(s / (30 * 86400)), "month");
  return unit(Math.floor(s / (365 * 86400)), "year");
}
/** Claude's Chat mark, two speech bubbles: the Chat switch and "ask about this". */
/** Claude's Chat mark: one plain bubble while you're in Chat, two bubbles from elsewhere. */
function ChatBubbleIcon({ plain = false }: { plain?: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-plain={plain || undefined}
    >
      {plain ? (
        <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
      ) : (
        <>
          <path d="M11 19.5H4l1.6-2.2A8 8 0 1 1 19 9.6" />
          <path d="M21.5 20.5H17a4 4 0 1 1 4-4Z" />
        </>
      )}
    </svg>
  );
}
const svgProps = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;
/** Claude's sidebar button: a window with a short bar inside its left edge. */
function SidebarIcon() {
  return (
    <svg {...svgProps}>
      <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
      <path d="M7.5 9.5v5" />
    </svg>
  );
}
/** Like Claude Duet's mark in the sidebar: a round orange face with looped eyes and a smile. */
function DuetIcon() {
  return (
    <svg className="duet-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12.5" cy="12" r="9.5" className="face" />
      <path
        className="features"
        d="M8 12.6c-1.3.1-1.6-2.4-.1-2.5s1.5 2.3.3 2.5M13 12.6c-1.3.1-1.6-2.4-.1-2.5s1.5 2.3.3 2.5M8.2 12.6h4.6M13.2 12.6h1.6M1.5 13.8c3 2.6 9 4.4 16.5 1"
      />
    </svg>
  );
}
/** Claude's Projects mark: a tapered jar under two lid lines. */
function ProjectsIcon() {
  return (
    <svg {...svgProps}>
      <path d="M8 3h8" />
      <path d="M5 6.5h14" />
      <path d="M4.5 10h15l-1.3 9.2a2 2 0 0 1-2 1.8H7.8a2 2 0 0 1-2-1.8Z" />
    </svg>
  );
}
/** Claude's Plugins mark: a plug tilted with its prongs up and to the right. */
function PluginsIcon() {
  return (
    <svg {...svgProps}>
      <path d="m3 21 3.6-3.6" />
      <path d="M6.2 17.8a4.2 4.2 0 0 1 0-5.9L9 9.1l5.9 5.9-2.8 2.8a4.2 4.2 0 0 1-5.9 0Z" />
      <path d="m12.5 6.6 2.9-2.9" />
      <path d="m17.4 11.5 2.9-2.9" />
      <path d="m8 8.1 7.9 7.9" />
    </svg>
  );
}
/** Claude's Explore mark: an open box with sparkles rising from it. */
function ExploreIcon() {
  return (
    <svg {...svgProps}>
      <path d="M3.5 12.5h17l-1.4 6.7a2 2 0 0 1-2 1.6H6.9a2 2 0 0 1-2-1.6Z" />
      <path d="m5.5 4.5 1.5-1.5 1.5 1.5L7 6Z" />
      <circle cx="11.5" cy="4.5" r=".6" fill="currentColor" />
      <path d="M16.0 4.4L17.1 6.7L19.6 7.0L17.7 8.8L18.2 11.3L16.0 10.0L13.8 11.3L14.3 8.8L12.4 7.0L14.9 6.7Z" />
    </svg>
  );
}
function messageTime(at: number, now = new Date()) {
  const d = new Date(at);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 864e5);
  if (diff === 0) return time;
  if (diff === 1) return "Yesterday " + time;
  return (
    d.toLocaleDateString([], {
      month: "short",
      day: "numeric",
      ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
    }) +
    ", " +
    time
  );
}

const kb = (chars: number) =>
  chars < 1_000_000 ? Math.max(1, Math.round(chars / 1000)) + " KB" : (chars / 1_000_000).toFixed(1) + " MB";
const knowledgeText =
  /\.(md|mdx|txt|html?|css|scss|less|js|jsx|mjs|cjs|ts|tsx|json|ya?ml|toml|py|rb|go|rs|java|kt|swift|c|h|cpp|hpp|cs|php|sh|sql|vue|svelte|xml|csv|env\.example|gitignore)$/i;
const knowledgeSkip =
  /(^|\/)(node_modules|\.git|dist|build|target|\.next|vendor)\/|(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|Cargo\.lock)$/;
const knowledgeDoc = /\.(pdf|docx?|rtf|odt)$/i;
/**
 * A project's text files, PDFs and Office documents: the knowledge its chats
 * can draw on, like a Claude project's (up to 400 files, 4 MB).
 */
async function knowledgeFiles(root: string, paths: string[]): Promise<KnowledgeFile[]> {
  const out: KnowledgeFile[] = [];
  let size = 0;
  for (const path of paths
    .filter((p) => (knowledgeText.test(p) || knowledgeDoc.test(p)) && !knowledgeSkip.test(p))
    .slice(0, 400)) {
    if (size > 4_000_000) break;
    const text = await native<string | null>(knowledgeDoc.test(path) ? "read_document" : "read_file", {
      root,
      path,
    }).catch(() => null);
    if (!text) continue;
    size += text.length;
    out.push({ path, text });
  }
  return out;
}

const narrowQuery = "(max-width: 720px)";
const narrowWindow = () => window.matchMedia(narrowQuery).matches;

export function App({
  initial,
  windowSession = null,
}: {
  initial: Store;
  /** Set in a window opened with "Open in → New window". */
  windowSession?: string | null;
}) {
  const [s, setS] = useState(initial),
    ref = useRef(s),
    remote = useRef<Store | null>(null);
  const closeContextPop = useCallback(() => setContextPop(null), []);
  const update = useCallback((fn: (v: Store) => Store) => {
    const v = stampNew(ref.current, fn(ref.current));
    ref.current = v;
    setS(v);
  }, []);
  const patch = (v: Partial<Prefs>) => update((a) => ({ ...a, settings: { ...a.settings, ...v } }));
  // Menu keys and ⌥Space follow Settings → Keyboard shortcuts (main window only).
  const offKeys = (s.settings.disabledShortcuts ?? []).join(",");
  useEffect(() => {
    if (!desktop || windowSession) return;
    native("set_shortcuts", { disabled: offKeys ? offKeys.split(",") : [] }).catch(() => {});
  }, [offKeys]);
  // ⌘+ / ⌘− / ⌘0 zoom the interface, as in Claude Desktop.
  const zoom = s.settings.zoom ?? 1;
  useEffect(() => {
    (document.documentElement.style as CSSStyleDeclaration & { zoom: string }).zoom = zoom === 1 ? "" : String(zoom);
  }, [zoom]);
  useEffect(() => {
    const steps = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
    const key = (e: KeyboardEvent) => {
      if (!(e.metaKey || (!isMac && e.ctrlKey)) || e.altKey) return;
      const current = ref.current.settings.zoom ?? 1;
      const at = steps.findIndex((v) => v >= current - 0.001);
      let next: number | undefined;
      const off = ref.current.settings.disabledShortcuts ?? [];
      if ((e.key === "=" || e.key === "+") && off.includes("zoom-in")) return;
      if ((e.key === "-" || e.key === "_") && off.includes("zoom-out")) return;
      if (e.key === "0" && off.includes("zoom-reset")) return;
      if (e.key.toLowerCase() === "f" && off.includes("find")) return;
      if (e.key === "=" || e.key === "+") next = steps[Math.min(steps.length - 1, at + 1)];
      else if (e.key === "-" || e.key === "_") next = steps[Math.max(0, at - 1)];
      else if (e.key === "0") next = 1;
      else if (e.key.toLowerCase() === "f" && !e.shiftKey && document.querySelector(".messages")) {
        e.preventDefault();
        setFind((v) => v + 1);
        return;
      }
      if (next === undefined) return;
      e.preventDefault();
      if (next !== current) {
        patch({ zoom: next });
        notify(`Zoom ${Math.round(next * 100)}%`);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const [page, setPage] = useState<Page>("home"),
    [artifactVersionId, setArtifactVersionId] = useState<string | null>(null),
    [duoCalling, setDuoCalling] = useState(false),
    [requestedCompanionConversation, setRequestedCompanionConversation] = useState<{ id: string }>(),
    [dialog, setDialog] = useState<Dialog>(null),
    [contextPop, setContextPop] = useState<DOMRect | null>(null),
    /** Claude Code's own /context report for the open popover. */
    [contextReport, setContextReport] = useState<ContextReport | null>(null),
    [setting, setSetting] = useState<SettingTab>("General"),
    // Counts each ask to open a section, so asking again for the same one still goes there.
    [settingAsk, setSettingAsk] = useState(0),
    [sidebar, setSidebar] = useState(!windowSession && !narrowWindow()),
    [inspector, setInspector] = useState<"files" | "home" | "browser" | "diff" | "tasks" | "terminal" | null>(null),
    // Claude Code's session details column, opened from its list button; remembered.
    [details, setDetails] = useState(() => localStorage.getItem("sessionDetails") === "1"),
    // A file the side panel opens with, and a key that reopens it on the same tab.
    [panelFile, setPanelFile] = useState<string | undefined>(),
    [panelKey, setPanelKey] = useState(0),
    [draft, setDraft] = useState(""),
    [files, setFiles] = useState<Attachment[]>([]),
    [skill, setSkill] = useState<Skill | null>(null),
    [toast, setToast] = useState(""),
    // An optional button in the toast, such as Undo.
    [toastAction, setToastAction] = useState<{ label: string; run: () => void } | null>(null),
    [running, setRunning] = useState<Record<string, string>>({}),
    /** Messages sent while a turn was running; each goes out when the turn ends. */
    [queued, setQueued] = useState<Record<string, Message[]>>({}),
    /** ⌘F find bar; the number remounts it to refocus. */
    [find, setFind] = useState(0),
    [contextHidden, setContextHidden] = useState<Record<string, boolean>>({}),
    [dragProject, setDragProject] = useState<string | null>(null),
    [projectShown, setProjectShown] = useState<Record<string, number>>({}),
    [markup, setMarkup] = useState<number | null>(null),
    [previewFile, setPreviewFile] = useState<number | null>(null),
    // Sessions picked with Shift-click for a bulk action.
    [chosen, setChosen] = useState<string[]>([]),
    [showDone, setShowDone] = useState(false),
    [recentsClosed, setRecentsClosed] = useState(false),
    // Sessions being dragged onto a section, and the section under the pointer.
    [dragSessions, setDragSessions] = useState<string[] | null>(null),
    [dropSection, setDropSection] = useState<string | null>(null),
    [closedSections, setClosedSections] = useState<string[]>([]),
    // The section dialog: a name, and either the section being renamed or the sessions to move into a new one.
    [sectionDraft, setSectionDraft] = useState<{ name: string; id?: string; move: string[] } | null>(null),
    [dropProject, setDropProject] = useState<string | null>(null),
    /** The custom style being written, from the + menu's "Create & edit styles". */
    [styleEditor, setStyleEditor] = useState<{ id?: string; name: string; prompt: string } | null>(null),
    /** The thumbs-down note being written. */
    [feedback, setFeedback] = useState<{ thread: string; message: string; note: string } | null>(null),
    [catalogs, setCatalogs] = useState<Record<string, Model[]>>({}),
    [loading, setLoading] = useState(false),
    [modelError, setModelError] = useState(""),
    [modelFilter, setModelFilter] = useState(""),
    [review, setReview] = useState<ToolCall | null>(null),
    [selectedThread, setSelectedThread] = useState(""),
    [menu, setMenu] = useState<{
      items: MenuItem[];
      anchor: MenuAnchor;
      label: string;
      header?: string;
      search?: string;
    } | null>(null),
    [renaming, setRenaming] = useState<string | null>(null),
    [renameAt, setRenameAt] = useState<"row" | "header">("row"),
    [editing, setEditing] = useState<{ id: string; text: string } | null>(null),
    [historyTab, setHistoryTab] = useState<"recent" | "archived">("recent"),
    [atBottom, setAtBottom] = useState(true),
    [starter, setStarter] = useState<string | null>(null),
    [split, setSplit] = useState<string | null>(null),
    [pluginTab, setPluginTab] = useState<PluginTab>("all"),
    [art, setArt] = useState<ReturnType<typeof artifacts>[number] | null>(null),
    [collapsed, setCollapsed] = useState<string[]>([]),
    [finished, setFinished] = useState(false);
  const connectorWaits = useRef<
    Record<string, { tid: string; resolve: (v: { allow: boolean; always?: boolean; stopped?: boolean }) => void }>
  >({});
  // Each connector's tools, listed once per launch (and again after a failure).
  const connectorTools = useRef<Record<string, ConnectorTool[]>>({});
  const [lightbox, setLightbox] = useState<string | null>(null);
  const glide = useRef<{ top: number; at: number } | null>(null);
  const [permissions, setPermissions] = useState<Record<string, Approval[]>>({}),
    [bins, setBins] = useState<{ claude?: string; codex?: string; opencode?: string }>({});
  const [worktree, setWorktree] = useState(false),
    [starting, setStarting] = useState(false),
    [recording, setRecording] = useState(false),
    [transcribing, setTranscribing] = useState(false),
    [recordSeconds, setRecordSeconds] = useState(0),
    [liveWords, setLiveWords] = useState<string | null>(null),
    [instructions, setInstructions] = useState<string | null>(null),
    [initialInstructions, setInitialInstructions] = useState<string | null>(null);
  const [terminalOpen, setTerminalOpen] = useState(false);
  // Whether Code uses Claude's layout, for handlers set up before it is known.
  const claudeCodeRef = useRef(false);
  /** The next new chat is incognito (Chat mode only). */
  const [incognito, setIncognito] = useState(false);
  /** The next new chat skips memory (the + menu's Memory switch, before the first message). */
  const [memoryOff, setMemoryOff] = useState(false);
  const [projectPicker, setProjectPicker] = useState<DOMRect | null>(null);
  const [removingProject, setRemovingProject] = useState("");
  const [schedName, setSchedName] = useState(""),
    [schedPrompt, setSchedPrompt] = useState(""),
    [interval, setIntervalM] = useState("1440");
  const jobs = useRef<Record<string, string>>({}),
    timer = useRef<number>(0),
    draftInput = useRef<HTMLTextAreaElement>(null),
    end = useRef<HTMLDivElement>(null),
    scrollBox = useRef<HTMLDivElement>(null),
    follow = useRef(true),
    recordingRef = useRef(false),
    recorderBusy = useRef(false),
    recordGeneration = useRef(0),
    recordStartedAt = useRef(0);
  /** Focuses the composer after a beat, unless a menu or dialog took focus meanwhile. */
  const focusDraft = (delay = 0) =>
    setTimeout(() => {
      if ((document.activeElement as Element | null)?.closest?.(".menu, [role=dialog]")) return;
      draftInput.current?.focus();
    }, delay);
  const findRoot = useCallback(() => scrollBox.current, []);
  const notify = useCallback((v: string, action?: { label: string; run: () => void }) => {
    setToast(v);
    setToastAction(action ?? null);
    clearTimeout(timer.current);
    if (!ref.current.settings.persistentPopups) timer.current = window.setTimeout(() => setToast(""), 5500);
  }, []);
  /** Saves an export the way Settings → General → Downloads says. Resolves true when the caller should confirm it. */
  const exportFile = useCallback(
    ({ name, content }: { name: string; content: string }) => {
      const prefs = ref.current.settings;
      if (prefs.downloads !== "folder") return native<boolean>("export_text", { name, content });
      return native<string>("save_download", { name, content, folder: prefs.downloadFolder || "" }).then((path) => {
        notify(`Saved ${path.split(/[\\/]/).pop()}`, {
          label: revealLabel,
          run: () => native("reveal_path", { path, app: "finder" }).catch((e) => notify(String(e))),
        });
        return false;
      });
    },
    [notify],
  );
  // Wellbeing: counts minutes of active use (Ditto focused, input in the last 5 minutes).
  // The break reminder suggests a break (15 idle minutes count as one); the daily limit
  // says once a day when today's total reaches it.
  const breakEvery = s.settings.breakReminder ?? 0,
    dailyLimit = s.settings.dailyLimit ?? 0;
  // The side panel reads its first file as it opens; later openings start fresh.
  useEffect(() => {
    if (panelFile) setPanelFile(undefined);
  }, [panelFile]);
  useEffect(() => {
    if ((!breakEvery && !dailyLimit) || windowSession) return;
    let active = 0,
      lastInput = Date.now();
    const input = () => (lastInput = Date.now());
    const events = ["keydown", "pointerdown", "pointermove", "wheel"] as const;
    events.forEach((e) => window.addEventListener(e, input, { passive: true }));
    const tick = window.setInterval(() => {
      const idle = Date.now() - lastInput;
      if (idle >= 15 * 60_000) active = 0;
      if (idle >= 5 * 60_000 || !document.hasFocus()) return;
      active += 1;
      const today = usageToday();
      today.minutes += 1;
      if (dailyLimit && today.minutes >= dailyLimit && !today.warned) {
        today.warned = true;
        notify(`You've used Ditto for ${duration(today.minutes)} today, your daily limit.`);
      } else if (breakEvery && active >= breakEvery) {
        active = 0;
        notify(`You've been working for ${duration(breakEvery)}. Time for a short break?`, {
          label: "Snooze 10 min",
          run: () => {
            active = Math.max(0, breakEvery - 10);
            setToast("");
          },
        });
      }
      localStorage.setItem("ditto-usage", JSON.stringify(today));
    }, 60_000);
    return () => {
      clearInterval(tick);
      events.forEach((e) => window.removeEventListener(e, input));
    };
  }, [breakEvery, dailyLimit, windowSession, notify]);
  // When Ditto last lost focus, for email notices; null while it's in front.
  const awaySince = useRef<number | null>(document.hasFocus() ? null : Date.now());
  useEffect(() => {
    const blur = () => (awaySince.current ??= Date.now());
    const focus = () => (awaySince.current = null);
    window.addEventListener("blur", blur);
    window.addEventListener("focus", focus);
    return () => {
      window.removeEventListener("blur", blur);
      window.removeEventListener("focus", focus);
    };
  }, []);
  // Quiet hours: say once when they begin while Ditto is open.
  const quiet = s.settings.quietHours
    ? `${s.settings.quietFrom ?? "22:00"}-${s.settings.quietTo ?? "07:00"}-${s.settings.quietDays?.join(",") ?? "all"}`
    : "";
  useEffect(() => {
    if (!quiet || windowSession) return;
    let was = inQuietHours(ref.current.settings);
    const tick = window.setInterval(() => {
      const now = inQuietHours(ref.current.settings);
      if (now && !was)
        notify(`Quiet hours have started. Notifications are paused until ${ref.current.settings.quietTo ?? "07:00"}.`);
      was = now;
    }, 60_000);
    return () => clearInterval(tick);
  }, [quiet, windowSession, notify]);
  // Read aloud: one message at a time, in the voice chosen in Settings → General.
  const [reading, setReading] = useState<string | null>(null);
  const reader = useRef<{ stop: () => void } | null>(null);
  /** Reads a message aloud; `after` runs only if it was read to the end, not stopped. */
  const readAloud = (id: string, text: string, after?: () => void, thread?: string) => {
    if (typeof speechSynthesis === "undefined") return notify("Read aloud isn't available here.");
    reader.current?.stop();
    if (reading === id) return setReading(null);
    setReading(id);
    const prefs = ref.current.settings;
    let stopped = false;
    readingIn.current = thread ?? ref.current.active ?? undefined;
    const run = speak(text, {
      kind: prefs.voice ?? "female",
      natural: prefs.naturalVoice,
      rate: prefs.voiceRate ?? 1,
      onEnd: () => {
        if (reader.current === handle) {
          reader.current = null;
          setReading((v) => (v === id ? null : v));
        }
        if (!stopped) after?.();
      },
    });
    const handle = {
      stop: () => {
        stopped = true;
        run.stop();
      },
    };
    reader.current = handle;
  };
  const autoRead = (threadId: string, messageId: string) => {
    if (!ref.current.settings.autoRead && !ref.current.settings.voiceMode) return;
    window.setTimeout(() => {
      const m = ref.current.threads.find((t) => t.id === threadId)?.messages.find((v) => v.id === messageId);
      // In voice mode, like Claude's, Ditto listens again once the reply has been read.
      if (m?.content && !m.error)
        readAloud(
          m.id,
          m.content,
          () => {
            if (ref.current.settings.voiceMode && ref.current.active === threadId) void listenHandsFree();
          },
          threadId,
        );
    }, 0);
  };
  // Stop reading when leaving the session (not when the same session re-renders).
  const readingIn = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (readingIn.current && readingIn.current !== s.active) reader.current?.stop();
  }, [s.active]);
  /** Adds items to memory (Settings → Personalization) with an Undo popup. */
  const rememberAll = (list: string[], label?: string) => {
    const known = ref.current.settings.memory ?? [];
    const items = [...new Set(list)].filter((m) => !known.includes(m));
    if (!items.length) return label && notify("Already in memory");
    update((a) => ({ ...a, settings: { ...a.settings, memory: [...(a.settings.memory ?? []), ...items] } }));
    notify(label ?? "Remembered: " + items.join("; "), {
      label: "Undo",
      run: () => {
        update((a) => ({
          ...a,
          settings: { ...a.settings, memory: (a.settings.memory ?? []).filter((m) => !items.includes(m)) },
        }));
        setToast("");
      },
    });
  };
  /** "Remember this" on a message. */
  const remember = (text: string) => rememberAll([text.trim().replace(/\s+/g, " ").slice(0, 500)], "Saved to memory");
  // A new session closes the find bar, like switching tabs in Claude.
  useEffect(() => setFind(0), [s.active]);
  const thread = s.threads.find((t) => t.id === s.active),
    root = thread?.root ?? s.root,
    mode = s.mode,
    code = mode === "code",
    p = activeProvider(s),
    model = s.settings.models[p.id] || "",
    busy = !!(thread && running[thread.id]);
  // Long chats render their latest messages first and load earlier ones on demand.
  const [earlier, setEarlier] = useState(0);
  useEffect(() => setEarlier(0), [s.active]);
  const total = thread?.messages.length ?? 0,
    firstShown = find > 0 ? 0 : Math.max(0, total - MESSAGE_WINDOW - earlier);
  const keepPlace = useRef<number | null>(null);
  const showEarlier = () => {
    keepPlace.current = scrollBox.current ? scrollBox.current.scrollHeight - scrollBox.current.scrollTop : null;
    setEarlier((n) => n + MESSAGE_WINDOW);
  };
  // The outline asked for an earlier message: jump to it once it is loaded.
  const jumpTo = useRef<string | null>(null);
  useLayoutEffect(() => {
    const el = scrollBox.current;
    if (el && jumpTo.current) {
      el.querySelector(`[data-mid="${jumpTo.current}"]`)?.scrollIntoView({ block: "start" });
      jumpTo.current = null;
    } else if (el && keepPlace.current !== null) el.scrollTop = el.scrollHeight - keepPlace.current;
    keepPlace.current = null;
  }, [earlier]);
  const location = { page, mode, active: s.active, root: s.root };
  const [history, setHistory] = useState({ entries: [location], index: 0 });
  useEffect(() => {
    setHistory((previous) => {
      const last = previous.entries[previous.index];
      if (last.page === page && last.mode === mode && last.active === s.active && last.root === s.root) return previous;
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
      active: store.threads.some((t) => t.id === entry.active && !t.archived) ? entry.active : null,
    }));
  };
  // Mouse back and forward buttons move through the same history, like Claude.
  const navRef = useRef(navigateHistory);
  const duoArtifactSource = useRef<{ id: string; open: () => void } | null>(null);
  navRef.current = navigateHistory;
  useEffect(() => {
    const onMouse = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      navRef.current(e.button === 3 ? -1 : 1);
    };
    window.addEventListener("mouseup", onMouse);
    return () => window.removeEventListener("mouseup", onMouse);
  }, []);
  // A code block's Run button: open the terminal in this session's folder and run it there.
  useEffect(() => {
    const onRun = async (e: Event) => {
      const cmd = (e as CustomEvent<string>).detail;
      if (!root && !(await addProject())) return;
      // An open terminal runs it now; one that is still opening picks it up when its shell starts.
      const w = window as unknown as { dittoRunQueue?: string[] };
      if (!document.querySelector(".terminal-pane")) (w.dittoRunQueue ??= []).push(cmd);
      else window.dispatchEvent(new CustomEvent("ditto:terminal-run", { detail: cmd }));
      // Claude Code runs it in the side panel's Terminal tab.
      if (claudeCodeRef.current) setInspector("terminal");
      else setTerminalOpen(true);
    };
    window.addEventListener("ditto:run", onRun);
    return () => window.removeEventListener("ditto:run", onRun);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root]);
  // A code block's Preview button opens that block (latest version) in the artifact viewer.
  const threadsRef = useRef(s.threads);
  threadsRef.current = s.threads;
  useEffect(() => {
    const onPreview = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      const all = artifacts(threadsRef.current);
      const same = (v: string) => v.replace(/\n$/, "") === text;
      const found = all.find((a) => same(a.content)) ?? all.find((a) => a.versions.some(same));
      if (found) setArt(found);
    };
    window.addEventListener("ditto:preview", onPreview);
    return () => window.removeEventListener("ditto:preview", onPreview);
  }, []);
  const library = artifacts(s.threads.filter((t) => !t.incognito && !t.duo)),
    recent = s.threads.filter((t) => !t.archived && !t.incognito && !t.duo).sort((a, b) => b.at - a.at);
  const exploreVersions = s.exploreVersions ?? [];
  const artifactVersion =
    page === "artifacts" ? exploreVersions.find((item) => item.id === artifactVersionId) : undefined;
  const artifactLibrary = useRef<HTMLDivElement>(null);
  const closeArtifactVersion = () => {
    setArtifactVersionId(null);
    requestAnimationFrame(() => {
      const library = artifactLibrary.current;
      (
        library?.querySelector<HTMLButtonElement>(`[data-explore-version="${CSS.escape(artifactVersionId ?? "")}"]`) ??
        library?.querySelector("h1")
      )?.focus();
    });
  };
  // Like Claude Desktop, each mode's sidebar lists only that mode's sessions, so
  // opening one from Code never drops you into a Chat (chats can have folders too).
  const sections = s.sections ?? [];
  const inSection = (t: Thread) => !!t.section && sections.some((v) => v.id === t.section);
  const modeRecent = recent.filter((t) => (s.mode === "code" ? t.mode === "code" : t.mode !== "code")),
    sidebarRecent = modeRecent.filter((t) => !t.done && !inSection(t)),
    doneRecent = modeRecent.filter((t) => t.done);
  const pending = (t?: Thread) =>
    t?.messages
      .flatMap((m) => m.calls || [])
      .filter((c) => !isWebCall(c) && !t.messages.some((m) => m.callId === c.id)) || [];
  const requests = pending(thread);
  const stoppedCompanionRuns = useRef(new Set<string>());
  // Only a file the user approved gets a "Tool result added" note; web and
  // connector results show as the step above the reply, as in Claude.
  const fileCallIds = new Set(
    thread?.messages.flatMap((m) =>
      (m.calls ?? [])
        .filter((c) => c.function.name === "read_project_file" || c.function.name === "propose_file")
        .map((c) => c.id),
    ) ?? [],
  );
  const engine: Engine = mode === "chat" ? "direct" : (thread?.engine ?? s.settings.engine);
  // Which harness CLIs are installed, for the model menu's empty state.
  useEffect(() => {
    if (!desktop || mode === "chat") return;
    native<typeof bins>("harness_status")
      .then(setBins)
      .catch(() => {});
  }, [mode, engine]);
  const claudeEngine = engine === "claude" || engine === "claude-codex";
  const [liveSide, setLiveSide] = useState<number | null>(null),
    [livePanel, setLivePanel] = useState<number | null>(null);
  /** Claude's title row (sidebar, back, forward, mode icons) everywhere but the Codex layout. */
  const titleRow = !(code && s.settings.codeLayout !== "claude");
  const sideWidth = Math.max(titleRow ? 256 : 200, liveSide ?? s.settings.sidebarWidth),
    panelWidth = livePanel ?? s.settings.panelWidth;
  // A new greeting each time a fresh session opens, as Claude Desktop does.
  const [systemName, setSystemName] = useState(""),
    [fresh, setFresh] = useState(0);
  useEffect(() => {
    if (desktop)
      native<string>("user_name")
        .then(setSystemName)
        .catch(() => {});
  }, []);
  const hello = useMemo(
    () => greeting(s.settings.displayName || systemName),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, s.active, s.settings.displayName, systemName, fresh],
  );
  // The Claude plan's own limits as Claude Code last reported them, kept between launches.
  const [planLimits, setPlanLimitsState] = useState<Prefs["planLimits"]>(() => {
    try {
      return JSON.parse(localStorage.getItem("planLimits") ?? "null") ?? undefined;
    } catch {
      return undefined;
    }
  });
  const setPlanLimits = useCallback((v: NonNullable<Prefs["planLimits"]>) => {
    setPlanLimitsState(v);
    localStorage.setItem("planLimits", JSON.stringify(v));
  }, []);
  const [auth, setAuth] = useState<{
    loggedIn?: boolean;
    authMethod?: string;
    subscriptionType?: string;
  } | null>(null);
  // Claude Code uses its own login when it has one; otherwise Ditto's selected
  // provider supplies inference, so no sign-in is ever required.
  const accountInference =
    engine === "claude" &&
    (s.settings.claudeInference === "account" || (s.settings.claudeInference === "auto" && auth?.loggedIn === true));
  // Discover the user's Claude Code skills, commands and plugins for the composer.
  const [catalog, setCatalog] = useState<ClaudeCatalog | null>(null),
    [initCommands, setInitCommands] = useState<string[]>([]),
    [slashIndex, setSlashIndex] = useState(0),
    [slashClosed, setSlashClosed] = useState("");
  const loadCatalog = useCallback(
    (folder: string) =>
      desktop
        ? native<ClaudeCatalog>("claude_catalog", { root: folder || null })
            .then(setCatalog)
            .catch(() => {})
        : Promise.resolve(),
    [],
  );
  useEffect(() => {
    if (mode !== "chat" && engine === "claude") void loadCatalog(root);
  }, [mode, engine, root, loadCatalog]);
  const authRef = useRef(auth);
  authRef.current = auth;
  const checkAuth = useCallback(() => {
    if (!desktop) return;
    native<{ loggedIn?: boolean; authMethod?: string; subscriptionType?: string }>("claude_auth")
      .then(setAuth)
      .catch((e) => setAuth({ loggedIn: false, authMethod: String(e) }));
  }, []);
  useEffect(() => {
    if (mode !== "chat" && engine === "claude" && !auth) checkAuth();
  }, [mode, engine, auth, checkAuth]);
  // Codex uses its own login (ChatGPT or API key) when it has one.
  const [codexAuthState, setCodexAuthState] = useState<{ loggedIn?: boolean } | null>(null);
  const codexAuth = useRef(codexAuthState);
  codexAuth.current = codexAuthState;
  const [codexModels, setCodexModels] = useState<{ id: string; name: string; description: string }[]>([]);
  useEffect(() => {
    if (!desktop || mode === "chat" || engine !== "codex" || codexAuthState) return;
    native<{ loggedIn?: boolean }>("codex_auth")
      .then(setCodexAuthState)
      .catch(() => setCodexAuthState({ loggedIn: false }));
    native<typeof codexModels>("codex_models")
      .then(setCodexModels)
      .catch(() => {});
  }, [mode, engine, codexAuthState]);
  const codexAccountMode =
    engine === "codex" && s.settings.codexInference !== "provider" && codexAuthState?.loggedIn === true;
  // OpenCode runs its own models, free OpenCode Zen ones included, with no sign-in.
  const [opencodeModels, setOpencodeModels] = useState<{ id: string; name: string; provider: string; free: boolean }[]>(
    [],
  );
  useEffect(() => {
    if (!desktop || mode === "chat" || engine !== "opencode" || opencodeModels.length) return;
    native<typeof opencodeModels>("opencode_models")
      .then(setOpencodeModels)
      .catch(() => {});
  }, [mode, engine, opencodeModels.length]);
  const opencodeAccountMode = engine === "opencode" && s.settings.opencodeInference !== "provider";
  /** The harness runs on its own account or models, so no Ditto provider is needed. */
  const harnessAccount = accountInference || codexAccountMode || opencodeAccountMode;
  const slashItems: SlashItem[] = (() => {
    if (mode === "chat")
      return [
        ...chatCommands,
        ...s.skills
          .map((v): SlashItem => ({ name: v.id, kind: "skill", source: "Ditto", description: v.name }))
          .filter((v) => !chatCommands.some((c) => c.name === v.name)),
      ];
    const builtIn = new Set(dittoCommands.map((v) => v.name));
    const known = engine === "claude" ? (catalog?.commands ?? []).filter((v) => !builtIn.has(v.name)) : [];
    const names = new Set([...builtIn, ...known.map((v) => v.name)]);
    for (const n of engine === "claude" ? initCommands : [])
      if (!names.has(n)) {
        names.add(n);
        known.push({ name: n, kind: "command", source: "Claude Code", description: "" });
      }
    const skills = s.skills.map((v): SlashItem => ({
      name: v.id,
      kind: "skill",
      source: "Ditto",
      description: v.name,
    }));
    return [...dittoCommands, ...known, ...(engine === "claude" ? [] : skills.filter((v) => !names.has(v.name)))];
  })();
  // "@" mentions project files in Code, like Claude Code.
  const [projectFiles, setProjectFiles] = useState<string[]>([]);
  // Chat mentions connectors too, like Claude's "@GitHub".
  const mentionQuery = (code && root) || mode === "chat" ? /(?:^|\s)@([^\s@]*)$/.exec(draft)?.[1] : undefined;
  useEffect(() => {
    if (mentionQuery === undefined || !root) return;
    let alive = true;
    native<string[]>("project_files", { root })
      .then((v) => alive && setProjectFiles(v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [root, mentionQuery !== undefined]);
  const mentionConnectors: SlashItem[] =
    mentionQuery === undefined || mode !== "chat"
      ? []
      : s.servers
          .filter((v) => v.name.toLowerCase().includes(mentionQuery.toLowerCase()))
          .map((v) => ({
            name: v.name,
            kind: "connector",
            source: v.enabled === false ? "Off" : "Connector",
            description: v.enabled === false ? "Turn on and use in this chat" : "Use in this chat",
            logo: <ConnectorLogo server={v} size={16} />,
          }));
  const mention: SlashItem[] | null =
    mentionQuery === undefined
      ? null
      : mentionConnectors.concat(
          (root ? projectFiles : [])
            .filter((f) => f.toLowerCase().includes(mentionQuery.toLowerCase()))
            .sort(
              (a, b) =>
                Number(!leaf(a).toLowerCase().startsWith(mentionQuery.toLowerCase())) -
                  Number(!leaf(b).toLowerCase().startsWith(mentionQuery.toLowerCase())) ||
                a.split("/").length - b.split("/").length ||
                a.localeCompare(b),
            )
            .slice(0, 12)
            .map((f): SlashItem => ({ name: f, kind: "file", source: "", description: "" })),
        );
  const slash = slashClosed === draft ? null : (slashMatches(draft, slashItems) ?? (mention?.length ? mention : null));
  const settings = (t: SettingTab = "General") => {
    setDialog("settings");
    setSetting(t);
    setSettingAsk((n) => n + 1);
  };
  const loadCompanionModels = useCallback((id: string) => listModels(activeProvider(ref.current, id)), []);
  const discover = async (id: string, base?: string) => {
    const snapshot = ref.current;
    const provider = activeProvider(snapshot, id);
    if (base) {
      if (provider.base !== base) provider.modelsUrl = undefined;
      provider.base = base;
    }
    const list = await listModels(provider);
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
    if (desktop && activeProvider(ref.current).local) discover(ref.current.settings.provider).catch(() => {});
  }, []);
  useEffect(() => {
    // Changes that arrived from another Ditto window are already saved there.
    if (remote.current === s) return;
    const id = window.setTimeout(() => {
      persist(s).catch((e) => notify("Could not save workspace. " + String(e)));
      if (desktop) emit("store-sync", { from: getCurrentWindow().label, store: s }).catch(() => {});
    }, 220);
    return () => clearTimeout(id);
  }, [s, notify]);
  useEffect(() => {
    if (!chosen.length) return;
    const clear = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open], [role=menu]")) setChosen([]);
    };
    window.addEventListener("keydown", clear);
    return () => window.removeEventListener("keydown", clear);
  }, [chosen.length]);
  // Settings → General → Keep awake: hold off sleep only while something runs (main window owns it).
  const anyRunning = Object.keys(running).length > 0;
  const keepAwake = !!s.settings.keepAwake && anyRunning;
  useEffect(() => {
    if (!desktop || windowSession) return;
    native("set_keep_awake", { on: keepAwake }).catch(() => {});
  }, [keepAwake, windowSession]);
  const menuBar = s.settings.menuBar !== false;
  useEffect(() => {
    if (!desktop || windowSession) return;
    native("set_menu_bar", { on: menuBar }).catch(() => {});
  }, [menuBar, windowSession]);
  // A reload inside the save delay would drop the last change; write it now.
  useEffect(() => {
    const flush = () => {
      if (remote.current !== ref.current) persist(ref.current).catch(() => {});
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);
  // Keep sessions in step across windows; each window keeps its own place.
  useEffect(() => {
    if (!desktop) return;
    const me = getCurrentWindow().label;
    const off = listen<{ from: string; store: Store }>("store-sync", (e) => {
      if (e.payload.from === me) return;
      const mine = ref.current;
      const next = { ...e.payload.store, active: mine.active, mode: mine.mode, root: mine.root };
      remote.current = next;
      ref.current = next;
      setS(next);
    });
    return () => {
      off.then((f) => f());
    };
  }, []);
  useEffect(() => {
    if (!desktop) return;
    const un = getCurrentWindow().onCloseRequested(async (ev) => {
      ev.preventDefault();
      try {
        await persist(ref.current);
        if (ref.current.settings.floatingPet && !windowSession) await getCurrentWindow().hide();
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
      contrast: s.settings.contrast ?? "standard",
      codeFont: s.settings.codeFont ?? "default",
      codeTheme: s.settings.codeTheme ?? "ditto",
      transcriptWidth: s.settings.transcriptWidth,
      motion: s.settings.reduceMotion ? "reduce" : "system",
    });
  }, [s.settings]);
  useEffect(() => setAtBottom(true), [thread?.id]);
  useLayoutEffect(() => {
    const from = glide.current,
      box = document.querySelector<HTMLElement>(".composer");
    if (!from || !box || !thread?.messages.length) return;
    glide.current = null;
    const dy = from.top - box.getBoundingClientRect().top;
    const still = s.settings.reduceMotion || matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (Date.now() - from.at > 3000 || Math.abs(dy) < 4 || still) return;
    box.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], {
      duration: 360,
      easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
    });
    document.querySelector(".messages .message.user, .messages .user-files")?.animate(
      [
        { opacity: 0, transform: "translateY(10px)" },
        { opacity: 1, transform: "none" },
      ],
      {
        duration: 280,
        delay: 90,
        easing: "ease-out",
        fill: "backwards",
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thread?.id, thread?.messages.length]);
  // Stay on the latest message while it grows (streaming, code highlighting,
  // images decoding) unless you scrolled up. Only the message list scrolls, so
  // the window never shifts.
  const pinBottom = () => {
    const el = scrollBox.current;
    if (el && follow.current && keepPlace.current === null) el.scrollTop = el.scrollHeight;
  };
  useEffect(pinBottom, [thread?.messages, thread?.id]);
  useEffect(() => {
    const el = scrollBox.current,
      inner = el?.firstElementChild;
    if (!el || !inner) return;
    const watch = new ResizeObserver(pinBottom);
    watch.observe(inner);
    watch.observe(el);
    return () => watch.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thread?.id, page, !!thread]);
  useEffect(() => {
    if (desktop && !windowSession) emit("pet-status", stateFor(petStatus.current, petMode.current)).catch(() => {});
  }, [running, s.threads, thread, permissions, finished]);
  useEffect(() => {
    if (!finished) return;
    const t = window.setTimeout(() => setFinished(false), 7000);
    return () => clearTimeout(t);
  }, [finished]);
  const petStatus = useRef("Ready"),
    petMode = useRef<string>(mode);
  petMode.current = (
    Object.keys(running).length ? (s.threads.find((t) => running[t.id])?.mode ?? mode) : mode
  ) as string;
  petStatus.current =
    Object.values(permissions).some((v) => v.length) || requests.length
      ? "Needs input"
      : Object.keys(running).length
        ? "Working"
        : thread?.messages.at(-1)?.error
          ? "Blocked"
          : finished
            ? "Done"
            : "Ready";
  useEffect(() => {
    if (!desktop || windowSession) return;
    const off = [
      listen("pet-ready", () => {
        void emit("pet-status", stateFor(petStatus.current, petMode.current));
        void emit("pet-catalog", ref.current.settings.customPets);
        void emit("pet-size", ref.current.settings.desktopPetSize ?? defaultDesktopPetSize);
      }),
      listen("pet-hidden", () =>
        update((a) => ({
          ...a,
          settings: { ...a.settings, floatingPet: false },
        })),
      ),
      listen<string>("pet-selection", ({ payload: pet }) =>
        update((a) =>
          a.settings.floatingPet && (builtInPets.includes(pet) || a.settings.customPets.some((item) => item.id === pet))
            ? { ...a, settings: { ...a.settings, pet } }
            : a,
        ),
      ),
      listen("pet-settings", () => {
        setSetting("Mini & Pets");
        setSettingAsk((n) => n + 1);
        setDialog("settings");
      }),
    ];
    return () => {
      off.forEach((p) => p.then((f) => f()));
    };
  }, [update, windowSession]);
  useEffect(() => {
    if (desktop && !windowSession && s.settings.floatingPet) void emit("pet-catalog", s.settings.customPets);
  }, [windowSession, s.settings.floatingPet, s.settings.customPets]);
  useEffect(() => {
    if (desktop && !windowSession && s.settings.floatingPet) {
      void emit("pet-size", s.settings.desktopPetSize ?? defaultDesktopPetSize);
    }
  }, [windowSession, s.settings.floatingPet, s.settings.desktopPetSize]);
  useEffect(() => {
    if (!desktop || windowSession) return;
    floatPet(s.settings.floatingPet ? s.settings.pet : "none").catch((e) => notify(String(e)));
  }, [s.settings.pet, s.settings.floatingPet, notify, windowSession]);
  /** Starts the microphone; true when words stream live (so a pause can end the turn). */
  const startVoiceRecording = async (): Promise<boolean | undefined> => {
    if (recorderBusy.current || recordingRef.current) return;
    recorderBusy.current = true;
    const generation = ++recordGeneration.current;
    try {
      const live = await native<boolean>("start_recording");
      if (generation !== recordGeneration.current) {
        await native("cancel_recording");
        return;
      }
      recordingRef.current = true;
      recordStartedAt.current = Date.now();
      setRecording(true);
      setRecordSeconds(0);
      setLiveWords(live ? "" : null);
      if (!live && !handsFree.current) notify("Recording · release to transcribe on this Mac");
      return live;
    } catch (e) {
      notify(String(e));
    } finally {
      recorderBusy.current = false;
    }
  };
  const stopVoiceRecording = async () => {
    recordGeneration.current++;
    handsFree.current = false;
    if (!recordingRef.current) return;
    recordingRef.current = false;
    setRecording(false);
    setLiveWords(null);
    setTranscribing(true);
    recorderBusy.current = true;
    try {
      const transcript = await native<string>("stop_recording");
      if (transcript && ref.current.settings.voiceMode) sendAfterDictation.current = true;
      if (transcript) {
        setDraft((value) => {
          const textarea = draftInput.current;
          if (!textarea) return value ? value + " " + transcript : transcript;
          const start = textarea.selectionStart,
            end = textarea.selectionEnd;
          const before = value.slice(0, start),
            after = value.slice(end);
          const separator = before && !/\s$/.test(before) ? " " : "";
          const result = before + separator + transcript + after;
          requestAnimationFrame(() => {
            textarea.focus();
            textarea.setSelectionRange(
              (before + separator + transcript).length,
              (before + separator + transcript).length,
            );
          });
          return result;
        });
        setToast("");
      }
    } catch (e) {
      notify(String(e));
    } finally {
      setTranscribing(false);
      recorderBusy.current = false;
    }
  };
  // Hands-free voice mode, like Claude's sound wave: Ditto listens, and a pause sends.
  const handsFree = useRef(false);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const listenHandsFree = async () => {
    if (!desktop || recordingRef.current || draftRef.current.trim()) return;
    handsFree.current = true;
    const live = await startVoiceRecording();
    // Without live words there's no way to hear the pause: hold the mic instead.
    if (live === false) {
      await cancelHandsFree();
      notify("Hold the mic to talk: this Mac transcribes after you let go");
    } else if (live === undefined) handsFree.current = false;
  };
  const cancelHandsFree = async () => {
    handsFree.current = false;
    recordGeneration.current++;
    if (!recordingRef.current) return;
    recordingRef.current = false;
    setRecording(false);
    setLiveWords(null);
    await native("cancel_recording").catch(() => {});
  };
  // A pause of 1.5 seconds after some words ends the turn; ten quiet seconds stop listening.
  useEffect(() => {
    if (!recording || !handsFree.current) return;
    const words = (liveWords ?? "").trim();
    const timer = window.setTimeout(
      () => void (words ? stopVoiceRecording() : cancelHandsFree()),
      words ? 1500 : 10_000,
    );
    return () => window.clearTimeout(timer);
  }, [recording, liveWords]);
  // Voice conversation: the dictated words are sent once they're in the draft.
  const sendAfterDictation = useRef(false);
  useEffect(() => {
    if (!sendAfterDictation.current || !draft.trim()) return;
    sendAfterDictation.current = false;
    void send();
  }, [draft]);
  // Live dictation: words arrive while the microphone is held.
  useEffect(() => {
    if (!desktop || !recording) return;
    const off = listen<DictationPartial>("dictation-partial", (e) => {
      if (recordingRef.current && e.payload.owner === null) setLiveWords(e.payload.text);
    });
    return () => void off.then((f) => f());
  }, [recording]);
  useEffect(() => {
    if (!recording) return;
    const updateClock = () => setRecordSeconds(Math.floor((Date.now() - recordStartedAt.current) / 1000));
    const timer = window.setInterval(updateClock, 250);
    const maximum = window.setTimeout(() => void stopVoiceRecording(), 120_000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(maximum);
    };
  }, [recording]);

  const clearComposer = () => {
    setDraft("");
    setFiles([]);
    setSkill(null);
    if (ref.current.settings.scrollOnSend !== false) follow.current = true;
  };
  const newChat = (m?: Mode, folder?: string) => {
    clearComposer();
    setFresh((v) => v + 1);
    setDialog(null);
    setPage("home");
    setReview(null);
    setIncognito(false);
    setMemoryOff(false);
    update((a) => {
      // New stays in the place you're in: Chat or Code.
      const next = m ?? a.mode;
      return {
        ...a,
        threads: a.threads.filter((t) => !t.incognito),
        mode: next,
        active: null,
        // A new chat starts with no project, like Claude; Code keeps the last folder.
        root: folder ?? (next === "chat" ? "" : a.root || a.projects[a.projects.length - 1] || ""),
        projects:
          folder && a.projects.includes(folder)
            ? [...a.projects.filter((path) => path !== folder), folder]
            : a.projects,
      };
    });
    focusDraft(50);
  };
  const go = (t: Thread) => {
    setDialog(null);
    setReview(null);
    setPage("home");
    clearComposer();
    update((a) => ({
      ...a,
      active: t.id,
      root: t.root,
      mode: t.mode,
      threads: a.threads
        .filter((v) => !v.incognito || v.id === t.id)
        .map((v) => (v.id === t.id && v.unread ? { ...v, unread: false } : v)),
    }));
  };
  const addProject = async (into?: Mode) => {
    try {
      const folder = await native<string | null>("pick_project");
      if (folder) {
        update((a) => ({
          ...a,
          projects: a.projects.includes(folder) ? a.projects : [...a.projects, folder],
        }));
        newChat(into ?? ref.current.mode, folder);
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
  const screenshot = async () => {
    try {
      const shot = await native<Attachment | null>("take_screenshot");
      if (shot) setFiles((a) => [...a, shot]);
      focusDraft(60);
    } catch (e) {
      notify(String(e));
    }
  };
  /** The page open in Chrome (or Safari) as an attachment, like Claude in Chrome's page context. */
  const browserTab = async () => {
    try {
      const tab = await native<{
        browser: string;
        title: string;
        url: string;
        text: string;
        source: string;
        note?: string;
      }>("browser_tab");
      const name = (tab.title || new URL(tab.url).hostname).replace(/[\\/:*?"<>|]/g, " ").slice(0, 80) + ".md";
      setFiles((a) => [...a, { name, content: `# ${tab.title}\n${tab.url}\n\n${tab.text}` }]);
      notify(
        tab.note ??
          (tab.source === "browser"
            ? `Added "${tab.title}" from ${tab.browser}`
            : `Added "${tab.title}" by loading it again. To add pages as you see them, turn on View → Developer → Allow JavaScript from Apple Events in ${tab.browser}.`),
      );
      focusDraft(60);
    } catch (e) {
      notify(String(e));
    }
  };
  /** Files dropped or pasted into the composer, read in the page like Claude does. */
  const addLocalFiles = async (list: File[]) => {
    const images = ["image/png", "image/jpeg", "image/webp", "image/gif"];
    const out: Attachment[] = [];
    for (const f of list) {
      try {
        if (images.includes(f.type)) {
          if (f.size > 4 * 1024 * 1024) throw new Error(f.name + " is over 4 MB.");
          const bytes = new Uint8Array(await f.arrayBuffer());
          let bin = "";
          for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          out.push({ name: f.name || "pasted-image.png", mime: f.type, content: btoa(bin) });
        } else {
          if (f.size > 1024 * 1024) throw new Error(f.name + " is over 1 MB.");
          const text = await f.text();
          if (text.includes("\u0000")) throw new Error(f.name + " isn't a text file.");
          out.push({ name: f.name, content: text });
        }
      } catch (e) {
        notify(String(e).replace(/^Error: /, ""));
      }
    }
    if (out.length) setFiles((a) => [...a, ...out]);
    draftInput.current?.focus();
  };
  const [dragging, setDragging] = useState(false);
  const setMode = (m: Mode) => {
    // Like Claude Desktop, Chat and Code are separate places: switching
    // opens that mode's new-session page and never converts the open session.
    const open = ref.current.threads.find((t) => t.id === ref.current.active);
    if (open && open.mode !== m) return newChat(m);
    setPage("home");
    update((a) => ({ ...a, mode: m }));
  };
  const nav = (v: string) => {
    if (v === "search") {
      setDialog("search");
    } else {
      if (v === "artifacts") setArtifactVersionId(null);
      setDialog(null);
      setPage(v as Page);
    }
  };
  useEffect(() => {
    if (page !== "duo") setDuoCalling(false);
  }, [page]);
  const copy = async (v: string, announce = true) => {
    try {
      await navigator.clipboard.writeText(v);
      if (announce) notify("Copied to clipboard");
      return true;
    } catch (e) {
      if (announce) notify(String(e));
      return false;
    }
  };
  /** A macOS notification while Ditto is in the background, if Settings allow this kind. */
  const systemNotice = (kind: "done" | "error" | "approval", title: string, body: string) => {
    const prefs = ref.current.settings;
    if (!desktop || prefs.notifyOn?.[kind] === false || document.hasFocus()) return;
    // Email, like Claude: only once you've been away from Ditto for a while.
    const away = awaySince.current;
    if (prefs.emailTo && away && Date.now() - away >= (prefs.emailAfter ?? 10) * 60_000)
      native("send_email_notice", { to: prefs.emailTo, subject: `Ditto: ${title}`, body: `${title}\n\n${body}` }).catch(
        (e) => notify(String(e)),
      );
    if (!prefs.notifications || inQuietHours(prefs)) return;
    native("notify_done", { title, body }).catch(() => {});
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
  /** The project's file list and the contents of its text files, within a budget. */
  const projectContext = async (root: string, query: string) => {
    const paths = await native<string[]>("project_files", { root }).catch(() => [] as string[]);
    const k = pickKnowledge(await knowledgeFiles(root, paths), query, 120_000);
    return (
      "\nThe user attached the project folder " +
      leaf(root) +
      ". You can't open or edit files in this chat: everything available is below. " +
      "Answer in prose and Markdown, quoting code in fenced blocks. Never reply with JSON or a request for files; " +
      "if a change needs files that aren't shown, say so, or suggest Code mode to edit the project directly.\n" +
      (k.searched
        ? "The project is too large to include whole, so below are the parts that best match the latest message. Other parts exist; say if you need something that isn't shown.\n"
        : "") +
      "Project files:\n" +
      paths.slice(0, 350).join("\n") +
      (k.files.length ? "\n\nFile contents:\n" + k.files.join("\n") : "")
    );
  };
  const generate = async (
    t: Thread,
    providerId = ref.current.settings.provider,
    selected = ref.current.settings.models[providerId],
    /** A reply that was cut off: keep it and continue from where it stopped. */
    resume?: Message,
  ) => {
    if (jobs.current[t.id]) return;
    if (t.cloud) return cloudTurn(t);
    const a = ref.current,
      provider = activeProvider(a, providerId),
      rid = uid(),
      mid = resume?.id ?? uid();
    jobs.current[t.id] = rid;
    setRunning({ ...jobs.current });
    // Code sessions: snapshot the project before the agent can change it, for "Restore code".
    const asked = t.messages.at(-1);
    if (!resume && t.mode !== "chat" && t.root && asked?.role === "user" && !asked.checkpoint) {
      const cp = await native<string | null>("git_checkpoint", { root: t.root }).catch(() => null);
      if (cp) {
        modifyThread(t.id, (v) => ({
          ...v,
          messages: v.messages.map((m) => (m.id === asked.id ? { ...m, checkpoint: cp } : m)),
        }));
        t = { ...t, messages: t.messages.map((m) => (m.id === asked.id ? { ...m, checkpoint: cp } : m)) };
      }
      if (jobs.current[t.id] !== rid) return;
    }
    const earlier = resume ? undefined : priorAlts.current[t.id];
    delete priorAlts.current[t.id];
    modifyThread(t.id, (v) => ({
      ...v,
      at: Date.now(),
      messages: resume
        ? v.messages.map((m) => (m.id === mid ? { ...m, error: "Interrupted before the reply finished." } : m))
        : [
            ...v.messages,
            {
              id: mid,
              role: "assistant",
              content: "",
              model: selected,
              provider: provider.id,
              error: "Interrupted before the reply finished.",
              ...(earlier
                ? { alts: [...earlier, {} as NonNullable<Message["alts"]>[number]], altAt: earlier.length }
                : {}),
            },
          ],
    }));
    // New text is added after what was already written.
    const kept = resume?.content ?? "";
    const join = (more: string) => (kept ? kept + (/\s$/.test(kept) ? more.replace(/^\s+/, "") : more) : more);
    const continueNote = kept
      ? "Your previous reply was cut off. It ended with:\n\n" +
        kept.slice(-600) +
        "\n\nContinue from exactly where it stopped. Don't repeat anything already written and don't add a preamble."
      : "";
    // Time the thinking phase so the transcript can say "Thought for 6s", like Claude.
    const started = Date.now();
    /** Set when web tool results came back: the model continues after this turn. */
    let follow: Thread | null = null;
    let reasoned = false,
      answered = false;
    const change = (data: Partial<Message>) => {
      // Chunks still in flight when the run was stopped or replaced don't reach the reply.
      if (jobs.current[t.id] !== rid) return;
      if (data.reasoning) reasoned = true;
      if (reasoned && !answered && (data.content || data.calls?.length)) {
        answered = true;
        data = { ...data, thoughtMs: Date.now() - started };
      }
      modifyThread(t.id, (v) => ({
        ...v,
        messages: v.messages.map((m) =>
          m.id === mid
            ? { ...m, ...data, ...(kept && data.content !== undefined ? { content: join(data.content) } : {}) }
            : m,
        ),
      }));
    };
    try {
      const selectedEngine = t.mode === "chat" ? "direct" : (t.engine ?? a.settings.engine);
      if (selectedEngine !== "direct") {
        const native_ = selectedEngine === "claude";
        const account =
          native_ &&
          (a.settings.claudeInference === "account" ||
            (a.settings.claudeInference === "auto" && authRef.current?.loggedIn === true));
        const codexAccount =
          selectedEngine === "codex" &&
          a.settings.codexInference !== "provider" &&
          codexAuth.current?.loggedIn === true;
        const opencodeAccount = selectedEngine === "opencode" && a.settings.opencodeInference !== "provider";
        const turnModel = account
          ? a.settings.claudeModel
          : codexAccount
            ? a.settings.codexModel || ""
            : opencodeAccount
              ? a.settings.opencodeModel || ""
              : selected;
        const ownModels = account || codexAccount || opencodeAccount;
        // Claude Code and OpenCode keep their own transcript between turns.
        const keepsTranscript = native_ || ["opencode", "deepseek", "ditto"].includes(selectedEngine);
        const tag = [
          selectedEngine,
          ownModels ? "account" : provider.id,
          ownModels ? "" : provider.base,
          turnModel,
        ].join("|");
        const session = t.sessionTag === tag ? t.harnessSession : undefined;
        const messages = session ? t.messages.slice(-1) : t.messages;
        const last = messages.at(-1);
        if (!keepsTranscript && messages.some((m) => m.files?.some((f) => f.mime)))
          throw Error("Image attachments with Codex use the Direct model or Claude Code harness.");
        const body = (m: Message) =>
          [m.content, m.skill, ...(m.files ?? []).filter((f) => !f.mime).map((f) => f.name + "\n" + f.content)]
            .filter(Boolean)
            .join("\n\n");
        // Claude Code keeps its own transcript: send the newest message as typed so
        // slash commands and skills reach the harness unchanged.
        const autoMem = a.settings.useMemory !== false && !t.noMemory && !!a.settings.autoMemory;
        const guide = [
          guidance(t.noMemory ? { ...a.settings, useMemory: false } : a.settings),
          autoMem ? autoMemoryPrompt : "",
        ]
          .filter(Boolean)
          .join("\n\n");
        let raw = "";
        let prompt =
          keepsTranscript && (session || messages.length === 1)
            ? (last?.content.startsWith("/") || !guide || session ? "" : guide + "\n\n") + body(last!)
            : [guide, ...messages.filter((m) => m.role !== "tool").map((m) => m.role + ": " + body(m))]
                .filter(Boolean)
                .join("\n\n");
        if (continueNote)
          prompt = session ? continueNote : prompt + "\n\nassistant (cut off): " + kept + "\n\n" + continueNote;
        const images =
          keepsTranscript && !continueNote
            ? (last?.files ?? []).filter((f) => f.mime).map((f) => ({ mime: f.mime!, data: f.content }))
            : [];
        let sid = session;
        const activity: string[] = [];
        const steps: { at: number; text: string }[] = [];
        let shown = 0;
        await agentTurn(
          rid,
          provider,
          {
            // Claude Code's permission mode applies to Claude only; Codex and
            // OpenCode follow their own Plan / Build choice.
            planOnly:
              native_ || selectedEngine === "claude-codex" || selectedEngine === "ditto"
                ? a.settings.planOnly || a.settings.permissionMode === "plan"
                : !!a.settings.planOnly,
            engine: selectedEngine,
            root: t.root,
            model: turnModel,
            prompt,
            session,
            permissionMode: a.settings.permissionMode,
            inference: ownModels ? "account" : "provider",
            effort: a.settings.effort || undefined,
            outputStyle: a.settings.outputStyle || undefined,
            fast: !!a.settings.fastMode,
            images,
          },
          (ev) => {
            if (ev.session && ev.session !== sid) {
              sid = ev.session;
              // Keep the session at once, so a failed turn doesn't make the
              // next one start a fresh Claude Code session that forgot the chat.
              const keep = sid;
              modifyThread(t.id, (v) => ({
                ...v,
                engine: selectedEngine,
                harnessSession: keep,
                sessionTag: tag,
              }));
            }
            if (ev.usage) change({ usage: ev.usage });
            if (ev.reasoning !== undefined) change({ reasoning: ev.reasoning });
            if (ev.text !== undefined) {
              raw = ev.text;
              const text = stripMemory(ev.text);
              shown = text.length;
              change({ content: text });
            }
            if (ev.todos) change({ todos: ev.todos });
            if (ev.cost) change({ cost: ev.cost });
            const windows = ev.planLimits?.unifiedWindows;
            if (windows && Object.keys(windows).length) setPlanLimits({ at: Date.now(), windows });
            if (ev.init?.slashCommands) setInitCommands(ev.init.slashCommands);
            if (ev.init?.model) change({ model: ev.init.model });
            if (ev.activity) {
              activity.push(ev.activity);
              // Startup and housekeeping notes stay in the verbose log only.
              if (!/^Claude Code\b|^OpenCode \d|^Conversation compacted/.test(ev.activity))
                steps.push({ at: shown, text: ev.activity });
              change({ activity: [...activity], steps: [...steps] });
            }
            if (ev.approval) {
              setPermissions((v) => ({
                ...v,
                [t.id]: [...(v[t.id] || []), ev.approval!],
              }));
              systemNotice("approval", t.title, "Needs your approval to continue.");
              if (
                desktop &&
                ref.current.settings.bounceDock &&
                !document.hasFocus() &&
                !inQuietHours(ref.current.settings)
              )
                native("request_attention").catch(() => {});
            }
          },
        );
        if (stoppedCompanionRuns.current.has(rid)) throw new Error("Stopped");
        modifyThread(t.id, (v) => ({
          ...v,
          engine: selectedEngine,
          harnessSession: sid,
          sessionTag: tag,
        }));
        change({ error: undefined });
        if (autoMem) rememberAll(memoriesIn(raw));
        setFinished(true);
        autoRead(t.id, mid);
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
      } else if (t.mode === "chat" && t.root) {
        // Chat has no file tools, so the project's text files go in as context,
        // like a Claude project's knowledge. Otherwise models invent file requests.
        projectInfo = await projectContext(
          t.root,
          [...t.messages].reverse().find((m) => m.role === "user")?.content ?? "",
        );
      }
      const autoMem = a.settings.useMemory !== false && !t.noMemory && !!a.settings.autoMemory;
      const openRouter = ["openrouter", "free"].includes(provider.id);
      const localWeb = t.mode === "chat" && (!!a.settings.research || (!!a.settings.webSearch && !openRouter));
      // Tool steps since your last message; Research may take many more.
      const lastUser = t.messages.map((m) => m.role).lastIndexOf("user");
      const webSteps = t.messages.slice(lastUser + 1).filter((m) => m.role === "tool").length;
      // Connectors switched on for chats, like Claude's: their tools join the turn.
      const servers = t.mode === "chat" && !tools ? a.servers.filter((v) => v.enabled !== false) : [];
      const connectorFns: { type: "function"; function: { name: string; description: string; parameters: unknown } }[] =
        [];
      const connectorMap: Record<string, { server: Server; tool: string }> = {};
      if (servers.length) {
        await Promise.all(
          servers.map(async (v) => {
            if (connectorTools.current[v.id]) return;
            try {
              const r = await native<{ tools: ConnectorTool[] }>("mcp", { server: v, tool: null, arguments: {} });
              connectorTools.current[v.id] = r.tools;
            } catch (e) {
              notify(`Couldn't connect ${v.name}: ${String(e).replace(/^Error: /, "")}`);
            }
          }),
        );
        for (const v of servers)
          for (const tool of connectorTools.current[v.id] ?? []) {
            const name = ("mcp__" + v.name.replace(/[^A-Za-z0-9_-]/g, "_") + "__" + tool.name)
              .replace(/[^A-Za-z0-9_-]/g, "_")
              .slice(0, 64);
            if (connectorMap[name]) continue;
            connectorMap[name] = { server: v, tool: tool.name };
            connectorFns.push({
              type: "function",
              function: {
                name,
                description: (tool.description ?? "").slice(0, 1000),
                parameters: tool.inputSchema ?? { type: "object", properties: {} },
              },
            });
          }
      }
      const linked = [...new Set(Object.values(connectorMap).map((v) => v.server.name))];
      // "@GitHub" in the message asks for that app, like Claude's mentions.
      const asked = (t.messages[lastUser]?.content ?? "").toLowerCase();
      const mentioned = linked.filter((n) => asked.includes("@" + n.toLowerCase()));
      const webCap = a.settings.research ? 20 : linked.length ? 15 : 5;
      const offered = webSteps < webCap ? [...(localWeb ? webTools : []), ...connectorFns] : [];
      let raw = "";
      const persona =
        t.duo && a.duo
          ? duoSystem(a.duo, {
              user: (a.settings.displayName || a.settings.fullName || systemName || "").split(" ")[0],
              now: new Date(),
              apps: servers.map((v) => v.name),
              projects: a.projects,
              channel: t.duo !== "main" ? a.duo.channels.find((c) => c.id === t.duo)?.name : undefined,
            })
          : "";
      const system = [
        persona || "You are Ditto, a desktop assistant. Respond clearly and use Markdown where helpful.",
        chartPrompt,
        guidance(t.noMemory ? { ...a.settings, useMemory: false } : a.settings),
        autoMem ? autoMemoryPrompt : "",
        t.mode === "chat" ? styleOf(a.settings).prompt : "",
        localWeb ? webPrompt(!!a.settings.research, new Date().toDateString()) : "",
        linked.length
          ? `Connected apps: ${linked.join(", ")}. Their tools are named mcp__<app>__<tool>. Use them when the request involves those apps; the user approves each call.`
          : "",
        mentioned.length
          ? `The user mentioned ${mentioned.map((n) => "@" + n).join(", ")}: answer with ${mentioned.length > 1 ? "those apps'" : "that app's"} tools.`
          : "",
        projectInfo,
      ]
        .filter(Boolean)
        .join("\n");
      const body = {
        model: selected,
        messages: [
          { role: "system", content: system },
          ...wireMessages(t.messages, provider.id),
          ...(kept
            ? [
                { role: "assistant", content: kept },
                { role: "user", content: continueNote },
              ]
            : []),
        ],
        stream: true,
        ...(tools ? { tools: codeTools } : offered.length ? { tools: offered } : {}),
        // Extended thinking: OpenRouter's unified field, otherwise OpenAI's reasoning_effort.
        ...(t.mode === "chat" && a.settings.extendedThinking
          ? ["openrouter", "free"].includes(provider.id)
            ? { reasoning: { effort: "high" } }
            : { reasoning_effort: "high" }
          : {}),
        // Web search: OpenRouter's web plugin fetches live results for the reply;
        // otherwise (and always for Research) Ditto runs web_search itself.
        ...(t.mode === "chat" && a.settings.webSearch && !a.settings.research && openRouter
          ? { plugins: [{ id: "web" }] }
          : {}),
      };
      await stream(rid, provider, body, (content, calls, reasoning) => {
        raw = content;
        change({ content: stripMemory(content), calls, reasoning });
      });
      if (stoppedCompanionRuns.current.has(rid)) throw new Error("Stopped");
      change({ error: undefined });
      if (autoMem) rememberAll(memoriesIn(raw));
      // Web tool calls run here, then the model continues with the results.
      const reply = ref.current.threads.find((v) => v.id === t.id)?.messages.find((m) => m.id === mid);
      const webCalls = reply?.calls?.filter((c) => (localWeb && isWebCall(c)) || connectorMap[c.function.name]) ?? [];
      if (webCalls.length && webCalls.length === reply?.calls?.length) {
        const results: Message[] = [];
        const steps: string[] = [];
        for (const c of webCalls) {
          if (stoppedCompanionRuns.current.has(rid)) throw new Error("Stopped");
          let args: { query?: string; url?: string; [k: string]: unknown } = {};
          try {
            args = JSON.parse(c.function.arguments || "{}");
          } catch {
            /* Reported to the model below. */
          }
          let content: string;
          const link = connectorMap[c.function.name];
          try {
            if (link) {
              const label = link.server.name + " · " + link.tool;
              // Connector schemas don't establish authority. Companion always reviews the exact call.
              let allow = !t.duo && (link.server.allowed?.includes(link.tool) ?? false);
              if (!allow) {
                const requestId = uid();
                // The approval card says what is waiting; no step line repeats it.
                const d = await new Promise<{ allow: boolean; always?: boolean; stopped?: boolean }>((resolve) => {
                  connectorWaits.current[requestId] = { tid: t.id, resolve };
                  setPermissions((v) => ({
                    ...v,
                    [t.id]: [
                      ...(v[t.id] || []),
                      { id: requestId, name: c.function.name, input: args, always: !t.duo, connector: link },
                    ],
                  }));
                });
                if (d.stopped || stoppedCompanionRuns.current.has(rid)) throw new Error("Stopped");
                allow = d.allow;
                if (!t.duo && d.always)
                  update((s0) => ({
                    ...s0,
                    servers: s0.servers.map((x) =>
                      x.id === link.server.id ? { ...x, allowed: [...new Set([...(x.allowed ?? []), link.tool])] } : x,
                    ),
                  }));
              }
              if (!allow) {
                steps.push("Declined " + label);
                change({ activity: [...steps] });
                content = "The user declined this tool call. Don't retry it; continue without it.";
              } else {
                if (
                  t.duo &&
                  !ref.current.servers.some((server) => server === link.server && server.enabled !== false)
                ) {
                  throw new Error("The connector changed while this request was waiting. Request approval again.");
                }
                steps.push("Used " + label);
                change({ activity: [...steps] });
                const r = await native<{ content?: { type: string; text?: string }[]; isError?: boolean }>("mcp", {
                  server: link.server,
                  tool: link.tool,
                  arguments: args,
                });
                const text = (r.content ?? [])
                  .map((p) => (p.type === "text" ? (p.text ?? "") : `[${p.type}]`))
                  .join("\n");
                content = (r.isError ? "Error: " : "") + (text || JSON.stringify(r)).slice(0, 40000);
              }
            } else if (c.function.name === "web_search") {
              steps.push(`Searched “${args.query ?? ""}”`);
              change({ activity: [...steps] });
              const hits = await native<{ title: string; url: string; snippet: string }[]>("web_search", {
                query: args.query ?? "",
              });
              content = hits.length
                ? hits.map((h, n) => `${n + 1}. ${h.title}\n${h.url}\n${h.snippet}`).join("\n\n")
                : "No results.";
            } else {
              steps.push(
                `Read ${(() => {
                  try {
                    return new URL(args.url ?? "").hostname;
                  } catch {
                    return args.url ?? "a page";
                  }
                })()}`,
              );
              change({ activity: [...steps] });
              const page = await native<{ url: string; title: string; text: string }>("fetch_page", {
                url: args.url ?? "",
              });
              content = `${page.title}\n${page.url}\n\n${page.text}`;
            }
          } catch (e) {
            if (String(e).endsWith("Stopped")) throw e;
            content = "Error: " + String(e);
          }
          results.push({ id: uid(), role: "tool", callId: c.id, content });
        }
        if (stoppedCompanionRuns.current.has(rid)) throw new Error("Stopped");
        if (jobs.current[t.id] === rid) {
          const latest = ref.current.threads.find((v) => v.id === t.id);
          if (latest) follow = { ...latest, messages: [...latest.messages, ...results] };
          if (follow) modifyThread(t.id, () => follow!);
        }
      }
      if (!follow) {
        setFinished(true);
        // The companion speaks for itself on calls; its replies aren't read twice.
        if (!t.duo) autoRead(t.id, mid);
      }
    } catch (e) {
      change({ error: String(e).replace(/^Error: /, ""), ...(t.duo ? { calls: undefined } : {}) });
    } finally {
      stoppedCompanionRuns.current.delete(rid);
      if (reasoned && !answered) change({ thoughtMs: Date.now() - started });
      delete jobs.current[t.id];
      setRunning({ ...jobs.current });
      // A web step continues below; otherwise the turn is over.
      if (!follow) {
        if (t.duoTask) finishCompanionCode(t.id, t.duoTask);
        // Like Claude, a session that finishes while you look elsewhere gets an unread dot.
        if (!t.duo && (ref.current.active !== t.id || document.hidden))
          modifyThread(t.id, (v) => ({ ...v, unread: true }));
        const last = ref.current.threads.find((v) => v.id === t.id)?.messages.at(-1);
        // The companion's replies notify once they've been read for tasks and approvals.
        if (!t.duo) {
          if (last?.error) systemNotice("error", t.title, "Stopped: " + last.error);
          else systemNotice("done", t.title, (last?.content || "Claude finished.").replace(/\s+/g, " ").slice(0, 160));
        }
        setPermissions((v) => ({ ...v, [t.id]: [] }));
      }
    }
    if (follow) void generate(follow, providerId, selected);
  };
  // /btw: a side question answered from the session's context in a card that
  // never joins the transcript, like Claude Code.
  const [restoreAsk, setRestoreAsk] = useState<{ thread: string; message: string } | null>(null);
  const [btw, setBtw] = useState<{
    q: string;
    a: string;
    busy: boolean;
    reasoning?: string;
    error?: string;
  } | null>(null);
  const btwJob = useRef("");
  const closeBtw = () => {
    if (btwJob.current)
      Promise.all([native("stop_run", { id: btwJob.current }), native("stop_agent", { id: btwJob.current })]).catch(
        () => {},
      );
    btwJob.current = "";
    setBtw(null);
  };
  /** Quick write's "Ditto, …": writes just the text to type, with no preamble. */
  const quickDraft = async (instruction: string) => {
    const rid = uid();
    const a = ref.current,
      provider = activeProvider(a);
    const ask =
      "Write the text the user asks for below, to be typed straight into another app. Reply with only that text: no quotes, no preamble, no notes.\n\n" +
      instruction;
    let out = "";
    if (engine === "direct")
      await stream(
        rid,
        provider,
        {
          model,
          stream: true,
          messages: [
            {
              role: "system",
              content: [guidance(a.settings), "You are Ditto. Write in the user's voice."].filter(Boolean).join("\n\n"),
            },
            { role: "user", content: ask },
          ],
        },
        (content) => (out = content),
      );
    else {
      const claude = engine === "claude";
      await agentTurn(
        rid,
        provider,
        {
          planOnly: true,
          engine,
          root,
          model: claude && accountInference ? a.settings.claudeModel : model,
          prompt: ask,
          permissionMode: "plan",
          inference: claude && accountInference ? "account" : "provider",
        },
        (ev) => {
          if (ev.text !== undefined) out = ev.text;
        },
      );
    }
    return out.trim();
  };
  const quickDraftRef = useRef(quickDraft);
  quickDraftRef.current = quickDraft;
  // Quick write, like Claude's: the main window types what was said into the app in front.
  useEffect(() => {
    if (!desktop || windowSession) return;
    if (ref.current.settings.quickWrite) native("set_quick_write", { on: true }).catch((e) => notify(String(e)));
    // One hold types once, even if the same result arrives twice.
    let last = { text: "", at: 0 };
    const off = listen<{ phase: string; text?: string; message?: string }>("quick-write", async (e) => {
      const { phase, text = "", message } = e.payload;
      if (phase === "text") {
        if (text === last.text && Date.now() - last.at < 2000) return;
        last = { text, at: Date.now() };
      }
      const done = () => native("hide_quick_write_pill").catch(() => {});
      if (phase === "error") {
        void done();
        return notify(message ?? "Quick write couldn't hear that");
      }
      if (phase !== "text") return;
      if (!text.trim()) return void done();
      try {
        const ask = text.match(/^\s*(?:hey\s+)?ditto\b[\s,:.!-]*(.+)$/is);
        const typed = ask ? await quickDraftRef.current(ask[1]) : text;
        await done();
        await native("type_into_app", { text: typed });
      } catch (err) {
        void done();
        notify(String(err).replace(/^Error: /, ""));
      }
    });
    return () => void off.then((f) => f());
  }, []);
  const askBtw = async (q: string) => {
    const rid = uid();
    btwJob.current = rid;
    setBtw({ q, a: "", busy: true });
    const set = (v: Partial<NonNullable<typeof btw>>) =>
      btwJob.current === rid && setBtw((b) => (b ? { ...b, ...v } : b));
    const a = ref.current,
      provider = activeProvider(a),
      t = thread;
    const context = (t?.messages ?? [])
      .filter((m) => m.role !== "tool" && m.content)
      .slice(-12)
      .map((m) => m.role + ": " + m.content)
      .join("\n\n");
    const ask =
      "Answer this quick side question briefly. It is separate from the main task: do not use tools or change anything.\n\n" +
      q;
    try {
      if (engine === "direct") {
        await stream(
          rid,
          provider,
          {
            model,
            stream: true,
            messages: [
              { role: "system", content: "You are Ditto. Answer side questions briefly." },
              ...(t ? wireMessages(t.messages, provider.id) : []),
              { role: "user", content: ask },
            ],
          },
          (content, _calls, reasoning) => set({ a: content, reasoning }),
        );
      } else {
        const claude = engine === "claude";
        const session = claude && t?.harnessSession ? t.harnessSession : undefined;
        await agentTurn(
          rid,
          provider,
          {
            planOnly: true,
            engine,
            root,
            model: claude && accountInference ? a.settings.claudeModel : model,
            prompt: session || !context ? ask : "Conversation so far:\n\n" + context + "\n\n" + ask,
            session,
            fork: !!session,
            permissionMode: "plan",
            inference: claude && accountInference ? "account" : "provider",
            effort: a.settings.effort || undefined,
          },
          (ev) => {
            if (ev.reasoning !== undefined) set({ reasoning: ev.reasoning });
            if (ev.text !== undefined) set({ a: ev.text });
          },
        );
      }
      set({ busy: false });
    } catch (e) {
      set({ busy: false, error: String(e).replace(/^Error: /, "") });
    } finally {
      if (btwJob.current === rid) btwJob.current = "";
    }
  };
  useEffect(() => {
    if (!btw) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector(".slash-menu, [role=menu], [role=dialog][aria-modal]")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      closeBtw();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!btw]);
  /** Built-in commands Ditto runs itself instead of sending to the harness. */
  const runLocal = (text: string) => {
    const m = /^\/([\w-]+)(?:\s+([\s\S]*))?$/.exec(text);
    const name = m?.[1],
      arg = m?.[2]?.trim() ?? "";
    const own = mode === "chat" ? chatCommands : dittoCommands;
    if (!own.some((v) => v.name === name)) return false;
    if (name === "btw" && !arg) {
      notify("Type a question after /btw");
      return true;
    }
    clearComposer();
    const lastReply = thread?.messages.filter((v) => v.role === "assistant" && v.content).at(-1);
    const flip = (key: "research" | "webSearch" | "extendedThinking", label: string) => {
      const on = !s.settings[key];
      update((a) => ({ ...a, settings: { ...a.settings, [key]: !a.settings[key] } }));
      notify(`${label} ${on ? "on" : "off"}`);
    };
    switch (name) {
      case "research":
        flip("research", "Research");
        break;
      case "web":
        flip("webSearch", "Web search");
        break;
      case "think":
        flip("extendedThinking", "Extended thinking");
        break;
      case "connectors":
        openPlugins("servers");
        break;
      case "style": {
        const styles = [
          ...Object.entries(chatStyles).map(([id, v]) => ({ id, name: v.label as string })),
          ...(s.settings.customStyles ?? []),
        ];
        const hit = arg && styles.find((v) => v.name.toLowerCase() === arg.toLowerCase() || v.id === arg);
        if (hit) {
          patch({ chatStyle: hit.id });
          notify(`Style: ${hit.name}`);
        } else if (arg) notify(`No style named “${arg}”`);
        else setStyleEditor({ name: "", prompt: "" });
        break;
      }
      case "btw":
        void askBtw(arg);
        break;
      case "goal":
        if (!thread) notify("Start a session before setting a goal");
        else if (!arg || /^(clear|stop|off)$/i.test(arg)) {
          modifyThread(thread.id, (v) => ({ ...v, goal: undefined }));
          notify(thread.goal ? "Goal cleared" : "Type what done looks like after /goal");
        } else {
          const next: Thread = { ...thread, goal: { text: arg, turns: 0, status: "working" } };
          modifyThread(thread.id, () => next);
          sendTo(
            next,
            `Goal: ${arg}\n\nWork until this goal is fully met. When it is, end your reply with the line ${GOAL_DONE}.`,
          );
        }
        break;
      case "clear":
        newChat(mode, root);
        break;
      case "model":
        shortcuts.current("model-menu");
        break;
      case "effort":
        shortcuts.current("effort-menu");
        break;
      case "fast": {
        const on = arg === "on" ? true : arg === "off" ? false : !ref.current.settings.fastMode;
        patch({ fastMode: on });
        notify(on ? "Fast mode on for Claude Code sessions" : "Fast mode off");
        break;
      }
      case "output-style": {
        const styles = ["default", "Explanatory", "Learning"];
        const pick = styles.find((v) => v.toLowerCase() === arg.toLowerCase());
        if (!pick) {
          settings("Code");
          break;
        }
        patch({ outputStyle: pick === "default" ? undefined : pick });
        notify("Output style: " + (pick === "default" ? "Default" : pick));
        break;
      }
      case "permissions":
        if (engine === "direct") settings("General");
        else shortcuts.current("permission-menu");
        break;
      case "plan":
        patch({ permissionMode: "plan" });
        notify("Plan mode: Claude will explore and plan without making changes");
        break;
      case "plugin":
        openPlugins("all");
        break;
      case "agents":
        openPlugins("claude");
        break;
      case "skills":
        openPlugins("skills");
        break;
      case "mcp":
        openPlugins("servers");
        break;
      case "config":
        settings("General");
        break;
      case "theme":
        settings("Appearance");
        break;
      case "doctor":
      case "status":
      case "hooks":
        settings("Code");
        break;
      case "usage":
        setDialog("usage");
        break;
      case "help":
        setDialog("commands");
        break;
      case "terminal":
        shortcuts.current("terminal");
        break;
      case "resume":
        setHistoryTab("recent");
        nav("archive");
        break;
      case "memory":
        if (root) void editInstructions();
        else notify("Choose a project folder to edit its CLAUDE.md");
        break;
      case "copy":
        if (lastReply) void copy(lastReply.content);
        else notify("There is no response to copy yet");
        break;
      case "fork":
        if (thread) forkThread(thread);
        else notify("Start a session before forking it");
        break;
      case "rename":
        if (thread) startRename(thread.id, "header");
        else notify("Start a session before renaming it");
        break;
      case "export":
        if (thread)
          exportFile({
            name:
              thread.title
                .replace(/[^\w -]+/g, "")
                .slice(0, 60)
                .trim() + ".md" || "session.md",
            content: transcript(thread),
          }).catch((e) => notify(String(e)));
        else notify("Start a session before exporting it");
        break;
      case "todos": {
        const list = document.querySelectorAll(".todo-list");
        if (list.length) list[list.length - 1].scrollIntoView({ behavior: "smooth", block: "center" });
        else notify("No tasks in this session yet");
        break;
      }
    }
    return true;
  };
  const chooseSlash = (v: SlashItem) => {
    setSlashIndex(0);
    if (v.kind === "file" || v.kind === "connector") {
      setDraft((d) => d.replace(/@[^\s@]*$/, "@" + v.name + " "));
      if (v.kind === "connector")
        update((a) => ({
          ...a,
          servers: a.servers.map((x) => (x.name === v.name ? { ...x, enabled: true } : x)),
        }));
      focusDraft(0);
      return;
    }
    if (v.kind === "ditto" && !v.argumentHint) {
      runLocal("/" + v.name);
      return;
    }
    const own = v.source === "Ditto" && s.skills.find((k) => k.id === v.name);
    if (own) {
      setDraft("");
      setSkill(own);
    } else setDraft("/" + v.name + " ");
    focusDraft(0);
  };
  const send = async () => {
    if (busy && thread && (draft.trim() || files.length) && !runLocal(draft.trim())) {
      const later: Message = { id: uid(), role: "user", content: draft.trim(), files, skill: skill?.content };
      setQueued((q) => ({ ...q, [thread.id]: [...(q[thread.id] ?? []), later] }));
      clearComposer();
      return;
    }
    if ((!draft.trim() && !files.length) || busy || starting || requests.length) return;
    if (!model && !harnessAccount) {
      settings("Providers");
      return;
    }
    if (runLocal(draft.trim())) return;
    // A new chat's composer glides from the middle to the bottom, like Claude's.
    const box = document.querySelector(".composer");
    if (box && !thread?.messages.length) glide.current = { top: box.getBoundingClientRect().top, at: Date.now() };
    let destination = root;
    if (worktree && !thread && root && mode === "code") {
      setStarting(true);
      try {
        destination = await native<string>("new_worktree", {
          root,
          prefix: ref.current.settings.branchPrefix,
        });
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
    // A new Code session in a cloud environment: where it runs and what it works on.
    let cloud: Thread["cloud"];
    if (!thread && mode === "code" && envTarget) {
      const host = s.settings.cloudHosts?.find((v) => v.name === envTarget.name);
      const space = s.settings.cloudSpaces?.find((v) => v.name === envTarget.name);
      const dir =
        envTarget.kind === "ssh" ? (host?.dir ?? "") : space ? "/workspaces/" + space.repository.split("/").at(-1) : "";
      const repo = dir || !destination ? "" : await native<string>("git_origin", { root: destination }).catch(() => "");
      if (!dir && !repo) {
        notify(
          `${targetLabel(envTarget)} needs a folder to work in: this project has no remote to clone. Set one in Settings → Cloud.`,
        );
        return;
      }
      cloud = {
        kind: envTarget.kind,
        name: envTarget.name,
        label: envTarget.label,
        agent: s.settings.cloudAgent ?? "claude",
        dir,
        repo,
        offset: 0,
        active: false,
      };
    }
    const msg: Message = {
      id: uid(),
      role: "user",
      content: draft.trim(),
      files,
      skill: skill?.content,
    };
    const t: Thread = thread
      ? { ...thread, messages: [...thread.messages, msg], at: Date.now(), done: false }
      : {
          id: uid(),
          title: titleFrom(draft, files[0]?.name || "New chat"),
          root: destination,
          mode,
          engine,
          at: Date.now(),
          messages: [msg],
          ...(incognito && mode === "chat" ? { incognito: true } : {}),
          ...(memoryOff && mode === "chat" ? { noMemory: true } : {}),
          ...(cloud ? { cloud } : {}),
        };
    update((a) => ({
      ...a,
      active: t.id,
      threads: [t, ...a.threads.filter((x) => x.id !== t.id)],
    }));
    clearComposer();
    setFinished(false);
    void generate(t);
  };
  // Quick entry (⌥Space): the floating prompt hands its text over as a new chat.
  const [quickEntry, setQuickEntry] = useState<string | null>(null);
  useEffect(() => {
    if (!desktop || windowSession) return;
    const off = listen<string>("quick-entry", (e) => {
      newChat("chat");
      setDraft(e.payload);
      setQuickEntry(e.payload);
    });
    return () => void off.then((f) => f());
  }, []);
  useEffect(() => {
    if (quickEntry === null || thread || mode !== "chat" || draft !== quickEntry) return;
    setQuickEntry(null);
    void send();
  });
  // Send the next queued message once its session's turn has ended.
  const dispatched = useRef<Record<string, number>>({});
  useEffect(() => {
    for (const [id, list] of Object.entries(queued)) {
      if (!list.length) continue;
      if (running[id]) {
        delete dispatched.current[id];
        continue;
      }
      if (Date.now() - (dispatched.current[id] ?? 0) < 1500) continue;
      const t = ref.current.threads.find((x) => x.id === id);
      const [next, ...rest] = list;
      setQueued((q) => ({ ...q, [id]: rest }));
      if (!t) continue;
      dispatched.current[id] = Date.now();
      const updated = { ...t, messages: [...t.messages, next], at: Date.now() };
      modifyThread(id, () => updated);
      void generate(updated);
    }
  }, [queued, running]);

  // /goal: after each turn, check the reply; keep going until the agent says it's met.
  const GOAL_DONE = "GOAL MET";
  const GOAL_TURNS = 10;
  useEffect(() => {
    for (const t of ref.current.threads) {
      const g = t.goal;
      if (!g || g.status !== "working" || running[t.id]) continue;
      const reply = t.messages.at(-1);
      if (!reply || reply.role !== "assistant" || reply.id === g.checked) continue;
      const turns = g.turns + 1;
      const met = reply.content.includes(GOAL_DONE);
      const stopped = /^(Stopped|Interrupted)/.test(reply.error ?? "") || (!!reply.error && !reply.content);
      const status = met ? "met" : stopped ? "stopped" : turns >= GOAL_TURNS ? "stopped" : "working";
      const last = met
        ? "Met"
        : stopped
          ? "Stopped: " + (reply.error || "the turn ended early")
          : status === "stopped"
            ? `Not met after ${GOAL_TURNS} turns`
            : "Not met yet, continuing";
      const next: Thread = { ...t, goal: { ...g, turns, status, last, checked: reply.id } };
      modifyThread(t.id, () => next);
      if (status === "working")
        sendTo(
          next,
          `Keep going: the goal isn't met yet.\n\nGoal: ${g.text}\n\nWhen it is fully met, end your reply with the line ${GOAL_DONE}.`,
        );
      else notify(met ? "Goal met: " + g.text : "Goal stopped: " + last);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, s.threads]);
  // The project's current branch, for the composer's folder · Local · branch line.
  const [branchOf, setBranchOf] = useState<Record<string, string>>({});
  // Claude shows "Folder not found" when the session's folder was moved or deleted.
  const [rootMissing, setRootMissing] = useState(false);
  useEffect(() => {
    if (!code || !root) return setRootMissing(false);
    let live = true;
    native<string[]>("folder_kinds", { paths: [root] })
      .then((k) => live && setRootMissing(k?.[0] === "missing"))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [code, root, thread?.id]);
  useEffect(() => {
    if (!code || !root || !desktop) return;
    let live = true;
    native<GitInfo>("git_info", { root })
      .then((i) => live && i?.branch && setBranchOf((b) => ({ ...b, [root]: i.branch })))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [code, root, thread?.id]);
  // Auto-compact: a Claude Code session compacts itself once context passes the chosen level.
  const autoCompacted = useRef<Record<string, string>>({});
  // Auto-fix: watch the pull request of each session that has it on and, when
  // its checks fail, queue the failures as a message to that session.
  useEffect(() => {
    const check = async () => {
      for (const t of ref.current.threads) {
        if (!t.autoFix?.on || !t.root) continue;
        const info = await native<GitInfo>("git_info", { root: t.root }).catch(() => null);
        const pr = info?.pr;
        if (!pr) continue;
        if (pr.state !== "OPEN") {
          modifyThread(t.id, (x) => ({ ...x, autoFix: undefined }));
          notify(`Auto-fix is off: #${pr.number} is ${pr.state.toLowerCase()}`);
          continue;
        }
        const auto0 = t.autoFix;
        const seen = pr.comments ?? 0;
        // New review comments since Auto-fix started (or last sent): send them.
        if (auto0.comments === undefined) {
          modifyThread(t.id, (x) => (x.autoFix ? { ...x, autoFix: { ...x.autoFix, comments: seen } } : x));
        } else if (seen > auto0.comments && !jobs.current[t.id] && !queued[t.id]?.length) {
          const notes = await native<string>("git_pr_feedback", { root: t.root, kind: "comments" }).catch(() => "");
          modifyThread(t.id, (x) => (x.autoFix ? { ...x, autoFix: { ...x.autoFix, comments: seen } } : x));
          if (notes) {
            notify(`New review comments on #${pr.number}. Auto-fix is sending them to “${t.title}”.`);
            setQueued((q) => ({
              ...q,
              [t.id]: [
                ...(q[t.id] ?? []),
                {
                  id: uid(),
                  role: "user",
                  at: Date.now(),
                  content: `Auto-fix: there are new review comments on pull request #${pr.number}. Address the ones you haven't yet, using the attached comments, then commit and push.`,
                  files: [{ name: `pr-${pr.number}-review-comments.md`, content: notes }],
                },
              ],
            }));
            continue;
          }
        }
        const { failed, pending } = pr.checks;
        if (pending || !failed) continue;
        const text = await native<string>("git_pr_feedback", { root: t.root, kind: "checks" }).catch(() => "");
        if (!text) continue;
        // The same failures once only; a new run that fails again counts as a new try.
        const mark = text.replace(/https:\S+/g, "").slice(0, 2000);
        const auto = t.autoFix;
        if (auto.last === mark || jobs.current[t.id] || queued[t.id]?.length) continue;
        if (auto.tries >= 3) {
          modifyThread(t.id, (x) => ({ ...x, autoFix: undefined }));
          notify(`Auto-fix stopped after 3 tries on #${pr.number}. Have a look at the checks.`);
          continue;
        }
        modifyThread(t.id, (x) => ({
          ...x,
          autoFix: { ...auto, ...x.autoFix, on: true, tries: auto.tries + 1, last: mark },
        }));
        notify(`Checks failed on #${pr.number}. Auto-fix is sending the failures to “${t.title}”.`);
        setQueued((q) => ({
          ...q,
          [t.id]: [
            ...(q[t.id] ?? []),
            {
              id: uid(),
              role: "user",
              at: Date.now(),
              content: `Auto-fix: the checks on pull request #${pr.number} failed. Fix them using the attached failures, then commit and push the fix.`,
              files: [{ name: `pr-${pr.number}-failing-checks.md`, content: text }],
            },
          ],
        }));
      }
    };
    const timer = window.setInterval(check, 60_000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queued]);
  /** A reply cut off partway (stopped, interrupted or failed mid-stream). */
  const cutOff = (m?: Message) => !!m && m.role === "assistant" && !!m.error && !!m.content.trim() && !m.calls?.length;
  const rate = (threadId: string, messageId: string, value?: "up" | "down", note?: string) =>
    modifyThread(threadId, (t) => ({
      ...t,
      messages: t.messages.map((m) =>
        m.id === messageId
          ? { ...m, feedback: value, feedbackNote: value === "down" ? note || undefined : undefined }
          : m,
      ),
    }));
  /** Regenerates the last reply on another model, like Claude's "Retry with". */
  /** Earlier versions handed from a retry to the reply that replaces it. */
  const priorAlts = useRef<Record<string, Message["alts"]>>({});
  const snapshot = ({ id: _id, alts: _a, altAt: _at, ...rest }: Message) => rest;
  const keepVersions = (threadId: string, last?: Message) => {
    if (!last || last.role !== "assistant" || !last.content.trim()) return;
    const all = last.alts?.length ? [...last.alts] : [];
    if (all.length) all[last.altAt ?? all.length - 1] = snapshot(last);
    else all.push(snapshot(last));
    priorAlts.current[threadId] = all;
  };
  /**
   * Switch a message to another version. A reply swaps only itself; an edited
   * prompt swaps the whole branch after it, like Claude.
   */
  const showVersion = (threadId: string, messageId: string, to: number) =>
    modifyThread(threadId, (v) => {
      const at = v.messages.findIndex((m) => m.id === messageId);
      const m = v.messages[at];
      if (at < 0 || !m.alts?.[to]) return v;
      const branch = m.role === "user";
      const alts = [...m.alts];
      alts[m.altAt ?? alts.length - 1] = {
        ...snapshot(m),
        ...(branch ? { tail: v.messages.slice(at + 1) } : {}),
      };
      const { tail, ...pick } = alts[to];
      return {
        ...v,
        messages: [
          ...v.messages.slice(0, at),
          { ...pick, id: m.id, alts, altAt: to },
          ...(branch ? (tail ?? []) : v.messages.slice(at + 1)),
        ],
      };
    });
  const retryWith = (other: string) => {
    if (!thread || busy) return;
    keepVersions(thread.id, thread.messages.at(-1));
    const t = { ...thread, messages: thread.messages.slice(0, -1) };
    modifyThread(t.id, () => t);
    void generate(t, p.id, other);
  };
  const retry = () => {
    if (!thread || busy || (!model && !harnessAccount)) return;
    const last = thread.messages.at(-1);
    const t = { ...thread, messages: thread.messages.slice(0, -1) };
    // Like Claude, a reply that stopped partway continues instead of starting over.
    if (cutOff(last)) return void generate(t, undefined, undefined, last);
    keepVersions(t.id, last);
    modifyThread(t.id, () => t);
    void generate(t);
  };
  /** Edit an earlier message: later messages are dropped and the reply is regenerated. */
  /** The edited prompt keeps the old wording and its replies as an earlier branch. */
  const editedVersion = (messages: Message[], at: number, text: string): Message => {
    const m = messages[at];
    if (m.content === text) return m;
    const all = m.alts?.length ? [...m.alts] : [];
    const old = { ...snapshot(m), tail: messages.slice(at + 1) };
    if (all.length) all[m.altAt ?? all.length - 1] = old;
    else all.push(old);
    const { feedback: _f, feedbackNote: _n, ...rest } = snapshot(m);
    return {
      ...rest,
      id: m.id,
      content: text,
      alts: [...all, {} as NonNullable<Message["alts"]>[number]],
      altAt: all.length,
    };
  };
  const saveEdit = () => {
    if (!thread || !editing || busy || !editing.text.trim()) return;
    const at = thread.messages.findIndex((m) => m.id === editing.id);
    if (at < 0) return;
    const t = {
      ...thread,
      messages: [...thread.messages.slice(0, at), editedVersion(thread.messages, at, editing.text.trim())],
    };
    setEditing(null);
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
  /** Send to a session that isn't the main one (split view). */
  const sendTo = (t: Thread, text: string) => {
    if (running[t.id] || (!model && !harnessAccount)) return;
    const next: Thread = {
      ...t,
      at: Date.now(),
      messages: [...t.messages, { id: uid(), role: "user", content: text }],
    };
    modifyThread(t.id, () => next);
    void generate(next);
  };
  /** Connector approvals still waiting in a chat that is being stopped. */
  const denyWaiting = (tid: string) => {
    for (const [id, w] of Object.entries(connectorWaits.current))
      if (w.tid === tid) {
        delete connectorWaits.current[id];
        w.resolve({ allow: false, stopped: true });
      }
    setPermissions((v) => ({ ...v, [tid]: [] }));
  };
  // When each running session started, for Background tasks.
  const runSince = useRef<Record<string, number>>({});
  for (const id of Object.keys(running)) runSince.current[id] ??= Date.now();
  for (const id of Object.keys(runSince.current)) if (!running[id]) delete runSince.current[id];
  /** Side chat: ask a side question with this session's context; the answer isn't added to the conversation. */
  const sideChat = () => {
    setDraft("/btw ");
    focusDraft(0);
  };
  const stopThread = (id: string) => {
    const job = jobs.current[id];
    if (job && ref.current.threads.some((thread) => thread.id === id && (thread.duo || thread.duoTask)))
      stoppedCompanionRuns.current.add(job);
    denyWaiting(id);
    if (job?.startsWith("cloud:")) return stopCloud(id);
    if (job)
      Promise.all([native("stop_run", { id: job }), native("stop_agent", { id: job })]).catch((e) => notify(String(e)));
  };
  const decideFor = async (tid: string, req: Approval, allow: boolean, input?: unknown, always?: boolean) => {
    // A connector tool in a chat waits here, not in an agent.
    const wait = connectorWaits.current[req.id];
    if (wait) {
      delete connectorWaits.current[req.id];
      wait.resolve({ allow, always });
      setPermissions((v) => ({ ...v, [tid]: (v[tid] || []).filter((x) => x.id !== req.id) }));
      return;
    }
    try {
      await native("agent_decision", {
        id: running[tid],
        request: req.id,
        allow,
        input: input ?? null,
      });
      setPermissions((v) => ({ ...v, [tid]: (v[tid] || []).filter((x) => x.id !== req.id) }));
    } catch (e) {
      notify(String(e));
    }
  };
  const stop = () => {
    // Like Claude Code, interrupting puts queued messages back in the composer.
    const waiting = thread ? queued[thread.id] : undefined;
    if (thread && waiting?.length) {
      setQueued((q) => ({ ...q, [thread.id]: [] }));
      setDraft((d) => [...waiting.map((m) => m.content), d].filter(Boolean).join("\n\n"));
      setFiles((f) => [...waiting.flatMap((m) => m.files ?? []), ...f]);
    }
    if (thread) denyWaiting(thread.id);
    if (thread && running[thread.id]?.startsWith("cloud:")) return stopCloud(thread.id);
    if (thread && running[thread.id])
      Promise.all([
        native("stop_run", { id: running[thread.id] }),
        native("stop_agent", { id: running[thread.id] }),
      ]).catch((e) => notify(String(e)));
  };
  const [remoteFor, setRemoteFor] = useState<string | null>(null);
  const phone = useRemoteControl({
    // The companion's conversation, with Ditto's own prompts in it, stays on this Mac.
    threads: s.threads.filter((t) => !t.duo),
    all: !!s.settings.remoteAll,
    running,
    permissions,
    notify,
    act: (a) => {
      if (a.kind === "send")
        // Joins the session's queue, which sends it as soon as the session is free.
        setQueued((q) => ({
          ...q,
          [a.thread]: [...(q[a.thread] ?? []), { id: uid(), role: "user", content: a.text, at: Date.now() }],
        }));
      else if (a.kind === "decide") {
        const req = (permissions[a.thread] ?? []).find((v) => v.id === a.request);
        if (req) void decideFor(a.thread, req, a.allow);
      } else stopThread(a.thread);
    },
  });
  // Cloud sessions: the agent runs on your server or in a Codespace; Ditto
  // starts each turn there and reads its events back while it works.
  const [envTarget, setEnvTarget] = useState<CloudTarget | null>(null);
  const cloudPolls = useRef<Record<string, boolean>>({});
  const cloudTurn = async (t: Thread) => {
    const c = t.cloud!;
    const prompt = [...t.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    const mid = uid();
    jobs.current[t.id] = "cloud:" + t.id;
    setRunning({ ...jobs.current });
    modifyThread(t.id, (v) => ({
      ...v,
      at: Date.now(),
      messages: [...v.messages, { id: mid, role: "assistant", content: "", activity: [], at: Date.now() }],
    }));
    try {
      await native("cloud_start", {
        target: { kind: c.kind, name: c.name },
        start: { id: t.id, agent: c.agent, dir: c.dir, repo: c.repo, prompt, session: c.session ?? null, model: null },
      });
      modifyThread(t.id, (v) => (v.cloud ? { ...v, cloud: { ...v.cloud, active: true } } : v));
    } catch (e) {
      delete jobs.current[t.id];
      setRunning({ ...jobs.current });
      modifyThread(t.id, (v) => ({
        ...v,
        messages: v.messages.map((m) => (m.id === mid ? { ...m, error: String(e).replace(/^Error: /, "") } : m)),
      }));
    }
  };
  const pollCloud = async (t: Thread) => {
    const c = t.cloud;
    if (!c || cloudPolls.current[t.id]) return;
    cloudPolls.current[t.id] = true;
    try {
      const p = await native<{ lines: string[]; offset: number; running: boolean; exit: number | null; error: string }>(
        "cloud_poll",
        { target: { kind: c.kind, name: c.name }, id: t.id, offset: c.offset },
      );
      const done = p.exit !== null && !p.running;
      modifyThread(t.id, (v) => {
        if (!v.cloud) return v;
        const at = v.messages.map((m) => m.role).lastIndexOf("assistant");
        const last = v.messages[at];
        const turn = readEvents(v.cloud.agent, p.lines, {
          text: last?.content ?? "",
          steps: last?.activity ?? [],
          session: v.cloud.session,
        });
        const failed = done && p.exit !== 0 && (!turn.text || turn.error);
        const messages =
          at < 0
            ? v.messages
            : v.messages.map((m, i) =>
                i === at
                  ? {
                      ...m,
                      content: turn.text,
                      activity: turn.steps,
                      ...(failed
                        ? {
                            error:
                              turn.error ||
                              p.error ||
                              (p.exit === 130 ? "Stopped." : `The agent stopped (exit ${p.exit}).`),
                          }
                        : {}),
                    }
                  : m,
              );
        return {
          ...v,
          messages,
          cloud: { ...v.cloud, offset: p.offset, session: turn.session, active: !done },
        };
      });
      if (done) {
        delete jobs.current[t.id];
        setRunning({ ...jobs.current });
        if (ref.current.active !== t.id) modifyThread(t.id, (v) => ({ ...v, unread: true }));
      }
    } catch {
      // Unreachable for now (asleep, offline): the agent keeps working; try again next time.
    } finally {
      delete cloudPolls.current[t.id];
    }
  };
  useEffect(() => {
    const tick = () => {
      for (const t of ref.current.threads)
        if (t.cloud?.active) {
          // After a restart the turn is still running there.
          if (!jobs.current[t.id]) {
            jobs.current[t.id] = "cloud:" + t.id;
            setRunning({ ...jobs.current });
          }
          void pollCloud(t);
        }
    };
    tick();
    const timer = window.setInterval(tick, 3000);
    return () => clearInterval(timer);
  }, []);
  const stopCloud = (tid: string) => {
    const c = ref.current.threads.find((v) => v.id === tid)?.cloud;
    if (c)
      native("cloud_stop", { target: { kind: c.kind, name: c.name }, id: tid }).catch((e) =>
        notify(String(e).replace(/^Error: /, "")),
      );
  };
  /** Deleting a cloud session also removes its folder (log, prompt, any clone) on the machine. */
  const forgetCloud = (ids: string[]) => {
    for (const t of ref.current.threads)
      if (ids.includes(t.id) && t.cloud)
        native("cloud_forget", { target: { kind: t.cloud.kind, name: t.cloud.name }, id: t.id }).catch((e) =>
          notify(`Couldn't clean up on ${t.cloud?.label || t.cloud?.name}: ${String(e).replace(/^Error: /, "")}`),
        );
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
      schedules: a.schedules.map((v) => (v.id === sc.id ? { ...v, next: Date.now() + v.interval * 60000 } : v)),
    }));
    void generate(t, sc.provider, sc.model);
  };
  // ── The companion: a proactive agent with your pet's face (see duo.ts). ──
  const patchDuo = (fn: (d: Duo) => Duo) => update((a) => (a.duo ? { ...a, duo: fn(a.duo) } : a));
  /** Its conversation, or one of its channels', made the first time it's needed. */
  const duoThreadFor = (channel = "main"): Thread => {
    const a = ref.current;
    const found = a.threads.find((t) => t.duo === channel);
    if (found) return found;
    const t: Thread = {
      id: uid(),
      title:
        channel === "main"
          ? (a.duo?.name ?? "Companion")
          : "#" + (a.duo?.channels.find((c) => c.id === channel)?.name ?? "channel"),
      mode: "chat",
      root: "",
      at: Date.now(),
      messages: [],
      duo: channel,
    };
    update((x) => ({
      ...x,
      threads: [t, ...x.threads],
      duo: x.duo && channel === "main" ? { ...x.duo, thread: t.id } : x.duo,
    }));
    return t;
  };
  /** Resolves once a session's turn, web steps included, has ended. */
  const idle = (id: string) =>
    new Promise<void>((resolve) => {
      let calm = 0;
      const tick = () => {
        calm = jobs.current[id] ? 0 : calm + 1;
        if (calm >= 3) resolve();
        else window.setTimeout(tick, 120);
      };
      tick();
    });
  const duoChannelOf = (threadId: string) => {
    const c = ref.current.threads.find((t) => t.id === threadId)?.duo;
    return c && c !== "main" ? c : undefined;
  };
  type CompanionReply = { kind: "reply"; text: string } | { kind: "quiet" | "failed" };
  const duoTurns = useRef(new Map<string, Promise<CompanionReply>>());
  /** Keep each channel's turns in order, including applying the reply's updates to tasks and approvals. */
  const duoTurn = (text: string, opts: { channel?: string; hidden?: boolean } = {}): Promise<CompanionReply> => {
    const channel = opts.channel ?? "main";
    const previous = duoTurns.current.get(channel);
    const run = () => runDuoTurn(text, channel, opts.hidden);
    const turn = previous ? previous.then(run, run) : run();
    duoTurns.current.set(channel, turn);
    const remove = () => {
      if (duoTurns.current.get(channel) === turn) duoTurns.current.delete(channel);
    };
    void turn.then(remove, remove);
    return turn;
  };
  const runDuoTurn = async (text: string, channel: string, hidden?: boolean): Promise<CompanionReply> => {
    const a = ref.current;
    if (!a.duo) return { kind: "failed" };
    const model = companionModel(a);
    if (!model.id) {
      if (!hidden) {
        notify("Choose a model for " + a.duo.name + " first.");
        settings("Providers");
      }
      return { kind: "failed" };
    }
    let t = duoThreadFor(channel);
    if (jobs.current[t.id]) await idle(t.id);
    t = ref.current.threads.find((v) => v.id === t.id) ?? t;
    const msg: Message = { id: uid(), role: "user", content: text, ...(hidden ? { hidden: true } : {}) };
    const next: Thread = { ...t, messages: [...t.messages, msg], at: Date.now() };
    update((x) => ({
      ...x,
      threads: x.threads.map((v) => (v.id === t.id ? next : v)),
      // Writing to it is what keeps check-ins going.
      duo: x.duo && !hidden ? { ...x.duo, lastSeen: Date.now(), pauseNoted: false } : x.duo,
    }));
    await generate(next, model.provider, model.id);
    await idle(t.id);
    return duoAfter(t.id, msg);
  };
  /** Turn the tags in the companion's reply into tasks, approvals, notes and sessions. */
  const duoAfter = (threadId: string, asked: Message): CompanionReply => {
    const a = ref.current;
    const { duo, threads } = a;
    const th = threads.find((thread) => thread.id === threadId);
    if (!duo || !th) return { kind: "failed" };
    const index = th.messages.findIndex((message) => message.id === asked.id);
    if (index < 0) return { kind: "failed" };
    const next = th.messages.findIndex((message, offset) => offset > index && message.role === "user");
    const reply = th.messages
      .slice(index + 1, next < 0 ? undefined : next)
      .findLast((message) => message.role === "assistant");
    if (!reply || reply.error) return { kind: "failed" };
    const parsed = parseDuo(reply.content);
    const routine = !!asked.hidden && /^\[check-in\]/.test(asked.content);
    // A check-in with nothing new leaves no trace, like a colleague who doesn't interrupt.
    if (
      routine &&
      !parsed.tasks.length &&
      !parsed.asks.length &&
      !parsed.notes.length &&
      !parsed.code.length &&
      !parsed.done.length &&
      new RegExp("^\\W*" + NOTHING + "\\W*$", "i").test(parsed.text || NOTHING)
    ) {
      const exchange = new Set(th.messages.slice(index, next < 0 ? undefined : next).map((message) => message.id));
      modifyThread(threadId, (v) => ({
        ...v,
        messages: v.messages.filter((m) => !exchange.has(m.id)),
      }));
      return { kind: "quiet" };
    }
    const now = Date.now();
    const source = asked.hidden ? (/^\[(check-in|briefing)\]/.exec(asked.content)?.[1] ?? "companion") : "chat";
    const open = new Set(
      duo.tasks.filter((t) => !["done", "dismissed"].includes(t.status)).map((t) => t.title.toLowerCase()),
    );
    const tasks: Duo["tasks"] = [];
    const approvals: Duo["approvals"] = [];
    const approved: Duo["approvals"] = [];
    const coding: { title: string; prompt: string; project: string }[] = [];
    const addTask = (title: string, detail: string, status: Duo["tasks"][number]["status"], important = false) => {
      if (open.has(title.toLowerCase())) return;
      open.add(title.toLowerCase());
      tasks.push({ id: uid(), title, detail, status, important, source, at: now, updated: now, message: reply.id });
    };
    for (const t of parsed.tasks) addTask(t.title, t.detail, "suggested", t.important);
    const describe = (ask: DuoAsk) =>
      [ask.app && "Through " + ask.app, ask.to && "To " + ask.to, ask.content].filter(Boolean).join("\n\n");
    const take = (ask: DuoAsk, project?: string) => {
      const rule = ruleFor(duo, ask.action);
      const card = {
        id: uid(),
        ...ask,
        ...(project ? { app: project } : {}),
        at: now,
        thread: threadId,
        message: reply.id,
      };
      if (rule === "auto") approved.push({ ...card, status: "approved" });
      else if (rule === "ask") approvals.push({ ...card, status: "pending" });
      else addTask(ask.title, describe(ask), rule === "wait" ? "waiting" : "yours");
    };
    for (const ask of parsed.asks) take(ask);
    for (const c of parsed.code) {
      const project = findProject(a.projects, c.project);
      if (!project) {
        addTask(
          c.title,
          c.prompt + (c.project ? `\n\n(Project “${c.project}” isn't open in Ditto.)` : ""),
          "suggested",
        );
        continue;
      }
      take({ action: "code", title: c.title, content: c.prompt, app: project }, project);
    }
    for (const card of approved)
      if (card.action === "code") coding.push({ title: card.title, prompt: card.content, project: card.app! });
    const finished = parsed.done
      .map((d) => ({ task: findTask(duo.tasks, d.task), result: d.result }))
      .filter((d) => d.task);
    // A task turn that ended without the done tag: a question means it needs you, otherwise it's done.
    const worked = /^\[task\][^\n]*\(id ([0-9a-f]{8})\)/.exec(asked.content)?.[1];
    const untagged =
      worked && !finished.some((d) => d.task!.id.startsWith(worked)) ? findTask(duo.tasks, worked) : undefined;
    const asksBack = /\?\s*$/.test(parsed.text) || approvals.length > 0;
    update((x) => {
      if (!x.duo) return x;
      const doneIds = new Map(finished.map((d) => [d.task!.id, d.result]));
      return {
        ...x,
        duo: {
          ...x.duo,
          tasks: [
            ...x.duo.tasks.map((t) =>
              doneIds.has(t.id) && t.status !== "dismissed"
                ? { ...t, status: "done" as const, result: doneIds.get(t.id) || t.result, updated: now }
                : t.id === untagged?.id && t.status === "working"
                  ? {
                      ...t,
                      status: asksBack ? ("yours" as const) : ("done" as const),
                      result: parsed.text || t.result,
                      updated: now,
                    }
                  : t,
            ),
            ...tasks,
          ],
          approvals: [...x.duo.approvals, ...approved, ...approvals],
          notes: [...x.duo.notes, ...parsed.notes.filter((n) => !x.duo!.notes.includes(n))],
        },
      };
    });
    for (const c of coding) duoCodingSession(c.title, c.prompt, c.project);
    for (const card of approved)
      if (card.action !== "code")
        void duoTurn(
          `[approved] ${card.title}\n${describe(card)}\nYour rules allow this plan. Prepare the exact connector request for review.`,
          {
            hidden: true,
            channel: duoChannelOf(threadId),
          },
        );
    // While you're elsewhere, what it found reaches you.
    const elsewhere = pageRef.current !== "duo" || !document.hasFocus();
    const said = parsed.text.replace(/\s+/g, " ").slice(0, 160);
    if (asked.hidden && elsewhere && (said || tasks.length || approvals.length)) {
      if (approvals.length)
        systemNotice("approval", duo.name + " needs your OK", approvals.map((v) => v.title).join(", "));
      else systemNotice("done", duo.name, said || tasks.map((v) => v.title).join(", "));
      if (pageRef.current !== "duo")
        notify(duo.name + ": " + (said || "has " + (tasks.length + approvals.length) + " new for you"), {
          label: "Open",
          run: () => nav("duo"),
        });
    }
    return {
      kind: "reply",
      text:
        parsed.text ||
        (approvals.length ? "I need your OK first: " + approvals.map((v) => v.title).join(", ") + "." : "") ||
        (tasks.length ? "I added " + tasks.map((v) => v.title).join(", ") + " to your tasks." : "Done."),
    };
  };
  /** A coding session the companion starts in one of your projects; its task follows the session. */
  const duoCodingSession = (title: string, prompt: string, project: string, taskId?: string) => {
    const a = ref.current;
    if (!a.projects.includes(project)) {
      notify("Open the selected project in Ditto before starting a coding session.");
      return;
    }
    if (taskId && !a.duo?.tasks.some((task) => task.id === taskId && !["dismissed", "working"].includes(task.status)))
      return;
    const id = taskId ?? uid();
    const t: Thread = {
      id: uid(),
      title,
      mode: "code",
      root: project,
      engine: a.settings.engine,
      at: Date.now(),
      messages: [{ id: uid(), role: "user", content: prompt }],
      duoTask: id,
    };
    update((x) => ({
      ...x,
      threads: [t, ...x.threads],
      duo: x.duo
        ? {
            ...x.duo,
            tasks: taskId
              ? x.duo.tasks.map((v) =>
                  v.id === taskId ? { ...v, status: "working" as const, session: t.id, updated: Date.now() } : v,
                )
              : [
                  ...x.duo.tasks,
                  {
                    id,
                    title,
                    detail: prompt,
                    status: "working" as const,
                    source: "companion",
                    at: Date.now(),
                    updated: Date.now(),
                    session: t.id,
                  },
                ],
          }
        : x.duo,
    }));
    void generate(t);
  };
  function finishCompanionCode(threadId: string, taskId: string) {
    const thread = ref.current.threads.find((v) => v.id === threadId);
    const task = ref.current.duo?.tasks.find(
      (v) => v.id === taskId && v.session === threadId && v.status === "working",
    );
    if (!thread || !task) return;
    const last = thread.messages.findLast((m) => m.role === "assistant");
    if (!last?.error && pending(thread).length) return;
    const failed = !last?.content.trim() || !!last.error;
    patchDuo((d) => ({
      ...d,
      tasks: d.tasks.map((v) =>
        v.id === taskId
          ? {
              ...v,
              status: failed ? ("yours" as const) : ("done" as const),
              result: failed
                ? "The session needs you: " + (last?.error ?? "it stopped.")
                : last!.content.slice(0, 1200),
              updated: Date.now(),
            }
          : v,
      ),
    }));
    const name = ref.current.duo?.name ?? "Your companion";
    systemNotice(
      failed ? "error" : "done",
      task.title,
      failed ? name + "'s session needs you." : name + "'s session finished.",
    );
  }
  const duoStartTask = (id: string) => {
    const task = ref.current.duo?.tasks.find((t) => t.id === id);
    if (!task || task.status === "dismissed" || task.status === "working") return;
    patchDuo((d) => ({
      ...d,
      tasks: d.tasks.map((t) =>
        t.id === id
          ? {
              ...t,
              status: "working" as const,
              updated: Date.now(),
              ...(t.every ? { next: Date.now() + t.every * 60000 } : {}),
            }
          : t,
      ),
    }));
    const ref8 = id.slice(0, 8);
    void duoTurn(
      `[task] Work on this task now (id ${ref8}): ${task.title}${task.detail ? "\n" + task.detail : ""}\nWhen it's finished, include <duo-done task="${ref8}">what you did and the result</duo-done>. If you need something from them first, ask.`,
      { hidden: true },
    ).then((reply) => {
      if (reply.kind !== "failed") return;
      patchDuo((d) => ({
        ...d,
        tasks: d.tasks.map((t) =>
          t.id === id && t.status === "working"
            ? { ...t, status: "todo", result: "The task couldn’t finish. You can try again.", updated: Date.now() }
            : t,
        ),
      }));
    });
  };
  const duoAddTask = (title: string, every: number) => {
    const id = uid();
    patchDuo((d) => ({
      ...d,
      lastSeen: Date.now(),
      tasks: [
        ...d.tasks,
        {
          id,
          title,
          status: "todo" as const,
          source: "you",
          at: Date.now(),
          updated: Date.now(),
          ...(every ? { every, next: Date.now() + every * 60000 } : {}),
        },
      ],
    }));
    duoStartTask(id);
  };
  const duoDecide = (id: string, yes: boolean, content?: string) => {
    const card = ref.current.duo?.approvals.find((v) => v.id === id);
    if (!card || card.status !== "pending" || (yes && content !== undefined && !content.trim())) return;
    patchDuo((d) => ({
      ...d,
      approvals: d.approvals.map((v) =>
        v.id === id
          ? {
              ...v,
              status: yes ? ("approved" as const) : ("declined" as const),
              ...(content !== undefined ? { content } : {}),
            }
          : v,
      ),
    }));
    if (yes && card.action === "code") return duoCodingSession(card.title, content ?? card.content, card.app ?? "");
    if (yes)
      void duoTurn(
        `[approved] ${card.title}\n${card.app ? "App: " + card.app + "\n" : ""}${card.to ? "Recipient: " + card.to + "\n" : ""}${content ?? card.content}\nPrepare the exact connector request for review. This approves the plan, not a connector call.`,
        { hidden: true, channel: duoChannelOf(card.thread) },
      );
    // A decline is noted for next time without spending a turn.
    else
      modifyThread(card.thread, (v) => ({
        ...v,
        messages: [
          ...v.messages,
          { id: uid(), role: "user", content: `[declined] ${card.title}. Don't do it.`, hidden: true },
        ],
      }));
  };
  const duoBusy = useRef(false);
  const retryCompanionCheckAt = useRef(0);
  /** The companion's own schedule: morning briefing, check-ins, repeating tasks, the pause note. */
  const duoTick = async (force?: "check-in") => {
    const d = ref.current.duo;
    if (!d || duoBusy.current) return;
    if (!companionModel(ref.current).id) {
      if (force) notify("Choose a model for " + d.name + " first.");
      return;
    }
    const what = force ?? (Date.now() >= retryCompanionCheckAt.current ? due(d) : null);
    duoBusy.current = true;
    try {
      if (!force) for (const t of dueTasks(d)) duoStartTask(t.id);
      if (what === "pause-notice") {
        const t = duoThreadFor();
        patchDuo((x) => ({ ...x, pauseNoted: true }));
        modifyThread(t.id, (v) => ({
          ...v,
          messages: [...v.messages, { id: uid(), role: "assistant", content: pauseNote() }],
        }));
      } else if (what) {
        const now = new Date();
        const said = await duoTurn(
          what === "briefing"
            ? `[briefing] Good morning. It's ${now.toLocaleString()}. Give today's briefing.`
            : `[check-in] It's ${now.toLocaleString()}. Have a look.`,
          { hidden: true },
        );
        if (said.kind === "failed") retryCompanionCheckAt.current = Date.now() + 5 * 60_000;
        else {
          retryCompanionCheckAt.current = 0;
          patchDuo((x) => ({
            ...x,
            lastCheck: now.getTime(),
            ...(what === "briefing" ? { briefed: today(now.getTime()) } : {}),
          }));
        }
        // Asked to look now, it says so even when there's nothing to tell.
        if (force && said.kind === "quiet") notify(d.name + " looked: nothing needs you right now.");
        if (force && said.kind === "failed") notify(d.name + " couldn’t complete the check-in.");
      }
    } finally {
      duoBusy.current = false;
    }
  };
  const duoTickRef = useRef(duoTick);
  duoTickRef.current = duoTick;
  const pageRef = useRef(page);
  pageRef.current = page;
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
      title: titleFrom(text),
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
    if (windowSession) return;
    const timer = window.setInterval(() => {
      for (const sc of ref.current.schedules) if (sc.active && sc.next <= Date.now()) scheduleRef.current(sc);
      void duoTickRef.current();
    }, 5000);
    return () => clearInterval(timer);
  }, []);
  const shortcuts = useRef<(v: string) => void>(() => {});
  shortcuts.current = (v) => {
    if (v === "duo-call") {
      if (document.querySelector("dialog[open]")) return;
      nav("duo");
      if (ref.current.duo) setDuoCalling(true);
      return;
    }
    if (v === "settings") settings();
    else if (v === "new") newChat();
    else if (v === "search") nav("search");
    // Claude's menu bar: Go → Chat, Code and Projects.
    else if (v === "go-chat") setMode("chat");
    else if (v === "go-code") setMode("code");
    else if (v === "go-projects") nav("projects");
    else if (v === "sidebar") setSidebar((b) => !b);
    else if (v === "project") void addProject();
    else if (v === "close-session") {
      if (windowSession) void getCurrentWindow().close();
      else if (thread) newChat(thread.mode, thread.root);
    } else if (v === "shortcuts") setDialog("shortcuts");
    else if (v === "attach") void upload();
    else if (v === "close-split") setSplit(null);
    else if (v === "transcript-view") {
      const order = ["normal", "focus", "thinking", "verbose"] as const;
      const next = order[(order.indexOf(s.settings.transcriptView) + 1) % order.length];
      patch({ transcriptView: next });
      notify("Transcript view: " + next[0].toUpperCase() + next.slice(1));
    } else if (v === "stop") {
      if (busy) stop();
    } else if (v === "next-session" || v === "previous-session") {
      const list = [...sidebarRecent.filter((t) => t.pinned), ...sidebarRecent.filter((t) => !t.pinned)];
      if (!list.length) return;
      const at = list.findIndex((t) => t.id === thread?.id);
      const step = v === "next-session" ? 1 : -1;
      go(list[(at + step + list.length) % list.length] ?? list[0]);
    } else if (v === "permission-menu" || v === "model-menu" || v === "effort-menu") {
      const el = document.querySelector(v === "permission-menu" ? "[data-menu=permissions]" : "[data-menu=model]");
      if (v === "permission-menu") {
        if ((claudeEngine || engine === "ditto") && el) permissionMenu(anchorAbove(el));
        else setDialog("permissions");
      } else if (engine !== "direct" && el) (v === "model-menu" ? modelMenu : effortMenu)(anchorAbove(el));
      else if (v === "model-menu") chooseModel();
    } else if (v === "terminal") {
      if (root && claudeCode) setInspector((x) => (x === "terminal" ? null : "terminal"));
      else if (root) setTerminalOpen((b) => !b);
    } else if (v === "changes") setInspector((x) => (x === "diff" ? null : "diff"));
    else if (v === "browser") setInspector((x) => (x === "browser" ? null : "browser"));
    else if (v === "files") setInspector((x) => (x === "files" ? null : "files"));
    else if (v === "side-chat") {
      if (thread?.messages.length) sideChat();
      else notify("Start a session before opening a side chat");
    } else if (v === "close-pane") {
      if (inspector) setInspector(null);
      else if (terminalOpen) setTerminalOpen(false);
    }
  };
  useEffect(() => {
    const off = desktop
      ? listen<{ id: string; to: string }>("menu-action", (e) => {
          if (e.payload.to === getCurrentWindow().label) shortcuts.current(e.payload.id);
        })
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
      if (action && !ref.current.settings.disabledShortcuts?.includes(action)) {
        e.preventDefault();
        shortcuts.current(action);
      }
    };
    // Claude Desktop shortcuts that are not in the native menu.
    const more = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      // Keys typed in the terminal belong to the shell (Esc, Ctrl+O, Ctrl+Tab,
      // arrows …); only Cmd shortcuts and Ctrl+` still reach the app.
      if (
        (e.target as HTMLElement | null)?.closest?.(".terminal-output") &&
        !e.metaKey &&
        !(e.ctrlKey && e.code === "Backquote")
      )
        return;
      const mod = e.metaKey || (!isMac && e.ctrlKey);
      const k = e.key.toLowerCase();
      const action =
        isMac && e.ctrlKey && e.metaKey && !e.altKey && !e.shiftKey && !e.repeat && e.code === "KeyT"
          ? "duo-call"
          : mod && !e.shiftKey && e.key === "/"
            ? "shortcuts"
            : mod && e.shiftKey && e.code === "BracketRight"
              ? "next-session"
              : mod && e.shiftKey && e.code === "BracketLeft"
                ? "previous-session"
                : e.ctrlKey && e.key === "Tab"
                  ? e.shiftKey
                    ? "previous-session"
                    : "next-session"
                  : mod && !e.shiftKey && k === "u"
                    ? "attach"
                    : mod && e.shiftKey && k === "m"
                      ? "permission-menu"
                      : mod && e.shiftKey && k === "i"
                        ? "model-menu"
                        : mod && e.shiftKey && k === "e"
                          ? "effort-menu"
                          : mod && e.shiftKey && k === "d"
                            ? "changes"
                            : mod && e.shiftKey && k === "b"
                              ? "browser"
                              : mod && e.shiftKey && k === "f"
                                ? "files"
                                : mod && !e.shiftKey && e.code === "Semicolon"
                                  ? "side-chat"
                                  : (mod && !e.shiftKey && k === "j") || (e.ctrlKey && e.code === "Backquote")
                                    ? "terminal"
                                    : e.ctrlKey && !e.metaKey && k === "o"
                                      ? "transcript-view"
                                      : mod && e.key === "\\"
                                        ? "close-pane"
                                        : e.metaKey && e.ctrlKey && k === "w"
                                          ? "close-split"
                                          : !desktop && mod && !e.shiftKey && k === "w"
                                            ? "close-session"
                                            : e.key === "Escape" &&
                                                !document.querySelector("dialog[open], .menu, .slash-menu")
                                              ? "stop"
                                              : "";
      // Ctrl+Tab has its own switch in Settings, apart from ⌘⇧[ and ⌘⇧].
      const id = e.ctrlKey && e.key === "Tab" ? "cycle-sessions" : action;
      if (action && !ref.current.settings.disabledShortcuts?.includes(id)) {
        e.preventDefault();
        shortcuts.current(action);
      }
    };
    window.addEventListener("keydown", more);
    window.addEventListener("keydown", key);
    return () => {
      off?.then((f) => f());
      window.removeEventListener("keydown", key);
      window.removeEventListener("keydown", more);
    };
  }, []);
  const transcript = (t: Thread) =>
    "# " +
    t.title +
    "\n\n" +
    t.messages.map((m) => "## " + (m.role === "user" ? "You" : "Claude") + "\n\n" + m.content).join("\n\n");
  /** Copies a session into a new one; from a message, only up to and including it (Claude Code's Fork from here). */
  const forkThread = (t: Thread, upTo?: number) => {
    const copy: Thread = {
      ...t,
      id: uid(),
      title: t.title + " (fork)",
      at: Date.now(),
      pinned: false,
      unread: false,
      harnessSession: undefined,
      messages: t.messages.slice(0, upTo === undefined ? undefined : upTo + 1).map((m) => ({ ...m, id: uid() })),
    };
    update((a) => ({ ...a, threads: [copy, ...a.threads] }));
    go(copy);
  };
  /** Notify with an Undo that puts the sessions' sidebar state (and the sections) back as they are now. */
  const notifyUndo = (message: string, ids: string[]) => {
    const before = new Map(
      s.threads
        .filter((t) => ids.includes(t.id))
        .map((t) => [t.id, { archived: t.archived, pinned: t.pinned, done: t.done, section: t.section }]),
    );
    const sectionsBefore = s.sections;
    const wasOpen = s.active && ids.includes(s.active) ? s.active : null;
    notify(message, {
      label: "Undo",
      run: () => {
        update((a) => ({
          ...a,
          sections: sectionsBefore,
          threads: a.threads.map((t) => (before.has(t.id) ? { ...t, ...before.get(t.id) } : t)),
          active: wasOpen ?? a.active,
        }));
        if (wasOpen) setPage("home");
      },
    });
  };
  const archiveThread = (t: Thread) => {
    notifyUndo("Session archived", [t.id]);
    modifyThread(t.id, (v) => ({ ...v, archived: true, pinned: false }));
    if (s.active === t.id) newChat();
  };
  /** Right-click or "…" on a project folder in the sidebar. */
  const openProjectMenu = (path: string, anchor: MenuAnchor) =>
    setMenu({
      anchor,
      label: "Project options for " + leaf(path),
      items: [
        ...(mode === "chat"
          ? [
              { label: "New chat", icon: <MessageCircle />, onSelect: () => newChat("chat", path) },
              (s.settings.starredProjects ?? []).includes(path)
                ? {
                    label: "Unstar",
                    icon: <StarOff />,
                    onSelect: () =>
                      patch({ starredProjects: (s.settings.starredProjects ?? []).filter((v) => v !== path) }),
                  }
                : {
                    label: "Star",
                    icon: <Star />,
                    onSelect: () => patch({ starredProjects: [...(s.settings.starredProjects ?? []), path] }),
                  },
            ]
          : []),
        {
          label: mode === "chat" ? "New code session" : "New session",
          icon: mode === "chat" ? <Code2 /> : <Plus />,
          onSelect: () => newChat("code", path),
        },
        {
          label: "Edit instructions",
          icon: <Pencil />,
          onSelect: () => {
            openProject(path);
            void native<string | null>("read_file", { root: path, path: instructionsFile })
              .then((v) => {
                setInitialInstructions(v);
                setInstructions(v ?? "");
              })
              .catch((e) => notify(String(e)));
          },
        },
        ...(desktop
          ? ([
              {
                label: revealLabel,
                icon: <Folder />,
                onSelect: () => native("reveal_path", { path, app: "finder" }).catch((e) => notify(String(e))),
              },
              {
                label: "Open in Terminal",
                icon: <Terminal />,
                onSelect: () => native("reveal_path", { path, app: "terminal" }).catch((e) => notify(String(e))),
              },
            ] as MenuItem[])
          : []),
        "separator",
        {
          label: mode === "chat" ? "Remove project" : "Remove from sidebar",
          icon: <Trash2 />,
          danger: true,
          disabled: s.threads.some((t) => t.root === path && running[t.id]),
          onSelect: () => {
            setRemovingProject(path);
            setDialog("remove-project");
          },
        },
      ],
    });
  /** Take a project off the sidebar; its sessions are archived or deleted. */
  const removeProject = (path: string, sessions: "archive" | "delete") => {
    update((a) => {
      const gone = (t: Thread) => t.root === path;
      const activeGone = a.threads.some((t) => t.id === a.active && gone(t));
      return {
        ...a,
        active: activeGone ? null : a.active,
        projects: a.projects.filter((p) => p !== path),
        root: a.root === path ? (a.projects.find((p) => p !== path) ?? "") : a.root,
        threads:
          sessions === "delete"
            ? a.threads.filter((t) => !gone(t))
            : a.threads.map((t) => (gone(t) ? { ...t, archived: true, pinned: false } : t)),
      };
    });
    setDialog(null);
    notify(leaf(path) + " removed" + (sessions === "archive" ? "; its sessions are in Archived" : ""));
  };
  // Claude's scheduled page offers ready-made tasks; one click fills in the form.
  const scheduleStarters = [
    {
      name: "Morning news digest",
      prompt: "Give me a short digest of today's most important news, with one line on why each story matters.",
      interval: "1440",
      icon: <Newspaper />,
    },
    {
      name: "Weekly project summary",
      prompt: "Summarise what changed in my projects this week and list anything that still needs my attention.",
      interval: "10080",
      icon: <CalendarDays />,
    },
    {
      name: "Daily inbox check",
      prompt: "Check my inbox and list the messages that need a reply today, most urgent first.",
      interval: "1440",
      icon: <Inbox />,
    },
  ];
  const openSchedule = (v?: { name: string; prompt: string; interval: string }) => {
    if (!model) {
      settings("Providers");
      return;
    }
    if (v) {
      setSchedName(v.name);
      setSchedPrompt(v.prompt);
      setIntervalM(v.interval);
    }
    setDialog("schedule");
  };
  // Like Claude, a narrow window tucks the sidebar away, and widening it again brings it back.
  useEffect(() => {
    const q = window.matchMedia(narrowQuery);
    const change = () => setSidebar(!q.matches && !windowSession);
    q.addEventListener("change", change);
    return () => q.removeEventListener("change", change);
  }, [windowSession]);
  const chatCount = (n: number) => n + (n === 1 ? " chat" : " chats");
  const transcriptNames = { normal: "Normal", focus: "Focus", thinking: "Thinking", verbose: "Verbose" };
  const sessionItems = (t: Thread): MenuItem[] => [
    {
      // Claude's chats are starred; its Code sessions are pinned.
      label: t.mode === "chat" ? (t.pinned ? "Unstar" : "Star") : t.pinned ? "Unpin" : "Pin",
      icon: t.mode === "chat" ? t.pinned ? <StarOff /> : <Star /> : t.pinned ? <PinOff /> : <Pin />,
      onSelect: () => modifyThread(t.id, (v) => ({ ...v, pinned: !v.pinned })),
    },
    { label: "Rename", icon: <Pencil />, onSelect: () => startRename(t.id, "row") },
    {
      label: t.unread ? "Mark as read" : "Mark as unread",
      icon: <CircleDot />,
      onSelect: () => modifyThread(t.id, (v) => ({ ...v, unread: !v.unread })),
    },
    {
      label: t.done ? "Mark as not done" : "Mark as done",
      icon: t.done ? <CircleDot /> : <CheckCircle2 />,
      onSelect: () => {
        if (!t.done) notifyUndo("Marked as done", [t.id]);
        modifyThread(t.id, (v) => ({ ...v, done: !v.done, pinned: v.done ? v.pinned : false }));
      },
    },
    { label: "Move to section", icon: <FolderInput />, items: moveItems([t.id], t.section) },
    // A chat can join a project later and then reads its files; code sessions keep the folder they started in.
    ...(t.mode === "chat" && s.projects.length
      ? [
          {
            label: t.root ? "Change project" : "Add to project",
            icon: <Folder />,
            items: [
              ...s.projects.map((p) => ({
                label: leaf(p),
                checked: t.root === p,
                onSelect: () => {
                  modifyThread(t.id, (v) => ({ ...v, root: p }));
                  notify("Added to " + leaf(p));
                },
              })),
              ...(t.root
                ? [
                    "separator" as const,
                    {
                      label: "Remove from project",
                      onSelect: () => {
                        modifyThread(t.id, (v) => ({ ...v, root: "" }));
                        notify("Removed from " + leaf(t.root));
                      },
                    },
                  ]
                : []),
            ],
          },
        ]
      : []),
    {
      label: "Transcript view",
      icon: <Eye />,
      hint: transcriptNames[s.settings.transcriptView],
      items: (["normal", "focus", "thinking", "verbose"] as const).map((v) => ({
        label: transcriptNames[v],
        checked: s.settings.transcriptView === v,
        shortcut: v === "normal" ? "⌃ O" : undefined,
        onSelect: () => patch({ transcriptView: v }),
      })),
    },
    {
      label: "Remote Control",
      icon: <Smartphone />,
      checked: !!t.remote || (!!s.settings.remoteAll && !t.incognito),
      onSelect: () => {
        if (t.incognito) return notify("Incognito chats stay on this Mac.");
        if (!t.remote && !s.settings.remoteAll) modifyThread(t.id, (v) => ({ ...v, remote: true }));
        setRemoteFor(t.id);
      },
    },
    "separator",
    { label: t.mode === "chat" ? "Fork chat" : "Fork session", icon: <GitFork />, onSelect: () => forkThread(t) },
    {
      label: "Copy",
      icon: <Copy />,
      items: [
        ...(t.mode === "chat" ? [] : [{ label: "Session ID", onSelect: () => void copy(t.harnessSession ?? t.id) }]),
        { label: t.mode === "chat" ? "Chat as Markdown" : "Transcript", onSelect: () => void copy(transcript(t)) },
        ...(t.root ? [{ label: "Project path", onSelect: () => void copy(t.root) }] : []),
      ],
    },
    {
      label: "Export transcript",
      icon: <ArrowDownToLine />,
      onSelect: () =>
        exportFile({
          name:
            t.title
              .replace(/[^\w -]+/g, "")
              .slice(0, 60)
              .trim() + ".md" || "session.md",
          content: transcript(t),
        }).catch((e) => notify(String(e))),
    },
    {
      label: "Open in",
      icon: <FolderOpen />,
      items: [
        {
          label: "Split view",
          shortcut: "⌥ Click",
          disabled: !thread || thread.id === t.id,
          onSelect: () => openSplit(t),
        },
        ...(desktop
          ? ([{ label: "New window", shortcut: "⌘ Click", onSelect: () => openWindow(t) }] as MenuItem[])
          : []),
        ...(t.cloud && desktop
          ? ([
              "separator",
              {
                label: "Terminal on " + (t.cloud.label || t.cloud.name),
                onSelect: () => {
                  const c = t.cloud!;
                  native("cloud_terminal", {
                    target: { kind: c.kind, name: c.name },
                    id: t.id,
                    dir: c.dir,
                    repo: c.repo,
                  }).catch((e) => notify(String(e).replace(/^Error: /, "")));
                },
              },
            ] as MenuItem[])
          : []),
        ...(t.root && desktop && !t.cloud
          ? ([
              "separator",
              {
                label: "Finder",
                onSelect: () => native("reveal_path", { path: t.root, app: "finder" }).catch((e) => notify(String(e))),
              },
              {
                label: "Terminal",
                onSelect: () =>
                  native("reveal_path", { path: t.root, app: "terminal" }).catch((e) => notify(String(e))),
              },
            ] as MenuItem[])
          : []),
      ],
    },
    "separator",
    {
      label: "Archive",
      icon: <Archive />,
      disabled: !!running[t.id],
      onSelect: () => archiveThread(t),
    },
    {
      label: "Delete",
      icon: <Trash2 />,
      danger: true,
      disabled: !!running[t.id],
      onSelect: () => {
        setSelectedThread(t.id);
        setDialog("delete-thread");
      },
    },
  ];
  const openSplit = (t: Thread) => {
    if (!thread || thread.id === t.id) return go(t);
    setSplit(t.id);
    setPage("home");
  };
  const openWindow = (t: Thread) =>
    native("open_session_window", { id: t.id, title: t.title }).catch((e) => notify(String(e)));
  const splitThread = s.threads.find((t) => t.id === split && t.id !== thread?.id && !t.archived);
  // Like Claude, an artifact opened from its own chat sits beside the chat; from anywhere else it opens on top.
  const artDocked = !!art && page === "home" && !!thread && art.thread === thread.id && !splitThread;
  const openPlugins = (t: typeof pluginTab) => {
    setPluginTab(t);
    nav("plugins");
  };
  const moveTo = (ids: string[], section: string | undefined) =>
    update((a) => ({
      ...a,
      threads: a.threads.map((t) => (ids.includes(t.id) ? { ...t, section, done: section ? false : t.done } : t)),
    }));
  const moveItems = (ids: string[], current?: string): MenuItem[] => [
    ...sections.map((v) => ({
      label: v.name,
      checked: current === v.id,
      onSelect: () => (moveTo(ids, v.id), setChosen([])),
    })),
    ...(sections.length ? (["separator"] as MenuItem[]) : []),
    {
      label: "New section…",
      icon: <Plus />,
      onSelect: () => {
        setSectionDraft({ name: "", move: ids });
        setDialog("section");
      },
    },
    ...(current && sections.some((v) => v.id === current)
      ? ([{ label: "Remove from section", onSelect: () => (moveTo(ids, undefined), setChosen([])) }] as MenuItem[])
      : []),
  ];
  const openSectionMenu = (v: { id: string; name: string }, anchor: MenuAnchor) =>
    setMenu({
      anchor,
      label: "Section options for " + v.name,
      items: [
        {
          label: "Rename section",
          icon: <Pencil />,
          onSelect: () => {
            setSectionDraft({ name: v.name, id: v.id, move: [] });
            setDialog("section");
          },
        },
        {
          label: "Delete section",
          icon: <Trash2 />,
          danger: true,
          onSelect: () => {
            notifyUndo(
              v.name + " deleted; its sessions are back in the sidebar",
              s.threads.filter((t) => t.section === v.id).map((t) => t.id),
            );
            // Its sessions go back to where they were listed before.
            update((a) => ({
              ...a,
              sections: (a.sections ?? []).filter((x) => x.id !== v.id),
              threads: a.threads.map((t) => (t.section === v.id ? { ...t, section: undefined } : t)),
            }));
          },
        },
      ],
    });
  const bulkItems = (ids: string[]): MenuItem[] => {
    const list = s.threads.filter((t) => ids.includes(t.id));
    const n = list.length + " sessions";
    const busy = list.some((t) => running[t.id]);
    const allPinned = list.every((t) => t.pinned);
    const change = (fn: (t: Thread) => Thread) =>
      update((a) => ({ ...a, threads: a.threads.map((t) => (ids.includes(t.id) ? fn(t) : t)) }));
    return [
      {
        label:
          (list.every((t) => t.mode === "chat") ? (allPinned ? "Unstar " : "Star ") : allPinned ? "Unpin " : "Pin ") +
          n,
        icon: allPinned ? <PinOff /> : <Pin />,
        onSelect: () => (change((t) => ({ ...t, pinned: !allPinned })), setChosen([])),
      },
      {
        label: "Mark " + n + " as read",
        icon: <CircleDot />,
        onSelect: () => (change((t) => ({ ...t, unread: false })), setChosen([])),
      },
      {
        label: "Mark " + n + " as done",
        icon: <CheckCircle2 />,
        onSelect: () => {
          notifyUndo(n + " marked as done", ids);
          change((t) => ({ ...t, done: true, pinned: false }));
          setChosen([]);
        },
      },
      { label: "Move " + n + " to section", icon: <FolderInput />, items: moveItems(ids) },
      "separator",
      {
        label: "Archive " + n,
        icon: <Archive />,
        disabled: busy,
        onSelect: () => {
          notifyUndo(n + " archived", ids);
          change((t) => ({ ...t, archived: true, pinned: false }));
          if (s.active && ids.includes(s.active)) newChat();
          setChosen([]);
        },
      },
      {
        label: "Delete " + n,
        icon: <Trash2 />,
        danger: true,
        disabled: busy,
        onSelect: () => setDialog("delete-threads"),
      },
      "separator",
      { label: "Clear selection", icon: <X />, onSelect: () => setChosen([]) },
    ];
  };
  const openSessionMenu = (t: Thread, anchor: MenuAnchor) =>
    chosen.length > 1 && chosen.includes(t.id)
      ? setMenu({ items: bulkItems(chosen), anchor, label: chosen.length + " sessions selected" })
      : setMenu({ items: sessionItems(t), anchor, label: "Session options for " + t.title });
  const startRename = (id: string, at: "row" | "header") => {
    setRenameAt(at);
    setRenaming(id);
  };
  const finishRename = (t: Thread, value: string) => {
    const title = value.trim();
    if (title && title !== t.title) modifyThread(t.id, (v) => ({ ...v, title }));
    setRenaming(null);
  };
  const renameField = (t: Thread, className: string) => (
    <input
      className={className}
      autoFocus
      defaultValue={t.title}
      aria-label={"Rename " + t.title}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => finishRename(t, e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") finishRename(t, e.currentTarget.value);
        if (e.key === "Escape") setRenaming(null);
      }}
    />
  );
  const picked = s.threads.find((t) => t.id === selectedThread);
  /** Drop target props for a sidebar heading that takes dragged sessions. */
  const sessionDrop = (target: string, drop: (ids: string[]) => void) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!dragSessions) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDropSection(target);
    },
    onDragLeave: () => setDropSection((v) => (v === target ? null : v)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      const ids = dragSessions;
      setDragSessions(null);
      setDropSection(null);
      if (ids) {
        drop(ids);
        setChosen([]);
      }
    },
  });
  // Starred projects show in Chat's sidebar, as long as Ditto still has the folder.
  const starredProjects =
    mode === "chat" ? (s.settings.starredProjects ?? []).filter((p) => s.projects.includes(p)) : [];
  const threadRow = (t: Thread) => (
    <div
      key={t.id}
      draggable={renaming !== t.id}
      onDragStart={(e) => {
        setDragSessions(chosen.includes(t.id) ? chosen : [t.id]);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/x-ditto-session", t.id);
      }}
      onDragEnd={() => {
        setDragSessions(null);
        setDropSection(null);
      }}
      className={
        "thread-row " +
        (thread?.id === t.id && page === "home" ? "selected" : "") +
        (menu?.label === "Session options for " + t.title ? " menu-open" : "") +
        (t.unread ? " unread" : "") +
        (chosen.includes(t.id) ? " chosen" : "")
      }
      onContextMenu={(e) => {
        e.preventDefault();
        openSessionMenu(t, { x: e.clientX, y: e.clientY });
      }}
    >
      {renaming === t.id && renameAt === "row" ? (
        renameField(t, "rename-input")
      ) : (
        <button
          onClick={(e) => {
            if (e.shiftKey) {
              // Shift-click builds a selection, starting from the open session.
              setChosen((a) => {
                const base = a.length || !thread || thread.id === t.id ? a : [thread.id];
                return base.includes(t.id) ? base.filter((x) => x !== t.id) : [...base, t.id];
              });
              return;
            }
            setChosen([]);
            if (e.altKey) openSplit(t);
            else if ((e.metaKey || e.ctrlKey) && desktop) void openWindow(t);
            else go(t);
          }}
          onDoubleClick={() => startRename(t.id, "row")}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              // Up and down walk the sidebar's sessions in the order shown.
              e.preventDefault();
              const rows = [
                ...document.querySelectorAll<HTMLButtonElement>(".sidebar .thread-row > button:first-child"),
              ];
              rows[rows.indexOf(e.currentTarget) + (e.key === "ArrowDown" ? 1 : -1)]?.focus();
            } else if (e.key === "Delete" || (e.key === "Backspace" && (e.metaKey || e.ctrlKey))) {
              e.preventDefault();
              if (chosen.length > 1 && chosen.includes(t.id)) {
                if (!chosen.some((id) => running[id])) setDialog("delete-threads");
              } else if (!running[t.id]) {
                setSelectedThread(t.id);
                setDialog("delete-thread");
              }
            } else if (e.key === "F2") {
              e.preventDefault();
              startRename(t.id, "row");
            }
          }}
        >
          {running[t.id] ? <i className="live" /> : t.unread && <i className="unread-dot" aria-label="Unread" />}
          {t.cloud && (
            <Cloud className="row-cloud" aria-label={"Runs on " + (t.cloud.label || t.cloud.name)} role="img" />
          )}
          {t.title}
        </button>
      )}
      <button
        type="button"
        className="iconbutton"
        title={"Options for " + t.title}
        aria-label={"Options for " + t.title}
        aria-haspopup="menu"
        onClick={(e) => openSessionMenu(t, anchorBelow(e.currentTarget, "end"))}
      >
        <Ellipsis />
      </button>
    </div>
  );
  const selectSkill = (v: Skill) => {
    setSkill(v);
    setPage("home");
    setDialog(null);
    focusDraft(40);
  };
  const newWorktree = async () => {
    try {
      const folder = await native<string>("new_worktree", { root, prefix: s.settings.branchPrefix });
      setDialog(null);
      update((a) => ({ ...a, projects: [...a.projects, folder] }));
      newChat("code", folder);
    } catch (e) {
      notify(String(e));
    }
  };
  const projectChoose = (folder: string) => {
    newChat(mode, folder);
  };
  const instructionsFile = claudeEngine ? "CLAUDE.md" : "AGENTS.md";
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
  // A project's own page, like Claude: its chats, instructions and files.
  const openProject = (folder: string) => {
    setDialog(null);
    update((a) => ({ ...a, root: folder }));
    setPage("project");
  };
  const [projectInfo, setProjectInfo] = useState<{
    instructions: string;
    files: string[] | null;
    problem?: string;
    /** Characters of text the project's chats can draw on. */
    knowledge?: number;
  }>({
    instructions: "",
    files: null,
  });
  /** Claude's New project dialog: a name, and what it's for (saved as the project's instructions). */
  const [newProject, setNewProject] = useState<{ name: string; goal: string } | null>(null);
  const createProject = async () => {
    if (!newProject?.name.trim()) return;
    try {
      const folder = await native<string>("new_project", { name: newProject.name });
      const goal = newProject.goal.trim();
      if (goal) await native("apply_edit", { root: folder, path: instructionsFile, before: null, after: goal + "\n" });
      update((a) => ({
        ...a,
        projects: a.projects.includes(folder) ? a.projects : [...a.projects, folder],
      }));
      setNewProject(null);
      openProject(folder);
      notify("Created " + leaf(folder));
    } catch (e) {
      notify(String(e).replace(/^Error: /, ""));
    }
  };
  const [projectDraft, setProjectDraft] = useState("");
  /** The first line of each project's instructions, for its card. */
  const [projectGoals, setProjectGoals] = useState<Record<string, string>>({});
  useEffect(() => {
    if (page !== "projects" || !s.projects.length) return;
    let alive = true;
    void Promise.all(
      s.projects.map(async (v) => {
        const text = await native<string | null>("read_file", { root: v, path: instructionsFile }).catch(() => null);
        const line = (text ?? "")
          .split("\n")
          .map((l) => l.replace(/^[#>*\-\s]+/, "").trim())
          .find(Boolean);
        return [v, line ? line.slice(0, 140) : ""] as const;
      }),
    ).then((pairs) => alive && setProjectGoals(Object.fromEntries(pairs)));
    return () => {
      alive = false;
    };
  }, [page, s.projects.join("\n"), instructionsFile]);
  /** Bumped after Add files, to read the project again. */
  const [projectTick, setProjectTick] = useState(0);
  const addProjectFiles = async () => {
    if (!s.root) return;
    try {
      const added = await native<string[]>("add_project_files", { root: s.root });
      if (!added.length) return;
      setProjectTick((n) => n + 1);
      notify(added.length === 1 ? `Added ${added[0]}` : `Added ${added.length} files`);
    } catch (e) {
      notify(String(e));
    }
  };
  useEffect(() => {
    if (page !== "project" || !s.root || instructions !== null) return;
    let live = true;
    const folder = s.root;
    setProjectInfo((v) => ({ ...v, files: null }));
    // Ditto only reads folders you picked; say so instead of showing an empty project.
    Promise.all([
      native<string | null>("read_file", { root: folder, path: instructionsFile }),
      native<string[]>("project_files", { root: folder }),
    ])
      .then(([text, files]) => {
        if (!live) return;
        setProjectInfo({ instructions: (text ?? "").trim(), files });
        knowledgeFiles(folder, files).then((k) => {
          const knowledge = k.reduce((n, f) => n + f.text.length, 0);
          if (live) setProjectInfo((v) => ({ ...v, knowledge }));
        });
      })
      .catch((e) => live && setProjectInfo({ instructions: "", files: [], problem: String(e) }));
    return () => {
      live = false;
    };
  }, [page, s.root, instructions, instructionsFile, projectTick]);
  const claudeCode = code && s.settings.codeLayout === "claude";
  claudeCodeRef.current = claudeCode;
  const latestUsage = thread?.messages
    .slice()
    .reverse()
    .find((m) => m.usage);
  const usage = latestUsage?.usage;
  const costs = (thread?.messages ?? []).flatMap((m) => (m.cost ? [m.cost] : []));
  const lastCost = thread?.messages.filter((m) => m.cost).at(-1);
  const costModel = lastCost?.cost?.model || lastCost?.model;
  /** What the open session holds in its context window now, and the window size. */
  const contextUse = (() => {
    const lastTurn = thread?.messages.filter((m) => m.cost || m.usage).at(-1);
    if (!lastTurn) return null;
    if (lastTurn.usage)
      return {
        used: lastTurn.usage.last.totalTokens,
        window: lastTurn.usage.modelContextWindow ?? undefined,
        model: lastTurn.model,
      };
    const c = lastTurn.cost!;
    if (!c.context) return null;
    // A custom model's catalog knows its real window; Claude Code reports its own guess.
    const listed = Object.values(catalogs)
      .flat()
      .find((m) => m.id === lastTurn.model || m.id === c.model)?.context;
    const own = c.model?.startsWith("claude-");
    return {
      used: c.context,
      window: (own ? c.contextWindow : (listed ?? c.contextWindow)) ?? undefined,
      model: c.model || lastTurn.model,
    };
  })();
  /** What the usage ring shows: the limits Ditto really has, since your keys have no plan limits of their own. */
  // On Claude Code's own login, Claude's plan limits as Claude Code reports them.
  const plan = auth?.subscriptionType ? auth.subscriptionType[0].toUpperCase() + auth.subscriptionType.slice(1) : "";
  const planRows = accountInference && planLimits ? planLimitRows(planLimits.windows) : [];
  const usageLimits: UsageLimit[] = (() => {
    if (planRows.length) return planRows;
    const today = spentToday(s.threads);
    const minutes = usageToday().minutes;
    const limit = s.settings.dailyLimit ?? 0;
    return [
      contextUse?.window
        ? {
            label: "This chat · context",
            detail: tokens(contextUse.used) + " of " + tokens(contextUse.window),
            pct: (contextUse.used / contextUse.window) * 100,
          }
        : { label: "This chat · context", detail: thread ? "Shows after a reply" : "No chat open" },
      limit
        ? {
            label: "Today · active time",
            detail: "Resets " + midnight(),
            pct: (minutes / limit) * 100,
          }
        : {
            label: "Today · daily limit",
            detail: "Off",
            action: { label: "Set one", run: () => settings("Wellbeing") },
          },
      {
        label: "Today · tokens",
        detail: tokens(today.tokens) + (today.usd ? " · $" + today.usd.toFixed(2) : ""),
      },
    ];
  })();
  // Sidebar project order: recent first, A to Z, or the order they were dragged into.
  const sidebarProjects = !claudeCode
    ? s.projects
    : s.settings.projectOrder === "recent"
      ? [...s.projects].reverse()
      : s.settings.projectOrder === "name"
        ? [...s.projects].sort((a, b) => leaf(a).localeCompare(leaf(b)))
        : s.projects;
  const contextPct = contextUse?.window ? Math.min(100, Math.round((100 * contextUse.used) / contextUse.window)) : null;
  // Rough split (4 characters a token): the conversation, saved memory, and
  // the rest (system prompt, tools, instructions) as reported minus those.
  // Like Claude Code's popover, its own /context report (run without touching the session)
  // fills the breakdown when Claude Code runs on its login; otherwise Ditto estimates.
  const reportFor = contextPop && accountInference && thread?.root ? thread : null;
  useEffect(() => {
    setContextReport(null);
    if (!reportFor) return;
    let live = true;
    native<ContextReport>("claude_context", {
      root: reportFor.root,
      session: reportFor.harnessSession ?? null,
      model: contextUse?.model ?? null,
    })
      .then((v) => live && setContextReport(v))
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportFor?.id, reportFor?.harnessSession, !!contextPop]);
  const contextParts = (() => {
    if (!contextUse) return [];
    const est = (n: number) => Math.round(n / 4);
    const used = contextUse.used;
    const messages = Math.min(
      used,
      est((thread?.messages ?? []).reduce((n, m) => n + m.content.length + (m.activity ?? []).join("").length, 0)),
    );
    const memory = Math.min(used - messages, est((s.settings.memory ?? []).join("\n").length));
    const system = Math.max(0, used - messages - memory);
    return [
      { label: "Messages", tokens: messages },
      { label: "System prompt and tools", tokens: system },
      { label: "Memory", tokens: memory },
    ]
      .filter((p) => p.tokens > 0)
      .sort((x, y) => y.tokens - x.tokens);
  })();
  useEffect(() => {
    const at = s.settings.autoCompactAt;
    if (!at || !thread || !claudeEngine || running[thread.id] || contextPct == null || contextPct < at) return;
    const last = thread.messages.at(-1);
    if (!last || last.role !== "assistant" || autoCompacted.current[thread.id] === last.id) return;
    autoCompacted.current[thread.id] = last.id;
    notify(`Context is ${contextPct}% full: compacting`);
    sendTo(thread, "/compact");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextPct, running, thread?.id, s.settings.autoCompactAt]);
  const permissionMenu = (anchor: MenuAnchor) =>
    setMenu({
      label: "Permission mode",
      anchor,
      items: permissionModes
        .filter(([id]) => id !== "bypassPermissions" || s.settings.allowBypass || s.settings.permissionMode === id)
        .map(([id, name, help], i) => ({
          label: name,
          description: help,
          checked: s.settings.permissionMode === id,
          shortcut: String(i + 1),
          onSelect: () => patch({ permissionMode: id, planOnly: id === "plan" }),
        })),
    });
  const effortName = (v: string) =>
    ({ "": "Default", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" })[v] ?? v;
  const effortItems = (): MenuItem[] =>
    efforts.map((v) => ({
      label: effortName(v),
      checked: s.settings.effort === v,
      onSelect: () => patch({ effort: v }),
    }));
  /** Where a new Code session runs, like Claude's "Runs on" menu: this Mac, the cloud or another machine. */
  const environmentItems = (): MenuItem[] => {
    const hosts = s.settings.cloudHosts ?? [];
    const spaces = s.settings.cloudSpaces ?? [];
    return [
      { label: "Local", icon: <Laptop />, checked: !envTarget, onSelect: () => setEnvTarget(null) },
      spaces.length
        ? {
            label: "Cloud",
            icon: <Cloud />,
            checked: envTarget?.kind === "codespace",
            items: [
              ...spaces.map((c) => ({
                label: c.label,
                hint: "Codespace",
                checked: envTarget?.kind === "codespace" && envTarget.name === c.name,
                onSelect: () => setEnvTarget({ kind: "codespace", name: c.name, label: c.label }),
              })),
              "separator" as const,
              { label: "Set up cloud environments…", onSelect: () => settings("Cloud") },
            ],
          }
        : { label: "Cloud", icon: <Cloud />, hint: "Set up", onSelect: () => settings("Cloud") },
      {
        label: "Other machines",
        icon: <SquareTerminal />,
        checked: envTarget?.kind === "ssh",
        items: [
          ...hosts.map((h) => ({
            label: h.name,
            checked: envTarget?.kind === "ssh" && envTarget.name === h.name,
            onSelect: () => setEnvTarget({ kind: "ssh", name: h.name }),
          })),
          ...(hosts.length ? (["separator"] as const) : []),
          { label: "Add a machine…", onSelect: () => settings("Cloud") },
        ],
      },
    ];
  };
  const environmentMenu = (anchor: MenuAnchor) =>
    setMenu({ anchor, label: "Runs on", header: "Runs on", items: environmentItems() });
  /** Claude Code's folder menu: search, start fresh, open a folder, recent folders and more. */
  const folderMenu = async (anchor: MenuAnchor) => {
    const folders =
      s.settings.projectOrder === "name"
        ? [...s.projects].sort((a, b) => leaf(a).localeCompare(leaf(b)))
        : [...s.projects].reverse();
    const kinds = await native<string[]>("folder_kinds", { paths: folders }).catch(() => [] as string[]);
    const kind = (v: string) => kinds[folders.indexOf(v)];
    const pick = (v: string) =>
      kind(v) === "missing" ? notify("“" + leaf(v) + "” was moved or deleted.") : projectChoose(v);
    const row = (v: string): MenuItem => ({
      label: leaf(v),
      icon: <Folder />,
      hint: kind(v) === "missing" ? "Not found" : undefined,
      checked: root === v,
      onSelect: () => pick(v),
    });
    const repos = folders.filter((v) => kind(v) === "git");
    setMenu({
      anchor,
      label: "Folder",
      search: "Search",
      items: [
        {
          label: "Start from scratch",
          icon: <Plus />,
          onSelect: async () => {
            try {
              const folder = await native<string>("new_project", { name: "Untitled" });
              update((a) => ({ ...a, projects: a.projects.includes(folder) ? a.projects : [...a.projects, folder] }));
              newChat("code", folder);
            } catch (e) {
              notify(String(e));
            }
          },
        },
        { label: "Open a folder", icon: <FolderOpen />, onSelect: () => void addProject("code") },
        ...folders.slice(0, 5).map(row),
        "separator",
        {
          label: "Folders",
          icon: <Folder />,
          search: "Search folders",
          items: folders.length
            ? [...folders.map(row), "separator", { label: "Open a folder…", onSelect: () => void addProject("code") }]
            : [{ label: "Open a folder…", onSelect: () => void addProject("code") }],
        },
        {
          label: "Repositories",
          icon: <BookMarked />,
          items: [
            ...repos.map(row),
            ...(repos.length ? (["separator"] as const) : []),
            ...(root && kind(root) === "git"
              ? [{ label: "New worktree from " + leaf(root), icon: <GitBranch />, onSelect: () => void newWorktree() }]
              : []),
            { label: "Cloud repositories…", onSelect: () => settings("Cloud") },
          ],
        },
        { label: "Environments", icon: <Box />, items: environmentItems() },
      ],
    });
  };
  /** Chat's model button, like Claude's: a short menu above it, with the full picker one click away. */
  const chatModelMenu = (anchor: MenuAnchor) => {
    const list = catalogs[p.id] ?? [];
    if (!list.length) return chooseModel();
    setMenu({
      label: "Model",
      anchor,
      header: p.name,
      items: [
        ...list.slice(0, 8).map((v) => ({
          label: modelLabel(v.id),
          description: v.name !== v.id && modelLabel(v.id).toLowerCase() !== v.name.toLowerCase() ? v.name : undefined,
          checked: v.id === model,
          onSelect: () => patch({ models: { ...s.settings.models, [p.id]: v.id } }),
        })),
        "separator",
        ...(list.length > 8 ? [{ label: "More models…", onSelect: () => chooseModel() }] : []),
        ...(providers.length > 1
          ? [
              {
                label: "Provider",
                hint: p.name,
                items: providers.map((v) => ({
                  label: v.name,
                  checked: v.id === p.id,
                  onSelect: () => {
                    patch({ provider: v.id });
                    discover(v.id).catch((e) => notify(String(e)));
                  },
                })),
              },
            ]
          : []),
        { label: "Provider settings…", icon: <Settings2 />, onSelect: () => settings("Providers") },
      ],
    });
  };
  /**
   * One model menu for both harnesses: the models of the signed-in Claude Code
   * or Codex account, then any custom model from Ditto's providers.
   */
  const modelMenu = (anchor: MenuAnchor) => {
    if (engine === "opencode") return opencodeMenu(anchor);
    // DeepSeek Harness and Ditto Code run on the selected provider's models.
    if (engine === "deepseek" || engine === "ditto")
      return setMenu({
        label: "Model",
        anchor,
        header: p.name,
        items: [
          ...(catalogs[p.id] ?? []).slice(0, 8).map((v) => ({
            label: modelLabel(v.id),
            checked: v.id === model,
            onSelect: () => patch({ models: { ...s.settings.models, [p.id]: v.id } }),
          })),
          ...((catalogs[p.id] ?? []).length ? (["separator"] as MenuItem[]) : []),
          { label: "More models…", onSelect: () => chooseModel() },
          { label: "Effort", items: effortItems() },
        ],
      });
    const codexEngine = engine === "codex";
    const signedIn = codexEngine ? codexAuthState?.loggedIn === true : auth?.loggedIn === true;
    const usingAccount = codexEngine ? codexAccountMode : accountInference;
    const pickAccount = (v: Partial<Prefs>) =>
      patch(codexEngine ? { codexInference: "account", ...v } : { claudeInference: "account", ...v });
    const pickCustom = (id?: string) => {
      patch(codexEngine ? { codexInference: "provider" } : { claudeInference: "provider" });
      if (id) patch({ models: { ...s.settings.models, [p.id]: id } });
      else chooseModel();
    };
    const custom = (catalogs[p.id] ?? []).slice(0, 6);
    setMenu({
      label: "Model",
      anchor,
      items: [
        {
          label: codexEngine ? "Codex" : "Claude",
          description: signedIn
            ? "Your signed-in account"
            : "Sign in to " + (codexEngine ? "Codex" : "Claude Code") + " to use these",
          disabled: true,
        },
        ...(codexEngine
          ? [{ id: "", name: "Default", description: "Codex's default model" }, ...codexModels].map((v) => ({
              label: v.name,
              description: v.description,
              disabled: !signedIn,
              checked: usingAccount && (s.settings.codexModel || "") === v.id,
              onSelect: () => pickAccount({ codexModel: v.id }),
            }))
          : claudeModels.map(([id, name, help]) => ({
              label: name,
              description: id === "default" && catalog?.model ? help + " (" + catalog.model + ")" : help,
              disabled: !signedIn,
              checked: usingAccount && s.settings.claudeModel === id,
              onSelect: () => pickAccount({ claudeModel: id }),
            }))),
        "separator",
        { label: "Custom models", description: p.name, disabled: true },
        ...(model && !custom.some((v) => v.id === model)
          ? [{ label: modelLabel(model), checked: !usingAccount, onSelect: () => pickCustom(model) }]
          : []),
        ...custom.map((v) => ({
          label: modelLabel(v.id),
          checked: !usingAccount && model === v.id,
          onSelect: () => pickCustom(v.id),
        })),
        { label: "Choose a custom model…", onSelect: () => pickCustom() },
        "separator",
        { label: "Effort", hint: effortName(s.settings.effort), items: effortItems() },
        ...(codexEngine
          ? []
          : ([
              "separator",
              { label: "More model settings…", onSelect: () => setDialog("claude-model") },
            ] as MenuItem[])),
      ],
    });
  };
  /** OpenCode's own models (free ones first), then Ditto's custom models. */
  const opencodeMenu = (anchor: MenuAnchor) => {
    const own = opencodeAccountMode;
    const current = s.settings.opencodeModel || "";
    const custom = (catalogs[p.id] ?? []).slice(0, 6);
    const group = (free: boolean): MenuItem[] =>
      opencodeModels
        .filter((v) => v.free === free)
        .map((v) => ({
          label: v.name,
          description: v.provider + (free ? " · Free" : ""),
          checked: own && current === v.id,
          onSelect: () => patch({ opencodeInference: "account", opencodeModel: v.id }),
        }));
    const free = group(true),
      paid = group(false);
    setMenu({
      label: "Model",
      anchor,
      items: [
        { label: "OpenCode", description: "Runs on OpenCode's own models, no sign-in needed", disabled: true },
        {
          label: "Default",
          description: "OpenCode's default model",
          checked: own && !current,
          onSelect: () => patch({ opencodeInference: "account", opencodeModel: "" }),
        },
        ...(free.length ? [{ label: "Free models", disabled: true } as MenuItem, ...free] : []),
        ...(paid.length ? ["separator" as const, ...paid] : []),
        ...(!opencodeModels.length
          ? [
              {
                label: bins.opencode === undefined ? "Loading models…" : "Install OpenCode in Settings → Code",
                disabled: true,
              },
            ]
          : []),
        "separator",
        { label: "Custom models", description: p.name, disabled: true },
        ...custom.map((v) => ({
          label: modelLabel(v.id),
          checked: !own && model === v.id,
          onSelect: () => {
            patch({ opencodeInference: "provider", models: { ...s.settings.models, [p.id]: v.id } });
          },
        })),
        {
          label: "Choose a custom model…",
          onSelect: () => {
            patch({ opencodeInference: "provider" });
            chooseModel();
          },
        },
        "separator",
        {
          label: "Effort",
          hint: effortName(s.settings.effort),
          items: (["", "low", "high", "max"] as const).map((v) => ({
            label: effortName(v),
            checked: (s.settings.effort || "") === v,
            onSelect: () => patch({ effort: v }),
          })),
        },
      ],
    });
  };
  /** The model the open harness will use, for the composer button. */
  const harnessModelLabel = opencodeAccountMode
    ? s.settings.opencodeModel
      ? (opencodeModels.find((v) => v.id === s.settings.opencodeModel)?.name ??
        s.settings.opencodeModel.split("/").pop()!)
      : "OpenCode default"
    : accountInference
      ? (claudeModels.find((v) => v[0] === s.settings.claudeModel)?.[1] ?? s.settings.claudeModel)
      : codexAccountMode
        ? (codexModels.find((v) => v.id === s.settings.codexModel)?.name ?? "Codex default")
        : model
          ? modelLabel(model)
          : p.name;
  const effortMenu = (anchor: MenuAnchor) => setMenu({ label: "Effort", anchor, items: effortItems() });
  const footerControls = (
    <>
      {code && (
        <button
          className="tool-mode"
          data-menu="permissions"
          aria-haspopup={engine !== "direct" ? "menu" : undefined}
          onClick={(e) =>
            engine === "direct"
              ? settings("General")
              : claudeEngine || engine === "ditto"
                ? permissionMenu(anchorAbove(e.currentTarget))
                : setMenu({
                    label:
                      engine === "opencode" ? "OpenCode mode" : engine === "deepseek" ? "DeepSeek mode" : "Codex mode",
                    anchor: anchorAbove(e.currentTarget),
                    items: [
                      {
                        label: engine === "opencode" || engine === "deepseek" ? "Build" : "Workspace edits",
                        description:
                          engine === "opencode" || engine === "deepseek"
                            ? "Edits files and runs commands in the project"
                            : "Edit the project; asks before anything outside it",
                        checked: !s.settings.planOnly,
                        onSelect: () => patch({ planOnly: false }),
                      },
                      {
                        label: "Plan",
                        description: "Read-only: explore the code and propose a plan",
                        checked: !!s.settings.planOnly,
                        onSelect: () => patch({ planOnly: true }),
                      },
                    ],
                  })
          }
        >
          <SlidersHorizontal />
          {engine === "direct"
            ? s.settings.tools
              ? "Review edits"
              : "Chat only"
            : claudeEngine || engine === "ditto"
              ? modeName(s.settings.permissionMode)
              : s.settings.planOnly
                ? "Plan"
                : engine === "opencode" || engine === "deepseek"
                  ? "Build"
                  : "Workspace edits"}
        </button>
      )}

      {code && (
        <button
          className="modelbtn"
          data-menu="model"
          aria-haspopup={engine !== "direct" ? "menu" : undefined}
          onClick={(e) => (engine !== "direct" ? modelMenu(anchorAbove(e.currentTarget)) : chooseModel())}
        >
          <span className="modelbtn-label">
            {harnessModelLabel + (s.settings.effort ? " · " + effortName(s.settings.effort) : "")}
          </span>
          <ChevronDown />
        </button>
      )}
    </>
  );
  const hiddenKey = claudeCode ? "codeSidebarHidden" : "sidebarHidden";
  const hiddenNav = (s.settings[hiddenKey] ?? defaults.settings[hiddenKey]).filter((k) => !fixedNav.includes(k));
  const badges = claudeCode ? codeNavBadge : navBadge;
  const allNavItems = claudeCode ? codeNavItems : chatNavItems;
  // The page you're on stays in the list even when it lives under More.
  const visibleNavItems = allNavItems.filter(([key]) => !hiddenNav.includes(key) || page === key);
  const moreNavItems = allNavItems.filter(([key]) => hiddenNav.includes(key) && page !== key);
  const newSessionLabel = claudeCode ? "New" : code ? "New chat" : "New";
  const navLabel = (key: string, label: string) => (key === "duo" ? (s.duo?.name ?? label) : label);
  const openNavItem = (key: string) => (key === "plugins" && claudeCode ? openPlugins("all") : nav(key));
  const setNavHidden = (key: string, hidden: boolean) =>
    update((a) => {
      const now = (a.settings[hiddenKey] ?? defaults.settings[hiddenKey]).filter((k) => k !== key);
      return { ...a, settings: { ...a.settings, [hiddenKey]: hidden ? [...now, key] : now } };
    });
  /** Claude's More: the destinations you moved out of the list, then Edit sidebar. */
  const openMoreMenu = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setMenu({
      anchor: { x: r.right + 6, y: r.top },
      label: "More",
      items: [
        ...moreNavItems.map(([key, label, Icon]) => ({
          label: navLabel(key, label),
          icon: <Icon />,
          badge: badges[key],
          onSelect: () => openNavItem(key),
        })),
        ...(moreNavItems.length ? (["separator"] as const) : []),
        { label: "Edit sidebar…", onSelect: () => setDialog("edit-sidebar") },
      ],
    });
  };
  /** Right-click a destination to move it under More, or to edit the whole sidebar. */
  const openNavContext = (key: string, at: { x: number; y: number }) =>
    setMenu({
      anchor: at,
      label: "Sidebar item",
      items: [
        ...(fixedNav.includes(key) ? [] : [{ label: "Move to More", onSelect: () => setNavHidden(key, true) }]),
        { label: "Edit sidebar…", onSelect: () => setDialog("edit-sidebar") },
      ],
    });
  const profileName = s.settings.fullName || s.settings.displayName || systemName;
  const remixExplore = (prompt: string) => {
    newChat("chat");
    setDraft(prompt);
  };
  const openWeb = (url: string) =>
    native("open_link", { url, browser: s.settings.browser || null }).catch((e) => notify(String(e)));
  /** Claude's account menu: who you are, then settings, usage and help. */
  const openAccountMenu = (el: HTMLElement) =>
    setMenu({
      anchor: anchorAbove(el),
      label: "Account",
      header: profileName || "Ditto",
      // Claude's order: settings and usage, help, feedback; then apps and API keys.
      items: [
        { label: "Settings", icon: <GearIcon />, shortcut: "⌘ ,", onSelect: () => settings() },
        { label: "Usage", icon: <Gauge />, onSelect: () => setDialog("usage") },
        {
          label: "Help",
          icon: <CircleHelp />,
          items: [
            { label: "Get help", external: true, onSelect: () => openWeb(DITTO_REPO + "/issues") },
            { label: "Release notes", external: true, onSelect: () => openWeb(DITTO_REPO + "/releases") },
            { label: "Keyboard shortcuts", shortcut: "⌘ /", onSelect: () => setDialog("shortcuts") },
            { label: "Slash commands", onSelect: () => setDialog("commands") },
            { label: "Website", external: true, onSelect: () => openWeb(DITTO_SITE) },
            "separator",
            { label: "About Ditto", onSelect: () => setDialog("about") },
          ],
        },
        { label: "Send feedback", icon: <MessageCircle />, onSelect: () => openWeb(DITTO_REPO + "/issues/new") },
        "separator",
        {
          label: "Get apps and extensions",
          icon: <MonitorSmartphone />,
          external: true,
          onSelect: () => openWeb(DITTO_REPO + "/releases/latest"),
        },
        { label: "Get API keys", icon: <KeyRound />, onSelect: () => settings("Providers") },
      ],
    });
  const titleControls = (
    <>
      <IconButton label={sidebar ? "Hide sidebar" : "Show sidebar"} onClick={() => setSidebar((v) => !v)}>
        <SidebarIcon />
      </IconButton>
      {titleRow && (
        <>
          <IconButton label="Go back" disabled={history.index === 0} onClick={() => navigateHistory(-1)}>
            <ChevronLeft />
          </IconButton>
          <IconButton
            label="Go forward"
            disabled={history.index >= history.entries.length - 1}
            onClick={() => navigateHistory(1)}
          >
            <ChevronRight />
          </IconButton>
          {/* Collapsed, Claude keeps only the sidebar button and back and forward. */}
          {sidebar && (
            // The selected place sits on a glass pill that slides between them, like Apple's segmented controls.
            <div
              className="title-modes"
              role="group"
              aria-label="Mode"
              style={{ "--at": code ? 1 : 0 } as React.CSSProperties}
            >
              {/* Claude's two places: Chat and Code. */}
              <IconButton label="Chat" active={!code} onClick={() => setMode("chat")}>
                <ChatBubbleIcon plain={!code} />
              </IconButton>
              <IconButton label="Code" active={code} onClick={() => setMode("code")}>
                <Code2 />
              </IconButton>
            </div>
          )}
        </>
      )}
    </>
  );
  const usesContentHeader = page === "duo" || page === "explore";
  // Like Claude Duet's own window, Companion's sidebar replaces Ditto's once it is set up.
  const duoWindow = page === "duo" && !!s.duo;
  // Your account and usage, at the bottom of the sidebar (Companion's too, as in Claude Duet).
  const accountFoot = (
    <div className="sidebar-foot">
      <button
        className="profile"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={menu?.label === "Account"}
        // A second click closes the menu, as in Claude.
        onClick={(e) => (menu?.label === "Account" ? setMenu(null) : openAccountMenu(e.currentTarget))}
      >
        <Avatar name={profileName} src={s.settings.avatar} size={22} />
        {/* One line, like Claude's "Jatin · Pro": your plan, never what you do. */}
        <span>
          {profileName || "Set up your profile"}
          <small>{(accountInference && plan) || "Ditto"}</small>
        </span>
        <ChevronDown />
      </button>
      {/* Claude's Chat puts its apps-and-extensions button here; Code shows the usage ring,
          and so does Chat once you set a daily limit, so the warning stays in sight. */}
      {code || s.settings.dailyLimit ? (
        <UsageRing
          title={planRows.length ? "Plan usage limits" + (plan ? " · " + plan : "") : "Usage limits · " + p.name}
          limits={usageLimits}
          seeAll={() => setDialog("usage")}
        />
      ) : (
        <IconButton label="Get apps and extensions" onClick={() => openWeb(DITTO_REPO + "/releases/latest")}>
          <MonitorSmartphone />
        </IconButton>
      )}
    </div>
  );
  // Claude Duet's footer: you, then your phone (Remote Control) and feedback.
  const duoFoot = (
    <div className="sidebar-foot duo-foot">
      <button
        className="profile"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={menu?.label === "Account"}
        onClick={(e) => (menu?.label === "Account" ? setMenu(null) : openAccountMenu(e.currentTarget))}
      >
        <Avatar name={profileName} src={s.settings.avatar} size={22} />
        <span>
          {profileName || "Set up your profile"}
          <small>{(accountInference && plan) || "Ditto"}</small>
        </span>
      </button>
      <IconButton
        label="Use on your phone"
        onClick={() => {
          const id = s.duo?.thread;
          if (!id) return;
          if (!s.settings.remoteAll) modifyThread(id, (v) => ({ ...v, remote: true }));
          setRemoteFor(id);
        }}
      >
        <Smartphone />
      </IconButton>
      <IconButton label="Send feedback" onClick={() => openWeb(DITTO_REPO + "/issues/new")}>
        <Megaphone />
      </IconButton>
    </div>
  );

  const collapsedTitle = !sidebar && (
    <div
      className={"traffic-space title-row collapsed-title" + (usesContentHeader ? " standalone-window-controls" : "")}
      data-tauri-drag-region
    >
      {titleControls}
    </div>
  );
  const markdown = (text: string) => (
    <Markdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeSecrets]}
      components={{
        pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
        span: ({ node: _n, ...props }) => {
          const value = (props as Record<string, unknown>)["data-secret"];
          return typeof value === "string" ? <Secret value={value} /> : <span {...props} />;
        },
        a: ({ children, href }) => (
          <a
            href={/^https?:\/\//.test(href || "") ? href : undefined}
            onClick={(e) => {
              e.preventDefault();
              if (href)
                native("open_link", { url: href, browser: ref.current.settings.browser || null }).catch((err) =>
                  notify(String(err)),
                );
            }}
          >
            {children}
          </a>
        ),
      }}
    >
      {text}
    </Markdown>
  );
  /** Reply text split around the tool steps that happened in between. */
  const replyParts = (m: Message, text = m.content): (string | string[])[] => {
    // While text is still being revealed, show only the steps it has reached.
    const partial = text.length < m.content.length;
    m = {
      ...m,
      content: text,
      steps: m.steps?.filter((st) => !partial || st.at <= text.length),
    };
    if (!m.steps?.length) return [m.content];
    const out: (string | string[])[] = [];
    let pos = 0;
    for (const st of m.steps) {
      const at = Math.min(Math.max(st.at, pos), m.content.length);
      if (at > pos) out.push(m.content.slice(pos, at));
      const last = out.at(-1);
      if (Array.isArray(last) && at === pos) last.push(st.text);
      else out.push([st.text]);
      pos = at;
    }
    if (pos < m.content.length) out.push(m.content.slice(pos));
    return out.filter((v) => (typeof v === "string" ? v.trim() : v.length));
  };
  // Voice mode: talk back and forth, like Claude's waveform button.
  const voiceModeButton = (
    <button
      className={"iconbutton voice-mode" + (s.settings.voiceMode ? " on" : "")}
      aria-label="Voice mode"
      aria-pressed={!!s.settings.voiceMode}
      title={s.settings.voiceMode ? "Voice mode is on: replies are read aloud" : "Voice mode"}
      onClick={() => {
        const on = !s.settings.voiceMode;
        patch({ voiceMode: on });
        if (on) {
          // Like Claude's: start talking right away; a pause sends, and the reply is read aloud.
          notify("Voice mode on: talk, and pause to send. Replies are read aloud.");
          void listenHandsFree();
        } else {
          notify("Voice mode off");
          reader.current?.stop();
          void cancelHandsFree();
        }
      }}
    >
      <AudioLines />
    </button>
  );
  const composer = (
    <div className={"composer-wrap " + (code ? "code-composer" : "")}>
      {btw && (
        <div className="btw-card" role="dialog" aria-label="Side question">
          <div className="btw-head">
            <span className="btw-tag">btw</span>
            <b>{btw.q}</b>
            <IconButton label="Dismiss side question" onClick={closeBtw}>
              <X />
            </IconButton>
          </div>
          <div className="btw-body message-text">
            {btw.error ? (
              <div className="notice">{btw.error}</div>
            ) : btw.a ? (
              <Markdown remarkPlugins={[remarkGfm]}>{btw.a}</Markdown>
            ) : (
              <div className="msg-working">
                <LiveMark phase="thinking" />
                <span className="shimmer">Thinking…</span>
              </div>
            )}
          </div>
          <small className="btw-foot">
            Side questions aren’t added to the conversation · <kbd>esc</kbd> to dismiss
          </small>
        </div>
      )}
      {code && (
        <div className="environment">
          <button
            aria-haspopup="menu"
            className={rootMissing ? "environment-missing" : undefined}
            onClick={(e) => void folderMenu(anchorBelow(e.currentTarget))}
          >
            {rootMissing ? <TriangleAlert /> : <Folder />}
            <span className="env-folder-name">
              {rootMissing ? "Folder not found" : root ? leaf(root) : "Select folder"}
            </span>
            <ChevronDown />
          </button>
          {thread?.cloud ? (
            <span className="environment-fixed" title="This session runs in the cloud">
              <Cloud />
              {thread.cloud.label || thread.cloud.name}
            </span>
          ) : thread ? (
            <span className="environment-fixed">
              <Laptop />
              Local
            </span>
          ) : (
            <button
              aria-haspopup="menu"
              aria-label={"Environment: " + (envTarget ? targetLabel(envTarget) : "Local")}
              onClick={(e) => environmentMenu(anchorBelow(e.currentTarget))}
            >
              {envTarget ? <Cloud /> : <Laptop />}
              {envTarget ? targetLabel(envTarget) : "Local"}
              <ChevronDown />
            </button>
          )}
          {root && !thread?.cloud && branchOf[root] && (
            <span className="environment-fixed" aria-label={"Branch " + branchOf[root]}>
              <GitBranch />
              {branchOf[root]}
            </span>
          )}
          {!thread && root && (
            <label className="worktree-choice">
              <input type="checkbox" checked={worktree} onChange={(e) => setWorktree(e.target.checked)} />
              Worktree
            </label>
          )}
          {claudeCode && (
            <>
              <span className="spacer" />
              {footerControls}
              {(engine === "codex" || engine === "opencode" || claudeEngine) && (
                <IconButton
                  label={contextPct != null ? `Session usage, context ${contextPct}% full` : "Session usage"}
                  active={!!contextPop}
                  onClick={(e) =>
                    contextPct != null
                      ? setContextPop(contextPop ? null : e.currentTarget.getBoundingClientRect())
                      : setDialog("usage")
                  }
                >
                  {contextPct != null ? (
                    <span className="context-ring" style={{ ["--pct" as string]: contextPct }} />
                  ) : (
                    <Gauge />
                  )}
                </IconButton>
              )}
            </>
          )}
        </div>
      )}
      {thread && contextPct != null && contextPct >= 75 && (contextPct >= 100 || !contextHidden[thread.id]) && (
        <div className={"context-warning" + (contextPct >= 100 ? " full" : "")} role="status">
          <span>
            {contextPct >= 100
              ? "Context limit reached. Compact the conversation or start a new session to keep going."
              : `Context is ${contextPct}% full. Older messages will soon stop fitting.`}
          </span>
          {claudeEngine && (
            <button
              type="button"
              onClick={() => {
                setDraft("/compact");
                focusDraft();
              }}
            >
              Compact
            </button>
          )}
          {contextPct < 100 && (
            <button
              type="button"
              aria-label="Dismiss context warning"
              onClick={() => setContextHidden((v) => ({ ...v, [thread.id]: true }))}
            >
              <X />
            </button>
          )}
        </div>
      )}
      {thread && !!queued[thread.id]?.length && (
        <ul className="queued" aria-label="Queued messages">
          {queued[thread.id].map((m) => (
            <li key={m.id}>
              <span className="queued-tag">Queued</span>
              <span className="queued-text">{m.content || m.files?.map((f) => f.name).join(", ")}</span>
              <button
                type="button"
                aria-label={"Edit queued message: " + m.content}
                title="Edit"
                onClick={() => {
                  setQueued((q) => ({ ...q, [thread.id]: q[thread.id].filter((x) => x.id !== m.id) }));
                  setDraft(m.content);
                  setFiles(m.files ?? []);
                  focusDraft();
                }}
              >
                <Pencil />
              </button>
              <button
                type="button"
                aria-label={"Send now: " + m.content}
                title="Send now"
                onClick={() => {
                  // Move it to the front and end the running turn; the queue
                  // then sends it straight away.
                  setQueued((q) => ({ ...q, [thread.id]: [m, ...q[thread.id].filter((x) => x.id !== m.id)] }));
                  if (running[thread.id])
                    Promise.all([
                      native("stop_run", { id: running[thread.id] }),
                      native("stop_agent", { id: running[thread.id] }),
                    ]).catch((e) => notify(String(e)));
                }}
              >
                <ArrowUp />
              </button>
              <button
                type="button"
                aria-label={"Remove queued message: " + m.content}
                title="Remove"
                onClick={() => setQueued((q) => ({ ...q, [thread.id]: q[thread.id].filter((x) => x.id !== m.id) }))}
              >
                <X />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div
        className={"composer" + (dragging ? " dragging" : "")}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          setDragging(false);
          void addLocalFiles([...e.dataTransfer.files]);
        }}
        onPaste={(e) => {
          const pasted = [...e.clipboardData.files];
          if (!pasted.length) {
            // Like Claude, a very long paste becomes an attachment instead of filling the box.
            const text = e.clipboardData.getData("text/plain");
            if (text.length <= 4000 && text.split("\n").length <= 80) return;
            e.preventDefault();
            setFiles((a) => {
              const taken = a.filter((f) => /^Pasted text( \d+)?\.txt$/.test(f.name)).length;
              return [...a, { name: taken ? `Pasted text ${taken + 1}.txt` : "Pasted text.txt", content: text }];
            });
            return;
          }
          e.preventDefault();
          void addLocalFiles(pasted);
        }}
      >
        {dragging && <div className="drop-hint">Drop files to add them to your message</div>}
        {(files.length > 0 || skill) && (
          <div className="attachments">
            {skill && (
              <button onClick={() => setSkill(null)}>
                <BookOpen />
                {skill.name}
                <X />
              </button>
            )}
            {files.map((f, i) =>
              f.mime ? (
                <span key={i} className="image-chip image-card">
                  <button aria-label={"Mark up " + f.name} title="Mark up" onClick={() => setMarkup(i)}>
                    <img alt="" src={safeImage("data:" + f.mime + ";base64," + f.content)} />
                    {f.name}
                  </button>
                  <button
                    aria-label={"Remove " + f.name}
                    title="Remove"
                    onClick={() => setFiles((a) => a.filter((_, n) => n !== i))}
                  >
                    <X />
                  </button>
                </span>
              ) : (
                // Like Claude's, a text file or long paste is a small card showing its first lines.
                <span key={i} className="file-chip file-card">
                  <button aria-label={"Preview " + f.name} title="Preview" onClick={() => setPreviewFile(i)}>
                    <span className="file-card-text" aria-hidden="true">
                      {f.content.split("\n").slice(0, 6).join("\n").slice(0, 400)}
                    </span>
                    <span className="file-card-foot">
                      <FileText />
                      <span className="file-card-name">{/^Pasted text/.test(f.name) ? "Pasted" : f.name}</span>
                      <small>{f.content.replace(/\n$/, "").split("\n").length.toLocaleString()} lines</small>
                    </span>
                  </button>
                  <button
                    aria-label={"Remove " + f.name}
                    title="Remove"
                    onClick={() => setFiles((a) => a.filter((_, n) => n !== i))}
                  >
                    <X />
                  </button>
                </span>
              ),
            )}
            {previewFile !== null && files[previewFile] && !files[previewFile].mime && (
              <Modal title={files[previewFile].name} close={() => setPreviewFile(null)} wide>
                <div className="file-preview">
                  <small className="quiet">
                    {files[previewFile].content.length.toLocaleString()} characters ·{" "}
                    {files[previewFile].content.split("\n").length.toLocaleString()} lines
                  </small>
                  <pre aria-label={"Contents of " + files[previewFile].name}>{files[previewFile].content}</pre>
                  <div className="actions end">
                    <button
                      className="danger"
                      onClick={() => {
                        const at = previewFile;
                        setFiles((a) => a.filter((_, n) => n !== at));
                        setPreviewFile(null);
                      }}
                    >
                      Remove
                    </button>
                    <button className="primary" autoFocus onClick={() => setPreviewFile(null)}>
                      Done
                    </button>
                  </div>
                </div>
              </Modal>
            )}
            {markup !== null && files[markup]?.mime && (
              <ImageMarkup
                image={files[markup]}
                close={() => setMarkup(null)}
                save={(next) => {
                  setFiles((a) => a.map((f, n) => (n === markup ? next : f)));
                  setMarkup(null);
                }}
              />
            )}
          </div>
        )}
        {slash && (
          <SlashMenu
            items={slash}
            active={Math.min(slashIndex, Math.max(0, slash.length - 1))}
            hover={setSlashIndex}
            choose={chooseSlash}
            grouped={draft.trim() === "/"}
          />
        )}
        <textarea
          ref={draftInput}
          rows={claudeCode ? Math.min(5, draft.split("\n").length) : 2}
          aria-label="Message"
          placeholder={
            busy && thread
              ? "Queue another message"
              : code
                ? claudeCode
                  ? thread
                    ? "Type / for commands"
                    : "Describe a task or ask a question"
                  : "Do anything"
                : "How can I help you today?"
          }
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setSlashIndex(0);
          }}
          aria-autocomplete="list"
          aria-expanded={!!slash}
          onKeyDown={(e) => {
            if (slash && !e.nativeEvent.isComposing) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const n = slash.length || 1;
                setSlashIndex((i) => (i + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setSlashClosed(draft);
                return;
              }
              const pick = slash[Math.min(slashIndex, slash.length - 1)];
              if (pick && (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey && "/" + pick.name !== draft.trim()))) {
                e.preventDefault();
                chooseSlash(pick);
                return;
              }
            }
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
          <button
            type="button"
            className="iconbutton"
            title="Add context"
            aria-label="Add context"
            aria-haspopup="menu"
            onClick={(e) =>
              setMenu({
                label: "Add context",
                anchor: anchorRoomy(e.currentTarget),
                items: [
                  // Like Claude's: a few ways to add context first, then tools and plugins.
                  {
                    label: "Add files or photos",
                    icon: <Paperclip />,
                    shortcut: "⌘U",
                    onSelect: () => void upload(),
                  },
                  ...((isMac || isWindows) && desktop
                    ? ([
                        { label: "Take a screenshot", icon: <Camera />, onSelect: () => void screenshot() },
                        ...(isMac
                          ? [{ label: "Current browser tab", icon: <Globe />, onSelect: () => void browserTab() }]
                          : []),
                      ] as MenuItem[])
                    : []),
                  ...(mode !== "chat"
                    ? ([
                        { label: "Add folder", icon: <FolderPlus />, onSelect: () => setDialog("project") },
                      ] as MenuItem[])
                    : []),
                  ...(root
                    ? ([
                        { label: "Project files", icon: <Folder />, onSelect: () => setInspector("files") },
                      ] as MenuItem[])
                    : []),
                  {
                    label: "Slash commands",
                    icon: <Slash />,
                    onSelect: () => {
                      setSlashClosed("");
                      setDraft("/");
                      focusDraft(30);
                    },
                  },
                  "separator",
                  ...(mode === "chat"
                    ? ([
                        {
                          label: "Extended thinking",
                          icon: <Lightbulb />,
                          toggle: true,
                          checked: !!s.settings.extendedThinking,
                          onSelect: () =>
                            update((a) => ({
                              ...a,
                              settings: { ...a.settings, extendedThinking: !a.settings.extendedThinking },
                            })),
                        },
                        // Claude's per-chat Memory switch: set before the first message.
                        ...(!thread?.messages.length && s.settings.useMemory !== false
                          ? [
                              {
                                label: "Memory",
                                icon: <Brain />,
                                toggle: true,
                                checked: !memoryOff,
                                onSelect: () => setMemoryOff((v) => !v),
                              },
                            ]
                          : []),
                        {
                          label: "Web search",
                          icon: <Globe />,
                          toggle: true,
                          checked: !!s.settings.webSearch,
                          onSelect: () =>
                            update((a) => ({ ...a, settings: { ...a.settings, webSearch: !a.settings.webSearch } })),
                        },
                        {
                          label: "Research",
                          icon: <Telescope />,
                          toggle: true,
                          checked: !!s.settings.research,
                          onSelect: () =>
                            update((a) => ({ ...a, settings: { ...a.settings, research: !a.settings.research } })),
                        },
                        {
                          label: "Use style",
                          icon: <PenLine />,
                          hint: styleOf(s.settings).label,
                          items: [
                            ...[
                              ...(Object.keys(chatStyles) as (keyof typeof chatStyles)[]).map((id) => ({
                                id: id as string,
                                label: chatStyles[id].label as string,
                                description: chatStyles[id].description as string,
                              })),
                              ...(s.settings.customStyles ?? []).map((c) => ({
                                id: c.id,
                                label: c.name,
                                description: c.prompt.slice(0, 60),
                              })),
                            ].map((v) => ({
                              label: v.label,
                              description: v.description,
                              checked:
                                (styleOf(s.settings) === chatStyles.normal ? "normal" : s.settings.chatStyle) === v.id,
                              onSelect: () => patch({ chatStyle: v.id }),
                            })),
                            "separator",
                            {
                              label: "Create & edit styles",
                              icon: <Plus />,
                              onSelect: () => setStyleEditor({ name: "", prompt: "" }),
                            },
                          ] as MenuItem[],
                        },
                      ] as MenuItem[])
                    : []),
                  {
                    label: "Skills",
                    icon: <BookOpen />,
                    items: s.skills.length
                      ? [
                          ...s.skills.slice(0, 12).map((v) => ({
                            label: v.name,
                            checked: skill?.id === v.id,
                            onSelect: () => selectSkill(v),
                          })),
                          ...(s.skills.length > 12
                            ? ([{ label: "All skills…", onSelect: () => setDialog("skill") }] as MenuItem[])
                            : []),
                        ]
                      : [{ label: "Manage skills", onSelect: () => openPlugins("skills") }],
                  },
                  {
                    // Claude's Plugins list: search, each connector with its logo and a switch.
                    label: "Plugins",
                    icon: <Plug />,
                    search: "Search plugins",
                    items: [
                      ...s.servers.map((v) => ({
                        label: v.name,
                        icon: <ConnectorLogo server={v} size={16} />,
                        toggle: true,
                        checked: v.enabled !== false,
                        onSelect: () =>
                          update((a) => ({
                            ...a,
                            servers: a.servers.map((x) => (x.id === v.id ? { ...x, enabled: x.enabled === false } : x)),
                          })),
                      })),
                      ...(s.servers.length ? (["separator"] as MenuItem[]) : []),
                      ...(!s.servers.some((v) => v.url === GITHUB_MCP)
                        ? [{ label: "Connect GitHub", icon: <Plus />, onSelect: () => openPlugins("servers") }]
                        : []),
                      { label: "Browse plugins", icon: <Search />, onSelect: () => openPlugins("browse") },
                      {
                        label: "Manage plugins",
                        icon: <Plug />,
                        external: true,
                        onSelect: () => openPlugins(s.servers.length ? "servers" : "claude"),
                      },
                    ],
                  },
                ],
              })
            }
          >
            <Plus />
          </button>
          {mode === "chat" && s.settings.research && (
            <button
              type="button"
              className="style-chip"
              title="Research is on. Click to turn it off."
              aria-label="Research on. Turn off"
              onClick={() => patch({ research: false })}
            >
              <Telescope />
              Research
              <X />
            </button>
          )}
          {mode === "chat" && s.settings.webSearch && !s.settings.research && (
            <button
              type="button"
              className="style-chip"
              title="Web search is on. Click to turn it off."
              aria-label="Web search on. Turn off"
              onClick={() => patch({ webSearch: false })}
            >
              <Globe />
              Web search
              <X />
            </button>
          )}
          {mode === "chat" && s.settings.extendedThinking && (
            <button
              type="button"
              className="style-chip"
              title="Extended thinking is on. Click to turn it off."
              aria-label="Extended thinking on. Turn off"
              onClick={() => patch({ extendedThinking: false })}
            >
              <Lightbulb />
              Extended thinking
              <X />
            </button>
          )}
          {mode === "chat" && styleOf(s.settings) !== chatStyles.normal && (
            <button
              type="button"
              className="style-chip"
              title="Response style. Click to go back to Normal."
              aria-label={`Style: ${styleOf(s.settings).label}. Use Normal style`}
              onClick={() => patch({ chatStyle: "normal" })}
            >
              <PenLine />
              {styleOf(s.settings).label}
              <X />
            </button>
          )}
          {/* Claude keeps only + on the left; dictation, voice and send sit on the right. */}
          {mode !== "code" && <span className="spacer" />}
          {/* Claude Code puts the waveform before the mic. */}
          {(claudeCode || mode !== "code") && (
            <button
              type="button"
              className={"voice-toggle " + (recording ? "recording" : "")}
              aria-label={
                recording
                  ? "Recording " + Math.floor(recordSeconds / 60) + ":" + String(recordSeconds % 60).padStart(2, "0")
                  : transcribing
                    ? "Transcribing recording"
                    : "Press and hold to record"
              }
              aria-pressed={recording}
              disabled={transcribing}
              title={recording ? "Release to transcribe" : "Press and hold to record"}
              onPointerDown={() => void startVoiceRecording()}
              onPointerUp={() => void stopVoiceRecording()}
              onPointerLeave={() => {
                if (recordingRef.current) void stopVoiceRecording();
              }}
              onClick={(e) => {
                if (e.detail === 0) {
                  if (recordingRef.current) void stopVoiceRecording();
                  else void startVoiceRecording();
                }
              }}
              onPointerCancel={() => void stopVoiceRecording()}
              onKeyDown={(e) => {
                if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                  e.preventDefault();
                  void startVoiceRecording();
                }
              }}
              onKeyUp={(e) => {
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  void stopVoiceRecording();
                }
              }}
            >
              {transcribing ? <span className="voice-spinner" aria-hidden="true" /> : <Mic />}
              {recording && liveWords !== null && (
                <span className="dictation-live" role="status" aria-live="polite">
                  {liveWords || "Listening…"}
                </span>
              )}
              {recording && (
                <span className="record-time">
                  {Math.floor(recordSeconds / 60)}:{String(recordSeconds % 60).padStart(2, "0")}
                </span>
              )}
            </button>
          )}
          {/* Claude Code: the mic, then the sound wave. */}
          {claudeCode && voiceModeButton}
          {claudeCode && (
            // Claude Code's small chevron after the voice buttons: voice choices.
            <button
              type="button"
              className="iconbutton voice-options"
              aria-label="Voice options"
              aria-haspopup="menu"
              onClick={(e) =>
                setMenu({
                  label: "Voice options",
                  anchor: {
                    ...anchorAbove(e.currentTarget),
                    x: e.currentTarget.getBoundingClientRect().right,
                    align: "end",
                  },
                  items: [
                    {
                      label: "Voice mode",
                      description: "Talk hands-free: a pause sends, and replies are read aloud",
                      toggle: true,
                      checked: !!s.settings.voiceMode,
                      onSelect: () => patch({ voiceMode: !s.settings.voiceMode }),
                    },
                    {
                      label: "Read replies aloud",
                      toggle: true,
                      checked: !!s.settings.autoRead,
                      onSelect: () => patch({ autoRead: !s.settings.autoRead }),
                    },
                    "separator",
                    { label: "Voice settings", onSelect: () => settings("General") },
                  ],
                })
              }
            >
              <ChevronDown />
            </button>
          )}
          {!claudeCode && voiceModeButton}
          {!claudeCode && footerControls}
          {/* Send sits at the right edge in every mode, as in Claude. */}
          {code && !claudeCode && <span className="spacer" />}
          <button
            className={"send " + (busy && !draft.trim() && !files.length ? "stop" : "")}
            aria-label={busy ? (draft.trim() || files.length ? "Queue message" : "Stop generating") : "Send message"}
            title={busy && (draft.trim() || files.length) ? "Send when the current turn finishes" : undefined}
            onClick={busy && !draft.trim() && !files.length ? stop : send}
            disabled={!busy && ((!draft.trim() && !files.length) || requests.length > 0)}
          >
            {busy && !draft.trim() && !files.length ? (
              <Square size={11} fill="currentColor" strokeWidth={0} />
            ) : claudeCode ? (
              <CornerDownLeft size={17} />
            ) : (
              <ArrowUp size={19} />
            )}
          </button>
        </div>
      </div>
      {mode !== "code" && (
        <div className="composer-meta">
          <button
            className={"project-button" + (root ? " has-project" : "")}
            aria-haspopup="dialog"
            aria-expanded={!!projectPicker}
            onClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              setProjectPicker((v) => (v ? null : box));
            }}
          >
            {root ? (
              <>
                <Folder />
                {leaf(root)}
              </>
            ) : (
              "Project or folder"
            )}
            <ChevronDown />
          </button>
          <span className="spacer" />
          {/* Under the composer on the right, as in Claude: the model, then how much it may do on its own. */}
          {mode === "chat" && (
            <button
              className="inline-model"
              aria-haspopup="menu"
              title={model}
              onClick={(e) => chatModelMenu(anchorAbove(e.currentTarget))}
            >
              <span>{model ? modelLabel(model) : "Select model"}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
  return (
    <div className={"app " + mode + " " + (claudeCode ? "claude-code " : "") + (sidebar ? "with-nav" : "no-nav")}>
      {code && !claudeCode && sidebar && (
        <aside className="rail" aria-label="Code shortcuts">
          <button aria-label="New Code chat" className="rail-home" onClick={() => newChat()}>
            <House />
          </button>
          <IconButton label="Projects" onClick={() => nav("projects")}>
            <Folder />
          </IconButton>
          <IconButton label="Scheduled" onClick={() => nav("scheduled")}>
            <Clock3 />
          </IconButton>
          <IconButton label="Explore" onClick={() => nav("explore")}>
            <Compass />
          </IconButton>
          <IconButton label="Ditto Duet" onClick={() => nav("duo")}>
            <DuetIcon />
          </IconButton>
          <IconButton label="Plugins" onClick={() => nav("plugins")}>
            <LayoutGrid />
          </IconButton>
          <div className="spacer" />
          <IconButton label="Companion settings" onClick={() => settings("Mini & Pets")}>
            <PawPrint />
          </IconButton>
        </aside>
      )}
      {sidebar && !duoWindow && (
        <aside className="sidebar" style={{ width: sideWidth }}>
          <Divider
            label="Resize sidebar"
            value={sideWidth}
            min={titleRow ? 256 : 200}
            max={440}
            edge="right"
            onLive={setLiveSide}
            onCommit={(v) => {
              setLiveSide(null);
              patch({ sidebarWidth: v });
            }}
          />
          <div className={"traffic-space" + (titleRow ? " title-row" : "")} data-tauri-drag-region>
            {titleControls}
          </div>
          <div className="sidebar-scroll">
            {!titleRow && (
              <div className="switcher">
                <button onClick={() => setMode("chat")}>
                  <MessageCircle />
                  Chat
                </button>
                <button className="current" onClick={() => setMode("code")}>
                  <Code2 />
                  Code
                </button>
              </div>
            )}
            <nav>
              <button className={page === "home" && !thread ? "selected" : ""} onClick={() => newChat()}>
                {code && !claudeCode ? <SquarePen /> : <Plus />}
                {newSessionLabel}
              </button>
              {visibleNavItems.map(([key, label, Icon]) => (
                <div key={key} className="navitem">
                  <button
                    className={page === key ? "selected" : ""}
                    onClick={() => openNavItem(key)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openNavContext(key, { x: e.clientX, y: e.clientY });
                    }}
                  >
                    {key === "duo" && s.duo ? (
                      <span className="nav-pet" aria-hidden>
                        <Pet kind={s.duo.pet} size={18} interactive={false} />
                      </span>
                    ) : (
                      <Icon />
                    )}
                    {navLabel(key, label)}
                    {badges[key] && <span className="nav-beta">{badges[key]}</span>}
                    {key === "duo" && !!s.duo?.approvals.some((v) => v.status === "pending") && (
                      <i className="nav-badge" aria-label="Needs your OK" />
                    )}
                  </button>
                </div>
              ))}
              {/* Claude shows More only once something has been moved under it. */}
              {hiddenNav.length > 0 && (
                <div className="navitem">
                  <button
                    aria-haspopup="menu"
                    aria-expanded={menu?.label === "More"}
                    className={menu?.label === "More" ? "selected" : ""}
                    onClick={(e) => (menu?.label === "More" ? setMenu(null) : openMoreMenu(e.currentTarget))}
                  >
                    <Ellipsis />
                    More
                    {moreNavItems.some(([key]) => key === "duo") &&
                      !!s.duo?.approvals.some((v) => v.status === "pending") && (
                        <i className="nav-badge" aria-label="Needs your OK" />
                      )}
                  </button>
                </div>
              )}
            </nav>
            {(sidebarRecent.some((t) => t.pinned) || starredProjects.length > 0) && (
              <>
                <div className="sectionlabel">
                  {mode === "chat" ? <Star /> : <Pin />}
                  {mode === "chat" ? "Starred" : "Pinned"}
                </div>
                {starredProjects.map((p) => (
                  <div
                    key={p}
                    className={"thread-row starred-project" + (page === "project" && s.root === p ? " selected" : "")}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openProjectMenu(p, { x: e.clientX, y: e.clientY });
                    }}
                  >
                    <button onClick={() => openProject(p)}>
                      <FolderOpen />
                      {leaf(p)}
                    </button>
                  </div>
                ))}
                {sidebarRecent.filter((t) => t.pinned).map(threadRow)}
              </>
            )}
            {sections.map((v) => {
              const list = modeRecent.filter((t) => t.section === v.id && !t.done);
              const open = !closedSections.includes(v.id);
              return (
                <div key={v.id} className="user-section">
                  <div
                    className={
                      "sectionlabel section-head" +
                      (menu?.label === "Section options for " + v.name ? " menu-open" : "") +
                      (dropSection === v.id ? " drop-target" : "")
                    }
                    {...sessionDrop(v.id, (ids) => moveTo(ids, v.id))}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openSectionMenu(v, { x: e.clientX, y: e.clientY });
                    }}
                  >
                    <button
                      className="section-toggle"
                      aria-expanded={open}
                      onClick={() => setClosedSections((a) => (open ? [...a, v.id] : a.filter((x) => x !== v.id)))}
                    >
                      {open ? <ChevronDown /> : <ChevronRight />}
                      {v.name}
                    </button>
                    <button
                      className="iconbutton"
                      aria-label={"Options for section " + v.name}
                      aria-haspopup="menu"
                      onClick={(e) => openSectionMenu(v, anchorBelow(e.currentTarget, "end"))}
                    >
                      <Ellipsis />
                    </button>
                  </div>
                  {open && (list.length ? list.map(threadRow) : <small className="quiet">No sessions here</small>)}
                </div>
              );
            })}
            {code && s.projects.length > 0 && (
              <>
                <div className="sectionlabel">
                  Projects
                  {claudeCode && (
                    <IconButton label="Sort projects" onClick={() => setDialog("project-order")}>
                      <ListFilter />
                    </IconButton>
                  )}
                  <button aria-label="Add project" onClick={() => void addProject()}>
                    <FolderPlus />
                  </button>
                </div>
                {sidebarProjects.map((path) => (
                  <div key={path}>
                    <div
                      className={
                        "projectrow" +
                        (menu?.label === "Project options for " + leaf(path) ? " menu-open" : "") +
                        (dragProject && dragProject !== path && dropProject === path ? " drop-target" : "")
                      }
                      draggable
                      onDragStart={(e) => {
                        setDragProject(path);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/x-ditto-project", path);
                      }}
                      onDragOver={(e) => {
                        if (!dragProject) return;
                        e.preventDefault();
                        setDropProject(path);
                      }}
                      onDragEnd={() => {
                        setDragProject(null);
                        setDropProject(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const from = dragProject;
                        setDragProject(null);
                        setDropProject(null);
                        if (!from || from === path) return;
                        // Dragging sets a custom order, kept until another sort is picked.
                        const list = sidebarProjects.filter((p) => p !== from);
                        list.splice(
                          list.indexOf(path) + (sidebarProjects.indexOf(from) < sidebarProjects.indexOf(path) ? 1 : 0),
                          0,
                          from,
                        );
                        update((a) => ({ ...a, projects: list, settings: { ...a.settings, projectOrder: "custom" } }));
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        openProjectMenu(path, { x: e.clientX, y: e.clientY });
                      }}
                    >
                      <button
                        onClick={() =>
                          setCollapsed((a) => (a.includes(path) ? a.filter((x) => x !== path) : [...a, path]))
                        }
                      >
                        {collapsed.includes(path) ? <ChevronRight /> : <ChevronDown />}
                        <Folder />
                        {leaf(path)}
                        {collapsed.includes(path) &&
                          (() => {
                            // A folded project still says when one of its sessions needs a look.
                            const mine = modeRecent.filter((t) => t.root === path);
                            const live = mine.filter((t) => running[t.id]).length;
                            const unread = mine.filter((t) => t.unread).length;
                            return live ? (
                              <i
                                className="live project-status"
                                role="img"
                                aria-label={live + (live === 1 ? " session running" : " sessions running")}
                              />
                            ) : unread ? (
                              <i
                                className="unread-dot project-status"
                                role="img"
                                aria-label={unread + (unread === 1 ? " unread session" : " unread sessions")}
                              />
                            ) : null;
                          })()}
                      </button>
                      <button
                        type="button"
                        className="iconbutton"
                        title={"Options for " + leaf(path)}
                        aria-label={"Options for " + leaf(path)}
                        aria-haspopup="menu"
                        aria-expanded={menu?.label === "Project options for " + leaf(path)}
                        onClick={(e) =>
                          menu?.label === "Project options for " + leaf(path)
                            ? setMenu(null)
                            : openProjectMenu(path, anchorBelow(e.currentTarget, "end"))
                        }
                      >
                        <Ellipsis />
                      </button>
                      <IconButton label={"New chat in " + leaf(path)} onClick={() => newChat("code", path)}>
                        <Plus />
                      </IconButton>
                    </div>
                    {!collapsed.includes(path) && (
                      <div className="nested">
                        {(() => {
                          const all = sidebarRecent.filter((t) => t.root === path && !t.pinned);
                          const shown = projectShown[path] ?? 12;
                          return (
                            <>
                              {all.slice(0, shown).map(threadRow)}
                              {all.length > shown && (
                                <button
                                  className="view-all show-more"
                                  onClick={() => setProjectShown((a) => ({ ...a, [path]: shown + 20 }))}
                                >
                                  Show more ({all.length - shown})
                                </button>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
            {s.settings.showRecents && (!claudeCode || sidebarRecent.some((t) => !t.root)) && (
              <>
                <button
                  className={"sectionlabel section-toggle" + (dropSection === "recents" ? " drop-target" : "")}
                  {...sessionDrop("recents", (ids) => moveTo(ids, undefined))}
                  aria-expanded={!recentsClosed}
                  onClick={() => setRecentsClosed((v) => !v)}
                >
                  Recents {recentsClosed ? <ChevronRight /> : <ChevronDown />}
                </button>
                {!recentsClosed &&
                  (code ? (
                    byDay(sidebarRecent.filter((t) => !t.pinned && !t.root).slice(0, 60)).map(([day, list]) => (
                      <div key={day} className="day-group" role="group" aria-label={day}>
                        <div className="day-label">{day}</div>
                        {list.map(threadRow)}
                      </div>
                    ))
                  ) : (
                    // Claude's chat sidebar is one list, newest first, with no date headings.
                    <div className="recent-list" role="group" aria-label="Recent chats">
                      {sidebarRecent
                        .filter((t) => !t.pinned)
                        .slice(0, 60)
                        .map(threadRow)}
                    </div>
                  ))}
                {(mode === "chat" || recent.length > 0 || s.threads.some((t) => t.archived)) && (
                  <button
                    className="view-all"
                    onClick={() => {
                      setHistoryTab("recent");
                      nav("archive");
                    }}
                  >
                    View all
                  </button>
                )}
                {!recent.length && <small className="quiet">No conversations yet</small>}
              </>
            )}
            {doneRecent.length > 0 && (
              <>
                <button
                  className="sectionlabel section-toggle"
                  aria-expanded={showDone}
                  onClick={() => setShowDone((v) => !v)}
                >
                  Done ({doneRecent.length}) {showDone ? <ChevronDown /> : <ChevronRight />}
                </button>
                {showDone && doneRecent.slice(0, 60).map(threadRow)}
              </>
            )}
          </div>
          {accountFoot}
        </aside>
      )}
      <main style={{ "--panel-width": panelWidth + "px" } as React.CSSProperties}>
        {page === "explore" && (
          <div className={"explore-window-bar" + (!sidebar ? " after-controls" : "")} data-tauri-drag-region />
        )}
        {usesContentHeader ? (
          collapsedTitle
        ) : (
          <header data-tauri-drag-region>
            {collapsedTitle}
            {claudeCode && !thread && page === "home" && <small>New session</small>}
            {page === "home" &&
              thread &&
              (renaming === thread.id && renameAt === "header" ? (
                renameField(thread, "rename-input header-rename")
              ) : (
                <button
                  className="header-title"
                  aria-haspopup="menu"
                  onClick={(e) => openSessionMenu(thread, anchorBelow(e.currentTarget))}
                  onDoubleClick={() => startRename(thread.id, "header")}
                >
                  {thread.title}
                  {/* Claude Code puts a "···" after the session's name; Chat keeps the chevron. */}
                  {claudeCode ? <Ellipsis className="header-title-more" /> : <ChevronDown />}
                </button>
              ))}
            {page === "home" && thread && phone.shared.some((v) => v.id === thread.id) && (
              <button
                type="button"
                className={"header-remote" + (phone.phones ? " live" : "")}
                aria-label={phone.phones ? "Remote Control: phone connected" : "Remote Control is on"}
                title="Remote Control"
                onClick={() => setRemoteFor(thread.id)}
              >
                <Smartphone />
              </button>
            )}
            <span className="spacer" data-tauri-drag-region />
            {page === "home" && mode === "chat" && thread && thread.messages.length > 0 && (
              // Claude's Share; Ditto keeps chats on this Mac, so it copies or saves the chat instead of a link.
              <button
                type="button"
                className="header-share"
                aria-haspopup="menu"
                onClick={(e) =>
                  setMenu({
                    anchor: anchorBelow(e.currentTarget, "end"),
                    label: "Share chat",
                    header: "Chats stay on this Mac",
                    items: [
                      {
                        label: "Copy chat as Markdown",
                        icon: <Copy />,
                        onSelect: () => void copy(transcript(thread)),
                      },
                      {
                        label: "Save as Markdown…",
                        icon: <ArrowDownToLine />,
                        onSelect: () =>
                          exportFile({
                            name:
                              thread.title
                                .replace(/[^\w -]+/g, "")
                                .slice(0, 60)
                                .trim() + ".md" || "chat.md",
                            content: transcript(thread),
                          }).catch((err) => notify(String(err))),
                      },
                    ],
                  })
                }
              >
                <Share />
                Share
              </button>
            )}
            {page === "home" && mode === "chat" && (
              <IconButton
                label={incognito || thread?.incognito ? "Leave incognito" : "Incognito chat"}
                active={incognito || !!thread?.incognito}
                onClick={() => {
                  // Claude's ghost: start a chat that is not saved to history.
                  if (thread?.incognito || incognito) newChat("chat");
                  else {
                    if (thread) newChat("chat");
                    setIncognito(true);
                  }
                }}
              >
                <Ghost />
              </IconButton>
            )}
            {page === "home" && root && !claudeCode && mode !== "chat" && (
              <IconButton label="Open terminal" active={terminalOpen} onClick={() => setTerminalOpen((v) => !v)}>
                <Terminal />
              </IconButton>
            )}
            {claudeCode && !thread && page === "home" && (
              // Claude Code's new-session header links to what changed in the latest release.
              <button className="whats-new" onClick={() => openWeb(DITTO_REPO + "/releases/latest")}>
                What's new
              </button>
            )}
            {page === "home" && claudeCode && (
              <IconButton
                label="Session details"
                active={details}
                onClick={() =>
                  setDetails((v) => {
                    localStorage.setItem("sessionDetails", v ? "0" : "1");
                    return !v;
                  })
                }
              >
                <ListIcon />
              </IconButton>
            )}
            {page === "home" && (claudeCode || root) && mode !== "chat" && (
              <IconButton
                label={claudeCode ? "Open side panel" : "Inspect project"}
                active={!!inspector}
                onClick={() => setInspector((v) => (v ? null : claudeCode ? "home" : "files"))}
              >
                <PanelRight />
              </IconButton>
            )}
          </header>
        )}
        <div className="work-area" style={{ "--panel-width": panelWidth + "px" } as React.CSSProperties}>
          <div className="canvas">
            {page === "home" &&
              (!thread ? (
                <div className={"welcome " + (code ? "welcome-code" : "welcome-chat")}>
                  {claudeCode ? (
                    <div className="new-session">
                      {/* Claude Code's home: a serif greeting over the composer, with its mascot on the box. */}
                      <h1>
                        What’s up next
                        {(s.settings.displayName || systemName) &&
                          ", " + (s.settings.displayName || systemName).split(" ")[0]}
                        ?
                      </h1>
                      <div className="session-mascot">
                        <Pet kind={s.settings.pet === "none" ? "ember" : s.settings.pet} size={40} />
                      </div>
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
                                in <button onClick={() => setDialog("project")}>{leaf(root)}</button>
                              </>
                            ) : (
                              ""
                            )}
                            ?
                          </>
                        ) : incognito && mode === "chat" ? (
                          <span key="incognito">You're incognito</span>
                        ) : (
                          <span key={hello}>{hello}</span>
                        )}
                      </h1>
                      {incognito && mode === "chat" && (
                        <p className="incognito-note">
                          Incognito chats aren't saved to your history or kept after you leave them.
                        </p>
                      )}
                    </div>
                  )}
                  {composer}
                  {claudeCode && (
                    <>
                      {root && !s.settings.dismissedInstructions.includes(root) && (
                        <div className="instruction-card">
                          <button className="instructions-btn" onClick={editInstructions}>
                            <BookOpen />
                            Add instructions <small>{instructionsFile}</small>
                          </button>
                          <IconButton
                            label="Dismiss adding instructions"
                            onClick={() =>
                              patch({
                                dismissedInstructions: [...s.settings.dismissedInstructions, root],
                              })
                            }
                          >
                            <X />
                          </IconButton>
                        </div>
                      )}
                    </>
                  )}
                  {/* Claude's home shows your recent work instead of prompt starters once there is some. */}
                  {mode === "chat" && !library.length && (
                    <div className="chat-starters">
                      <div className="starter-chips" role="group" aria-label="Prompt starters">
                        {Object.entries(starters).map(([name, [Icon]]) => (
                          <button
                            key={name}
                            aria-label={name + " prompts"}
                            aria-pressed={starter === name}
                            className={starter === name ? "current" : ""}
                            onClick={() => setStarter((v) => (v === name ? null : name))}
                          >
                            <Icon />
                            {name}
                          </button>
                        ))}
                      </div>
                      {starter && (
                        <div className="starter-list" role="list">
                          {starters[starter][1].map((text) => (
                            <button
                              key={text}
                              role="listitem"
                              onClick={() => {
                                setDraft(text);
                                setStarter(null);
                                focusDraft(30);
                              }}
                            >
                              {text}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {!code && library.length > 0 && (
                    <div className="recent-art">
                      <div>
                        Recent artifacts
                        <button onClick={() => nav("artifacts")}>View all</button>
                      </div>
                      <div className="art-grid">
                        {[...library]
                          .sort((a, b) => b.date - a.date)
                          .slice(0, 3)
                          .map((x) => (
                            <button key={x.id} onClick={() => setArt(x)}>
                              <ArtifactThumb art={x} />
                              <span className="art-card-foot">
                                <span>{x.title}</span>
                                <time dateTime={new Date(x.date).toISOString()}>{shortDate(x.date)}</time>
                              </span>
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {find > 0 && <FindBar key={find} root={findRoot} close={() => setFind(0)} />}
                  <Outline
                    messages={thread.messages}
                    jump={(id) => {
                      const at = thread.messages.findIndex((m) => m.id === id);
                      const go = () =>
                        scrollBox.current
                          ?.querySelector(`[data-mid="${id}"]`)
                          ?.scrollIntoView({ block: "start", behavior: "smooth" });
                      if (at >= 0 && at < firstShown) {
                        jumpTo.current = id;
                        setEarlier((n) => n + (firstShown - at) + MESSAGE_WINDOW);
                      } else go();
                    }}
                  />
                  <div
                    className={"messages" + (s.settings.transcriptView === "focus" ? " focus" : "")}
                    ref={scrollBox}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
                      if (follow.current !== atBottom) setAtBottom(follow.current);
                      if (el.scrollTop < 80 && firstShown > 0 && keepPlace.current === null) showEarlier();
                      // Back at the latest message: unload the earlier ones again, keeping the place.
                      else if (
                        earlier > 0 &&
                        find === 0 &&
                        keepPlace.current === null &&
                        el.scrollHeight - el.scrollTop - el.clientHeight < 24
                      ) {
                        keepPlace.current = el.scrollHeight - el.scrollTop;
                        setEarlier(0);
                      }
                    }}
                  >
                    <div className="message-inner">
                      {firstShown > 0 && (
                        <button className="show-earlier" onClick={showEarlier}>
                          Show earlier messages ({firstShown})
                        </button>
                      )}
                      {thread.messages.map((m, i) =>
                        i < firstShown ? null : m.role === "tool" &&
                          !fileCallIds.has(m.callId ?? "") ? null : m.role === "tool" ? (
                          <div className="tool-note" key={m.id}>
                            <Check size={14} /> Tool result added
                          </div>
                        ) : m.role === "assistant" &&
                          !m.content.trim() &&
                          !m.error &&
                          m.calls?.length &&
                          m.calls.every(isWebCall) ? (
                          // Web steps read as one compact list, like Claude's research progress.
                          <ul className="web-steps" key={m.id} aria-label="Web steps">
                            {(m.activity ?? []).map((v, n) => (
                              <li key={n}>
                                {v.startsWith("Searched") ? <Search size={13} /> : <Globe size={13} />}
                                {v}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <React.Fragment key={m.id}>
                            {m.role === "user" && !!m.files?.length && (
                              // Like Claude: attachments sit above the message, images as thumbnails.
                              <div className="user-files" aria-label="Attachments">
                                {m.files.map((f, n) =>
                                  f.mime?.startsWith("image/") ? (
                                    <button
                                      className="user-image"
                                      key={n}
                                      title={f.name}
                                      aria-label={"Open " + f.name}
                                      onClick={() => setLightbox("data:" + f.mime + ";base64," + f.content)}
                                    >
                                      <img alt={f.name} src={safeImage("data:" + f.mime + ";base64," + f.content)} />
                                    </button>
                                  ) : (
                                    <span className="user-file" key={n} title={f.name}>
                                      <FileText />
                                      <span>
                                        <b>{/^Pasted text/.test(f.name) ? "Pasted" : f.name}</b>
                                        <small>
                                          {/^Pasted text/.test(f.name)
                                            ? f.content.replace(/\n$/, "").split("\n").length.toLocaleString() +
                                              " lines"
                                            : (f.name.split(".").pop() ?? "file").toUpperCase()}
                                        </small>
                                      </span>
                                    </span>
                                  ),
                                )}
                              </div>
                            )}
                            {(m.role !== "user" || !!m.content.trim() || !m.files?.length || editing?.id === m.id) && (
                              <article
                                data-mid={m.id}
                                className={
                                  "message " +
                                  m.role +
                                  // Tool steps with no words stack tightly, as Claude lists them.
                                  (m.role === "assistant" && !m.content.trim() && !m.error && m.activity?.length
                                    ? " steps-only"
                                    : "")
                                }
                              >
                                {m.role === "assistant" && m.reasoning?.trim() && (
                                  <ThinkingBlock
                                    key={"t" + s.settings.transcriptView}
                                    text={m.reasoning}
                                    ms={m.thoughtMs}
                                    active={busy && i === thread.messages.length - 1 && !m.content}
                                    open={
                                      s.settings.transcriptView === "thinking" ||
                                      s.settings.transcriptView === "verbose"
                                    }
                                  />
                                )}
                                <div className="message-text">
                                  {m.role === "user" && editing && editing.id === m.id ? (
                                    <div className="message-edit">
                                      <textarea
                                        autoFocus
                                        aria-label="Edit message"
                                        value={editing.text}
                                        rows={Math.min(8, editing.text.split("\n").length + 1)}
                                        onChange={(e) => setEditing({ id: m.id, text: e.target.value })}
                                        onKeyDown={(e) => {
                                          if (e.key === "Escape") setEditing(null);
                                          if (e.key === "Enter" && !e.shiftKey) {
                                            e.preventDefault();
                                            saveEdit();
                                          }
                                        }}
                                      />
                                      <div className="actions end">
                                        <button onClick={() => setEditing(null)}>Cancel</button>
                                        <button className="primary" disabled={!editing.text.trim()} onClick={saveEdit}>
                                          Save
                                        </button>
                                      </div>
                                    </div>
                                  ) : m.role === "user" ? (
                                    m.content
                                  ) : (
                                    <Smooth
                                      // A failed turn's error is shown once, in the notice below.
                                      text={
                                        m.error && m.content.trim() === m.error.trim() ? "" : splitNext(m.content).text
                                      }
                                      live={busy && i === thread.messages.length - 1}
                                    >
                                      {(shownText) =>
                                        replyParts(m, shownText).map((part, n) =>
                                          typeof part === "string" ? (
                                            <div className="reply-text" key={n}>
                                              {markdown(part)}
                                            </div>
                                          ) : (
                                            <ToolSteps
                                              key={n + ":" + s.settings.transcriptView}
                                              steps={part}
                                              open={s.settings.transcriptView === "verbose"}
                                              live={
                                                busy &&
                                                i === thread.messages.length - 1 &&
                                                n === replyParts(m, shownText).length - 1
                                              }
                                            />
                                          ),
                                        )
                                      }
                                    </Smooth>
                                  )}
                                </div>
                                {m.role !== "user" &&
                                  m.files?.map((f, n) => (
                                    <span className="filetag" key={n}>
                                      {f.mime ? (
                                        <img alt={f.name} src={safeImage("data:" + f.mime + ";base64," + f.content)} />
                                      ) : (
                                        <Paperclip />
                                      )}
                                      {f.name}
                                    </span>
                                  ))}
                                {m.calls
                                  ?.filter(
                                    (c) =>
                                      c.function.name === "read_project_file" || c.function.name === "propose_file",
                                  )
                                  .map((c) => {
                                    const write = c.function.name === "propose_file";
                                    const result = thread.messages.find((v) => v.callId === c.id);
                                    if (result) {
                                      // Once decided, the chip says what happened, like Claude Code's "Edited file".
                                      let path = "";
                                      try {
                                        path = JSON.parse(c.function.arguments).path ?? "";
                                      } catch {
                                        /* Shown without a name. */
                                      }
                                      const declined = result.content === "User declined this request.";
                                      return (
                                        <span
                                          className={"tool-request done" + (declined ? " declined" : "")}
                                          key={c.id}
                                        >
                                          {declined ? <X /> : <Check />}
                                          {(declined ? "Declined " : write ? "Edited " : "Read ") +
                                            (path ? leaf(path) : "a file")}
                                        </span>
                                      );
                                    }
                                    return (
                                      <button
                                        className="tool-request"
                                        key={c.id}
                                        disabled={!requests.some((r) => r.id === c.id)}
                                        onClick={() => setReview(c)}
                                      >
                                        <FileCode2 />
                                        {write ? "Review proposed edit" : "Review file request"}
                                        <ChevronRight />
                                      </button>
                                    );
                                  })}
                                {m.activity?.length && (!m.steps || s.settings.transcriptView === "verbose") && (
                                  <details
                                    className="activity-log"
                                    key={"a" + s.settings.transcriptView}
                                    open={s.settings.transcriptView === "verbose"}
                                  >
                                    <summary>
                                      <ChevronRight size={14} className="activity-chev" />
                                      {m.activity.length === 1 ? m.activity[0] : m.activity.length + " steps"}
                                    </summary>
                                    {m.activity.map((v, i) => (
                                      <div key={i}>
                                        <Terminal size={13} />
                                        {v}
                                      </div>
                                    ))}
                                  </details>
                                )}
                                {m.todos?.length ? <TodoList todos={m.todos} /> : null}
                                {m.cost?.usd !== undefined && !busy && (
                                  <div className="turn-cost">
                                    {m.cost.turns ? m.cost.turns + (m.cost.turns === 1 ? " turn · " : " turns · ") : ""}
                                    {((m.cost.input ?? 0) + (m.cost.output ?? 0)).toLocaleString()} tokens
                                    {m.cost.usd ? " · $" + m.cost.usd.toFixed(4) : ""}
                                    {m.cost.durationMs ? " · " + Math.round(m.cost.durationMs / 1000) + "s" : ""}
                                  </div>
                                )}
                                {i === thread.messages.length - 1 &&
                                  (permissions[thread.id] || []).map((req) => (
                                    <ApprovalCard
                                      key={req.id}
                                      req={req}
                                      decide={(allow, input, always) => decideFor(thread.id, req, allow, input, always)}
                                    />
                                  ))}
                                {m.role === "assistant" && busy && i === thread.messages.length - 1 && (
                                  <div className="msg-working" role="status">
                                    {thread.mode !== "chat" ? (
                                      // Claude Code's line: four dots, what it is doing now, and the time.
                                      <>
                                        <DotSpinner />
                                        <span className="working-verb">
                                          <span className="shimmer working-step">
                                            {m.steps?.at(-1)?.text.replace(/[.…]+$/, "") || <Verb />}
                                          </span>
                                          <Elapsed />
                                        </span>
                                      </>
                                    ) : (
                                      <LiveMark phase={m.content ? "writing" : "thinking"} />
                                    )}
                                  </div>
                                )}
                                {m.role === "assistant" &&
                                  !(i === thread.messages.length - 1 && busy) &&
                                  (() => {
                                    const next = splitNext(m.content).next;
                                    if (!next) return null;
                                    const last = i === thread.messages.length - 1;
                                    return (
                                      <NextStep
                                        next={next}
                                        answer={last && !busy ? (text) => sendTo(thread, text) : undefined}
                                      />
                                    );
                                  })()}
                                {m.error &&
                                !(i === thread.messages.length - 1 && busy) &&
                                /^(Stopped|Interrupted|Cancel)/i.test(m.error) ? (
                                  // You stopped it: a quiet note, as in Claude, not an error box.
                                  <div className="stopped-note">
                                    {/* A small solid stop mark, not an outline that reads as a checkbox. */}
                                    <span className="stopped-mark" aria-hidden="true" />
                                    {/^Interrupted/i.test(m.error) ? "Interrupted" : "Stopped"}
                                    {i === thread.messages.length - 1 && cutOff(m) && (
                                      <button onClick={retry}>Continue</button>
                                    )}
                                  </div>
                                ) : (
                                  m.error &&
                                  !(i === thread.messages.length - 1 && busy) && (
                                    // Claude's error: a quiet card with an icon, the reason, and Retry at the side.
                                    <div className="notice turn-error" role="alert">
                                      <CircleAlert className="turn-error-icon" aria-hidden="true" />
                                      <span className="turn-error-text">
                                        {m.error.replace(/^(Internal error|Error):\s*/i, "")}
                                      </span>
                                      {i === thread.messages.length - 1 && (
                                        <button className="turn-error-retry" onClick={retry}>
                                          <RotateCcw aria-hidden="true" />
                                          {cutOff(m) ? "Continue" : "Retry"}
                                        </button>
                                      )}
                                    </div>
                                  )
                                )}
                                {(() => {
                                  // Claude Code's "Changed N files" card ends each turn that edited the project,
                                  // above the reply's copy / fork / pin row.
                                  if (!claudeCode || !thread.root || m.role !== "assistant") return null;
                                  const next = thread.messages.slice(i + 1).find((v) => v.role !== "tool");
                                  if (next && next.role !== "user") return null;
                                  if (!next && busy) return null;
                                  const asked = thread.messages
                                    .slice(0, i)
                                    .reverse()
                                    .find((v) => v.role === "user");
                                  if (!asked?.checkpoint || (next && !next.checkpoint)) return null;
                                  return (
                                    <TurnChanges
                                      root={thread.root}
                                      from={asked.checkpoint}
                                      to={next?.checkpoint}
                                      undo={
                                        next ? undefined : () => setRestoreAsk({ thread: thread.id, message: asked.id })
                                      }
                                      view={() => setInspector("diff")}
                                    />
                                  );
                                })()}
                                {m.content && !busy && editing?.id !== m.id && (
                                  <div
                                    className={
                                      "msg-actions" +
                                      (m.role === "assistant" && i === thread.messages.length - 1 ? " latest" : "")
                                    }
                                  >
                                    {m.role === "assistant" && i === thread.messages.length - 1 && (
                                      <span className="msg-mark" title={m.model}>
                                        <Mark size={20} />
                                      </span>
                                    )}
                                    <IconButton
                                      label={m.role === "user" ? "Copy message" : "Copy response"}
                                      onClick={() => copy(splitNext(m.content).text)}
                                    >
                                      <Copy />
                                    </IconButton>
                                    {m.role === "assistant" && !!m.content && claudeCode && (
                                      // Claude Code's row: copy, fork, pin, read aloud, ask in side chat, then the time.
                                      <>
                                        <IconButton label="Fork from here" onClick={() => forkThread(thread, i)}>
                                          <Split className="fork-icon" />
                                        </IconButton>
                                        <IconButton
                                          label={m.pinned ? "Unpin message" : "Pin message"}
                                          active={!!m.pinned}
                                          onClick={() =>
                                            modifyThread(thread.id, (v) => ({
                                              ...v,
                                              messages: v.messages.map((x) =>
                                                x.id === m.id ? { ...x, pinned: !x.pinned } : x,
                                              ),
                                            }))
                                          }
                                        >
                                          {m.pinned ? <PinOff /> : <Pin />}
                                        </IconButton>
                                        <IconButton
                                          label={reading === m.id ? "Stop reading" : "Read aloud"}
                                          active={reading === m.id}
                                          onClick={() => readAloud(m.id, m.content)}
                                        >
                                          {reading === m.id ? (
                                            <Square className="stop-glyph" fill="currentColor" />
                                          ) : (
                                            <Volume2 />
                                          )}
                                        </IconButton>
                                        <IconButton
                                          label="Ask about this in side chat"
                                          onClick={() => {
                                            const quote = m.content.replace(/\s+/g, " ").trim();
                                            setDraft(
                                              `/btw About “${quote.slice(0, 60)}${quote.length > 60 ? "…" : ""}”: `,
                                            );
                                            focusDraft();
                                          }}
                                        >
                                          <ChatBubbleIcon />
                                        </IconButton>
                                      </>
                                    )}
                                    {m.role === "assistant" && !!m.content && !claudeCode && (
                                      <>
                                        <IconButton
                                          label={reading === m.id ? "Stop reading" : "Read aloud"}
                                          active={reading === m.id}
                                          onClick={() => readAloud(m.id, m.content)}
                                        >
                                          {reading === m.id ? (
                                            <Square className="stop-glyph" fill="currentColor" />
                                          ) : (
                                            <Volume2 />
                                          )}
                                        </IconButton>
                                        <IconButton
                                          label="Give positive feedback"
                                          active={m.feedback === "up"}
                                          onClick={() => {
                                            rate(thread.id, m.id, m.feedback === "up" ? undefined : "up");
                                            if (m.feedback !== "up") notify("Thanks for the feedback");
                                          }}
                                        >
                                          <ThumbsUp />
                                        </IconButton>
                                        <IconButton
                                          label="Give negative feedback"
                                          active={m.feedback === "down"}
                                          onClick={() =>
                                            m.feedback === "down"
                                              ? rate(thread.id, m.id, undefined)
                                              : setFeedback({ thread: thread.id, message: m.id, note: "" })
                                          }
                                        >
                                          <ThumbsDown />
                                        </IconButton>
                                      </>
                                    )}
                                    {m.role === "user" && !!m.content.trim() && (
                                      <IconButton label="Remember this" onClick={() => remember(m.content)}>
                                        <Brain />
                                      </IconButton>
                                    )}
                                    {m.role === "user" && m.checkpoint && thread.root && (
                                      <IconButton
                                        label="Restore code to before this message"
                                        disabled={busy}
                                        onClick={() => setRestoreAsk({ thread: thread.id, message: m.id })}
                                      >
                                        <HistoryIcon />
                                      </IconButton>
                                    )}
                                    {m.role === "user" && !thread.harnessSession && (
                                      <IconButton
                                        label="Edit message"
                                        onClick={() => setEditing({ id: m.id, text: m.content })}
                                      >
                                        <Pencil />
                                      </IconButton>
                                    )}
                                    {(m.alts?.length ?? 0) > 1 && (
                                      <span className="versions" role="group" aria-label="Response versions">
                                        <IconButton
                                          label="Previous version"
                                          disabled={busy || (m.altAt ?? 0) === 0}
                                          onClick={() => showVersion(thread.id, m.id, (m.altAt ?? 0) - 1)}
                                        >
                                          <ChevronLeft />
                                        </IconButton>
                                        <span className="version-count">
                                          {(m.altAt ?? 0) + 1} / {m.alts!.length}
                                        </span>
                                        <IconButton
                                          label="Next version"
                                          disabled={busy || (m.altAt ?? 0) >= m.alts!.length - 1}
                                          onClick={() => showVersion(thread.id, m.id, (m.altAt ?? 0) + 1)}
                                        >
                                          <ChevronRight />
                                        </IconButton>
                                      </span>
                                    )}
                                    {m.role === "assistant" && i === thread.messages.length - 1 && !m.error && (
                                      <IconButton label="Retry" onClick={retry}>
                                        <RotateCcw />
                                      </IconButton>
                                    )}
                                    {m.role === "assistant" &&
                                      i === thread.messages.length - 1 &&
                                      thread.mode === "chat" &&
                                      !thread.harnessSession &&
                                      (catalogs[p.id]?.length ?? 0) > 1 && (
                                        <IconButton
                                          label="Retry with another model"
                                          onClick={(e) =>
                                            setMenu({
                                              label: "Retry with",
                                              anchor: anchorAbove(e.currentTarget),
                                              header: "Retry with",
                                              items: (catalogs[p.id] ?? []).slice(0, 10).map((v) => ({
                                                label: modelLabel(v.id),
                                                description:
                                                  v.id === (m.model ?? model) ? "Used for this reply" : undefined,
                                                checked: v.id === (m.model ?? model),
                                                onSelect: () => retryWith(v.id),
                                              })),
                                            })
                                          }
                                        >
                                          <ChevronDown />
                                        </IconButton>
                                      )}
                                    {m.role === "assistant" &&
                                      i === thread.messages.length - 1 &&
                                      thread.mode === "chat" && (
                                        <small className="disclaimer">
                                          Ditto can make mistakes. Please double-check responses.
                                        </small>
                                      )}
                                    {m.at && (
                                      <time
                                        className="msg-time"
                                        dateTime={new Date(m.at).toISOString()}
                                        title={new Date(m.at).toLocaleString()}
                                      >
                                        {claudeCode && m.role === "assistant" ? timeAgo(m.at) : messageTime(m.at)}
                                      </time>
                                    )}
                                  </div>
                                )}
                              </article>
                            )}
                          </React.Fragment>
                        ),
                      )}
                      <div ref={end} />
                    </div>
                  </div>
                  <div className="bottom-composer">
                    {!atBottom && (
                      <button
                        className="to-bottom"
                        aria-label="Scroll to bottom"
                        title="Scroll to bottom"
                        onClick={() => {
                          follow.current = true;
                          setAtBottom(true);
                          scrollBox.current?.scrollTo({ top: scrollBox.current.scrollHeight, behavior: "smooth" });
                        }}
                      >
                        <ArrowDown />
                      </button>
                    )}
                    {composer}
                  </div>
                </>
              ))}
            {lightbox && (
              <div
                className="lightbox"
                role="dialog"
                aria-label="Image"
                tabIndex={-1}
                ref={(el) => el?.focus()}
                onClick={() => setLightbox(null)}
                onKeyDown={(e) => e.key === "Escape" && setLightbox(null)}
              >
                <img alt="" src={safeImage(lightbox)} />
              </div>
            )}
            {page === "duo" && (
              <DuoPage
                s={s}
                setSidebarWidth={(width) => patch({ duoSidebarWidth: width })}
                loadModels={loadCompanionModels}
                threads={s.threads}
                running={running}
                me={(s.settings.displayName || profileName || "").split(" ")[0]}
                apps={s.servers.filter((v) => v.enabled !== false).map((v) => v.name)}
                projects={s.projects}
                markdown={markdown}
                setup={(pet, name, checkEvery) => {
                  update((a) => ({ ...a, duo: { ...newDuo(pet, name), checkEvery } }));
                  duoThreadFor();
                  // Its first look happens now, not at the next tick.
                  window.setTimeout(() => void duoTickRef.current(), 300);
                }}
                patch={patchDuo}
                say={async (text, channel) => {
                  const reply = await duoTurn(text, { channel });
                  return reply.kind === "reply" ? reply.text : null;
                }}
                stop={stopThread}
                permissions={permissions}
                decidePermission={decideFor}
                requestedConversation={requestedCompanionConversation}
                startTask={duoStartTask}
                addTask={duoAddTask}
                startCoding={(id, project) => {
                  const task = ref.current.duo?.tasks.find((t) => t.id === id);
                  if (task)
                    duoCodingSession(task.title, task.title + (task.detail ? "\n\n" + task.detail : ""), project, id);
                }}
                decide={duoDecide}
                openThread={(id) => {
                  const t = ref.current.threads.find((v) => v.id === id);
                  if (t) go(t);
                }}
                openPets={() => settings("Mini & Pets")}
                registerPet={({ id, name }) =>
                  update((a) => ({
                    ...a,
                    settings: {
                      ...a.settings,
                      customPets: [...a.settings.customPets.filter((pet) => pet.id !== id), { id, name }],
                    },
                  }))
                }
                openVoiceSettings={() => settings("General")}
                openProviderSettings={() => settings("Providers")}
                calling={duoCalling}
                setCalling={setDuoCalling}
                openArtifact={(artifact, open) => {
                  duoArtifactSource.current = { id: artifact.id, open };
                  setArt(artifact);
                }}
                openConnectors={() => openPlugins("servers")}
                servers={s.servers}
                connectPlugin={(e) => connectDirectoryEntry(e, update, notify)}
                disconnectPlugin={(v) => disconnectServer(v, update, notify)}
                rail={sidebar}
                windowBar={
                  // Like Claude Duet: the sidebar toggle and a way back, nothing else.
                  <div className="traffic-space title-row" data-tauri-drag-region>
                    <IconButton label="Hide sidebar" onClick={() => setSidebar(false)}>
                      <SidebarIcon />
                    </IconButton>
                    <IconButton label="Go back" onClick={() => (history.index > 0 ? navigateHistory(-1) : nav("home"))}>
                      <ArrowLeft />
                    </IconButton>
                  </div>
                }
                accountFoot={duoFoot}
                newSession={() => newChat("code")}
                showSessions={() => {
                  setMode("code");
                  nav("home");
                }}
                checkNow={() => {
                  patchDuo((d) => ({ ...d, lastSeen: Date.now(), pauseNoted: false }));
                  void duoTickRef.current("check-in");
                }}
              />
            )}
            {page === "plugins" && (
              <Extensions
                key={pluginTab}
                initialTab={pluginTab}
                s={s}
                update={update}
                chooseSkill={selectSkill}
                notify={notify}
                attach={(v) => {
                  setFiles((a) => [...a, v]);
                  setPage("home");
                }}
                runCommand={(name) => {
                  if (mode === "chat") setMode("code");
                  setPage("home");
                  setDraft("/" + name + " ");
                  focusDraft(40);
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
                  <div className="page-title-actions">
                    <button onClick={() => void addProject()}>
                      <FolderPlus />
                      Open folder
                    </button>
                    <button className="primary" onClick={() => setNewProject({ name: "", goal: "" })}>
                      <Plus />
                      New project
                    </button>
                  </div>
                </div>
                {!s.projects.length ? (
                  <Empty icon={<FolderOpen />} title="Start a project">
                    <p>Keep chats, files and instructions together. Create one, or open a folder you already have.</p>
                  </Empty>
                ) : (
                  <div className="cards project-cards">
                    {s.projects.map((v) => {
                      // Like Claude's cards: what the project is for, and when it was last used.
                      const chats = s.threads.filter((t) => t.root === v && !t.archived);
                      const last = Math.max(0, ...chats.map((t) => t.at));
                      return (
                        <div className="project-card-wrap" key={v}>
                          <button
                            className="card project-card"
                            title={v}
                            onClick={() => openProject(v)}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              openProjectMenu(v, { x: e.clientX, y: e.clientY });
                            }}
                          >
                            <Folder />
                            {(s.settings.starredProjects ?? []).includes(v) && (
                              <Star className="card-star" aria-label="Starred" />
                            )}
                            <h3>{leaf(v)}</h3>
                            <p>{projectGoals[v] || v}</p>
                            <small>
                              {chatCount(chats.length)}
                              {last ? " · Updated " + ago(last) : ""}
                            </small>
                          </button>
                          {/* Like Claude's cards: a ··· button in the corner for the project's actions. */}
                          <IconButton
                            className="project-card-more"
                            label={"Project options for " + leaf(v)}
                            onClick={(e) => openProjectMenu(v, anchorBelow(e.currentTarget, "end"))}
                          >
                            <Ellipsis />
                          </IconButton>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {page === "project" && s.root && (
              <div className="library project-page">
                <button className="back-link" onClick={() => nav("projects")}>
                  <ArrowLeft />
                  All projects
                </button>
                <div className="page-title">
                  <div>
                    <h1>
                      {leaf(s.root)}
                      {mode === "chat" && (
                        <button
                          type="button"
                          className={"title-star" + ((s.settings.starredProjects ?? []).includes(s.root) ? " on" : "")}
                          aria-label={
                            (s.settings.starredProjects ?? []).includes(s.root) ? "Unstar project" : "Star project"
                          }
                          aria-pressed={(s.settings.starredProjects ?? []).includes(s.root)}
                          onClick={() => {
                            const list = s.settings.starredProjects ?? [];
                            patch({
                              starredProjects: list.includes(s.root)
                                ? list.filter((v) => v !== s.root)
                                : [...list, s.root],
                            });
                          }}
                        >
                          <Star />
                        </button>
                      )}
                    </h1>
                    <p className="muted project-path">{s.root}</p>
                  </div>
                  <div className="project-actions">
                    <IconButton
                      label={"Project options for " + leaf(s.root)}
                      onClick={(e) => openProjectMenu(s.root, anchorBelow(e.currentTarget, "end"))}
                    >
                      <Ellipsis />
                    </IconButton>
                    <button onClick={() => newChat("chat", s.root)}>
                      <MessageCircle />
                      New chat
                    </button>
                    <button className="primary" onClick={() => newChat("code", s.root)}>
                      <Code2 />
                      New code session
                    </button>
                  </div>
                </div>
                <form
                  className="project-composer"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const text = projectDraft.trim();
                    if (!text) return;
                    setProjectDraft("");
                    newChat("chat", s.root);
                    setDraft(text);
                    setQuickEntry(text);
                  }}
                >
                  <textarea
                    aria-label="Message this project"
                    placeholder="How can I help you today?"
                    rows={2}
                    value={projectDraft}
                    onChange={(e) => setProjectDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        e.currentTarget.form?.requestSubmit();
                      }
                    }}
                  />
                  <button
                    type="submit"
                    className="send"
                    aria-label="Start a chat in this project"
                    disabled={!projectDraft.trim()}
                  >
                    <ArrowUp />
                  </button>
                </form>
                {projectInfo.problem && (
                  <div className="project-problem" role="alert">
                    <span>Ditto can't read this folder right now. {projectInfo.problem}</span>
                    <button
                      onClick={async () => {
                        const folder = await native<string | null>("pick_project").catch((e) => {
                          notify(String(e));
                          return null;
                        });
                        if (!folder) return;
                        update((a) => ({
                          ...a,
                          root: folder,
                          projects: a.projects.includes(folder) ? a.projects : [...a.projects, folder],
                        }));
                        setProjectInfo({ instructions: "", files: null });
                      }}
                    >
                      Reopen folder…
                    </button>
                  </div>
                )}
                <div className="project-columns">
                  <section aria-label="Project chats">
                    <h2>Chats</h2>
                    {(() => {
                      const chats = s.threads
                        .filter((t) => t.root === s.root && !t.archived && !t.incognito)
                        .sort((a, b) => b.at - a.at);
                      return chats.length ? (
                        <ul className="project-chats">
                          {chats.map((t) => (
                            <li key={t.id}>
                              <button onClick={() => go(t)}>
                                {t.mode === "code" ? <Code2 /> : <MessageCircle />}
                                <span>{t.title}</span>
                                <small>{ago(t.at)}</small>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="muted">No chats in this project yet. Start one above.</p>
                      );
                    })()}
                  </section>
                  <aside>
                    <section className="project-panel" aria-label="Instructions">
                      <div className="project-panel-head">
                        <h2>Instructions</h2>
                        <button onClick={editInstructions}>
                          <Pencil />
                          Edit
                        </button>
                      </div>
                      {projectInfo.instructions ? (
                        <p className="project-instructions">{projectInfo.instructions}</p>
                      ) : (
                        <p className="muted">
                          Add instructions to tailor answers in this project. They are saved in {instructionsFile}.
                        </p>
                      )}
                    </section>
                    <section className="project-panel" aria-label="Files">
                      <div className="project-panel-head">
                        <h2>Files</h2>
                        <small>
                          {projectInfo.files
                            ? projectInfo.files.length + (projectInfo.files.length === 1 ? " file" : " files")
                            : ""}
                        </small>
                        <button onClick={() => void addProjectFiles()} disabled={!!projectInfo.problem}>
                          <Plus />
                          Add files
                        </button>
                      </div>
                      {projectInfo.files === null ? (
                        <p className="muted">Reading files…</p>
                      ) : projectInfo.files.length ? (
                        <ul className="project-files">
                          {projectInfo.files.slice(0, 40).map((f) => (
                            <li key={f}>
                              <FileText />
                              {f}
                            </li>
                          ))}
                          {projectInfo.files.length > 40 && (
                            <li className="muted">and {projectInfo.files.length - 40} more</li>
                          )}
                        </ul>
                      ) : (
                        <p className="muted">
                          This folder has no files yet. Add documents, PDFs or code for this project's chats to use.
                        </p>
                      )}
                      <p className="muted small" aria-label="Project knowledge">
                        {projectInfo.knowledge === undefined
                          ? "Chats in this project use these files as knowledge."
                          : projectInfo.knowledge <= 120_000
                            ? `Chats use all ${kb(projectInfo.knowledge)} of these files as knowledge.`
                            : `${kb(projectInfo.knowledge)} of knowledge, more than fits in one chat, so Ditto searches it for the parts that match each message.`}
                      </p>
                    </section>
                  </aside>
                </div>
              </div>
            )}
            {page === "explore" && <Explore openWeb={openWeb} copy={(url) => copy(url, false)} remix={remixExplore} />}
            {artifactVersion && (
              <SavedExplore
                key={artifactVersion.id}
                initial={artifactVersion}
                close={closeArtifactVersion}
                copy={copy}
                remix={remixExplore}
                versions={exploreVersions}
                updateVersions={(change) => update((a) => ({ ...a, exploreVersions: change(a.exploreVersions ?? []) }))}
                download={(title, content) => {
                  const name =
                    (title
                      .replace(/[<>:"/\\|?*\p{Cc}]/gu, "-")
                      .replace(/^\.+|\.+$/g, "")
                      .trim() || "Explore version") + ".md";
                  exportFile({ name, content })
                    .then((saved) => {
                      if (saved) notify("Saved " + name);
                    })
                    .catch((e) => notify(String(e)));
                }}
              />
            )}
            {page === "artifacts" && !artifactVersion && (
              <div className="library" ref={artifactLibrary}>
                <div className="page-kicker">
                  <Box />
                  Workspace
                </div>
                <div className="page-title">
                  <h1 tabIndex={-1}>Your library</h1>
                  <div className="page-title-actions">
                    <button onClick={() => nav("explore")}>
                      <Compass /> Explore
                    </button>
                    <button onClick={() => setDialog("templates")}>
                      <LayoutGrid /> Templates
                    </button>
                  </div>
                </div>
                {exploreVersions.length > 0 && (
                  <section className="artifact-explore-list" aria-labelledby="artifact-explore-heading">
                    <h2 id="artifact-explore-heading">My Explore versions</h2>
                    <div className="explore-grid">
                      {[...exploreVersions]
                        .sort((a, b) => b.updated - a.updated)
                        .map((version) => (
                          <ExploreVersionCard
                            key={version.id}
                            version={version}
                            open={() => setArtifactVersionId(version.id)}
                          />
                        ))}
                    </div>
                  </section>
                )}
                {!library.length && !exploreVersions.length && (
                  <Empty icon={<FileCode2 />} title="No artifacts yet">
                    <p>Code blocks from your conversations appear here.</p>
                    <div className="empty-starters">
                      <button onClick={() => newChat("chat")}>
                        <Plus />
                        Start a chat
                      </button>
                      <button onClick={() => setDialog("templates")}>
                        <LayoutGrid />
                        Browse templates
                      </button>
                    </div>
                  </Empty>
                )}
                {library.length > 0 && (
                  <div className="cards project-cards">
                    {[...library].reverse().map((v) => (
                      <button className="card artifact" key={v.id} onClick={() => setArt(v)}>
                        <ArtifactThumb art={v} />
                        <h3>{v.title}</h3>
                        <small>
                          {v.language}
                          {v.versions.length > 1 ? ` · ${v.versions.length} versions` : ""} · Edited {ago(v.date)}
                        </small>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {page === "archive" && (
              <History
                key={historyTab}
                initialTab={historyTab}
                onNew={() => newChat("chat")}
                threads={s.threads.filter((t) => !t.incognito && !t.duo)}
                running={running}
                open={go}
                setArchived={(ids, archived) =>
                  update((a) => ({
                    ...a,
                    active: archived && ids.includes(a.active ?? "") ? null : a.active,
                    threads: a.threads.map((t) =>
                      ids.includes(t.id) ? { ...t, archived, pinned: archived ? false : t.pinned } : t,
                    ),
                  }))
                }
                remove={(ids) => {
                  update((a) => ({
                    ...a,
                    active: ids.includes(a.active ?? "") ? null : a.active,
                    threads: a.threads.filter((t) => !ids.includes(t.id)),
                  }));
                  notify(ids.length === 1 ? "Chat deleted" : ids.length + " chats deleted");
                }}
              />
            )}
            {page === "scheduled" && (
              <div className="library">
                <div className="page-kicker">
                  <Clock3 />
                  Workspace
                </div>
                <div className="page-title">
                  <h1>Scheduled</h1>
                  <button onClick={() => openSchedule()}>
                    <Plus />
                    Schedule task
                  </button>
                </div>
                <p className="muted">
                  Recurring prompts run while Ditto is open, using the model selected when you create the task.
                </p>
                {!s.schedules.length ? (
                  <Empty icon={<Clock3 />} title="No scheduled tasks">
                    <p>Start from one of these, or write your own.</p>
                    <div className="empty-starters">
                      {scheduleStarters.map((v) => (
                        <button key={v.name} onClick={() => openSchedule(v)}>
                          {v.icon}
                          {v.name}
                        </button>
                      ))}
                    </div>
                  </Empty>
                ) : (
                  s.schedules.map((v) => (
                    <div className="listrow" key={v.id} id={"schedule-" + v.id} tabIndex={-1}>
                      <Clock3 />
                      <div>
                        <strong>{v.name}</strong>
                        <small>
                          {v.model} · {v.active ? "Next " + new Date(v.next).toLocaleString() : "Paused"}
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
                            schedules: a.schedules.filter((sc) => sc.id !== v.id),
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
            {terminalOpen && root && page === "home" && !claudeCode && (
              <Suspense fallback={<small>Opening terminal…</small>}>
                <TerminalPanel root={root} close={() => setTerminalOpen(false)} />
              </Suspense>
            )}
          </div>
          {splitThread && thread && page === "home" && (
            <SplitPane
              key={splitThread.id}
              thread={splitThread}
              busy={!!running[splitThread.id]}
              approvals={permissions[splitThread.id] || []}
              decide={(req, allow, input, always) => decideFor(splitThread.id, req, allow, input, always)}
              send={(text) => sendTo(splitThread, text)}
              stop={() => stopThread(splitThread.id)}
              close={() => setSplit(null)}
              focus={() => {
                const other = thread;
                go(splitThread);
                setSplit(other.id);
              }}
            />
          )}
          {page === "home" && (root || claudeCode) && inspector && (
            <Divider
              label="Resize side panel"
              value={panelWidth}
              min={240}
              max={640}
              edge="left"
              onLive={setLivePanel}
              onCommit={(v) => {
                setLivePanel(null);
                patch({ panelWidth: v });
              }}
            />
          )}
          {art && artDocked && (
            <ArtifactView
              key={art.id}
              docked
              art={art}
              close={() => setArt(null)}
              copy={copy}
              save={(name, content) => exportFile({ name, content }).catch((e) => notify(String(e)))}
              openChat={() => undefined}
            />
          )}
          {page === "home" &&
            (() => {
              // Claude Code's list button shows session details; its panel button shows the side panel.
              const panel = (part?: "details" | "panel") => (
                <Inspector
                  part={part}
                  initialFile={part === "details" ? undefined : panelFile}
                  openInPanel={(tab, file) => {
                    setPanelFile(file);
                    setInspector(tab);
                    if (inspector === tab) setPanelKey((n) => n + 1);
                  }}
                  key={part === "details" ? "details" : (inspector ?? "") + String(claudeCode) + panelKey}
                  initialTab={part === "details" ? "home" : claudeCode || inspector === "diff" ? inspector! : "files"}
                  root={root}
                  review={(text) => {
                    setDraft((d) => (d.trim() ? d.trimEnd() + "\n\n" : "") + text);
                    focusDraft(0);
                  }}
                  context={
                    contextUse?.window
                      ? {
                          used: contextUse.used,
                          total: contextUse.window,
                          parts: contextParts,
                          autoCompact: claudeEngine
                            ? { at: s.settings.autoCompactAt ?? 0, set: (at: number) => patch({ autoCompactAt: at }) }
                            : undefined,
                        }
                      : null
                  }
                  goal={
                    thread?.goal
                      ? {
                          ...thread.goal,
                          clear: () => modifyThread(thread.id, (v) => ({ ...v, goal: undefined })),
                        }
                      : undefined
                  }
                  todos={thread?.messages.filter((m) => m.todos?.length).at(-1)?.todos}
                  outputs={sessionOutputs(thread, root)}
                  pinned={thread?.messages
                    .filter((m) => m.pinned)
                    .map((m) => ({
                      id: m.id,
                      text: m.content
                        .replace(/[#*_`>]/g, "")
                        .trim()
                        .split("\n")[0]
                        .slice(0, 80),
                      open: () =>
                        document
                          .querySelector(`[data-mid="${m.id}"]`)
                          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
                    }))}
                  connectors={{ names: s.servers.map((v) => v.name), manage: () => openPlugins("servers") }}
                  hiddenCards={s.settings.hiddenCards}
                  setHiddenCards={(hiddenCards) => patch({ hiddenCards })}
                  sessionTitle={thread && thread.title !== "New chat" ? thread.title : undefined}
                  notify={notify}
                  instructions={root ? { file: instructionsFile, edit: editInstructions } : undefined}
                  claudeLayout={claudeCode}
                  place={thread?.cloud ? targetLabel(thread.cloud) : "Local"}
                  memory={{ count: (s.settings.memory ?? []).length, open: () => settings("Personalization") }}
                  remote={
                    thread && !thread.incognito
                      ? {
                          on: !!thread.remote || !!s.settings.remoteAll,
                          set: (on) => {
                            modifyThread(thread.id, (v) => ({ ...v, remote: on }));
                            if (on) setRemoteFor(thread.id);
                            else if (s.settings.remoteAll) notify("Remote Control is on for all sessions in Settings.");
                          },
                        }
                      : undefined
                  }
                  sideChat={thread?.messages.length ? sideChat : undefined}
                  simulator={claudeCode && isMac}
                  background={Object.keys(running)
                    .map((id) => s.threads.find((t) => t.id === id))
                    .filter((t): t is Thread => !!t)
                    .map((t) => ({
                      id: t.id,
                      title: t.title,
                      since: runSince.current[t.id] ?? Date.now(),
                      open: () => {
                        if (t.duo) {
                          setRequestedCompanionConversation({ id: t.duo });
                          nav("duo");
                        } else go(t);
                      },
                      stop: () => stopThread(t.id),
                    }))}
                  chooseProject={() => void addProject()}
                  openTerminal={async () => {
                    if (!root && !(await addProject())) return;
                    if (claudeCode) return setInspector("terminal");
                    setTerminalOpen(true);
                    setInspector(null);
                  }}
                  close={part === "details" ? () => setDetails(false) : () => setInspector(null)}
                  attach={(v) => {
                    setFiles((a) => [...a, v]);
                    notify("Attached " + v.name);
                  }}
                  autoFix={
                    thread?.root === root && thread.mode === "code"
                      ? {
                          on: !!thread.autoFix?.on,
                          set: (on) => {
                            modifyThread(thread.id, (x) => ({
                              ...x,
                              autoFix: on ? { on: true, tries: 0 } : undefined,
                            }));
                            notify(
                              on ? "Auto-fix is on: Ditto checks the pull request every minute" : "Auto-fix is off",
                            );
                          },
                        }
                      : undefined
                  }
                  ask={(text, file) => {
                    setFiles((a) => [...a.filter((f) => f.name !== file.name), file]);
                    setDraft(text);
                    window.setTimeout(() => draftInput.current?.focus(), 0);
                  }}
                />
              );
              return (
                <>
                  {claudeCode && details && panel("details")}
                  {(root || claudeCode) && inspector && panel(claudeCode ? "panel" : undefined)}
                </>
              );
            })()}
        </div>
        {s.settings.pet !== "none" && !(claudeCode && page === "home" && !thread) && (
          <div className="workspace-pet">
            <Pet kind={s.settings.pet} size={s.settings.petSize} state={stateFor(petStatus.current, petMode.current)} />
          </div>
        )}
      </main>
      {styleEditor && (
        <Modal title="Styles" close={() => setStyleEditor(null)}>
          <div className="form style-editor">
            {(s.settings.customStyles ?? []).length > 0 && (
              <ul className="style-list" aria-label="Your styles">
                {(s.settings.customStyles ?? []).map((c) => (
                  <li key={c.id}>
                    <span>
                      <strong>{c.name}</strong>
                      <small>{c.prompt}</small>
                    </span>
                    <button type="button" className="button" onClick={() => setStyleEditor({ ...c })}>
                      Edit
                    </button>
                    <IconButton
                      label={"Delete " + c.name}
                      onClick={() =>
                        patch({
                          customStyles: (s.settings.customStyles ?? []).filter((x) => x.id !== c.id),
                          ...(s.settings.chatStyle === c.id ? { chatStyle: "normal" } : {}),
                        })
                      }
                    >
                      <Trash2 />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="form"
              onSubmit={(e) => {
                e.preventDefault();
                const name = styleEditor.name.trim();
                const prompt = styleEditor.prompt.trim();
                if (!name || !prompt) return;
                const id = styleEditor.id ?? "style-" + uid();
                const list = s.settings.customStyles ?? [];
                patch({
                  customStyles: list.some((x) => x.id === id)
                    ? list.map((x) => (x.id === id ? { id, name, prompt } : x))
                    : [...list, { id, name, prompt }],
                  chatStyle: id,
                });
                setStyleEditor(null);
                notify(`Using ${name} style`);
              }}
            >
              <label>
                Style name
                <input
                  autoFocus
                  value={styleEditor.name}
                  placeholder="Friendly teacher"
                  onChange={(e) => setStyleEditor({ ...styleEditor, name: e.target.value })}
                />
              </label>
              <label>
                How should replies sound?
                <textarea
                  rows={5}
                  value={styleEditor.prompt}
                  placeholder="Warm and encouraging. Short paragraphs, plain words, one example per idea. Or paste a sample of writing to match."
                  onChange={(e) => setStyleEditor({ ...styleEditor, prompt: e.target.value })}
                />
              </label>
              <div className="actions">
                <button type="button" className="button" onClick={() => setStyleEditor(null)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="button primary"
                  disabled={!styleEditor.name.trim() || !styleEditor.prompt.trim()}
                >
                  {styleEditor.id ? "Save style" : "Create style"}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}
      {feedback && (
        <Modal title="Give feedback" close={() => setFeedback(null)}>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              rate(feedback.thread, feedback.message, "down", feedback.note.trim());
              setFeedback(null);
              notify("Thanks for the feedback");
            }}
          >
            <label>
              What was wrong with this response?
              <textarea
                autoFocus
                rows={4}
                value={feedback.note}
                placeholder="It was inaccurate, unhelpful, too long… (optional)"
                onChange={(e) => setFeedback({ ...feedback, note: e.target.value })}
              />
            </label>
            <p className="muted">Ditto keeps feedback with the conversation on this Mac. Nothing is sent anywhere.</p>
            <div className="actions">
              <button type="button" className="button" onClick={() => setFeedback(null)}>
                Cancel
              </button>
              <button type="submit" className="button primary">
                Submit
              </button>
            </div>
          </form>
        </Modal>
      )}
      {instructions !== null && (
        <Modal title={instructionsFile} close={() => setInstructions(null)} wide>
          {/* Like Claude's: the file itself in a quiet monospace editor, with Cancel and Save at the bottom right. */}
          <form
            className="instructions-editor"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await native("apply_edit", {
                  root,
                  path: instructionsFile,
                  before: initialInstructions,
                  after: instructions,
                });
                setInstructions(null);
                notify("Project instructions saved");
              } catch (err) {
                notify(String(err));
              }
            }}
          >
            <p className="muted">
              Read at the start of every session in {root.split(/[\\/]/).filter(Boolean).at(-1) || "this folder"}.
            </p>
            <textarea
              aria-label="Project instructions"
              placeholder={
                "# " +
                (root.split(/[\\/]/).filter(Boolean).at(-1) || "Project") +
                "\n\nHow to build, test and style this project…"
              }
              spellCheck={false}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
            <div className="actions">
              <button type="button" className="button" onClick={() => setInstructions(null)}>
                Cancel
              </button>
              <button type="submit" className="button primary" aria-label="Save instructions">
                Save
              </button>
            </div>
          </form>
        </Modal>
      )}
      {dialog === "permissions" && claudeEngine && (
        <Modal title="Permission mode" close={() => setDialog(null)}>
          <div className="form">
            {permissionModes.map(([id, name, help]) => (
              <Choice
                key={id}
                checked={s.settings.permissionMode === id}
                onClick={() => {
                  patch({ permissionMode: id, planOnly: id === "plan" });
                  setDialog(null);
                }}
              >
                <span>
                  {name}
                  <small>{help}</small>
                </span>
              </Choice>
            ))}
          </div>
        </Modal>
      )}
      {dialog === "claude-model" && (
        <Modal title="Model settings" close={() => setDialog(null)}>
          <div className="form">
            {claudeModels.map(([id, name, help]) => (
              <Choice key={id} checked={s.settings.claudeModel === id} onClick={() => patch({ claudeModel: id })}>
                <span>
                  {name}
                  <small>{id === "default" && catalog?.model ? help + " (" + catalog.model + ")" : help}</small>
                </span>
              </Choice>
            ))}
            <label>
              Other model ID
              <input
                value={claudeModels.some((v) => v[0] === s.settings.claudeModel) ? "" : s.settings.claudeModel}
                placeholder="claude-opus-5-5"
                onChange={(e) => patch({ claudeModel: e.target.value.trim() || "default" })}
              />
            </label>
            <label>
              Effort
              <select aria-label="Effort" value={s.settings.effort} onChange={(e) => patch({ effort: e.target.value })}>
                {efforts.map((v) => (
                  <option key={v} value={v}>
                    {v ? v[0].toUpperCase() + v.slice(1) : "Default"}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Inference
              <select
                aria-label="Inference"
                value={s.settings.claudeInference}
                onChange={(e) =>
                  patch({
                    claudeInference: e.target.value as "auto" | "account" | "provider",
                  })
                }
              >
                <option value="auto">Automatic ({auth?.loggedIn ? "Claude Code login" : p.name})</option>
                <option value="provider">Ditto provider ({p.name})</option>
                <option value="account">Claude Code login only</option>
              </select>
            </label>
            <button className="primary" onClick={() => setDialog(null)}>
              Done
            </button>
          </div>
        </Modal>
      )}
      {dialog === "commands" && (
        <Modal title="Commands" close={() => setDialog(null)} wide>
          <div className="command-list">
            {slashItems.map((v) => (
              <button
                key={v.kind + v.name}
                onClick={() => {
                  setDialog(null);
                  chooseSlash(v);
                }}
              >
                <code>/{v.name}</code>
                <span>{v.description}</span>
                <small>{kindLabel(v.kind)}</small>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {dialog === "permissions" && !claudeEngine && (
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
                      : "Edit the selected project, and ask before anything outside it."}
                  </small>
                </span>
              </Choice>
            ))}
          </div>
        </Modal>
      )}
      {newProject && (
        <Modal title="Create a project" close={() => setNewProject(null)}>
          <form
            className="form new-project"
            onSubmit={(e) => {
              e.preventDefault();
              void createProject();
            }}
          >
            <label>
              What are you working on?
              <input
                autoFocus
                placeholder="Name your project"
                value={newProject.name}
                onChange={(e) => setNewProject({ ...newProject, name: e.target.value })}
              />
            </label>
            <label>
              What are you trying to achieve?
              <textarea
                rows={4}
                placeholder="Describe your project, goals, subject, etc."
                value={newProject.goal}
                onChange={(e) => setNewProject({ ...newProject, goal: e.target.value })}
              />
            </label>
            <small>
              Ditto makes a folder for it in Documents › Ditto. What you write here becomes its {instructionsFile}.
            </small>
            <div className="actions end">
              <button type="button" className="subtle" onClick={() => setNewProject(null)}>
                Cancel
              </button>
              <button type="submit" className="primary" disabled={!newProject.name.trim()}>
                Create project
              </button>
            </div>
          </form>
        </Modal>
      )}
      {dialog === "edit-sidebar" && (
        <Modal title="Edit sidebar" close={() => setDialog(null)}>
          <div className="edit-sidebar-body">
            <p className="muted edit-sidebar-note">
              Choose what shows in the sidebar. Everything else stays under More.
            </p>
            <ul className="edit-sidebar" aria-label="Sidebar items">
              {allNavItems.map(([key, label, Icon]) => {
                const fixed = fixedNav.includes(key);
                const shown = fixed || !hiddenNav.includes(key);
                return (
                  <li key={key}>
                    <Icon />
                    <span>
                      {navLabel(key, label)}
                      {badges[key] && <span className="nav-beta">{badges[key]}</span>}
                    </span>
                    {fixed ? (
                      <small>Always shown</small>
                    ) : (
                      <Toggle
                        label={"Show " + navLabel(key, label) + " in the sidebar"}
                        value={shown}
                        onChange={(v) => setNavHidden(key, !v)}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="actions">
              <button
                type="button"
                onClick={() =>
                  update((a) => ({
                    ...a,
                    settings: { ...a.settings, [hiddenKey]: [...defaults.settings[hiddenKey]] },
                  }))
                }
              >
                Reset to default
              </button>
              <button type="button" className="primary" onClick={() => setDialog(null)}>
                Done
              </button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === "about" && (
        <Modal title="About Ditto" close={() => setDialog(null)}>
          <div className="about">
            <Mark size={44} />
            <strong>Ditto</strong>
            <small>Version {DITTO_VERSION}</small>
            <p>A desktop workspace for chat and Code that runs on your own models and harnesses.</p>
            <div className="actions">
              <button type="button" onClick={() => openWeb(DITTO_REPO + "/releases")}>
                Release notes
              </button>
              <button type="button" onClick={() => openWeb(DITTO_REPO)}>
                Source on GitHub
              </button>
            </div>
          </div>
        </Modal>
      )}
      {contextPop && contextUse?.window && (
        <ContextPopover
          anchor={contextPop}
          used={contextUse.used}
          total={contextUse.window}
          parts={contextParts}
          report={contextReport}
          autoCompact={
            claudeEngine
              ? { at: s.settings.autoCompactAt ?? 0, set: (at: number) => patch({ autoCompactAt: at }) }
              : undefined
          }
          details={() => {
            setContextPop(null);
            setDialog("usage");
          }}
          close={closeContextPop}
        />
      )}
      {dialog === "usage" && (
        <Modal title="Session usage" close={() => setDialog(null)}>
          <div className="form">
            {usage || costs.length ? (
              <>
                <strong className="usage-model">{contextUse?.model || latestUsage?.model || costModel}</strong>
                {contextUse && (
                  <div className="context-meter" role="group" aria-label="Context window">
                    <div className="context-meter-label">
                      <span>Context window</span>
                      <span>
                        {tokens(contextUse.used)}
                        {contextUse.window ? " / " + tokens(contextUse.window) : ""} tokens
                        {contextPct != null ? ` · ${contextPct}%` : ""}
                      </span>
                    </div>
                    {contextPct != null && (
                      <div
                        className="context-meter-bar"
                        role="progressbar"
                        aria-valuenow={contextPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <span style={{ width: Math.max(contextPct, 1) + "%" }} />
                      </div>
                    )}
                  </div>
                )}
                <dl className="usage-details">
                  {usage ? (
                    <>
                      <dt>Latest turn</dt>
                      <dd>{tokens(usage.last.totalTokens)} tokens</dd>
                      <dt>Session input</dt>
                      <dd>{tokens(usage.total.inputTokens)} tokens</dd>
                      <dt>Session output</dt>
                      <dd>{tokens(usage.total.outputTokens)} tokens</dd>
                      <dt>Session total</dt>
                      <dd>{tokens(usage.total.totalTokens)} tokens</dd>
                    </>
                  ) : (
                    <>
                      <dt>Turns</dt>
                      <dd>{costs.length}</dd>
                      <dt>Latest turn</dt>
                      <dd>{tokens((costs.at(-1)?.input ?? 0) + (costs.at(-1)?.output ?? 0))} tokens</dd>
                      <dt>Session input</dt>
                      <dd>{tokens(costs.reduce((a, c) => a + (c.input ?? 0), 0))} tokens</dd>
                      <dt>…read from cache</dt>
                      <dd>{tokens(costs.reduce((a, c) => a + (c.cacheRead ?? 0), 0))} tokens</dd>
                      <dt>…written to cache</dt>
                      <dd>{tokens(costs.reduce((a, c) => a + (c.cacheWrite ?? 0), 0))} tokens</dd>
                      <dt>Session output</dt>
                      <dd>{tokens(costs.reduce((a, c) => a + (c.output ?? 0), 0))} tokens</dd>
                      {costs.at(-1)?.maxOutput ? (
                        <>
                          <dt>Max output per reply</dt>
                          <dd>{tokens(costs.at(-1)!.maxOutput!)} tokens</dd>
                        </>
                      ) : null}
                      <dt>Time</dt>
                      <dd>{(costs.reduce((a, c) => a + (c.durationMs ?? 0), 0) / 1000).toFixed(1)} s</dd>
                      {costs.some((c) => c.usd) && (
                        <>
                          <dt>Cost</dt>
                          <dd>
                            ${costs.reduce((a, c) => a + (c.usd ?? 0), 0).toFixed(4)}
                            {costModel?.startsWith("claude-") && " (API price; plans use limits instead)"}
                          </dd>
                        </>
                      )}
                    </>
                  )}
                </dl>
              </>
            ) : (
              <p>Usage shows here after this session's first reply.</p>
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
            {(["recent", "name", "custom"] as const).map((order) => (
              <Choice
                key={order}
                checked={s.settings.projectOrder === order}
                onClick={() => {
                  patch({ projectOrder: order });
                  setDialog(null);
                }}
              >
                {order === "recent"
                  ? "Recently opened"
                  : order === "name"
                    ? "Name (A to Z)"
                    : "Custom (drag projects to reorder)"}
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
          ask={settingAsk}
          close={() => setDialog(null)}
          notify={notify}
          exportFile={exportFile}
          catalogs={catalogs}
          discover={discover}
          disconnectServer={(v) => disconnectServer(v, update, notify)}
          removeSkill={(id) => {
            update((a) => ({ ...a, skills: a.skills.filter((k) => k.id !== id) }));
            notify("Removed the skill");
          }}
          browsePlugins={() => {
            setDialog(null);
            openPlugins("browse");
          }}
          usage={{
            title: planRows.length ? "Plan usage limits" + (plan ? " · " + plan : "") : "Usage limits · " + p.name,
            limits: usageLimits,
          }}
          addServer={(server) =>
            update((a) => ({
              ...a,
              servers: [...a.servers.filter((v) => v.args[0] !== server.args[0]), { ...server, id: uid() }],
            }))
          }
          restore={(id) => modifyThread(id, (t) => ({ ...t, archived: false }))}
          removeCustomPet={(id) => {
            deleteDesign(id);
            update((a) => ({
              ...a,
              duo: a.duo?.pet === id ? { ...a.duo, pet: "miso" } : a.duo,
              settings: {
                ...a.settings,
                customPets: a.settings.customPets.filter((pet) => pet.id !== id),
                ...(a.settings.pet === id ? { pet: "miso", floatingPet: false } : {}),
              },
            }));
          }}
          remove={(id) => {
            update((a) => ({ ...a, threads: a.threads.filter((t) => t.id !== id) }));
            notify("Session deleted");
          }}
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
            requestAnimationFrame(() => document.getElementById("schedule-" + schedule.id)?.focus());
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
              <input placeholder="Find a model" value={modelFilter} onChange={(e) => setModelFilter(e.target.value)} />
            </label>
            <div className="choices">
              {(catalogs[p.id] || [])
                .filter((v) => (v.name + " " + v.id).toLowerCase().includes(modelFilter.toLowerCase()))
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
              <small>No compatible models discovered. Enter a model ID in settings.</small>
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
              <Choice key={v} checked={root === v} onClick={() => projectChoose(v)}>
                <Folder />
                <span>
                  {leaf(v)}
                  <small>{v}</small>
                </span>
              </Choice>
            ))}
            <button onClick={() => void addProject()}>
              <FolderPlus />
              Open a folder…
            </button>
            {root && (
              <button onClick={() => void newWorktree()}>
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
              <button className="listrow" key={v.id} onClick={() => selectSkill(v)}>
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
                placeholder="Morning news digest"
                value={schedName}
                onChange={(e) => setSchedName(e.target.value)}
              />
            </label>
            <label>
              Prompt
              <textarea
                required
                placeholder="What should Ditto do each time it runs?"
                value={schedPrompt}
                onChange={(e) => setSchedPrompt(e.target.value)}
              />
            </label>
            <label>
              Repeat every
              <select value={interval} onChange={(e) => setIntervalM(e.target.value)}>
                <option value="15">15 minutes</option>
                <option value="60">Hour</option>
                <option value="1440">Day</option>
                <option value="10080">Week</option>
              </select>
            </label>
            <small>
              Runs while Ditto is open, with {p.name} · {model}.
            </small>
            <div className="actions end">
              <button type="button" className="subtle" onClick={() => setDialog(null)}>
                Cancel
              </button>
              <button type="submit" className="primary" disabled={!schedName.trim() || !schedPrompt.trim()}>
                Create schedule
              </button>
            </div>
          </form>
        </Modal>
      )}
      {restoreAsk &&
        (() => {
          const t = s.threads.find((v) => v.id === restoreAsk.thread);
          const m = t?.messages.find((v) => v.id === restoreAsk.message);
          if (!t?.root || !m?.checkpoint) return null;
          return (
            <Modal confirm title="Restore code?" close={() => setRestoreAsk(null)}>
              <div className="form">
                <p className="confirm-text">
                  The files in <strong>{leaf(t.root)}</strong> go back to how they were just before “
                  {m.content.slice(0, 80)}
                  {m.content.length > 80 ? "…" : ""}” ran. Changes made since then, by Claude or by you, are undone.
                  Files git ignores aren't touched. The conversation stays as it is.
                </p>
                <div className="actions end">
                  <button onClick={() => setRestoreAsk(null)}>Cancel</button>
                  <button
                    className="danger"
                    data-autofocus
                    onClick={() => {
                      setRestoreAsk(null);
                      native<number>("git_restore", { root: t.root, tree: m.checkpoint })
                        .then(() => notify("Code restored to before that message"))
                        .catch((e) => notify(String(e).replace(/^Error: /, "")));
                    }}
                  >
                    Restore code
                  </button>
                </div>
              </div>
            </Modal>
          );
        })()}
      {dialog === "delete-thread" && picked && (
        <Modal
          confirm
          title={picked.mode === "chat" ? "Delete chat?" : "Delete session?"}
          close={() => setDialog(null)}
        >
          <div className="form">
            <p className="confirm-text">
              <strong>{picked.title}</strong> and its messages will be permanently deleted from Ditto. This can't be
              undone.
              {picked.cloud
                ? ` Its folder on ${picked.cloud.label || picked.cloud.name} is removed too.`
                : picked.mode === "chat"
                  ? ""
                  : " Files it changed in your project stay as they are."}
            </p>
            <div className="actions end">
              <button onClick={() => setDialog(null)}>Cancel</button>
              <button
                className="danger"
                data-autofocus
                onClick={() => {
                  forgetCloud([picked.id]);
                  update((a) => ({
                    ...a,
                    active: a.active === picked.id ? null : a.active,
                    threads: a.threads.filter((t) => t.id !== picked.id),
                  }));
                  setDialog(null);
                  notify("Session deleted");
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === "delete-threads" && chosen.length > 0 && (
        <Modal confirm title={"Delete " + chosen.length + " sessions?"} close={() => setDialog(null)}>
          <div className="form">
            <p className="confirm-text">
              <strong>{chosen.length} sessions</strong> and their messages will be permanently deleted from Ditto. This
              can't be undone. Files they changed in your project stay as they are.
            </p>
            <div className="actions end">
              <button onClick={() => setDialog(null)}>Cancel</button>
              <button
                className="danger"
                data-autofocus
                onClick={() => {
                  const ids = chosen;
                  forgetCloud(ids);
                  update((a) => ({
                    ...a,
                    active: a.active && ids.includes(a.active) ? null : a.active,
                    threads: a.threads.filter((t) => !ids.includes(t.id)),
                  }));
                  setChosen([]);
                  setDialog(null);
                  notify(ids.length + " sessions deleted");
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === "section" && sectionDraft && (
        <Modal title={sectionDraft.id ? "Rename section" : "New section"} close={() => setDialog(null)}>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              const name = sectionDraft.name.trim();
              if (!name) return;
              if (sectionDraft.id) {
                const id = sectionDraft.id;
                update((a) => ({ ...a, sections: (a.sections ?? []).map((x) => (x.id === id ? { ...x, name } : x)) }));
              } else {
                const id = uid(),
                  ids = sectionDraft.move;
                update((a) => ({
                  ...a,
                  sections: [...(a.sections ?? []), { id, name }],
                  threads: a.threads.map((t) => (ids.includes(t.id) ? { ...t, section: id, done: false } : t)),
                }));
                setChosen([]);
              }
              setDialog(null);
            }}
          >
            <label>
              Name
              <input
                autoFocus
                aria-label="Section name"
                value={sectionDraft.name}
                maxLength={60}
                onChange={(e) => setSectionDraft({ ...sectionDraft, name: e.target.value })}
              />
            </label>
            <div className="actions end">
              <button type="button" onClick={() => setDialog(null)}>
                Cancel
              </button>
              <button type="submit" className="primary" disabled={!sectionDraft.name.trim()}>
                {sectionDraft.id ? "Rename" : "Create"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {dialog === "remove-project" &&
        removingProject &&
        (() => {
          const count = s.threads.filter((t) => t.root === removingProject).length;
          return (
            <Modal confirm title={"Remove " + leaf(removingProject) + "?"} close={() => setDialog(null)}>
              <div className="form">
                <p className="confirm-text">
                  <strong>{leaf(removingProject)}</strong> will no longer show in the sidebar. The folder and its files
                  on your computer stay as they are
                  {count
                    ? ". Its " +
                      (count === 1 ? "session" : count + " sessions") +
                      " can go to Archived, where you can restore them, or be deleted for good."
                    : "."}
                </p>
                <div className="actions end">
                  <button onClick={() => setDialog(null)}>Cancel</button>
                  {count > 0 && (
                    <button className="danger" onClick={() => removeProject(removingProject, "delete")}>
                      Delete sessions
                    </button>
                  )}
                  <button className="primary" data-autofocus onClick={() => removeProject(removingProject, "archive")}>
                    {count ? "Archive and remove" : "Remove"}
                  </button>
                </div>
              </div>
            </Modal>
          );
        })()}
      {remoteFor &&
        (() => {
          const t = s.threads.find((v) => v.id === remoteFor);
          return (
            <RemoteDialog
              pairing={phone.pairing}
              phones={phone.phones}
              thread={t}
              close={() => setRemoteFor(null)}
              newLink={() => void phone.newLink()}
              turnOff={
                t?.remote && !s.settings.remoteAll
                  ? () => {
                      modifyThread(t.id, (v) => ({ ...v, remote: false }));
                      setRemoteFor(null);
                    }
                  : undefined
              }
            />
          );
        })()}
      {dialog === "shortcuts" && (
        <Modal title="Keyboard shortcuts" close={() => setDialog(null)} wide>
          <div className="shortcut-grid">
            {shortcutGroups(s.settings.sendEnter).map(([group, keys]) => (
              <section key={group}>
                <h3>{group}</h3>
                {keys.map(([k, v, id]) => (
                  <div key={k} className="shortcut-row">
                    <span>{k}</span>
                    {id && s.settings.disabledShortcuts?.includes(id) ? (
                      <span className="muted">Off</span>
                    ) : (
                      <kbd>{keyLabel(v)}</kbd>
                    )}
                  </div>
                ))}
              </section>
            ))}
          </div>
        </Modal>
      )}
      {projectPicker && (
        <ProjectPicker
          anchor={projectPicker}
          projects={s.projects}
          current={root}
          order={s.settings.projectOrder === "name" ? "name" : "recent"}
          setOrder={(v) => patch({ projectOrder: v })}
          choose={(p) => {
            setProjectPicker(null);
            if (thread && thread.root !== p) newChat(mode, p);
            else update((a) => ({ ...a, root: p }));
          }}
          create={async (name) => {
            const folder = await native<string>("new_project", { name });
            setProjectPicker(null);
            update((a) => ({
              ...a,
              projects: a.projects.includes(folder) ? a.projects : [...a.projects, folder],
            }));
            newChat(mode, folder);
          }}
          addFolder={() => {
            setProjectPicker(null);
            void addProject();
          }}
          close={() => setProjectPicker(null)}
        />
      )}
      {menu && (
        <Menu
          items={menu.items}
          anchor={menu.anchor}
          label={menu.label}
          header={menu.header}
          search={menu.search}
          close={() => setMenu(null)}
        />
      )}
      {review && <Review root={root} call={review} close={() => setReview(null)} finish={finishReview} />}
      {art && !artDocked && (
        <ArtifactView
          key={art.id}
          art={art}
          close={() => setArt(null)}
          copy={copy}
          save={(name, content) => exportFile({ name, content }).catch((e) => notify(String(e)))}
          openChat={() => {
            const source = duoArtifactSource.current;
            const t = s.threads.find((t) => t.id === art.thread);
            if (page === "duo" && source?.id === art.id) source.open();
            else if (t) go(t);
            setArt(null);
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
          {toastAction && (
            <button
              className="toast-action"
              onClick={() => {
                toastAction.run();
                setToast("");
                setToastAction(null);
              }}
            >
              {toastAction.label}
            </button>
          )}
          <IconButton label="Dismiss notification" onClick={() => setToast("")}>
            <X />
          </IconButton>
        </div>
      )}
    </div>
  );
}

/** A floating outline of what you asked, like the table of contents in Claude's Code tab: hover to read, click to jump. */
function Outline({ messages, jump }: { messages: Message[]; jump: (id: string) => void }) {
  const asks = messages.filter((m) => m.role === "user" && m.content.trim());
  if (asks.length < 3) return null;
  return (
    <nav className="outline" aria-label="Conversation outline">
      <ol>
        {asks.map((m) => (
          <li key={m.id}>
            {/* The label is drawn by CSS so the outline doesn't repeat the transcript's text. */}
            <button onClick={() => jump(m.id)} aria-label={m.content.replace(/\s+/g, " ").slice(0, 120)}>
              <span className="outline-tick" aria-hidden="true" />
              <span
                className="outline-text"
                aria-hidden="true"
                data-text={m.content.replace(/\s+/g, " ").slice(0, 70)}
              />
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The end-of-turn box: a ```next block the agent closes its reply with (recap, question, answers), as in Claude's Code tab. */
export function splitNext(content: string): {
  text: string;
  next?: { recap: string; ask?: string; actions: string[] };
} {
  const m = /\n?```next[ \t]*\n([\s\S]*?)\n```\s*$/.exec(content);
  if (!m) {
    // While it streams in, hide a block that has started but not finished.
    const open = content.search(/\n?```next[ \t]*\n[^`]*$/);
    return { text: open >= 0 ? content.slice(0, open) : content };
  }
  try {
    const v = JSON.parse(m[1]);
    if (typeof v?.recap !== "string" || !v.recap.trim()) return { text: content };
    return {
      text: content.slice(0, m.index).trimEnd(),
      next: {
        recap: v.recap.trim(),
        ask: typeof v.ask === "string" && v.ask.trim() ? v.ask.trim() : undefined,
        actions: Array.isArray(v.actions)
          ? v.actions.filter((a: unknown): a is string => typeof a === "string" && !!a.trim()).slice(0, 2)
          : [],
      },
    };
  } catch {
    return { text: content };
  }
}

function NextStep({
  next,
  answer,
}: {
  next: { recap: string; ask?: string; actions: string[] };
  answer?: (text: string) => void;
}) {
  return (
    <section className="next-step" aria-label="Next step">
      <p className="next-recap">{next.recap}</p>
      {next.ask && (
        <div className="next-ask">
          <strong>{next.ask}</strong>
          {answer && next.actions.length > 0 && (
            <div className="next-actions">
              {next.actions.map((a, n) => (
                <button key={a} className={n === 0 ? "primary" : ""} onClick={() => answer(a)}>
                  {a}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** Files a Code session wrote (its Write steps), newest last, relative to the project like Claude Code's Outputs. */
function sessionOutputs(thread: Thread | undefined, root: string) {
  const seen = new Set<string>();
  for (const m of thread?.messages ?? [])
    for (const st of m.steps ?? []) {
      const hit = /^(?:Write|NotebookEdit) · (.+)$/.exec(st.text);
      if (!hit) continue;
      let f = hit[1].trim();
      if (root && f.startsWith(root + "/")) f = f.slice(root.length + 1);
      seen.delete(f);
      seen.add(f);
    }
  return [...seen].slice(-8);
}

/** Claude Code's session details button: three dotted lines. */
function ListIcon() {
  return (
    <svg {...svgProps}>
      <path d="M9.5 6.5h10M9.5 12h10M9.5 17.5h10" />
      <path d="M5 6.5h.01M5 12h.01M5 17.5h.01" strokeWidth="2.4" />
    </svg>
  );
}
