import { keyLabel, shortcutGroups } from "./shortcuts";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Monitor,
  Sun,
  Moon,
  BriefcaseBusiness,
  Cloud as CloudIcon,
  Bell,
  Archive,
  Box,
  Check,
  ChevronRight,
  Database,
  HardDrive,
  Keyboard,
  Palette,
  PawPrint,
  Plug,
  RefreshCw,
  Search,
  NotebookPen,
  UserRound,
  Camera,
  Code2,
  Trash2,
  HeartPulse,
  Gauge,
} from "lucide-react";
import { activeProvider, providers, type Server, type Settings as Prefs, type Store } from "./model";
import { desktop, native } from "./bridge";
import { listen } from "@tauri-apps/api/event";
import {
  naturalVoices,
  naturalVoiceList,
  pickVoice,
  setNaturalVoiceReady,
  speak,
  unloadNaturalVoice,
  voiceQuality,
  voices,
} from "./speech";
import { Choice, Modal, Row, Toggle } from "./UI";
import { Reflect } from "./Reflect";
import { permissionModes } from "./ClaudeCode";
import { importArt, importCodexPet } from "./petArt";
import { PetMaker } from "./PetMaker";
import { CloudSettings } from "./CloudSettings";
import { PluginSettings, PlugMark } from "./PluginSettings";
import { UsageSettings, type UsageLimit } from "./UsagePopover";
import { builtInPets, getDesign, saveDesign, type PetDesign } from "./petDesign";
import { Pet, defaultDesktopPetSize, floatPet, type PetState } from "./Pet";
export type SettingTab =
  | "Account"
  | "Usage"
  | "General"
  | "Appearance"
  | "Code"
  | "Cloud"
  | "Providers"
  | "Personalization"
  | "Capabilities"
  | "Notifications"
  | "Wellbeing"
  | "Mini & Pets"
  | "Plugins"
  | "Keyboard shortcuts"
  | "Archived chats"
  | "Device storage";
// In Claude's order: you, then how it looks and behaves, then plugins and Code, then the desktop app.
const groups = [
  ["Account", UserRound],
  ["Usage", Gauge],
  ["Appearance", Palette],
  ["Personalization", NotebookPen],
  ["Capabilities", BriefcaseBusiness],
  ["Notifications", Bell],
  ["Wellbeing", HeartPulse],
  ["Mini & Pets", PawPrint],
  ["Plugins", PlugMark],
  ["Providers", Plug],
  ["Code", Code2],
  ["Cloud", CloudIcon],
  ["General", Monitor],
  ["Keyboard shortcuts", Keyboard],
  ["Archived chats", Archive],
  ["Device storage", Database],
] as const;
/** Sections that start a new group in the nav. */
const breaks = new Set<SettingTab>(["Appearance", "Plugins", "General"]);
/** What the nav calls a section, as Claude names its own. */
const tabLabel = (t: SettingTab) => (t === "General" ? "Desktop app" : t === "Personalization" ? "Your Ditto" : t);
type Props = {
  s: Store;
  patch: (p: Partial<Prefs>) => void;
  close: () => void;
  initial: SettingTab;
  /** Bumped each time a section is asked for. */
  ask?: number;
  restore: (id: string) => void;
  remove: (id: string) => void;
  removeCustomPet: (id: string) => void;
  notify: (s: string) => void;
  exportFile: (file: { name: string; content: string }) => Promise<boolean>;
  catalogs: Record<string, { id: string; name: string }[]>;
  discover: (id: string, base?: string) => Promise<{ id: string; name: string }[]>;
  addServer?: (server: { name: string; command: string; args: string[] }) => void;
  disconnectServer?: (v: Server) => void;
  removeSkill?: (id: string) => void;
  browsePlugins?: () => void;
  /** Plan limits, or today's use when there's no plan, as the usage ring shows them. */
  usage?: { title: string; limits: UsageLimit[] };
};
export function Settings({
  s,
  patch,
  close,
  initial,
  ask,
  restore,
  remove,
  removeCustomPet,
  notify,
  exportFile,
  catalogs,
  discover,
  addServer,
  disconnectServer,
  removeSkill,
  browsePlugins,
  usage,
}: Props) {
  const [confirmDelete, setConfirmDelete] = useState("");
  const [maker, setMaker] = useState<"new" | PetDesign | null>(null);
  const [tab, setTab] = useState<SettingTab>(initial),
    [query, setQuery] = useState(""),
    [preview, setPreview] = useState<PetState>("coding");
  // Opening Settings at another section while it is open (Set one, Manage…) goes there.
  useEffect(() => setTab(initial), [initial, ask]);
  const prefs = s.settings,
    p = activeProvider(s);
  const [base, setBase] = useState(p.base),
    [key, setKey] = useState(""),
    [id, setId] = useState(prefs.models[p.id] || ""),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState(""),
    [feedback, setProviderFeedback] = useState<{ connection: string; text: string; kind: "success" | "error" } | null>(
      null,
    ),
    [atLogin, setAtLogin] = useState<boolean>(),
    [browsers, setBrowsers] = useState<string[]>([]),
    [systemName, setSystemName] = useState("");
  const connection = JSON.stringify([p.id, base.trim().replace(/\/+$/, ""), id.trim()]);
  const currentConnection = useRef(connection);
  currentConnection.current = connection;
  const providerFeedback = feedback?.connection === connection ? feedback : null;
  useEffect(() => {
    setProviderFeedback((result) => (result?.connection === connection ? result : null));
  }, [connection]);
  useEffect(() => {
    // The same name the sidebar shows when you haven't set one.
    if (desktop) native<string>("user_name").then(setSystemName, () => {});
    if (desktop) native<boolean>("launch_at_login").then(setAtLogin, () => {});
    if (desktop) native<string[]>("browsers").then(setBrowsers, () => {});
  }, []);
  const toggleLogin = (on: boolean) =>
    native<boolean>("set_launch_at_login", { on }).then(setAtLogin, (e) =>
      notify(`Couldn't change Run on startup: ${e}`),
    );
  useEffect(() => {
    setBase(p.base);
    setKey("");
    setId(prefs.models[p.id] || "");
  }, [p.id, p.base, prefs.models[p.id]]);
  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    setProviderFeedback(null);
    try {
      const text = await fn();
      if (currentConnection.current === connection) setProviderFeedback({ connection, text, kind: "success" });
    } catch (e) {
      if (currentConnection.current === connection)
        setProviderFeedback({ connection, text: String(e).replace(/^Error: /, ""), kind: "error" });
    } finally {
      setBusy(false);
    }
  };
  const saveProvider = async () => {
    const next = base.trim().replace(/\/+$/, "");
    const u = new URL(next);
    if (
      !(
        u.protocol === "https:" ||
        (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))
      ) ||
      u.search ||
      u.hash ||
      u.username ||
      u.password
    )
      throw Error("Use an HTTPS endpoint or HTTP on localhost.");
    if (key.trim()) await native("set_key", { provider: { ...p, base: next }, key });
    patch({
      bases: { ...prefs.bases, [p.id]: next },
      models: { ...prefs.models, [p.id]: id.trim() },
    });
    setKey("");
    return "Connection saved";
  };
  return (
    <Modal title="Settings" close={close} wide>
      <div className="settings">
        <aside className="settings-nav">
          <label className="searchmini">
            <Search size={15} />
            <input
              aria-label="Search settings"
              placeholder="Search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {groups
            .filter(([t]) => tabLabel(t).toLowerCase().includes(query.toLowerCase()))
            .map(([t, I]) => (
              <Fragment key={t}>
                {/* Claude splits its sections with thin rules, not headings. */}
                {!query && breaks.has(t) && <hr />}
                <button className={tab === t ? "selected" : ""} onClick={() => setTab(t)}>
                  <I />
                  {tabLabel(t)}
                </button>
              </Fragment>
            ))}
          <button className="settings-api-keys" onClick={() => setTab("Providers")}>
            API keys
            <ArrowUpRight />
          </button>
        </aside>
        <section className={"settings-body" + (tab === "General" ? " desktop-settings" : "")}>
          {/* Claude's Appearance opens straight on its "General" heading. */}
          <h2
            className={
              tab === "Appearance" || tab === "Personalization" || tab === "Plugins" || tab === "Usage"
                ? "sr-only"
                : undefined
            }
          >
            {tabLabel(tab)}
          </h2>
          {tab === "Code" && (
            <>
              {/* Claude's Code page opens with "Your setup": what every session starts from. */}
              <h3 className="settings-subhead">Your setup</h3>
              <Row name="Personal instructions" badge="Local only" help="Applies to every chat and session.">
                <button onClick={() => setTab("Personalization")}>Edit</button>
              </Row>
              <Row
                name="Auto memory"
                badge="Local only"
                help="Ditto saves and uses notes about you across chats and sessions."
              >
                <Toggle
                  label="Auto memory"
                  value={prefs.useMemory !== false}
                  onChange={(useMemory) => patch({ useMemory })}
                />
              </Row>
              <Row
                name="settings.json"
                badge="Local only"
                help="Your Claude Code settings on this computer, such as permissions, environment variables and hooks. The terminal uses them too."
              >
                <button
                  onClick={() => native("open_claude_settings").catch((e) => notify(String(e).replace(/^Error: /, "")))}
                >
                  Edit
                </button>
              </Row>
              <Row name="Output style" help="How Claude Code explains its work in sessions.">
                <select
                  aria-label="Output style"
                  value={prefs.outputStyle || "default"}
                  onChange={(e) => patch({ outputStyle: e.target.value === "default" ? undefined : e.target.value })}
                >
                  <option value="default">Default</option>
                  <option value="Explanatory">Explanatory</option>
                  <option value="Learning">Learning</option>
                </select>
              </Row>
              <Row name="Fast mode" help="Faster replies from Claude Code on models that support it.">
                <Toggle label="Fast mode" value={!!prefs.fastMode} onChange={(fastMode) => patch({ fastMode })} />
              </Row>
              <h3 className="settings-subhead">Sessions</h3>
              <HarnessSetup />
              <div className="harness-picker">
                <strong>Coding harness</strong>
                <small>Code sessions run on this agent.</small>
                <div className="form" role="radiogroup" aria-label="Coding harness">
                  {(
                    [
                      ["opencode", "OpenCode", "OpenCode with its free models, no account needed"],
                      ["claude", "Claude Code", "Your skills, plugins, hooks, slash commands and MCP servers"],
                      ["codex", "Codex", "OpenAI's Codex App Server, with your ChatGPT login"],
                      ["deepseek", "DeepSeek Harness", "DeepSeek AI's plugin-based agent, on your selected provider"],
                      [
                        "ditto",
                        "Ditto Code",
                        "Ditto's own agent on Pi: permission cards, read-only plan mode, trimmed tool output to save tokens",
                      ],
                    ] as const
                  ).map(([id, label, help]) => (
                    <Choice
                      key={id}
                      radio
                      checked={(prefs.engine ?? "opencode") === id}
                      onClick={() => patch({ engine: id })}
                    >
                      <span>
                        {label}
                        <small>{help}</small>
                      </span>
                    </Choice>
                  ))}
                </div>
                <details className="harness-more" open={prefs.engine === "claude-codex" || prefs.engine === "direct"}>
                  <summary>More harnesses</summary>
                  <div className="form" role="radiogroup" aria-label="More harnesses">
                    {(
                      [
                        ["claude-codex", "Claude Code + Codex", "Claude Code with a read-only Codex review tool"],
                        ["direct", "Direct model", "Any provider's model, with reviewed file reads and edits"],
                      ] as const
                    ).map(([id, label, help]) => (
                      <Choice key={id} radio checked={prefs.engine === id} onClick={() => patch({ engine: id })}>
                        <span>
                          {label}
                          <small>{help}</small>
                        </span>
                      </Choice>
                    ))}
                  </div>
                </details>
              </div>
              <Row
                name="Allow bypass permissions mode"
                help="Show Bypass permissions in the mode menu. Claude then runs every tool without asking, so use it only in trusted, isolated folders."
              >
                <Toggle
                  label="Allow bypass permissions mode"
                  value={prefs.allowBypass}
                  onChange={(allowBypass) =>
                    patch({
                      allowBypass,
                      ...(!allowBypass && prefs.permissionMode === "bypassPermissions"
                        ? { permissionMode: "manual" }
                        : {}),
                    })
                  }
                />
              </Row>
              <Row name="Default permission mode" help="Used for new sessions.">
                <select
                  aria-label="Default permission mode"
                  value={prefs.permissionMode}
                  onChange={(e) => patch({ permissionMode: e.target.value, planOnly: e.target.value === "plan" })}
                >
                  {permissionModes
                    .filter(([id]) => id !== "bypassPermissions" || prefs.allowBypass)
                    .map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                </select>
              </Row>
              <Row
                name="Branch prefix"
                help="Worktree sessions start on a new branch with this prefix. Leave empty for a detached checkout."
              >
                <input
                  aria-label="Branch prefix"
                  value={prefs.branchPrefix}
                  placeholder="ditto/"
                  onChange={(e) => patch({ branchPrefix: e.target.value.replace(/[^\w./-]/g, "") })}
                />
              </Row>
              <Row name="Default transcript view" help="How much detail new sessions show.">
                <div className="segmented settings-segmented" role="group" aria-label="Default transcript view">
                  {(
                    [
                      ["normal", "Normal"],
                      ["focus", "Focus"],
                      ["thinking", "Thinking"],
                      ["verbose", "Verbose"],
                    ] as const
                  ).map(([id, name]) => (
                    <button
                      key={id}
                      className="plain"
                      aria-pressed={prefs.transcriptView === id}
                      onClick={() => patch({ transcriptView: id })}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </Row>
              <Row name="Code theme and font" help="Change how code looks in files, diffs and the terminal.">
                <button onClick={() => setTab("Appearance")}>Open Appearance</button>
              </Row>
              <Row
                name="Inference"
                help="Automatic uses your Claude Code login when there is one, otherwise the Ditto provider."
              >
                <select
                  aria-label="Claude Code inference"
                  value={prefs.claudeInference}
                  onChange={(e) => patch({ claudeInference: e.target.value as Prefs["claudeInference"] })}
                >
                  <option value="auto">Automatic</option>
                  <option value="provider">Ditto provider</option>
                  <option value="account">Claude Code login only</option>
                </select>
              </Row>
            </>
          )}
          {tab === "Cloud" && <CloudSettings prefs={prefs} patch={patch} />}
          {tab === "Usage" && usage && <UsageSettings title={usage.title} limits={usage.limits} />}
          {tab === "Plugins" && (
            <PluginSettings
              servers={s.servers}
              skills={s.skills}
              disconnect={disconnectServer}
              removeSkill={removeSkill}
              browse={browsePlugins}
            />
          )}
          {tab === "General" && (
            <>
              {/* Claude's Desktop app page opens with the app's version. */}
              <Row name="Desktop app version">
                <span className="settings-version">{import.meta.env.VITE_APP_VERSION as string}</span>
              </Row>
              <Row name="Send with Enter" help="Use Shift + Enter for a new line.">
                <Toggle
                  label="Send with Enter"
                  value={prefs.sendEnter}
                  onChange={(sendEnter) => patch({ sendEnter })}
                />
              </Row>
              {atLogin !== undefined && (
                <Row name="Run on startup" help="Automatically start Ditto when you log in to your computer.">
                  <Toggle label="Run on startup" value={atLogin} onChange={toggleLogin} />
                </Row>
              )}
              {desktop && (
                <Row
                  name="Quick write"
                  badge="Beta"
                  help='Talk instead of type in almost any app: hold ⌃⌥Space, speak, and let go. Start with "Ditto," to have it write for you, like "Ditto, reply that Friday works".'
                >
                  <Toggle
                    label="Quick write"
                    value={!!prefs.quickWrite}
                    onChange={(quickWrite) =>
                      void native("set_quick_write", { on: quickWrite })
                        .then(() => {
                          patch({ quickWrite });
                          if (quickWrite) notify("Quick write is on: hold ⌃⌥Space in any app and speak");
                        })
                        .catch((e) => notify(String(e)))
                    }
                  />
                </Row>
              )}
              <Row name="Keyboard shortcuts" help="See the app's shortcuts and change many of them.">
                <button type="button" onClick={() => setTab("Keyboard shortcuts")}>
                  Manage
                </button>
              </Row>
              <Row name="Menu bar" help="Show Ditto in the menu bar, with New Session and Quick Entry a click away.">
                <Toggle
                  label="Show in menu bar"
                  value={prefs.menuBar !== false}
                  onChange={(menuBar) => patch({ menuBar })}
                />
              </Row>
              <Row name="Downloads" help="Where exported chats, transcripts and artifacts are saved.">
                <select
                  aria-label="Downloads"
                  value={prefs.downloads ?? "ask"}
                  onChange={(e) => patch({ downloads: e.target.value as Prefs["downloads"] })}
                >
                  <option value="ask">Ask where to save each time</option>
                  <option value="folder">Save to a folder</option>
                </select>
              </Row>
              {prefs.downloads === "folder" && (
                <Row name="Download folder" help={prefs.downloadFolder || "Downloads"}>
                  <button
                    onClick={() =>
                      native<string | null>("pick_download_folder")
                        .then((downloadFolder) => downloadFolder && patch({ downloadFolder }))
                        .catch((e) => notify(String(e)))
                    }
                  >
                    Change…
                  </button>
                </Row>
              )}
              <Row name="Open links in" help="The browser Ditto uses for links in chats.">
                <select
                  aria-label="Open links in"
                  value={prefs.browser ?? ""}
                  onChange={(e) => patch({ browser: e.target.value })}
                >
                  <option value="">Default browser</option>
                  {[...new Set([...browsers, ...(prefs.browser ? [prefs.browser] : [])])].map((b) => (
                    <option key={b} value={b}>
                      {b}
                      {browsers.includes(b) ? "" : " (not found)"}
                    </option>
                  ))}
                </select>
              </Row>
              <ReadAloud prefs={prefs} patch={patch} />
              <Row
                name="Remote Control"
                help="Follow and steer every session from your phone over Wi-Fi. To share one session, use Remote Control in its menu."
              >
                <Toggle
                  label="Remote Control for all sessions"
                  value={!!prefs.remoteAll}
                  onChange={(remoteAll) => patch({ remoteAll })}
                />
              </Row>
              <Row name="Keep awake" help="Stop your Mac from sleeping while a session is running.">
                <Toggle
                  label="Keep awake while a session runs"
                  value={!!prefs.keepAwake}
                  onChange={(keepAwake) => patch({ keepAwake })}
                />
              </Row>
              <WebSearchKey notify={notify} />
              <ChromeControl
                notify={notify}
                added={s.servers.some((v) => v.args[0] === "--chrome-mcp")}
                addServer={addServer}
              />
              <Row name="Recent chats" help="Show recent conversations in the sidebar.">
                <Toggle
                  label="Recent chats"
                  value={prefs.showRecents}
                  onChange={(showRecents) => patch({ showRecents })}
                />
              </Row>
              <Row name="Project tools" help="Let models request file reads and propose edits in Code.">
                <Toggle label="Project tools" value={prefs.tools} onChange={(tools) => patch({ tools })} />
              </Row>
            </>
          )}
          {tab === "Appearance" && (
            <>
              {/* Claude's Appearance: "General" rows with the theme as three icons, then Accessibility. */}
              <h3 className="settings-subhead">General</h3>
              <Row name="Theme">
                <div className="theme-icons" role="group" aria-label="Theme">
                  {(
                    [
                      ["system", "System", Monitor],
                      ["light", "Light", Sun],
                      ["dark", "Dark", Moon],
                    ] as const
                  ).map(([t, name, Icon]) => (
                    <button
                      key={t}
                      aria-label={name}
                      title={name}
                      aria-pressed={prefs.theme === t}
                      onClick={() => patch({ theme: t })}
                    >
                      <Icon />
                    </button>
                  ))}
                </div>
              </Row>
              <Row name="Interface font">
                <select
                  aria-label="Interface font"
                  value={prefs.interfaceFont === "sans" ? "system" : prefs.interfaceFont}
                  onChange={(e) =>
                    patch({
                      interfaceFont: e.target.value as Prefs["interfaceFont"],
                    })
                  }
                >
                  <option value="system">System (default)</option>
                  <option value="figtree">Figtree</option>
                  <option value="opendyslexic">OpenDyslexic</option>
                  <option value="atkinson">Atkinson Hyperlegible Next</option>
                  <option value="serif">Source Serif 4</option>
                </select>
              </Row>
              <Row name="Response font">
                <select
                  aria-label="Response font"
                  value={prefs.responseFont}
                  onChange={(e) =>
                    patch({
                      responseFont: e.target.value as Prefs["responseFont"],
                    })
                  }
                >
                  <option value="default">Match interface</option>
                  <option value="serif">Source Serif 4</option>
                  <option value="sans">Figtree</option>
                  <option value="mono">Monospace</option>
                </select>
              </Row>
              <Row name="Transcript width">
                <select
                  aria-label="Transcript width"
                  value={prefs.transcriptWidth}
                  onChange={(e) =>
                    patch({
                      transcriptWidth: e.target.value as Prefs["transcriptWidth"],
                    })
                  }
                >
                  <option value="narrow">Narrow</option>
                  <option value="standard">Standard</option>
                  <option value="wide">Wide</option>
                </select>
              </Row>
              <Row name="Conversation text size">
                <select
                  aria-label="Conversation text size"
                  value={prefs.size}
                  onChange={(e) => patch({ size: e.target.value as Prefs["size"] })}
                >
                  <option value="compact">Compact</option>
                  <option value="standard">Standard</option>
                  <option value="large">Large</option>
                </select>
              </Row>
              <h3 className="settings-subhead appearance-subhead">Accessibility</h3>
              <Row name="Motion" help="Reduce motion in the app, or follow your system setting.">
                <select
                  aria-label="Motion"
                  value={prefs.reduceMotion ? "reduce" : "system"}
                  onChange={(e) => patch({ reduceMotion: e.target.value === "reduce" })}
                >
                  <option value="system">System</option>
                  <option value="reduce">Reduce</option>
                </select>
              </Row>
              <Row name="Contrast" help="Increase color contrast for text and UI, or follow your system setting.">
                <select
                  aria-label="Contrast"
                  value={prefs.contrast === "high" ? "high" : "system"}
                  onChange={(e) => patch({ contrast: e.target.value === "high" ? "high" : "standard" })}
                >
                  <option value="system">System</option>
                  <option value="high">Increase</option>
                </select>
              </Row>
              <Row
                name="Popups"
                help="Keep popups on screen until you close them. Otherwise, they're automatically dismissed after a few seconds."
              >
                <select
                  aria-label="Popups"
                  value={prefs.persistentPopups ? "keep" : "auto"}
                  onChange={(e) => patch({ persistentPopups: e.target.value === "keep" })}
                >
                  <option value="auto">Auto-dismiss</option>
                  <option value="keep">Keep open</option>
                </select>
              </Row>
              <Row name="Scroll to the newest message when sending">
                <Toggle
                  label="Scroll to the newest message when sending"
                  value={prefs.scrollOnSend !== false}
                  onChange={(scrollOnSend) => patch({ scrollOnSend })}
                />
              </Row>
              <h3 className="settings-subhead appearance-subhead">Code</h3>
              <Row name="Code layout">
                <select
                  aria-label="Code layout"
                  value={prefs.codeLayout}
                  onChange={(e) => patch({ codeLayout: e.target.value as "claude" | "codex" })}
                >
                  <option value="claude">Claude Desktop</option>
                  <option value="codex">Codex Desktop</option>
                </select>
              </Row>
              <Row name="Code font">
                <select
                  aria-label="Code font"
                  value={prefs.codeFont ?? "default"}
                  onChange={(e) => patch({ codeFont: e.target.value as Prefs["codeFont"] })}
                >
                  <option value="default">SF Mono</option>
                  <option value="menlo">Menlo</option>
                  <option value="monaco">Monaco</option>
                  <option value="courier">Courier New</option>
                </select>
              </Row>
              <Row name="Code colours">
                <select
                  aria-label="Code colours"
                  value={prefs.codeTheme ?? "ditto"}
                  onChange={(e) => patch({ codeTheme: e.target.value as Prefs["codeTheme"] })}
                >
                  <option value="ditto">Ditto</option>
                  <option value="github">GitHub</option>
                  <option value="plain">Plain</option>
                </select>
              </Row>
            </>
          )}
          {tab === "Providers" && (
            <>
              <div className="provider-heading">
                <div className="tileicon">
                  <HardDrive />
                </div>
                <div>
                  <strong>Model connection</strong>
                  <small>Local runtimes and external APIs</small>
                </div>
              </div>
              <label>
                Provider
                <select
                  value={p.id}
                  disabled={busy}
                  onChange={(e) => {
                    setProviderFeedback(null);
                    patch({ provider: e.target.value });
                  }}
                >
                  {providers.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Base URL
                <input
                  value={base}
                  disabled={busy}
                  onChange={(e) => {
                    setProviderFeedback(null);
                    setBase(e.target.value);
                  }}
                  spellCheck={false}
                />
              </label>
              <label>
                API key
                <input
                  type="password"
                  value={key}
                  autoComplete="off"
                  placeholder={p.local ? "Optional for local servers" : "Enter a new key to save it on this Mac"}
                  disabled={busy}
                  onChange={(e) => {
                    setProviderFeedback(null);
                    setKey(e.target.value);
                  }}
                />
              </label>
              <label>
                Model ID
                <input
                  list="model-options"
                  value={id}
                  disabled={busy}
                  onChange={(e) => {
                    setProviderFeedback(null);
                    setId(e.target.value);
                  }}
                  placeholder="Discover models or enter an ID"
                  spellCheck={false}
                />
                <datalist id="model-options">
                  {(catalogs[p.id] || []).map((m) => (
                    <option key={m.id} value={m.id} />
                  ))}
                </datalist>
              </label>
              <div className="actions provider-actions">
                <button className="primary" disabled={busy} onClick={() => run(saveProvider)}>
                  Save connection
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await saveProvider();
                      const list = await discover(p.id, base.trim().replace(/\/+$/, ""));
                      if (currentConnection.current === connection && !id && list[0]) setId(list[0].id);
                      return list.length + " compatible models found.";
                    })
                  }
                >
                  <RefreshCw size={14} />
                  Discover models
                </button>
                <button
                  className="subtle"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await native("set_key", { provider: p, key: "" });
                      setKey("");
                      return "Saved key removed.";
                    })
                  }
                >
                  Forget key
                </button>
                <span className="provider-feedback" role="status">
                  {providerFeedback?.kind === "success" && (
                    <>
                      <Check size={15} aria-hidden="true" />
                      {providerFeedback.text}
                    </>
                  )}
                </span>
              </div>
              {providerFeedback?.kind === "error" && (
                <p className="provider-error" role="alert">
                  {providerFeedback.text}
                </p>
              )}
              {p.id === "opencode" && (
                <small>
                  Use a Console model enabled for external inference. OpenCode keeps its free models for its own client:
                  pick OpenCode as the coding harness in Settings → Code to use them.
                </small>
              )}
              {p.freeOnly && (
                <small>Discovery lists models with free input and output. Chat requires an OpenRouter API key.</small>
              )}
            </>
          )}
          {tab === "Account" && (
            <>
              <Row name="Profile photo" help="PNG, JPEG or WebP, up to 5 MB. Stays on this Mac.">
                <div className="avatar-edit">
                  <Avatar name={prefs.fullName || prefs.displayName || systemName} src={prefs.avatar} size={44} />
                  <label className="button">
                    <Camera size={14} /> {prefs.avatar ? "Change" : "Upload"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      aria-label="Upload profile photo"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        if (f.size > 5 * 1024 * 1024) return notify("Choose an image under 5 MB.");
                        shrinkImage(f)
                          .then((avatar) => patch({ avatar }))
                          .catch(() => notify("That image could not be read."));
                      }}
                    />
                  </label>
                  {prefs.avatar && <button onClick={() => patch({ avatar: "" })}>Remove</button>}
                </div>
              </Row>
              <Row name="Full name">
                <input
                  aria-label="Full name"
                  value={prefs.fullName}
                  placeholder="Your full name"
                  onChange={(e) => patch({ fullName: e.target.value })}
                />
              </Row>
              <Row name="What should Ditto call you?" help="Used in greetings on the home screen.">
                <input
                  aria-label="What should Ditto call you?"
                  value={prefs.displayName}
                  placeholder="Your name"
                  onChange={(e) => patch({ displayName: e.target.value })}
                />
              </Row>
              <Row name="What best describes your work?" help="Shared with the model so answers fit how you work.">
                <select
                  aria-label="What best describes your work?"
                  value={prefs.work}
                  onChange={(e) => patch({ work: e.target.value })}
                >
                  <option value="">Not set</option>
                  {[
                    "Software engineer",
                    "Data scientist",
                    "Designer",
                    "Product manager",
                    "Researcher",
                    "Student",
                    "Writer",
                    "Educator",
                    "Founder",
                    "Other",
                  ].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </Row>
            </>
          )}
          {tab === "Personalization" && (
            // Claude's "Your Claude": an Instructions heading, a line about them, then a filled box.
            <section className="instructions-setting" aria-label="Instructions">
              <h3 className="settings-subhead">Instructions</h3>
              <p className="settings-help">
                Ditto keeps these in mind in every chat. They’re sent with each new model request.
              </p>
              <textarea
                rows={5}
                aria-label="Custom instructions"
                value={prefs.instructions}
                onChange={(e) => patch({ instructions: e.target.value })}
                placeholder="e.g. keep explanations brief and to the point"
              />
            </section>
          )}
          {tab === "Personalization" && <Memory prefs={prefs} patch={patch} notify={notify} />}
          {tab === "Capabilities" && (
            // Claude's Capabilities: what chats can do. The composer's + menu flips the same switches.
            <>
              <Row name="Web search" help="Ditto can search the web and read pages to answer, citing what it used.">
                <Toggle label="Web search" value={!!prefs.webSearch} onChange={(webSearch) => patch({ webSearch })} />
              </Row>
              <Row
                name="Extended thinking"
                help="The model thinks before answering hard questions. Slower, often better."
              >
                <Toggle
                  label="Extended thinking"
                  value={!!prefs.extendedThinking}
                  onChange={(extendedThinking) => patch({ extendedThinking })}
                />
              </Row>
              <Row name="Research" help="Searches widely over several steps and writes a cited report.">
                <Toggle label="Research" value={!!prefs.research} onChange={(research) => patch({ research })} />
              </Row>
              <Row name="Memory" help="Ditto uses what it remembers about you across chats.">
                <Toggle
                  label="Use memory"
                  value={prefs.useMemory !== false}
                  onChange={(useMemory) => patch({ useMemory })}
                />
              </Row>
            </>
          )}
          {tab === "Notifications" && (
            // Claude keeps these in their own section.
            <>
              <Row
                name="Notifications"
                help="Get a macOS notification about sessions while Ditto is in the background."
              >
                <Toggle
                  label="Notifications"
                  value={prefs.notifications}
                  onChange={(notifications) => patch({ notifications })}
                />
              </Row>
              {prefs.notifications && (
                <div className="sub-rows" role="group" aria-label="Notify me when a session">
                  {(
                    [
                      ["done", "Finishes"],
                      ["error", "Stops with an error"],
                      ["approval", "Needs your approval"],
                    ] as const
                  ).map(([kind, name]) => (
                    <Row key={kind} name={name}>
                      <Toggle
                        label={"Notify when a session " + name.toLowerCase()}
                        value={prefs.notifyOn?.[kind] !== false}
                        onChange={(on) => patch({ notifyOn: { ...prefs.notifyOn, [kind]: on } })}
                      />
                    </Row>
                  ))}
                </div>
              )}
              <EmailNotices prefs={prefs} patch={patch} notify={notify} />
              <Row
                name="Bounce Dock icon"
                help="Bounce Ditto's Dock icon when a session needs your approval while you're in another app."
              >
                <Toggle
                  label="Bounce Dock icon for approvals"
                  value={!!prefs.bounceDock}
                  onChange={(bounceDock) => patch({ bounceDock })}
                />
              </Row>
            </>
          )}
          {tab === "Wellbeing" && (
            <>
              <Reflect threads={s.threads} />
              <h3 className="settings-subhead">Time and focus</h3>
              <Row name="Break reminder" help="Suggest a short break after this much active time in Ditto.">
                <select
                  aria-label="Break reminder"
                  value={prefs.breakReminder ?? 0}
                  onChange={(e) => patch({ breakReminder: Number(e.target.value) })}
                >
                  <option value={0}>Off</option>
                  <option value={30}>Every 30 minutes</option>
                  <option value={60}>Every hour</option>
                  <option value={90}>Every 90 minutes</option>
                  <option value={120}>Every 2 hours</option>
                </select>
              </Row>
              <Row
                name="Daily limit"
                help={`Tell me once a day when I reach this much active time. Today so far: ${duration(usageToday().minutes)}.`}
              >
                <select
                  aria-label="Daily limit"
                  value={prefs.dailyLimit ?? 0}
                  onChange={(e) => patch({ dailyLimit: Number(e.target.value) })}
                >
                  <option value={0}>Off</option>
                  <option value={60}>1 hour</option>
                  <option value={120}>2 hours</option>
                  <option value={240}>4 hours</option>
                  <option value={480}>8 hours</option>
                </select>
              </Row>
              <Row
                name="Quiet hours"
                help="Pause notifications and the Dock bounce during these hours. Ditto says when they begin."
              >
                <Toggle
                  label="Quiet hours"
                  value={!!prefs.quietHours}
                  onChange={(quietHours) => patch({ quietHours })}
                />
                {prefs.quietHours && (
                  <span className="quiet-range">
                    <input
                      type="time"
                      aria-label="Quiet hours start"
                      value={prefs.quietFrom ?? "22:00"}
                      onChange={(e) => patch({ quietFrom: e.target.value })}
                    />
                    to
                    <input
                      type="time"
                      aria-label="Quiet hours end"
                      value={prefs.quietTo ?? "07:00"}
                      onChange={(e) => patch({ quietTo: e.target.value })}
                    />
                  </span>
                )}
              </Row>
              {prefs.quietHours && (
                <Row
                  name="Quiet days"
                  help="Quiet hours start on these days, like Claude's. Click a day to turn it off."
                >
                  <span className="quiet-days" role="group" aria-label="Quiet days">
                    {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => {
                      const days = prefs.quietDays ?? [0, 1, 2, 3, 4, 5, 6];
                      const on = days.includes(i);
                      const name = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][i];
                      return (
                        <button
                          key={i}
                          aria-label={name}
                          aria-pressed={on}
                          className={on ? "on" : undefined}
                          onClick={() => patch({ quietDays: on ? days.filter((x) => x !== i) : [...days, i].sort() })}
                        >
                          {d}
                        </button>
                      );
                    })}
                  </span>
                </Row>
              )}
            </>
          )}
          {tab === "Mini & Pets" && (
            <>
              <p className="muted">Choose a companion for your workspace.</p>
              <div className="pet-options">
                {["none", ...builtInPets, ...prefs.customPets.map((v) => v.id)].map((k) => (
                  <div key={k} className={prefs.pet === k ? "picked" : ""}>
                    {k === "none" ? <Box size={36} /> : <Pet kind={k} />}
                    <button
                      onClick={() => {
                        patch({
                          pet: k,
                          ...(k === "none" ? { floatingPet: false } : {}),
                        });
                      }}
                    >
                      {prefs.customPets.find((v) => v.id === k)?.name || k}
                    </button>
                    {prefs.pet === k && <Check className="pet-check" size={13} aria-label="Selected" />}
                  </div>
                ))}
              </div>
              {prefs.pet !== "none" && (
                <div className="pet-preview">
                  <div className="pet-preview-stage">
                    <Pet kind={prefs.pet} state={preview} size={84} />
                  </div>
                  <div className="pet-preview-actions" role="group" aria-label="Preview animation">
                    {(
                      [
                        ["idle", "Idle"],
                        ["coding", "Coding"],
                        ["cooking", "Cooking"],
                        ["waiting", "Waiting"],
                        ["reading", "Reading"],
                        ["sleeping", "Sleeping"],
                        ["failed", "Failed"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        aria-pressed={preview === id}
                        className={preview === id ? "current" : ""}
                        onClick={() => setPreview(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {maker ? (
                <PetMaker
                  key={maker === "new" ? "new" : maker.id}
                  s={s}
                  editing={maker === "new" ? undefined : maker}
                  close={() => setMaker(null)}
                  save={(d) => {
                    saveDesign(d);
                    patch({
                      customPets: prefs.customPets.some((v) => v.id === d.id)
                        ? prefs.customPets.map((v) => (v.id === d.id ? { ...v, name: d.name } : v))
                        : [...prefs.customPets, { id: d.id, name: d.name }],
                      pet: d.id,
                    });
                    setMaker(null);
                    setStatus(d.name + " is your pet now.");
                  }}
                  remove={(d) => {
                    removeCustomPet(d.id);
                    setMaker(null);
                    setStatus("Deleted " + d.name + ".");
                  }}
                />
              ) : (
                <Row
                  name="Create a pet"
                  help="Describe a pet, add a reference picture if you like, and your chat model designs it. Tweak it before you save."
                >
                  {prefs.pet.startsWith("made-") && getDesign(prefs.pet) && (
                    <button onClick={() => setMaker(getDesign(prefs.pet)!)}>Edit pet</button>
                  )}
                  <button onClick={() => setMaker("new")}>
                    Create a pet <ChevronRight size={13} />
                  </button>
                </Row>
              )}
              <label className="pet-import">
                Import a custom sprite sheet
                <span className="file-button" aria-hidden="true">
                  Choose image…
                </span>
                <input
                  className="file-hidden"
                  aria-label="Import a custom sprite sheet"
                  type="file"
                  accept="image/png,image/webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      const v = await importArt(f);
                      patch({
                        customPets: [...prefs.customPets, v],
                        pet: v.id,
                      });
                    } catch (e) {
                      notify(String(e));
                      setStatus(String(e));
                    }
                  }}
                />
                <small>
                  Codex pet atlas: 1536 × 1872 (v1, 8 × 9) or 1536 × 2288 (v2, 8 × 11) PNG or WebP with 192 × 208 cells.
                </small>
              </label>
              <Row name="Codex pets" help="Import pets you hatched in Codex from ~/.codex/pets.">
                <button
                  onClick={async () => {
                    try {
                      const found = await native<{ name: string; mime: string; data: string }[]>("codex_pets");
                      if (!found.length) {
                        setStatus("No Codex pets found in ~/.codex/pets.");
                        return;
                      }
                      const known = new Set(prefs.customPets.map((v) => v.name));
                      const added = [];
                      for (const pet of found.filter((v) => !known.has(v.name)))
                        try {
                          added.push(await importCodexPet(pet));
                        } catch (e) {
                          setStatus(pet.name + ": " + String(e));
                        }
                      if (added.length)
                        patch({
                          customPets: [...prefs.customPets, ...added],
                          pet: added[0].id,
                        });
                      setStatus(
                        added.length
                          ? "Imported " + added.map((v) => v.name).join(", ")
                          : "Your Codex pets are already imported.",
                      );
                    } catch (e) {
                      setStatus(String(e));
                    }
                  }}
                >
                  Import from Codex <ChevronRight size={13} />
                </button>
              </Row>
              {status && <small>{status}</small>}
              <Row name="Workspace pet size">
                <input
                  aria-label="Pet size"
                  type="range"
                  min="36"
                  max="110"
                  value={prefs.petSize}
                  onChange={(e) => patch({ petSize: Number(e.target.value) })}
                />
              </Row>
              {prefs.pet !== "none" && (
                <>
                  <Row name="Desktop pet size">
                    <input
                      aria-label="Desktop pet size"
                      type="range"
                      min="52"
                      max="118"
                      value={prefs.desktopPetSize ?? defaultDesktopPetSize}
                      onChange={(e) => patch({ desktopPetSize: Number(e.target.value) })}
                    />
                    <button
                      disabled={(prefs.desktopPetSize ?? defaultDesktopPetSize) === defaultDesktopPetSize}
                      onClick={() => patch({ desktopPetSize: defaultDesktopPetSize })}
                    >
                      Reset size
                    </button>
                  </Row>
                  <Row name="Desktop companion" help="Drag the pet to move it, or focus it and use the arrow keys.">
                    <button onClick={() => native("pet_reset_position").catch((e) => notify(String(e)))}>
                      Reset position
                    </button>
                    <button
                      onClick={async () => {
                        try {
                          await floatPet(prefs.floatingPet ? "none" : prefs.pet);
                          patch({ floatingPet: !prefs.floatingPet });
                        } catch (e) {
                          setStatus(String(e));
                        }
                      }}
                    >
                      {prefs.floatingPet ? "Hide companion" : "Pop out"} <ChevronRight size={13} />
                    </button>
                  </Row>
                </>
              )}
            </>
          )}
          {tab === "Keyboard shortcuts" && (
            <>
              <Row
                name="Enter sends the message"
                help={"Turn off to make Enter start a new line; " + keyLabel("⌘ Enter") + " then sends."}
              >
                <Toggle
                  label="Enter sends the message"
                  value={prefs.sendEnter}
                  onChange={(sendEnter) => patch({ sendEnter })}
                />
              </Row>
              {shortcutGroups(prefs.sendEnter).map(([group, keys]) => (
                <section key={group} className="shortcut-group">
                  <h3>{group}</h3>
                  {keys.map(([k, v, id]) => {
                    const off = !!id && (prefs.disabledShortcuts ?? []).includes(id);
                    return (
                      <Row key={k} name={k}>
                        <span className="row-actions">
                          <kbd className={off ? "off" : ""}>{keyLabel(v)}</kbd>
                          {id && (
                            <Toggle
                              label={`${k} shortcut`}
                              value={!off}
                              onChange={(on) => {
                                const rest = (prefs.disabledShortcuts ?? []).filter((x) => x !== id);
                                patch({ disabledShortcuts: on ? rest : [...rest, id] });
                              }}
                            />
                          )}
                        </span>
                      </Row>
                    );
                  })}
                </section>
              ))}
              {!!prefs.disabledShortcuts?.length && (
                <Row name="Restore defaults" help="Turn every shortcut back on.">
                  <button onClick={() => patch({ disabledShortcuts: [] })}>Restore</button>
                </Row>
              )}
            </>
          )}
          {tab === "Archived chats" &&
            (s.threads.some((t) => t.archived) ? (
              s.threads
                .filter((t) => t.archived)
                .map((t) => (
                  <Row key={t.id} name={t.title}>
                    <span className="row-actions">
                      <button onClick={() => restore(t.id)}>Unarchive</button>
                      {confirmDelete === t.id ? (
                        <button className="danger" onClick={() => remove(t.id)}>
                          Delete permanently
                        </button>
                      ) : (
                        <button onClick={() => setConfirmDelete(t.id)}>Delete</button>
                      )}
                    </span>
                  </Row>
                ))
            ) : (
              <p className="muted">
                No archived chats. Archive one from its right-click menu to tuck it away without deleting it.
              </p>
            ))}
          {tab === "Device storage" && (
            <>
              <StoragePanel notify={notify} />
              <Row name="Conversations">
                <span>{s.threads.length}</span>
              </Row>
              <Row name="Project folders">
                <span>{s.projects.length}</span>
              </Row>
              <Row name="Workspace data">
                <span>{size(new Blob([JSON.stringify(s)]).size)}</span>
              </Row>
              <Row name="Export conversations" help="Save your local chat history as JSON.">
                <button
                  onClick={() =>
                    exportFile({
                      name: "ditto-chats.json",
                      content: JSON.stringify(s.threads, null, 2),
                    })
                      .then((ok) => ok && notify("Conversations exported"))
                      .catch((e) => notify(String(e)))
                  }
                >
                  Export
                </button>
              </Row>
            </>
          )}
        </section>
      </div>
    </Modal>
  );
}

const size = (b: number) =>
  b < 1024
    ? `${b} B`
    : b < 1024 ** 2
      ? `${(b / 1024).toFixed(1)} KB`
      : b < 1024 ** 3
        ? `${(b / 1024 ** 2).toFixed(1)} MB`
        : `${(b / 1024 ** 3).toFixed(2)} GB`;
type Place = { id: string; label: string; path: string; bytes: number; files: number; clearable: boolean };
/** Disk use by Ditto, with Clear for backups and harness history, like
 * Claude Desktop's Settings → Storage. Conversations are never cleared here. */
function StoragePanel({ notify }: { notify: (s: string) => void }) {
  const [places, setPlaces] = useState<Place[]>();
  const [asking, setAsking] = useState<string | null>(null);
  const load = () =>
    native<Place[]>("storage_usage")
      .then(setPlaces)
      .catch((e) => notify(String(e)));
  useEffect(() => {
    void load();
  }, []);
  if (!places) return <p className="muted">Measuring disk use…</p>;
  const total = places.reduce((n, p) => n + p.bytes, 0);
  return (
    <section className="storage" aria-label="Disk use">
      <Row name="Ditto on this Mac" help="Everything below, added up.">
        <strong>{size(total)}</strong>
      </Row>
      <div className="storage-bar" aria-hidden="true">
        {places.map((p) => (
          <span key={p.id} data-place={p.id} style={{ flexGrow: Math.max(p.bytes, total / 200) }} />
        ))}
      </div>
      {places.map((p) => (
        <Row key={p.id} name={p.label} help={`${p.files} ${p.files === 1 ? "file" : "files"} · ${p.path}`}>
          <span className="row-actions">
            <span className="storage-size">{size(p.bytes)}</span>
            {p.clearable &&
              (asking === p.id ? (
                <>
                  <button onClick={() => setAsking(null)}>Cancel</button>
                  <button
                    className="danger"
                    onClick={() =>
                      native<number>("storage_clear", { id: p.id })
                        .then((freed) => {
                          notify(`Freed ${size(freed)}`);
                          setAsking(null);
                          return load();
                        })
                        .catch((e) => notify(String(e)))
                    }
                  >
                    Clear {size(p.bytes)}
                  </button>
                </>
              ) : (
                <button disabled={!p.bytes} aria-label={`Clear ${p.label}`} onClick={() => setAsking(p.id)}>
                  Clear
                </button>
              ))}
          </span>
        </Row>
      ))}
    </section>
  );
}

/** Settings → General → Read aloud: a female or male voice from the Mac's own voices. */
function ReadAloud({ prefs, patch }: { prefs: Prefs; patch: (p: Partial<Prefs>) => void }) {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (typeof speechSynthesis === "undefined") return;
    const changed = () => refresh((n) => n + 1);
    speechSynthesis.addEventListener("voiceschanged", changed);
    return () => speechSynthesis.removeEventListener("voiceschanged", changed);
  }, []);
  // The natural voice model: null while checking, then whether it's on this Mac.
  const [natural, setNatural] = useState<boolean | null>(desktop ? null : false);
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (!desktop) return;
    native<boolean>("tts_model_ready")
      .then(setNatural)
      .catch(() => setNatural(false));
    const off = listen<{ received: number; total: number }>("tts-download", (e) =>
      setProgress(Math.round((100 * e.payload.received) / e.payload.total)),
    );
    return () => void off.then((f) => f());
  }, []);
  const download = async () => {
    setProblem("");
    setProgress(0);
    try {
      await native("download_tts_model");
      setNaturalVoiceReady(true);
      setNatural(true);
    } catch (e) {
      setProblem(String(e));
    }
    setProgress(null);
  };
  const remove = async () => {
    await native("delete_tts_model").catch(() => {});
    unloadNaturalVoice();
    setNatural(false);
  };
  const kind = prefs.voice ?? "female";
  const voice = pickVoice(kind, voices());
  const chosen =
    naturalVoiceList.find((v) => v.id === prefs.naturalVoice) ??
    naturalVoiceList.find((v) => v.id === naturalVoices[kind].id)!;
  const help = natural
    ? `${chosen.name}, a natural ${chosen.accent} English voice that runs on this Mac.`
    : voice
      ? `${voice.name.replace(/\s*\(.*\)$/, "")} (${voiceQuality(voice)}), a Mac system voice.` +
        (desktop ? " Download the natural voices for far more realistic speech." : "")
      : "No matching voice is installed.";
  return (
    <>
      {desktop && (
        <Row
          name="Natural voices"
          help={
            problem ||
            (natural
              ? "Downloaded. Replies are read by a neural voice that runs on this Mac, with nothing sent anywhere."
              : progress !== null
                ? `Downloading… ${progress}%`
                : "Realistic neural voices (Kokoro, Apache-2.0). A one-time 92 MB download; speech is generated on this Mac.")
          }
        >
          {natural ? (
            <button type="button" onClick={remove}>
              Remove
            </button>
          ) : (
            <button type="button" disabled={progress !== null || natural === null} onClick={download}>
              {progress !== null ? `${progress}%` : "Download"}
            </button>
          )}
        </Row>
      )}
      <Row name="Read-aloud voice" help={help}>
        {natural ? (
          <select
            aria-label="Read-aloud voice"
            value={chosen.id}
            onChange={(e) => {
              const v = naturalVoiceList.find((x) => x.id === e.target.value)!;
              // The Mac voice used if the natural one can't play matches it.
              patch({ naturalVoice: v.id, voice: v.kind });
            }}
          >
            {(["American", "British"] as const).map((accent) => (
              <optgroup key={accent} label={accent + " English"}>
                {naturalVoiceList
                  .filter((v) => v.accent === accent)
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.kind})
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        ) : (
          <select
            aria-label="Read-aloud voice"
            value={kind}
            onChange={(e) => patch({ voice: e.target.value as Prefs["voice"] })}
          >
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        )}
        <button
          type="button"
          onClick={() =>
            speak("Hi, I'm Ditto. This is how I'll read replies to you.", {
              kind,
              natural: natural ? chosen.id : undefined,
              rate: prefs.voiceRate ?? 1,
            })
          }
        >
          Preview
        </button>
        {desktop && !natural && (
          <button
            type="button"
            title="Opens System Settings → Accessibility → Spoken Content"
            onClick={() => native("open_voice_settings").catch(() => {})}
          >
            Manage voices…
          </button>
        )}
      </Row>
      <Row name="Speaking speed">
        <select
          aria-label="Speaking speed"
          value={prefs.voiceRate ?? 1}
          onChange={(e) => patch({ voiceRate: Number(e.target.value) })}
        >
          <option value={0.85}>Slower</option>
          <option value={1}>Normal</option>
          <option value={1.15}>Faster</option>
          <option value={1.3}>Fastest</option>
        </select>
      </Row>
      <Row
        name="Voice conversation"
        help="Hold the microphone and talk: your words send when you let go, and the reply is read aloud."
      >
        <Toggle label="Voice conversation" value={!!prefs.voiceMode} onChange={(voiceMode) => patch({ voiceMode })} />
      </Row>
      <Row name="Read replies aloud" help="Read each reply as soon as it finishes.">
        <Toggle label="Read replies aloud" value={!!prefs.autoRead} onChange={(autoRead) => patch({ autoRead })} />
      </Row>
    </>
  );
}

/** Settings → General: email notices when you're away, through Mail on a Mac or a draft in the default mail app on Windows. */
function EmailNotices({
  prefs,
  patch,
  notify,
}: {
  prefs: Prefs;
  patch: (p: Partial<Prefs>) => void;
  notify: (s: string) => void;
}) {
  const [draft, setDraft] = useState(prefs.emailTo ?? "");
  const [on, setOn] = useState(!!prefs.emailTo);
  if (!desktop) return null;
  const valid = /^[^\s@"<>]+@[^\s@"<>]+\.[^\s@"<>.]+$/.test(draft.trim());
  return (
    <>
      <Row
        name="Email notifications"
        help={
          "Email me about sessions after I've been away from Ditto for a while. " +
          (/\bWin/i.test(navigator.platform)
            ? "Opens a draft in your default mail app for you to send."
            : "Sent from your own Mail app.")
        }
      >
        <Toggle
          label="Email notifications"
          value={on}
          onChange={(v) => {
            setOn(v);
            if (!v) patch({ emailTo: "" });
          }}
        />
      </Row>
      {on && (
        <div className="sub-rows" role="group" aria-label="Email notifications">
          <Row name="Send to" help={prefs.emailTo ? `Emails go to ${prefs.emailTo}.` : "Your own email address."}>
            <input
              type="email"
              aria-label="Email address"
              placeholder="you@example.com"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button
              type="button"
              disabled={!valid || draft.trim() === prefs.emailTo}
              onClick={() => patch({ emailTo: draft.trim() })}
            >
              Save
            </button>
            <button
              type="button"
              disabled={!prefs.emailTo}
              onClick={() =>
                native<string | null>("send_email_notice", {
                  to: prefs.emailTo,
                  subject: "Ditto: test email",
                  body: "Email notifications from Ditto are working.",
                })
                  // On Windows the mail app opens a draft, and Ditto says so.
                  .then((said) => notify(said ?? "Test email sent to " + prefs.emailTo))
                  .catch((e) => notify(String(e)))
              }
            >
              Send test
            </button>
          </Row>
          <Row name="After I've been away for">
            <select
              aria-label="Email after away"
              value={prefs.emailAfter ?? 10}
              onChange={(e) => patch({ emailAfter: Number(e.target.value) })}
            >
              <option value={0}>Any time</option>
              <option value={5}>5 minutes</option>
              <option value={10}>10 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={60}>1 hour</option>
            </select>
          </Row>
        </div>
      )}
    </>
  );
}

/** Settings → General → Web search: DuckDuckGo needs no key; a Brave Search key is steadier. */
function WebSearchKey({ notify }: { notify: (s: string) => void }) {
  const [has, setHas] = useState<boolean | null>(null),
    [key, setKey] = useState("");
  useEffect(() => {
    if (desktop) native<boolean>("has_search_key").then(setHas, () => setHas(false));
  }, []);
  if (!desktop || has === null) return null;
  const save = (value: string) =>
    native("set_search_key", { key: value }).then(
      () => {
        setHas(!!value.trim());
        setKey("");
        notify(value.trim() ? "Brave Search key saved" : "Brave Search key removed");
      },
      (e) => notify(String(e)),
    );
  return (
    <Row
      name="Web search"
      help={
        has
          ? "Web search and Research use Brave Search with your key."
          : "Web search and Research use DuckDuckGo, which needs no key but sometimes limits searches. A Brave Search API key (free tier available) is steadier."
      }
    >
      {has ? (
        <button type="button" onClick={() => save("")}>
          Remove key
        </button>
      ) : (
        <>
          <input
            type="password"
            aria-label="Brave Search API key"
            placeholder="Brave Search API key"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <button type="button" aria-label="Save search key" disabled={!key.trim()} onClick={() => save(key)}>
            Save
          </button>
        </>
      )}
    </Row>
  );
}

type ChromeStatus = { connected: boolean; token: string; extension: string; command: string; args: string[] };

/** Settings → General → Chrome: pair the Ditto extension so chats can use your tabs. */
function ChromeControl({
  notify,
  added,
  addServer,
}: {
  notify: (s: string) => void;
  added: boolean;
  addServer?: (server: { name: string; command: string; args: string[] }) => void;
}) {
  const [status, setStatus] = useState<ChromeStatus | null>(null);
  const [steps, setSteps] = useState(false);
  useEffect(() => {
    if (!desktop) return;
    const load = () => native<ChromeStatus>("chrome_status").then(setStatus, () => {});
    load();
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  }, []);
  if (!desktop || !status) return null;
  const copy = (text: string, what: string) =>
    navigator.clipboard.writeText(text).then(
      () => notify(what + " copied"),
      () => notify("Couldn't copy"),
    );
  return (
    <>
      <Row
        name="Chrome"
        help={
          status.connected
            ? "The Ditto extension is connected. Chats with the Chrome connector can read your tabs and click and type in them."
            : "Let chats use Chrome: read your tabs, open pages, click and type. Needs the Ditto extension."
        }
      >
        <span className={"chrome-state" + (status.connected ? " on" : "")} aria-label="Chrome connection">
          {status.connected ? "Connected" : "Not connected"}
        </span>
        <button type="button" onClick={() => setSteps(!steps)} aria-expanded={steps}>
          {steps ? "Hide setup" : "Set up"}
        </button>
      </Row>
      {steps && (
        <div className="sub-rows" role="group" aria-label="Chrome setup">
          <ol className="chrome-steps">
            <li>
              In Chrome, open <code>chrome://extensions</code> and turn on Developer mode.
              <button type="button" onClick={() => copy("chrome://extensions", "Address")}>
                Copy address
              </button>
            </li>
            <li>
              Click Load unpacked and choose the Ditto extension folder.
              <button
                type="button"
                onClick={() =>
                  native("reveal_path", { path: status.extension, app: "finder" }).catch((e) => notify(String(e)))
                }
              >
                Show folder
              </button>
            </li>
            <li>
              Click the Ditto extension in Chrome's toolbar and paste this pairing token.
              <button type="button" onClick={() => copy(status.token, "Pairing token")}>
                Copy token
              </button>
            </li>
            <li>
              Add Chrome as a connector so chats can use it.
              <button
                type="button"
                disabled={added || !addServer}
                onClick={() => {
                  addServer?.({ name: "Chrome", command: status.command, args: status.args });
                  notify("Chrome added to your connectors");
                }}
              >
                {added ? "Added" : "Add connector"}
              </button>
            </li>
          </ol>
          <p className="muted">
            The extension asks before Ditto works on a new site. To use Chrome from Claude Code or Codex, run{" "}
            <code>{[status.command, ...status.args].map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}</code> as an
            MCP server.
          </p>
        </div>
      )}
    </>
  );
}

/** The prompt to paste into another assistant to bring its memory over. */
const importPrompt =
  "List everything you remember about me: my work, preferences, projects and how I like answers. One short fact per line, starting each line with a dash. Leave out anything sensitive.";
/** One memory per line of a pasted reply. When the reply is a list, only its items count, so an intro line like "Here you go:" is left out. */
export const importLines = (text: string) => {
  const marker = /^\s*(?:[-*•]|\d+[.)])\s+/;
  const lines = text.split(/\r?\n/);
  const listed = lines.some((l) => marker.test(l));
  return [
    ...new Set(
      lines
        .filter((l) => !listed || marker.test(l))
        .map((l) => l.replace(marker, "").replace(/\s+/g, " ").trim())
        .filter((l) => l.length > 2 && !/^#/.test(l) && !/:$/.test(l))
        .map((l) => l.slice(0, 500)),
    ),
  ];
};

/** Settings → Personalization → Memory: what Ditto keeps in mind across chats. */
function Memory({
  prefs,
  patch,
  notify,
}: {
  prefs: Prefs;
  patch: (p: Partial<Prefs>) => void;
  notify: (s: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [pasted, setPasted] = useState("");
  const items = prefs.memory ?? [];
  const set = (memory: string[]) => patch({ memory });
  const add = () => {
    const v = draft.trim().replace(/\s+/g, " ").slice(0, 500);
    if (v && !items.includes(v)) set([...items, v]);
    setDraft("");
  };
  return (
    <section className="memory" aria-label="Memory">
      <h3 className="settings-subhead">Memory</h3>
      <Row
        name="Memory"
        help="Ditto remembers these across chats. Save a message with Remember this, or add one under Ditto's memory."
      >
        <Toggle label="Use memory" value={prefs.useMemory !== false} onChange={(useMemory) => patch({ useMemory })} />
      </Row>
      {prefs.useMemory !== false && (
        <Row
          name="Generate memory from chats"
          help="Allow Ditto to save lasting facts you mention in chat. You can undo each one."
        >
          <Toggle
            label="Generate memory from chats"
            value={!!prefs.autoMemory}
            onChange={(autoMemory) => patch({ autoMemory })}
          />
        </Row>
      )}
      {/* Like Claude: the memory itself opens from a row, and exports as Markdown. */}
      <Row name="Ditto's memory" help="View, add, edit, or delete what's in memory.">
        <button type="button" className="memory-open" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? "Close" : "Open"}
        </button>
      </Row>
      {open && (
        <div className="memory-panel">
          <ul className="memory-list">
            {items.map((m, i) => (
              <li key={i}>
                <input
                  aria-label={"Memory " + (i + 1)}
                  value={m}
                  onChange={(e) => set(items.map((v, j) => (j === i ? e.target.value : v)))}
                  onBlur={(e) => !e.target.value.trim() && set(items.filter((_, j) => j !== i))}
                />
                <button
                  type="button"
                  aria-label={"Forget memory " + (i + 1)}
                  onClick={() => set(items.filter((_, j) => j !== i))}
                >
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
            {!items.length && <li className="muted">Nothing remembered yet.</li>}
          </ul>
          <form
            className="memory-add"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <input
              aria-label="Add to memory"
              placeholder="Something Ditto should remember"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button type="submit" disabled={!draft.trim()}>
              Add
            </button>
            {items.length > 0 && (
              <button type="button" onClick={() => set([])}>
                Forget all
              </button>
            )}
          </form>
        </div>
      )}
      {/* Like Claude: bring memory over from another assistant with a prompt you paste there. */}
      <Row
        name="Import memory from other AI providers"
        help="Bring what another assistant knows about you into Ditto. Copy the prompt into it, then paste its reply here."
      >
        <button type="button" aria-expanded={importing} onClick={() => setImporting((v) => !v)}>
          {importing ? "Close" : "Import"}
        </button>
      </Row>
      {importing && (
        <div className="memory-panel memory-import">
          <p className="memory-import-step">1. Paste this into the other assistant:</p>
          <div className="memory-import-prompt">
            <code>{importPrompt}</code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(importPrompt).catch(() => {});
                notify("Copied the prompt");
              }}
            >
              Copy prompt
            </button>
          </div>
          <p className="memory-import-step">2. Paste its reply:</p>
          <textarea
            aria-label="Reply to import"
            placeholder="- I'm a designer in Lisbon&#10;- I prefer short answers"
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
          />
          <div className="memory-import-actions">
            <button
              type="button"
              disabled={!importLines(pasted).length}
              onClick={() => {
                const fresh = importLines(pasted).filter((v) => !items.includes(v));
                set([...items, ...fresh]);
                notify(
                  fresh.length
                    ? `Added ${fresh.length} ${fresh.length === 1 ? "memory" : "memories"}`
                    : "Ditto already remembers all of that",
                );
                setPasted("");
                setImporting(false);
              }}
            >
              Add to memory
            </button>
          </div>
        </div>
      )}
      <Row name="Export memory" help="Download your memory as a Markdown file.">
        <button
          type="button"
          disabled={!items.length}
          onClick={() => {
            const content = "# Ditto's memory\n\n" + items.map((m) => "- " + m).join("\n") + "\n";
            if (desktop) void native("export_text", { name: "ditto-memory.md", content }).catch(() => {});
            else {
              const a = document.createElement("a");
              a.href = URL.createObjectURL(new Blob([content], { type: "text/markdown" }));
              a.download = "ditto-memory.md";
              a.click();
              URL.revokeObjectURL(a.href);
            }
          }}
        >
          Export
        </button>
      </Row>
    </section>
  );
}

/** Today's active minutes in Ditto (Wellbeing), kept per local day. */
export function usageToday(): { day: string; minutes: number; warned?: boolean } {
  const day = new Date().toLocaleDateString("en-CA");
  try {
    const v = JSON.parse(localStorage.getItem("ditto-usage") || "{}");
    if (v.day === day && typeof v.minutes === "number") return v;
  } catch {
    /* start a fresh day */
  }
  return { day, minutes: 0 };
}
/** "45 minutes", "an hour", "1 h 20 min", "2 hours". */
export const duration = (m: number) =>
  m < 60 ? `${m} minutes` : m === 60 ? "an hour" : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} hours`;

/** Image sources Ditto will render: inline images and https links only. */
export const safeImage = (src?: string) =>
  src && (/^data:image\/[\w.+-]+;base64,[\w+/=]+$/.test(src) || /^https:\/\//.test(src)) ? src : undefined;

/** Initials in a circle, or the profile photo when there is one. */
export function Avatar({ name, src: raw, size = 26 }: { name: string; src?: string; size?: number }) {
  const src = safeImage(raw);
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "D";
  return src ? (
    <img className="user-avatar" src={src} alt="" width={size} height={size} />
  ) : (
    <span className="user-avatar initials" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {initials}
    </span>
  );
}
/** Resize a picked photo to a 256 px square data URL so the workspace file stays small. */
function shrinkImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const c = document.createElement("canvas");
      c.width = c.height = 256;
      c.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.88));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable"));
    };
    img.src = url;
  });
}

type HarnessState = { version: string | null; loggedIn: boolean };
/** Install and sign in to Claude Code and Codex from inside Ditto. */
function HarnessSetup() {
  const [state, setState] = useState<{
    claude: HarnessState;
    codex: HarnessState;
    opencode?: HarnessState;
    deepseek?: HarnessState;
    ditto?: HarnessState;
  } | null>(null);
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const load = () =>
    native<{
      claude: HarnessState;
      codex: HarnessState;
      opencode?: HarnessState;
      deepseek?: HarnessState;
      ditto?: HarnessState;
    }>("harness_setup")
      .then(setState)
      .catch(() => {});
  useEffect(() => {
    void load();
  }, []);
  const run = async (key: string, cmd: string, name: string) => {
    setBusy(key);
    setIssue("");
    try {
      await native(cmd, { name });
      await load();
    } catch (e) {
      setIssue(String(e).replace(/^Error: /, ""));
    } finally {
      setBusy("");
    }
  };
  return (
    <>
      {(
        [
          [
            "claude",
            "Claude Code",
            "Anthropic's official installer. Needs a Claude Pro, Max, Team or Console account, or a custom model below.",
          ],
          ["codex", "Codex", "OpenAI's official installer (Apache-2.0). Sign in with ChatGPT, or use a custom model."],
          ["opencode", "OpenCode", "OpenCode's official installer (MIT). Free models work without an account."],
          [
            "deepseek",
            "DeepSeek Harness",
            "DeepSeek AI's npm package (MIT, needs Node 24.9+). Runs on your selected provider.",
          ],
          ["ditto", "Ditto Code", "Ditto's harness on Pi (MIT, official installer). Runs on your selected provider."],
        ] as const
      ).map(([id, label, help]) => {
        const h = state?.[id];
        return (
          <Row
            key={id}
            name={label}
            help={
              !state
                ? "Checking…"
                : h?.version
                  ? h.version +
                    (id === "opencode"
                      ? " · free models ready"
                      : id === "deepseek" || id === "ditto"
                        ? " · uses your provider"
                        : h.loggedIn
                          ? " · signed in"
                          : " · not signed in")
                  : help
            }
          >
            {state && !h?.version && (
              <button disabled={!!busy} onClick={() => run(id + "-install", "install_harness", id)}>
                {busy === id + "-install" ? "Installing…" : "Install"}
              </button>
            )}
            {h?.version && !h.loggedIn && (
              <button disabled={!!busy} onClick={() => run(id + "-login", "sign_in_harness", id)}>
                {busy === id + "-login" ? "Finish in your browser…" : "Sign in"}
              </button>
            )}
            {h?.version && h.loggedIn && <span className="plugin-state on">Ready</span>}
          </Row>
        );
      })}
      {issue && <p className="notice">{issue}</p>}
    </>
  );
}
