import { useEffect, useRef, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  Blocks,
  ArrowUp,
  AudioLines,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  CornerDownLeft,
  CloudSun,
  Code2,
  CreditCard,
  FileText,
  Globe,
  Hash,
  ImagePlus,
  Laptop,
  Layers,
  Copy,
  LayoutGrid,
  List,
  ListFilter,
  ListTodo,
  Mail,
  MessageSquare,
  Mic,
  Pencil,
  Phone,
  Plus,
  Presentation,
  Radar,
  Repeat,
  Search,
  ShieldCheck,
  Square,
  Star,
  Table2,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import { Pet, type PetState } from "./Pet";
import { PetMaker } from "./PetMaker";
import { importArt } from "./petArt";
import { builtInPets, getDesign, saveDesign, type PetDesign } from "./petDesign";
import { ArtifactThumb } from "./ArtifactView";
import PluginSheet from "./PluginSheet";
import type { DirectoryEntry } from "./connectorDirectory";
import { desktop, native, type Approval, type DictationPartial, type Model } from "./bridge";
import { ApprovalCard as ConnectorApprovalCard } from "./ClaudeCode";
import { CallVoicePicker, DuoCall } from "./DuoCall";
import { Divider, IconButton, Modal, Toggle } from "./UI";
import { Menu, anchorAbove, type MenuAnchor } from "./Menu";
import { artifacts, defaults, providers, type Artifact, type Server, type Store, type Thread } from "./model";
import {
  actions,
  ago,
  companionModel,
  byDay,
  checkOptions,
  everyOptions,
  paused,
  ruleFor,
  since,
  ruleLabels,
  stamp,
  visible,
  type Duo,
  type DuoAction,
  type DuoApproval,
  type DuoRule,
  type DuoTask,
} from "./companion";

const actionIcon: Record<DuoAction, ReactNode> = {
  browse: <Globe />,
  code: <Code2 />,
  files: <FileText />,
  message: <MessageSquare />,
  email: <Mail />,
  calendar: <Calendar />,
  purchase: <CreditCard />,
  delete: <Trash2 />,
};
const statusLabel: Record<DuoTask["status"], string> = {
  suggested: "Suggested",
  todo: "To do",
  working: "Working",
  waiting: "Waiting for you to say go",
  yours: "Needs you",
  done: "Completed",
  dismissed: "Dismissed",
};

export type DuoProps = {
  s: Store;
  threads: Thread[];
  running: Record<string, string>;
  me: string;
  setSidebarWidth: (width: number) => void;
  apps: string[];
  projects: string[];
  markdown: (text: string) => ReactNode;
  setup: (pet: string, name: string, checkEvery: number) => void;
  patch: (fn: (d: Duo) => Duo) => void;
  /** Send a message to the companion (or one of its channels) and wait for the reply. */
  say: (text: string, channel?: string) => Promise<string | null>;
  stop: (thread: string) => void;
  permissions: Record<string, Approval[]>;
  decidePermission: (thread: string, approval: Approval, allow: boolean) => Promise<void>;
  requestedConversation?: { id: string };
  startTask: (id: string) => void;
  addTask: (title: string, every: number) => void;
  startCoding: (task: string, project: string) => void;
  decide: (approval: string, yes: boolean, content?: string) => void;
  openThread: (id: string) => void;
  openArtifact: (artifact: Artifact, openSource: () => void) => void;
  openPets: () => void;
  registerPet: (pet: Store["settings"]["customPets"][number]) => void;
  openVoiceSettings: () => void;
  openProviderSettings: () => void;
  loadModels: (provider: string) => Promise<Model[]>;
  calling: boolean;
  setCalling: (open: boolean) => void;
  openConnectors: () => void;
  /** Connected apps, and how to connect one from the Plugins sheet. */
  servers: Server[];
  connectPlugin: (e: DirectoryEntry) => Promise<boolean>;
  disconnectPlugin: (v: Server) => void;
  /** Whether its sidebar shows, with the window's controls on top and your account below, as in Claude Duet. */
  rail?: boolean;
  windowBar?: ReactNode;
  accountFoot?: ReactNode;
  /** Sessions' + and Show all: a new Code session, and Code's session list. */
  newSession?: () => void;
  showSessions?: () => void;
  checkNow: () => void;
};

/** The companion's page: its ongoing conversation, tasks, channels and sessions. */
export function DuoPage(p: DuoProps) {
  const duo = p.s.duo;
  return duo ? <Companion {...p} duo={duo} /> : <Welcome {...p} />;
}

/** First visit: pick its face, its name and how often it checks in. */
function Welcome(p: DuoProps) {
  const pets = [...builtInPets, ...p.s.settings.customPets.map((v) => v.id)];
  const first = p.s.settings.pet !== "none" ? p.s.settings.pet : "miso";
  const [pet, setPet] = useState(first);
  const petName = (k: string) => p.s.settings.customPets.find((v) => v.id === k)?.name || k;
  const [name, setName] = useState(petName(first).replace(/^./, (c) => c.toUpperCase()));
  const [named, setNamed] = useState(false);
  const [every, setEvery] = useState(3);
  return (
    <div className="duo-welcome">
      <div className="duo-welcome-pet">
        <Pet kind={pet} state="waving" size={92} interactive={false} />
      </div>
      <h1>Meet your companion</h1>
      <p className="muted">
        A proactive agent with your pet's face. It picks up tasks, checks in on your apps and keeps things moving while
        Ditto is open.
      </p>
      <div className="duo-welcome-steps">
        <section aria-labelledby="duo-pick">
          <h2 id="duo-pick">1 · Choose its face</h2>
          <div className="duo-pet-grid" role="radiogroup" aria-label="Companion pet">
            {pets.map((k) => (
              <label key={k} className={pet === k ? "picked" : ""}>
                <input
                  type="radio"
                  name="setup-face"
                  aria-label={petName(k)}
                  checked={pet === k}
                  onChange={() => {
                    setPet(k);
                    if (!named) setName(petName(k).replace(/^./, (c) => c.toUpperCase()));
                  }}
                />
                <Pet kind={k} size={44} interactive={false} animated={false} />
                <span>{petName(k)}</span>
              </label>
            ))}
            <button className="duo-pet-new" onClick={p.openPets}>
              <Plus />
              <span>Design one</span>
            </button>
          </div>
        </section>
        <section aria-labelledby="duo-name">
          <h2 id="duo-name">2 · Name it</h2>
          <input
            aria-label="Companion name"
            value={name}
            maxLength={24}
            onChange={(e) => {
              setName(e.target.value);
              setNamed(true);
            }}
          />
        </section>
        <section aria-labelledby="duo-check">
          <h2 id="duo-check">3 · How often it checks in</h2>
          <div className="duo-segments" role="radiogroup" aria-label="Check-ins">
            {checkOptions.map((o) => (
              <label key={o.hours} className={every === o.hours ? "current" : ""}>
                <input
                  type="radio"
                  name="setup-check-ins"
                  checked={every === o.hours}
                  onChange={() => setEvery(o.hours)}
                />
                {o.label}
              </label>
            ))}
          </div>
        </section>
      </div>
      <button className="primary duo-start" disabled={!name.trim()} onClick={() => p.setup(pet, name.trim(), every)}>
        Start with {name.trim() || "your companion"}
      </button>
      <small className="muted">
        It runs on this Mac while Ditto is open, with the model you chose in Settings. Payments and deletions always ask
        you first.
      </small>
    </div>
  );
}

type View = { kind: "everything" | "tasks" | "make" } | { kind: "channel"; id: string };

function Companion(p: DuoProps & { duo: Duo }) {
  const { duo } = p;
  const [view, setView] = useState<View>({ kind: "everything" });
  useEffect(() => {
    const id = p.requestedConversation?.id;
    if (id) setView(id === "main" ? { kind: "everything" } : { kind: "channel", id });
  }, [p.requestedConversation]);
  const [panel, setPanel] = useState<"tasks" | "profile" | null>(null);
  // Claude Duet's channel search and order.
  const [channelQuery, setChannelQuery] = useState<string | null>(null);
  const [channelOrder, setChannelOrder] = useState<"recent" | "name">("recent");
  const [allSessions, setAllSessions] = useState(false);
  const [pluginsOpen, setPluginsOpen] = useState(false);
  const [editingPet, setEditingPet] = useState(false);
  const petButton = useRef<HTMLButtonElement>(null);
  const closePetPicker = () => {
    setEditingPet(false);
    requestAnimationFrame(() => petButton.current?.focus({ preventScroll: true }));
  };
  const layout = useRef<HTMLDivElement>(null);
  const [layoutWidth, setLayoutWidth] = useState(Infinity);
  const [liveWidth, setLiveWidth] = useState<number | null>(null);
  const minWidth = 156;
  const maxWidth = Math.max(minWidth, Math.min(360, Math.floor(layoutWidth * 0.46), layoutWidth - (panel ? 620 : 310)));
  const sidebarWidth = Math.max(minWidth, Math.min(maxWidth, liveWidth ?? p.s.settings.duoSidebarWidth));
  useEffect(() => {
    const element = layout.current;
    if (!element) return;
    const measure = () => setLayoutWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const { calling, setCalling } = p;
  const startCall = () => {
    setPanel(null);
    setCalling(true);
  };
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const main = p.threads.find((t) => t.id === duo.thread);
  const channel = view.kind === "channel" ? duo.channels.find((c) => c.id === view.id) : undefined;
  const channelThread = channel ? p.threads.find((t) => t.duo === channel.id) : undefined;
  const sessions = p.threads.filter((t) => t.duoTask).sort((a, b) => b.at - a.at);
  // A channel's last message, for ordering by recent.
  const lastIn = (id: string) => p.threads.find((t) => t.duo === id)?.at ?? 0;
  const shownChannels = duo.channels
    .filter((c) => !channelQuery || c.name.toLowerCase().includes(channelQuery.toLowerCase()))
    .sort((a, b) =>
      channelOrder === "name"
        ? a.name.localeCompare(b.name)
        : Math.max(lastIn(b.id), b.at) - Math.max(lastIn(a.id), a.at),
    );
  const busy = Object.keys(p.running).some((id) => p.threads.some((t) => t.id === id && t.duo));
  const open = duo.tasks.filter((t) => !["done", "dismissed"].includes(t.status));
  const [newChannel, setNewChannel] = useState<string | null>(null);
  const createChannel = (value: string) => {
    const name = value.trim().replace(/^#\s*/, "");
    if (!name) return;
    const id = crypto.randomUUID();
    p.patch((d) => ({ ...d, channels: [...d.channels, { id, name, at: Date.now() }] }));
    setNewChannel(null);
    setView({ kind: "channel", id });
  };
  const lastActive = Math.max(
    ...p.threads
      .filter((t) => t.duo)
      .flatMap((t) => t.messages.filter((m) => m.role === "assistant").map((m) => m.at ?? t.at)),
    0,
  );
  return (
    <div
      ref={layout}
      className={
        "duo" + (panel ? " with-panel" : "") + (calling ? " with-call" : "") + (p.rail === false ? " no-rail" : "")
      }
      style={{ "--duo-sidebar-width": sidebarWidth + "px" } as React.CSSProperties}
    >
      {p.rail !== false && (
        <div className="duo-sidebar">
          {p.windowBar}
          <Divider
            label="Resize Companion sidebar"
            value={sidebarWidth}
            min={minWidth}
            max={maxWidth}
            edge="right"
            reset={defaults.settings.duoSidebarWidth}
            onLive={setLiveWidth}
            onCommit={(width) => {
              setLiveWidth(null);
              p.setSidebarWidth(width);
            }}
          />
          <aside className="duo-rail" aria-label={duo.name}>
            <button
              className="duo-rail-title"
              aria-label={duo.name + " profile"}
              title={duo.name + "'s profile"}
              aria-pressed={panel === "profile"}
              onClick={() => setPanel(panel === "profile" ? null : "profile")}
            >
              {duo.name}
            </button>
            <nav>
              <button
                className={view.kind === "everything" ? "selected" : ""}
                onClick={() => setView({ kind: "everything" })}
              >
                <Layers />
                Everything
                {duo.approvals.some((v) => v.status === "pending") && (
                  <i className="nav-badge" aria-label="Needs your OK" />
                )}
              </button>
              <button className={view.kind === "tasks" ? "selected" : ""} onClick={() => setView({ kind: "tasks" })}>
                <ListTodo />
                Tasks
                {open.length > 0 && <span className="duo-count">{open.length}</span>}
              </button>
              <button className={view.kind === "make" ? "selected" : ""} onClick={() => setView({ kind: "make" })}>
                {/* Duet's Make mark: two stacked cards. */}
                <Copy />
                Make
              </button>
            </nav>
            <div className="duo-rail-head">
              <span>Channels</span>
              <IconButton
                label="Find a channel"
                active={channelQuery !== null}
                onClick={() => setChannelQuery(channelQuery === null ? "" : null)}
              >
                <Search />
              </IconButton>
              <IconButton label="New channel" onClick={() => setNewChannel("")}>
                <Plus />
              </IconButton>
              <IconButton
                label={channelOrder === "name" ? "Channels by name" : "Channels by recent"}
                onClick={() => setChannelOrder(channelOrder === "name" ? "recent" : "name")}
              >
                <ListFilter />
              </IconButton>
            </div>
            {channelQuery !== null && (
              <input
                className="duo-rail-find"
                autoFocus
                aria-label="Channel search"
                placeholder="Find a channel"
                value={channelQuery}
                onChange={(e) => setChannelQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setChannelQuery(null)}
              />
            )}
            {shownChannels.map((c) => (
              <button
                key={c.id}
                className={"duo-rail-row" + (channel?.id === c.id ? " selected" : "")}
                onClick={() => setView({ kind: "channel", id: c.id })}
              >
                <Hash />
                {c.name}
              </button>
            ))}
            {newChannel !== null ? (
              <form
                className="duo-new-channel"
                onSubmit={(e) => {
                  e.preventDefault();
                  createChannel(newChannel);
                }}
              >
                <Hash />
                <input
                  autoFocus
                  aria-label="Channel name"
                  placeholder="channel-name"
                  value={newChannel}
                  onChange={(e) => setNewChannel(e.target.value)}
                  onBlur={() => !newChannel.trim() && setNewChannel(null)}
                  onKeyDown={(e) => e.key === "Escape" && setNewChannel(null)}
                />
              </form>
            ) : (
              !duo.channels.length && (
                <button className="duo-rail-row muted" onClick={() => setNewChannel("")}>
                  <Plus />
                  New channel
                </button>
              )
            )}
            <div className="duo-rail-head">
              <span>Sessions</span>
              {p.newSession && (
                <IconButton label="New session" onClick={p.newSession}>
                  <Plus />
                </IconButton>
              )}
              {sessions.length > 4 ? (
                <button className="duo-rail-more" onClick={() => setAllSessions(!allSessions)}>
                  {allSessions ? "Show less" : "Show all"}
                </button>
              ) : (
                p.showSessions && (
                  <button className="duo-rail-more" onClick={p.showSessions}>
                    Show all
                  </button>
                )
              )}
            </div>
            {!sessions.length && <small className="duo-rail-empty">Coding sessions it starts show up here.</small>}
            {sessions.slice(0, allSessions ? sessions.length : 4).map((t) => {
              const state = p.running[t.id] ? "Working" : t.messages.at(-1)?.error ? "Needs input" : "Done";
              return (
                <button key={t.id} className="duo-rail-row duo-session" onClick={() => p.openThread(t.id)}>
                  <Code2 />
                  <span>
                    {t.title}
                    <small className={"duo-state " + state.toLowerCase().replace(" ", "-")}>
                      {state} · {t.root.split("/").filter(Boolean).at(-1) ?? "Local"}
                    </small>
                  </span>
                  {t.unread && <i className="duo-dot" aria-label="Unread" />}
                </button>
              );
            })}
          </aside>
          {p.accountFoot}
        </div>
      )}
      <section className="duo-main">
        <div className="duo-controls" data-tauri-drag-region>
          {/* When the rail is hidden, switch views from the content pane. */}
          <select
            className="duo-switch"
            aria-label="Show"
            value={view.kind === "channel" ? view.id : view.kind}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "new-channel") setNewChannel("");
              else if (v === "profile") setPanel("profile");
              else
                setView(v === "everything" || v === "tasks" || v === "make" ? { kind: v } : { kind: "channel", id: v });
            }}
          >
            <option value="everything">Everything</option>
            <option value="tasks">Tasks{open.length ? ` (${open.length})` : ""}</option>
            <option value="make">Make</option>
            {duo.channels.map((c) => (
              <option key={c.id} value={c.id}>
                #{c.name}
              </option>
            ))}
            <option value="new-channel">New channel</option>
            <option value="profile">Profile</option>
          </select>
          <button
            ref={petButton}
            className="duo-face"
            aria-label={"Edit " + duo.name}
            title={"Edit " + duo.name}
            aria-haspopup="dialog"
            onClick={() => setEditingPet(true)}
          >
            <Pet kind={duo.pet} size={36} state={busy ? "reading" : "idle"} interactive={false} />
            <span className="duo-face-name">{duo.name}</span>
          </button>
          <div className="duo-actions" role="group" aria-label="Companion actions">
            {/* Claude Duet keeps its Plugins sheet at the top right. */}
            <IconButton label="Plugins" active={pluginsOpen} onClick={() => setPluginsOpen(true)}>
              <Blocks />
            </IconButton>
            <IconButton
              label="Task panel"
              active={panel === "tasks"}
              onClick={() => setPanel(panel === "tasks" ? null : "tasks")}
            >
              <ListTodo />
            </IconButton>
          </div>
        </div>
        {newChannel !== null && (
          <form
            className="duo-new-channel duo-new-channel-compact"
            onSubmit={(event) => {
              event.preventDefault();
              createChannel(newChannel);
            }}
          >
            <input
              aria-label="Channel name"
              autoFocus
              value={newChannel}
              onChange={(event) => setNewChannel(event.target.value)}
            />
            <button type="button" onClick={() => setNewChannel(null)}>
              Cancel
            </button>
            <button className="primary" disabled={!newChannel.trim()}>
              Create
            </button>
          </form>
        )}
        <div className="duo-body">
          {calling && (
            <DuoCall
              {...p}
              channel={channel}
              end={() => {
                setCalling(false);
                // The call button comes back on the next frame; focus it then.
                requestAnimationFrame(() => layout.current?.querySelector<HTMLButtonElement>(".duo-voice")?.focus());
              }}
            />
          )}
          <div className="duo-view">
            {view.kind === "tasks" ? (
              <Tasks {...p} now={now} />
            ) : view.kind === "make" ? (
              <Make
                {...p}
                now={now}
                showEverything={() => setView({ kind: "everything" })}
                openConversation={(id) => setView(id === "main" ? { kind: "everything" } : { kind: "channel", id })}
              />
            ) : (
              <Feed
                key={channel?.id ?? "main"}
                {...p}
                now={now}
                thread={channel ? channelThread : main}
                channel={channel}
                onCall={startCall}
                openPlugins={() => setPluginsOpen(true)}
                openTaskPanel={() => setPanel("tasks")}
              />
            )}
          </div>
        </div>
      </section>
      {panel === "tasks" && (
        <TasksPanel {...p} now={now} close={() => setPanel(null)} openTasks={() => setView({ kind: "tasks" })} />
      )}
      {panel === "profile" && (
        <Profile
          {...p}
          now={now}
          active={busy ? Date.now() : lastActive}
          sessions={sessions}
          call={startCall}
          close={() => setPanel(null)}
        />
      )}
      {editingPet && <PetPicker duo={duo} s={p.s} registerPet={p.registerPet} patch={p.patch} close={closePetPicker} />}
      {pluginsOpen && (
        <PluginSheet
          servers={p.servers}
          connect={p.connectPlugin}
          disconnect={p.disconnectPlugin}
          close={() => setPluginsOpen(false)}
        />
      )}
    </div>
  );
}

function PetPicker({
  duo,
  s,
  registerPet,
  patch,
  close,
}: {
  duo: Duo;
  s: Store;
  registerPet: DuoProps["registerPet"];
  patch: DuoProps["patch"];
  close: () => void;
}) {
  const [pet, setPet] = useState(duo.pet);
  const [name, setName] = useState(duo.name);
  const [maker, setMaker] = useState<"new" | PetDesign | null>(null);
  const [spriteName, setSpriteName] = useState<string | null>(null);
  const [motion, setMotion] = useState<PetState>("idle");
  const [importing, setImporting] = useState(false);
  const [problem, setProblem] = useState("");
  const customPets = s.settings.customPets;
  const selected = customPets.find((item) => item.id === pet);
  const renamingSprite = spriteName !== null;
  const nameInput = useRef<HTMLInputElement>(null);
  const trimmed = name.trim();
  const changed = trimmed !== duo.name || pet !== duo.pet;
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      nameInput.current?.focus({ preventScroll: true });
      nameInput.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [maker, renamingSprite]);

  const choices = (label: string, pets: { id: string; name: string }[]) => (
    <fieldset className="duo-identity-section">
      <legend>{label}</legend>
      <div className="duo-identity-grid">
        {pets.map((option) => (
          <label className="duo-identity-option" key={option.id}>
            <input
              type="radio"
              name="companion-pet"
              value={option.id}
              checked={pet === option.id}
              onChange={() => setPet(option.id)}
            />
            <Pet kind={option.id} size={46} interactive={false} animated={false} />
            <span>{option.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );

  if (maker) {
    const editing = maker === "new" ? undefined : maker;
    return (
      <Modal title={editing ? `Edit ${editing.name}` : "Create a pet"} close={() => setMaker(null)} wide>
        <PetMaker
          s={s}
          hideHeading
          editing={editing}
          close={() => setMaker(null)}
          save={(design) => {
            saveDesign(design);
            registerPet(design);
            setPet(design.id);
            setMaker(null);
          }}
        />
      </Modal>
    );
  }

  if (selected && spriteName !== null) {
    return (
      <Modal title="Rename sprite" close={() => setSpriteName(null)}>
        <form
          className="duo-sprite-form"
          onSubmit={(event) => {
            event.preventDefault();
            const name = spriteName.trim();
            if (!name) return;
            registerPet({ id: selected.id, name });
            setSpriteName(null);
          }}
        >
          <label htmlFor="duo-sprite-name">Pet name</label>
          <input
            id="duo-sprite-name"
            autoFocus
            value={spriteName}
            maxLength={40}
            onChange={(event) => setSpriteName(event.target.value)}
          />
          <div className="actions end">
            <button type="button" onClick={() => setSpriteName(null)}>
              Cancel
            </button>
            <button className="primary" type="submit" disabled={!spriteName.trim()}>
              Save name
            </button>
          </div>
        </form>
      </Modal>
    );
  }

  return (
    <Modal title="Edit companion" close={close}>
      <form
        className="duo-identity-editor"
        onSubmit={(event) => {
          event.preventDefault();
          if (!trimmed || !changed) return;
          patch((current) => ({ ...current, name: trimmed, pet }));
          close();
        }}
      >
        <div className="duo-identity-preview" aria-hidden="true">
          <Pet kind={pet} state={motion} size={84} interactive={false} />
        </div>
        <input
          ref={nameInput}
          className="duo-identity-name"
          aria-label="Companion name"
          placeholder="Companion name"
          value={name}
          maxLength={24}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="duo-identity-preview-tools">
          <select
            aria-label="Preview pet animation"
            value={motion}
            onChange={(event) => setMotion(event.target.value as PetState)}
          >
            <option value="idle">Idle preview</option>
            <option value="running">Walking</option>
            <option value="reading">Reading</option>
            <option value="coding">Coding</option>
            <option value="waiting">Waiting</option>
            <option value="sleeping">Sleeping</option>
          </select>
          {selected && (
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault();
                const design = getDesign(selected.id);
                if (design) setMaker(design);
                else setSpriteName(selected.name);
              }}
            >
              <Pencil /> Edit pet
            </button>
          )}
        </div>
        <div className="duo-identity-choices">
          {choices(
            "Built-in pets",
            builtInPets.map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) })),
          )}
          {customPets.length > 0 && choices("Custom pets", customPets)}
        </div>
        {problem && (
          <small role="alert" className="duo-call-problem">
            {problem}
          </small>
        )}
        <div className="duo-identity-actions">
          <div className="actions">
            <button type="button" disabled={importing} onClick={() => setMaker("new")}>
              <Plus /> Create pet
            </button>
            <label className="duo-import-pet">
              <ImagePlus /> {importing ? "Importing…" : "Import sprite"}
              <input
                className="file-hidden"
                aria-label="Import companion sprite sheet"
                type="file"
                accept="image/png,image/webp"
                disabled={importing}
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  setImporting(true);
                  setProblem("");
                  try {
                    const sprite = await importArt(file);
                    registerPet(sprite);
                    setPet(sprite.id);
                  } catch (error) {
                    setProblem(String(error).replace(/^Error: /, ""));
                  } finally {
                    setImporting(false);
                  }
                }}
              />
            </label>
          </div>
          <div className="actions">
            <button type="button" onClick={close}>
              Cancel
            </button>
            <button className="primary" type="submit" disabled={importing || !trimmed || !changed}>
              Save
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

/** The ongoing conversation, Duet style: dated cards, approvals and suggestions inline. */
/** What Make can build. Each kind says which block the companion answers with (see duoSystem). */
const makeKinds = [
  { id: "page", label: "Web page", icon: <Globe />, ask: "Make a web page" },
  { id: "doc", label: "Document", icon: <FileText />, ask: "Write a document" },
  { id: "slides", label: "Slides", icon: <Presentation />, ask: "Make a slide deck" },
  { id: "sheet", label: "Spreadsheet", icon: <Table2 />, ask: "Make a spreadsheet" },
  { id: "diagram", label: "Diagram", icon: <Workflow />, ask: "Draw a diagram" },
] as const;
type MakeKind = (typeof makeKinds)[number]["id"];
const makeTemplates: { kind: MakeKind; title: string; detail: string; prompt: string }[] = [
  {
    kind: "page",
    title: "Landing page",
    detail: "A one-page site for a product or idea",
    prompt: "a landing page for my project, with a hero, three features and a call to action",
  },
  {
    kind: "doc",
    title: "Project brief",
    detail: "Goal, audience, milestones and open questions",
    prompt: "a project brief with the goal, audience, deliverables, milestones and open questions",
  },
  {
    kind: "slides",
    title: "Pitch deck",
    detail: "Ten slides from problem to ask",
    prompt: "a ten-slide pitch deck: problem, solution, demo, market, traction, team and the ask",
  },
  {
    kind: "sheet",
    title: "Weekly planner",
    detail: "Days, priorities and time blocks",
    prompt: "a weekly planner with days, top priorities and time blocks",
  },
  {
    kind: "diagram",
    title: "Flowchart",
    detail: "Steps and decisions of a process",
    prompt: "a flowchart of how a pull request goes from opened to merged",
  },
  {
    kind: "page",
    title: "Dashboard",
    detail: "Key numbers, a chart and a table",
    prompt: "a dashboard page with four key numbers, a bar chart and a recent-activity table",
  },
];

/** A name for something the companion made: its own heading or <title>, else what was asked for. */
function makeTitle(artifact: Artifact, threads: Thread[]): string {
  const text = (html: string) =>
    html
      .replace(/<[^>]*>/g, " ")
      // Plain text only: drop any angle bracket a nested or broken tag left behind.
      .replace(/[<>]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  const own = /^(?:md|markdown)$/i.test(artifact.language)
    ? /^#{1,2}\s+(.+)$/m.exec(artifact.content)?.[1]
    : /^(?:html|svg)$/i.test(artifact.language)
      ? text(
          /<title[^>]*>([\s\S]*?)<\/title>/i.exec(artifact.content)?.[1] ??
            /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(artifact.content)?.[1] ??
            "",
        )
      : "";
  if (own?.trim()) return own.trim().replace(/[*_`]/g, "");
  const thread = threads.find((t) => t.id === artifact.thread);
  const at = thread?.messages.findIndex((m) => artifact.id.startsWith(m.id + "-")) ?? -1;
  const asked = thread?.messages
    .slice(0, Math.max(0, at))
    .reverse()
    .find((m) => m.role === "user" && !m.hidden)?.content;
  if (asked) {
    const what = asked.replace(/^(?:make|write|draw|create|build)\b[^:]*:\s*/i, "").replace(/^(?:a|an|the)\s+/i, "");
    const line = what.split("\n")[0].trim();
    if (line) return (line[0].toUpperCase() + line.slice(1)).slice(0, 60);
  }
  return artifact.title;
}

/** Make: describe a thing and the companion builds it; what it made sits under Recent. */
function Make(
  p: DuoProps & { duo: Duo; now: number; openConversation: (id: string) => void; showEverything: () => void },
) {
  const [kind, setKind] = useState<MakeKind | null>("page");
  const [draft, setDraft] = useState("");
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [all, setAll] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const items = artifacts(p.threads.filter((thread) => (thread.duo || thread.duoTask) && !thread.incognito))
    .map((artifact) => ({ ...artifact, title: makeTitle(artifact, p.threads) }))
    .sort((a, b) => b.date - a.date);
  const shown = all ? items : items.slice(0, 8);
  const picked = makeKinds.find((k) => k.id === kind);
  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    p.showEverything();
    void p.say(picked ? `${picked.ask}: ${text}` : text);
  };
  const open = (artifact: Artifact) =>
    p.openArtifact(artifact, () => {
      const channel = p.threads.find((thread) => thread.id === artifact.thread)?.duo;
      if (channel) p.openConversation(channel);
      else p.openThread(artifact.thread);
    });
  return (
    <section className="duo-make" aria-label="Make">
      <div className="duo-make-hero">
        <h1>Make something that works for you</h1>
        <form
          className="duo-make-prompt"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {picked && (
            <span className="duo-make-chip">
              {picked.icon}
              {picked.label}
              <button
                type="button"
                aria-label={"Remove " + picked.label}
                onClick={() => {
                  setKind(null);
                  field.current?.focus();
                }}
              >
                <X />
              </button>
            </span>
          )}
          <input
            ref={field}
            aria-label="Describe what to build"
            placeholder="Describe what to build"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Backspace" && !draft && setKind(null)}
          />
          <button className="duo-make-go" aria-label="Build it" disabled={!draft.trim()}>
            <CornerDownLeft />
          </button>
        </form>
        {/* Like Duet's, the kinds show only once the picked one's chip is removed. */}
        <div className="duo-make-kinds" role="radiogroup" aria-label="What to make" hidden={!!picked}>
          {makeKinds.map((k) => (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={kind === k.id}
              onClick={() => {
                setKind(k.id);
                field.current?.focus();
              }}
            >
              {k.icon}
              {k.label}
            </button>
          ))}
        </div>
        <div className="duo-make-art" aria-hidden>
          <i className="a" />
          <i className="b" />
          <i className="c" />
          <i className="d" />
          <i className="e" />
        </div>
      </div>
      <div className="duo-make-head">
        <h2>Recent</h2>
        {items.length > 0 && (
          <>
            <div className="duo-make-layout" role="group" aria-label="Layout">
              <IconButton label="Grid" active={layout === "grid"} onClick={() => setLayout("grid")}>
                <LayoutGrid />
              </IconButton>
              <IconButton label="List" active={layout === "list"} onClick={() => setLayout("list")}>
                <List />
              </IconButton>
            </div>
            {items.length > 8 && (
              <button className="link" onClick={() => setAll(!all)}>
                {all ? "Show less" : "See all"}
              </button>
            )}
          </>
        )}
      </div>
      {!items.length ? (
        <p className="duo-make-empty">Ask {p.duo.name} to create a document, page or deck and it shows up here.</p>
      ) : layout === "grid" ? (
        <div className="duo-make-grid">
          {shown.map((artifact) => (
            <button
              key={artifact.id}
              className="duo-make-card"
              aria-label={"Open " + artifact.title}
              onClick={() => open(artifact)}
            >
              <ArtifactThumb art={artifact} />
              <strong>{artifact.title}</strong>
              <small>Made {since(artifact.date, p.now)}</small>
            </button>
          ))}
        </div>
      ) : (
        <div className="duo-make-list">
          {shown.map((artifact) => (
            <button
              key={artifact.id}
              className="duo-make-row"
              aria-label={"Open " + artifact.title}
              onClick={() => open(artifact)}
            >
              {/^(?:html|svg)$/i.test(artifact.language) ? (
                <Globe />
              ) : /^(?:csv|tsv)$/i.test(artifact.language) ? (
                <Table2 />
              ) : /^mermaid$/i.test(artifact.language) ? (
                <Workflow />
              ) : /^(?:md|markdown|text)$/i.test(artifact.language) ? (
                <FileText />
              ) : (
                <Code2 />
              )}
              <strong>{artifact.title}</strong>
              <small>{artifact.language}</small>
              <small>Made {since(artifact.date, p.now)}</small>
            </button>
          ))}
        </div>
      )}
      <h2>Start from a template</h2>
      <div className="duo-make-templates">
        {makeTemplates.map((t) => {
          const k = makeKinds.find((x) => x.id === t.kind)!;
          return (
            <button
              key={t.title}
              className={"duo-make-template " + t.kind}
              onClick={() => {
                setKind(t.kind);
                setDraft(t.prompt);
                field.current?.focus();
                field.current?.scrollIntoView({ block: "center", behavior: "smooth" });
              }}
            >
              <span className="duo-make-template-art" aria-hidden>
                {k.icon}
              </span>
              <strong>{t.title}</strong>
              <small>{t.detail}</small>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Feed(
  p: DuoProps & {
    duo: Duo;
    now: number;
    thread?: Thread;
    channel?: { id: string; name: string };
    onCall: () => void;
    openPlugins: () => void;
    openTaskPanel: () => void;
  },
) {
  const { duo, thread } = p;
  const [draft, setDraft] = useState("");
  const [addMenu, setAddMenu] = useState<MenuAnchor | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const live = thread ? !!p.running[thread.id] : false;
  const shown = (thread?.messages ?? [])
    .map((message, index) => ({ message, index }))
    .filter(
      ({ message }) =>
        !message.hidden &&
        message.role !== "tool" &&
        (message.content.trim() || message.error || (message.role === "assistant" && live)),
    );
  const requests = thread ? p.permissions[thread.id] : undefined;
  const last = thread?.messages.at(-1);
  // Follow new words only while you're at the bottom; reading further up isn't interrupted.
  const pinned = useRef(true);
  useEffect(() => {
    const el = scroller.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [shown.length, last?.content, live, p.calling, requests?.length]);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const resize = new ResizeObserver(() => {
      if (pinned.current) el.scrollTop = el.scrollHeight;
    });
    resize.observe(el);
    return () => resize.disconnect();
  }, []);
  const send = () => {
    const text = draft.trim();
    if (!text || live || dictation.on || dictation.busy) return;
    setDraft("");
    pinned.current = true;
    void p.say(text, p.channel?.id);
  };
  const dictation = useDictation((t) => setDraft((v) => (v ? v + " " + t : t)));
  // Which Ditto prompt started a reply: a check-in or briefing reply is drawn as a card.
  const kindOf = (index: number) => {
    // Only the prompt right before a reply says what started it.
    const before = thread?.messages[index - 1];
    return before?.role === "user" && before.hidden
      ? /^\[(check-in|briefing|task|approved|declined)\]/.exec(before.content)?.[1]
      : undefined;
  };

  const isPause = paused(duo, p.now);
  return (
    <>
      <div
        className="duo-feed"
        ref={scroller}
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget;
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        <div className="duo-feed-inner">
          {!p.channel && (
            <article className="duo-card duo-intro">
              <Pet kind={duo.pet} size={46} state="waving" interactive={false} />
              <p className="duo-hi">Hi{p.me ? ", " + p.me : ""}</p>
              <p>
                I'm {duo.name}. I keep an eye on your apps and tasks
                {duo.checkEvery
                  ? `, check in ${checkOptions.find((o) => o.hours === duo.checkEvery)?.label.toLowerCase()}`
                  : ""}{" "}
                and ask before doing anything you haven't told me to do on my own.
              </p>
              {!p.apps.length && (
                <p>
                  Connect the apps you use for work, and I can flag what needs your attention in them.{" "}
                  <button className="link" onClick={p.openPlugins}>
                    Connect apps
                  </button>
                </p>
              )}
              {!shown.length && (
                <div className="duo-starters">
                  {["Plan my day with me", "What can you do for me?", "Suggest a few tasks for this week"].map((v) => (
                    <button key={v} onClick={() => void p.say(v)}>
                      {v}
                    </button>
                  ))}
                </div>
              )}
            </article>
          )}
          {p.channel && !shown.length && (
            <div className="duo-empty">
              <Hash />
              <strong>#{p.channel.name}</strong>
              <span>A channel keeps one topic in its own conversation. Say what it's for to get started.</span>
            </div>
          )}
          {shown.map(({ message: m, index }, i) => {
            const prev = shown[i - 1]?.message;
            const at = m.at ?? thread!.at;
            const gap = !prev || at - (prev.at ?? thread!.at) > 30 * 60_000;
            const kind = m.role === "assistant" ? kindOf(index) : undefined;
            const text = m.role === "assistant" ? visible(m.content) : m.content;
            const streaming = live && m === last;
            const tasks = duo.tasks.filter((t) => t.message === m.id);
            const asks = duo.approvals.filter((a) => a.message === m.id);
            return (
              <div key={m.id} className="duo-turn">
                {gap && <div className="duo-stamp">{stamp(at, p.now)}</div>}
                {m.role === "user" ? (
                  <div className="duo-user">{m.content}</div>
                ) : (
                  <article
                    className={"duo-card" + (kind ? " duo-" + kind : "") + (m.error && !text ? " duo-error" : "")}
                  >
                    {/* Like Claude Duet, only the morning briefing gets a drawing; check-ins are plain bubbles. */}
                    {kind === "briefing" && <BriefingArt />}
                    {kind === "briefing" && <small className="duo-kicker">Morning briefing</small>}
                    {kind === "check-in" && <small className="duo-kicker">Check-in</small>}
                    {text ? (
                      <div className="duo-md">{p.markdown(text)}</div>
                    ) : streaming ? (
                      <div className="duo-thinking">
                        <Pet kind={duo.pet} size={22} state="reading" interactive={false} />
                        {duo.name} is thinking…
                      </div>
                    ) : null}
                    {m.error && !streaming && (
                      <p className="duo-err" role="alert">
                        {m.error}
                      </p>
                    )}
                    {tasks.length > 0 && (
                      <div className="duo-suggestions">
                        <small>{tasks.length === 1 ? "A task I could help with" : "Tasks I could help with"}</small>
                        {tasks.map((t) => (
                          <TaskLine key={t.id} t={t} {...p} />
                        ))}
                      </div>
                    )}
                    {asks.map((a) => (
                      <ApprovalCard key={a.id} a={a} {...p} />
                    ))}
                  </article>
                )}
              </div>
            );
          })}
          {thread &&
            requests?.map((req) => (
              <ConnectorApprovalCard
                key={req.id}
                req={req}
                decide={(allow) => p.decidePermission(thread.id, req, allow)}
              />
            ))}
          {isPause && (
            <div className="duo-paused">
              Check-ins are paused because you haven't written here in a week. They start again when you send a message.
            </div>
          )}
        </div>
      </div>
      <div className="duo-composer-wrap">
        <form
          className="duo-composer"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          {/* Claude Duet's composer starts with a + for connecting apps and handing off tasks. */}
          <IconButton
            label="Add apps or a task"
            className="duo-add-menu"
            active={!!addMenu}
            onClick={(e) => setAddMenu(addMenu ? null : anchorAbove(e.currentTarget))}
          >
            <Plus />
          </IconButton>
          {addMenu && (
            <Menu
              label="Add"
              anchor={addMenu}
              close={() => setAddMenu(null)}
              items={[
                { label: "Connect apps", icon: <Blocks />, onSelect: p.openPlugins },
                { label: "Add a task", icon: <ListTodo />, onSelect: p.openTaskPanel },
              ]}
            />
          )}
          <textarea
            aria-label={"Message " + (p.channel ? "#" + p.channel.name : duo.name)}
            placeholder={"Message " + (p.channel ? "#" + p.channel.name : duo.name)}
            value={dictation.live ?? draft}
            rows={1}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
          />
          {desktop && (
            <IconButton
              label={dictation.on ? "Stop dictation" : "Dictate"}
              active={dictation.on}
              disabled={dictation.busy || (p.calling && !dictation.on)}
              onClick={() => void (dictation.on ? dictation.stop() : dictation.start())}
            >
              {dictation.on ? <Square className="stop-glyph" fill="currentColor" /> : <Mic />}
            </IconButton>
          )}
          {live && thread ? (
            // Stop, like the chat box's: an orange button with a small solid square.
            <button
              type="button"
              className="duo-send duo-stop"
              aria-label="Stop"
              title="Stop"
              onClick={() => p.stop(thread.id)}
            >
              <Square fill="currentColor" strokeWidth={0} />
            </button>
          ) : draft.trim() ? (
            <>
              {!p.calling && (
                <IconButton label={"Call " + duo.name} className="duo-voice" onClick={p.onCall}>
                  <AudioLines />
                </IconButton>
              )}
              <button type="submit" className="duo-send" aria-label="Send" disabled={dictation.on || dictation.busy}>
                <ArrowUp />
              </button>
            </>
          ) : !p.calling ? (
            <button
              type="button"
              className="duo-send duo-voice"
              aria-label={"Call " + duo.name}
              title={"Start a call with " + duo.name}
              onClick={p.onCall}
            >
              <AudioLines />
            </button>
          ) : null}
        </form>
        {dictation.problem && (
          <small className="duo-call-problem" role="alert">
            {dictation.problem}
          </small>
        )}
        <small className="muted">{duo.name} is AI and can make mistakes.</small>
      </div>
    </>
  );
}

function TaskLine({ t, ...p }: { t: DuoTask } & DuoProps & { duo: Duo }) {
  return (
    <div className="duo-taskline">
      <div>
        <strong>{t.title}</strong>
        {t.detail && <span>{t.detail}</span>}
      </div>
      {t.status === "suggested" ? (
        <>
          <button onClick={() => p.startTask(t.id)}>Start</button>
          <IconButton
            label={"Dismiss " + t.title}
            onClick={() =>
              p.patch((d) => ({
                ...d,
                tasks: d.tasks.map((v) => (v.id === t.id ? { ...v, status: "dismissed", updated: Date.now() } : v)),
              }))
            }
          >
            <X />
          </IconButton>
        </>
      ) : (
        <small className={"duo-chip " + t.status}>{statusLabel[t.status]}</small>
      )}
    </div>
  );
}

/** An action the companion wants to take, shown in full before it happens. */
function ApprovalCard({ a, ...p }: { a: DuoApproval } & DuoProps & { duo: Duo }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(a.content);
  const info = actions.find((v) => v.id === a.action)!;
  return (
    <div className={"duo-approval " + a.status} role="group" aria-label={"Approval: " + a.title}>
      <div className="duo-approval-head">
        {actionIcon[a.action]}
        <strong>{a.title}</strong>
        <small>{info.label}</small>
      </div>
      <dl>
        {a.app && (
          <>
            <dt>Through</dt>
            <dd>{a.app}</dd>
          </>
        )}
        {a.to && (
          <>
            <dt>To</dt>
            <dd>{a.to}</dd>
          </>
        )}
      </dl>
      {editing ? (
        <textarea aria-label="Edit before approving" value={text} onChange={(e) => setText(e.target.value)} rows={5} />
      ) : (
        a.content && <pre className="duo-approval-body">{a.content}</pre>
      )}
      {a.status === "pending" ? (
        <div className="duo-approval-actions">
          {info.locked && <small className="muted">{info.hint}.</small>}
          <button onClick={() => p.decide(a.id, false)}>Decline</button>
          {!editing && a.content && (
            <button onClick={() => setEditing(true)}>
              <Pencil />
              Edit
            </button>
          )}
          <button
            className="primary"
            disabled={editing && !text.trim()}
            onClick={() => p.decide(a.id, true, editing ? text : undefined)}
          >
            {editing ? "Approve edited" : "Approve"}
          </button>
        </div>
      ) : (
        <small className="duo-decided">
          {a.status === "approved" ? (
            <>
              <Check /> Approved
            </>
          ) : (
            <>
              <X /> Declined
            </>
          )}
        </small>
      )}
    </div>
  );
}

type TaskTab = "all" | "suggested" | "scheduled";
function Tasks(p: DuoProps & { duo: Duo; now: number }) {
  const { duo } = p;
  const [tab, setTab] = useState<TaskTab>("all");
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState("");
  const [query, setQuery] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [openSuggested, setOpenSuggested] = useState(true);
  const q = (query ?? "").toLowerCase();
  const match = (t: DuoTask) => !q || (t.title + " " + (t.detail ?? "")).toLowerCase().includes(q);
  const live = duo.tasks.filter((t) => t.status !== "dismissed" && match(t));
  const list =
    tab === "suggested"
      ? live.filter((t) => t.status === "suggested")
      : tab === "scheduled"
        ? live.filter((t) => t.every)
        : live;
  const important = list.filter((t) => t.important && t.status !== "done" && t.status !== "suggested");
  const suggested = list.filter((t) => t.status === "suggested");
  const going = list.filter((t) => !t.important && ["todo", "working"].includes(t.status));
  const yours = list.filter((t) => !t.important && ["waiting", "yours"].includes(t.status));
  const done = list.filter((t) => t.status === "done");
  const task = duo.tasks.find((t) => t.id === picked);
  const row = (t: DuoTask) => (
    <div key={t.id} className={"duo-task" + (picked === t.id ? " selected" : "")}>
      <button className="duo-task-open" aria-pressed={picked === t.id} onClick={() => setPicked(t.id)}>
        <span className={"duo-task-mark " + t.status} aria-hidden>
          {t.status === "done" ? <Check /> : t.status === "working" ? <i className="duo-spin" /> : null}
        </span>
        <span className="duo-task-text">
          <strong>{t.title}</strong>
          <small>
            {t.every ? (
              <>
                <Repeat /> {everyOptions.find((o) => o.minutes === t.every)?.label ?? "Repeats"} ·{" "}
              </>
            ) : null}
            {t.status === "suggested" ? t.detail || "Suggested" : statusLabel[t.status]}
          </small>
        </span>
      </button>
      {t.status === "suggested" && (
        <button className="duo-task-start" aria-label={"Start " + t.title} onClick={() => p.startTask(t.id)}>
          Start
        </button>
      )}
    </div>
  );
  return (
    <div className="duo-tasks">
      <div className="duo-task-list">
        <div className="duo-tabs-row">
          <div className="duo-tabs" role="tablist" aria-label="Tasks">
            {(["all", "suggested", "scheduled"] as const).map((v) => (
              <button
                key={v}
                role="tab"
                aria-selected={tab === v}
                className={tab === v ? "current" : ""}
                onClick={() => setTab(v)}
              >
                {v[0].toUpperCase() + v.slice(1)}
              </button>
            ))}
          </div>
          <IconButton
            label={showDone ? "Hide completed" : "Show completed"}
            active={showDone}
            onClick={() => setShowDone((v) => !v)}
          >
            <ListFilter />
          </IconButton>
          <IconButton label="Search tasks" active={query !== null} onClick={() => setQuery(query === null ? "" : null)}>
            <Search />
          </IconButton>
        </div>
        {query !== null && (
          <input
            className="duo-search"
            autoFocus
            aria-label="Search tasks"
            placeholder="Search tasks"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setQuery(null)}
          />
        )}
        <form
          className="duo-add"
          onSubmit={(e) => {
            e.preventDefault();
            if (!adding.trim()) return;
            p.addTask(adding.trim(), tab === "scheduled" ? 1440 : 0);
            setAdding("");
          }}
        >
          <Plus />
          <input
            aria-label="Add a task"
            placeholder={`Add a task and ${duo.name} starts on it`}
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
          />
        </form>
        <h3>Important</h3>
        {important.length ? (
          important.map(row)
        ) : (
          <div className="duo-quiet">
            <CloudSun />
            <strong>All quiet</strong>
            <span>Nothing pressing right now.</span>
          </div>
        )}
        {suggested.length > 0 && (
          <>
            <button className="duo-group" aria-expanded={openSuggested} onClick={() => setOpenSuggested((v) => !v)}>
              Suggested · {suggested.length}
              {openSuggested ? <ChevronDown /> : <ChevronRight />}
            </button>
            {openSuggested && suggested.map(row)}
          </>
        )}
        {going.length > 0 && (
          <>
            <h3>In progress</h3>
            {going.map(row)}
          </>
        )}
        {yours.length > 0 && (
          <>
            <h3>Waiting on you</h3>
            {yours.map(row)}
          </>
        )}
        {showDone && done.length > 0 && (
          <>
            <h3>Completed</h3>
            {done.map(row)}
          </>
        )}
        {tab === "scheduled" && !list.length && (
          <p className="muted duo-hint">Tasks that repeat show here. Add one above and it runs every day.</p>
        )}
      </div>
      <div className="duo-task-detail">
        {task ? (
          <TaskDetail key={task.id} t={task} {...p} close={() => setPicked(null)} />
        ) : (
          <div className="duo-select">
            <span>
              <ListTodo />
            </span>
            Select a task
          </div>
        )}
      </div>
    </div>
  );
}

function TaskDetail({ t, ...p }: { t: DuoTask; close: () => void } & DuoProps & { duo: Duo; now: number }) {
  const [project, setProject] = useState(p.projects[0] ?? "");
  const set = (v: Partial<DuoTask>) =>
    p.patch((d) => ({ ...d, tasks: d.tasks.map((x) => (x.id === t.id ? { ...x, ...v, updated: Date.now() } : x)) }));
  const session = t.session ? p.threads.find((x) => x.id === t.session) : undefined;
  return (
    <div className="duo-detail">
      <div className="duo-detail-head">
        <small className={"duo-chip " + t.status}>{statusLabel[t.status]}</small>
        <IconButton
          label={t.important ? "Not important" : "Mark important"}
          active={!!t.important}
          onClick={() => set({ important: !t.important })}
        >
          <Star />
        </IconButton>
        <IconButton label="Close task" onClick={p.close}>
          <X />
        </IconButton>
      </div>
      <h2>{t.title}</h2>
      {t.detail && <p>{t.detail}</p>}
      <small className="muted">
        {t.source === "you" ? "Added by you" : `Suggested by ${p.duo.name}`} · {stamp(t.at, p.now)}
      </small>
      {t.result && (
        <div className="duo-result">
          <small>Result</small>
          {p.markdown(t.result)}
        </div>
      )}
      {session && (
        <button className="duo-session-link" onClick={() => p.openThread(session.id)}>
          <Code2 />
          Open coding session · {session.title}
        </button>
      )}
      <div className="duo-detail-actions">
        {["suggested", "todo", "waiting", "yours"].includes(t.status) && (
          <button className="primary" onClick={() => p.startTask(t.id)}>
            {t.status === "waiting" ? "Go ahead" : "Start"}
          </button>
        )}
        {t.status !== "done" && <button onClick={() => set({ status: "done" })}>Mark done</button>}
        {t.status === "done" && <button onClick={() => set({ status: "todo", result: undefined })}>Reopen</button>}
        {t.status !== "dismissed" && t.status !== "done" && (
          <button onClick={() => (set({ status: "dismissed" }), p.close())}>Dismiss</button>
        )}
      </div>
      <label className="duo-field">
        Repeat
        <select
          value={t.every ?? 0}
          onChange={(e) => {
            const every = Number(e.target.value);
            set({ every: every || undefined, next: every ? Date.now() + every * 60000 : undefined });
          }}
        >
          {everyOptions.map((o) => (
            <option key={o.minutes} value={o.minutes}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      {p.projects.length > 0 && !session && t.status !== "done" && (
        <div className="duo-field">
          Work on it in a coding session
          <div className="duo-code-row">
            <select aria-label="Project" value={project} onChange={(e) => setProject(e.target.value)}>
              {p.projects.map((v) => (
                <option key={v} value={v}>
                  {v.split("/").filter(Boolean).at(-1)}
                </option>
              ))}
            </select>
            <button onClick={() => p.startCoding(t.id, project)}>
              <Code2 />
              Start session
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Dots' activity view: what it's tracking and what it finished, by day. */
/**
 * Claude Duet's Tasks panel: All, Suggested and Scheduled, a box that hands
 * Claude a task, and what it finished, by day.
 */
/** Claude Duet's empty Tasks drawing: a checklist page with a flag. */
/** Claude Duet's briefing drawing: a code window with a check badge. */
function BriefingArt() {
  return (
    <svg className="duo-briefing-art" viewBox="0 0 48 40" fill="none" aria-hidden>
      <rect x="4" y="9" width="32" height="25" rx="2" stroke="currentColor" strokeWidth="1.3" />
      <path d="M4 15h32" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8 12h1.5M11.5 12H13" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <path
        d="m16.5 20.5-3 3 3 3M23.5 20.5l3 3-3 3M21.5 19.5l-3 8"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="37" cy="9" r="5.5" fill="var(--surface)" stroke="currentColor" strokeWidth="1.3" />
      <path
        d="m34.6 9 1.6 1.6 3.2-3.2"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TasksArt() {
  return (
    <svg className="duo-tasks-art" viewBox="0 0 48 48" fill="none" aria-hidden>
      <path d="M11 9.5h17v29H11z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path
        d="M15 17h2M20 17h5M15 23h2M20 23h5M15 29h2M20 29h5"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <path d="M26 5.5v10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <path
        d="M26 6h11l-3 3.5 3 3.5H26z"
        fill="currentColor"
        opacity=".55"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TasksPanel(p: DuoProps & { duo: Duo; now: number; close: () => void; openTasks: () => void }) {
  const { duo } = p;
  const [tab, setTab] = useState<TaskTab>("all");
  const [adding, setAdding] = useState("");
  const [query, setQuery] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const q = (query ?? "").toLowerCase();
  const match = (t: DuoTask) => !q || (t.title + " " + (t.detail ?? "")).toLowerCase().includes(q);
  const live = duo.tasks.filter((t) => t.status !== "dismissed" && match(t));
  const list = (
    tab === "suggested"
      ? live.filter((t) => t.status === "suggested")
      : tab === "scheduled"
        ? live.filter((t) => t.every)
        : live
  ).filter((t) => t.status !== "done");
  const done =
    tab === "suggested" || !showDone ? [] : live.filter((t) => t.status === "done" && (tab === "all" || t.every));
  const groups = byDay(done, (t) => t.updated ?? t.at, p.now);
  return (
    <aside className="duo-panel duo-tasks-panel" aria-label="Tasks">
      <div className="duo-panel-head">
        <h2>Tasks</h2>
        <IconButton label="Close tasks" onClick={p.close}>
          <X />
        </IconButton>
      </div>
      <div className="duo-tabs-row">
        <div className="duo-tabs" role="tablist" aria-label="Which tasks">
          {(["all", "suggested", "scheduled"] as const).map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={tab === v}
              className={tab === v ? "current" : ""}
              onClick={() => setTab(v)}
            >
              {v[0].toUpperCase() + v.slice(1)}
            </button>
          ))}
        </div>
        <IconButton
          label={showDone ? "Hide completed" : "Show completed"}
          active={!showDone}
          onClick={() => setShowDone(!showDone)}
        >
          <ListFilter />
        </IconButton>
        <IconButton label="Search tasks" active={query !== null} onClick={() => setQuery(query === null ? "" : null)}>
          <Search />
        </IconButton>
      </div>
      {query !== null && (
        <input
          className="duo-panel-find"
          autoFocus
          aria-label="Task search"
          placeholder="Search tasks"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setQuery(null)}
        />
      )}
      <form
        className="duo-panel-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (!adding.trim()) return;
          p.addTask(adding.trim(), tab === "scheduled" ? 1440 : 0);
          setAdding("");
        }}
      >
        <Plus />
        <input
          ref={input}
          aria-label="Hand off a task"
          placeholder={"Add a task and " + duo.name + " starts on it"}
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
        />
        <button type="submit" aria-label="Add task" disabled={!adding.trim()}>
          <CornerDownLeft />
        </button>
      </form>
      {!list.length && !groups.length ? (
        <div className="duo-panel-empty">
          <TasksArt />
          <strong>{q ? "No matching tasks" : "No tasks yet"}</strong>
          <p className="muted">Tasks {duo.name} takes on for you will show up here.</p>
          {!q && (
            <button type="button" onClick={() => input.current?.focus()}>
              Add a task
            </button>
          )}
        </div>
      ) : (
        <div className="duo-panel-list">
          {list.map((t) => (
            <button key={t.id} className="duo-activity" onClick={p.openTasks}>
              <span className="duo-activity-icon">
                {t.session ? <Code2 /> : t.status === "working" ? <i className="duo-spin" /> : <Radar />}
              </span>
              <div>
                <strong>{t.title}</strong>
                <small>
                  {t.every ? (everyOptions.find((o) => o.minutes === t.every)?.label ?? "Repeats") + " · " : ""}
                  {t.status === "suggested" ? t.detail || "Suggested" : statusLabel[t.status]}
                </small>
              </div>
            </button>
          ))}
          {groups.map(([day, items]) => (
            <section key={day}>
              <h3>{day}</h3>
              {items.map((t) => (
                <button key={t.id} className="duo-activity" onClick={p.openTasks}>
                  <span className="duo-activity-icon">{t.session ? <Code2 /> : <Check />}</span>
                  <div>
                    <strong>{t.title}</strong>
                    <small>
                      Completed
                      {t.result ? " · " + visible(t.result).replace(/\s+/g, " ").slice(0, 90) : ""}
                    </small>
                  </div>
                </button>
              ))}
            </section>
          ))}
        </div>
      )}
    </aside>
  );
}

function ModelPicker({ s, duo, patch, openProviderSettings, loadModels }: DuoProps & { duo: Duo }) {
  const [provider, setProvider] = useState(duo.model?.provider ?? "");
  const [id, setId] = useState(duo.model?.id ?? "");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ request: string; models: Model[] | null }>();
  const request = JSON.stringify([provider, s.settings.bases[provider], attempt]);
  useEffect(() => {
    if (!provider) return;
    let open = true;
    loadModels(provider).then(
      (models) => {
        if (open) setResult({ request, models });
      },
      () => {
        if (open) setResult({ request, models: null });
      },
    );
    return () => {
      open = false;
    };
  }, [provider, request, loadModels]);

  const catalog = result?.request === request ? result.models : undefined;
  const options = new Map(catalog?.map((model) => [model.id, model.name || model.id]));
  const savedId = duo.model?.provider === provider ? duo.model.id : "";
  for (const knownId of [savedId, s.settings.models[provider], id]) {
    if (knownId && !options.has(knownId)) options.set(knownId, knownId);
  }
  const current = companionModel(s);
  const name = providers.find((item) => item.id === current.provider)?.name;
  return (
    <section>
      <h3>Companion model</h3>
      <small className="muted duo-model-current">
        {current.id ? name + " · " + current.id : "Choose a model for messages, calls, and check-ins."}
      </small>
      <form
        className="duo-model-picker"
        onSubmit={(event) => {
          event.preventDefault();
          if (!provider || id) patch((value) => ({ ...value, model: provider ? { provider, id } : undefined }));
        }}
      >
        <select
          aria-label="Companion provider"
          value={provider}
          onChange={(event) => {
            const next = event.target.value;
            setProvider(next);
            setId(next === duo.model?.provider ? duo.model.id : (s.settings.models[next] ?? ""));
            setAttempt((value) => value + 1);
          }}
        >
          <option value="">Use app default</option>
          {providers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        {provider && (
          <select
            aria-label="Companion model"
            value={id}
            disabled={!options.size}
            onChange={(event) => setId(event.target.value)}
          >
            <option value="" disabled>
              {options.size ? "Choose a model" : catalog === undefined ? "Loading models…" : "No models available"}
            </option>
            {Array.from(options, ([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        )}
        {provider && (catalog === null || catalog?.length === 0) && (
          <div className="duo-voice-row duo-model-help">
            <small role="status">
              {catalog === null ? "Couldn’t load models." : "This provider returned no models."}
            </small>
            <button type="button" onClick={() => setAttempt((value) => value + 1)}>
              Retry
            </button>
          </div>
        )}
        <div className="duo-voice-row">
          <button
            type="submit"
            disabled={(!!provider && !id) || (provider === (duo.model?.provider ?? "") && id === (duo.model?.id ?? ""))}
          >
            Use model
          </button>
          <button type="button" onClick={openProviderSettings}>
            Provider settings
          </button>
        </div>
      </form>
    </section>
  );
}

function Profile(
  p: DuoProps & { duo: Duo; now: number; active: number; sessions: Thread[]; call: () => void; close: () => void },
) {
  const { duo } = p;
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(duo.name);
  const [note, setNote] = useState("");
  const [picking, setPicking] = useState(false);
  const pets = [...builtInPets, ...p.s.settings.customPets.map((v) => v.id)];
  const petName = (k: string) => p.s.settings.customPets.find((v) => v.id === k)?.name || k;
  return (
    <aside className="duo-panel duo-profile" aria-label="Profile">
      <div className="duo-panel-head">
        <span />
        <IconButton label="Close profile" onClick={p.close}>
          <X />
        </IconButton>
      </div>
      <div className="duo-id">
        <button className="duo-id-pet" aria-label="Change face" onClick={() => setPicking((v) => !v)}>
          <Pet kind={duo.pet} size={56} interactive={false} />
        </button>
        <div>
          {naming ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim()) p.patch((d) => ({ ...d, name: name.trim() }));
                setNaming(false);
              }}
            >
              <input
                autoFocus
                aria-label="Name"
                value={name}
                maxLength={24}
                onChange={(e) => setName(e.target.value)}
                onBlur={(e) => e.currentTarget.form?.requestSubmit()}
              />
            </form>
          ) : (
            <button
              className="duo-id-name"
              aria-label={"Rename " + duo.name}
              onClick={() => {
                setName(duo.name);
                setNaming(true);
              }}
            >
              {duo.name}
              <Pencil />
            </button>
          )}
          <small>{ago(p.active || undefined, p.now)}</small>
        </div>
      </div>
      {picking && (
        <div className="duo-pet-grid small" role="radiogroup" aria-label="Face">
          {pets.map((k) => (
            <label key={k} className={duo.pet === k ? "picked" : ""}>
              <input
                type="radio"
                name="profile-face"
                aria-label={petName(k)}
                checked={duo.pet === k}
                onChange={() => p.patch((d) => ({ ...d, pet: k }))}
              />
              <Pet kind={k} size={32} interactive={false} animated={false} />
            </label>
          ))}
          <button className="duo-pet-new" aria-label="Design a pet" onClick={p.openPets}>
            <Plus />
          </button>
        </div>
      )}
      <div className="duo-id-actions">
        <button onClick={p.call}>
          <Phone />
          Call
        </button>
        <button onClick={p.checkNow}>
          <Radar />
          Check in now
        </button>
      </div>
      <ModelPicker {...p} />
      <section>
        <h3>Call voice</h3>
        <CallVoicePicker
          duo={duo}
          prefs={p.s.settings}
          change={(voice) => p.patch((d) => ({ ...d, callVoice: voice }))}
          onSettings={p.openVoiceSettings}
        />
      </section>
      <section>
        <h3>Check-ins</h3>
        <select
          aria-label="Check-ins"
          value={duo.checkEvery}
          onChange={(e) => p.patch((d) => ({ ...d, checkEvery: Number(e.target.value) }))}
        >
          {checkOptions.map((o) => (
            <option key={o.hours} value={o.hours}>
              {o.label}
            </option>
          ))}
        </select>
        <small className="muted">
          {!duo.checkEvery
            ? "Automatic check-ins are off."
            : paused(duo, p.now)
              ? "Paused until you write again."
              : duo.lastCheck
                ? "Last looked " +
                  ago(duo.lastCheck, p.now)
                    .replace(/^Active /, "")
                    .toLowerCase()
                : "First look soon."}
        </small>
      </section>
      <section>
        <h3>Rules</h3>
        <p className="muted duo-hint">What {duo.name} does when it wants to…</p>
        <p className="muted duo-hint">Companion connector requests always need approval for the exact call.</p>
        {/* One switch for every action it may take on its own; spending and deleting always ask. */}
        <div className="duo-rule duo-allow-all">
          <span className="duo-rule-icon">
            <ShieldCheck />
          </span>
          <span>
            Allow all
            <small>Just do it for everything except spending money and deleting</small>
          </span>
          <Toggle
            label="Allow all actions"
            value={actions.every((a) => a.locked || ruleFor(duo, a.id) === "auto")}
            onChange={(on) =>
              p.patch((d) => ({
                ...d,
                rules: Object.fromEntries(
                  actions.filter((a) => !a.locked).map((a) => [a.id, on ? "auto" : a.rule]),
                ) as Duo["rules"],
              }))
            }
          />
        </div>
        {actions.map((a) => {
          const rule = ruleFor(duo, a.id);
          return (
            <label key={a.id} className="duo-rule">
              <span className="duo-rule-icon">{actionIcon[a.id]}</span>
              <span>
                {a.label}
                <small>{a.hint}</small>
              </span>
              <select
                aria-label={a.label}
                value={rule}
                disabled={a.locked}
                onChange={(e) => p.patch((d) => ({ ...d, rules: { ...d.rules, [a.id]: e.target.value as DuoRule } }))}
              >
                {(Object.keys(ruleLabels) as DuoRule[]).map((r) => (
                  <option key={r} value={r}>
                    {ruleLabels[r].label}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </section>
      <section>
        <h3>Devices</h3>
        <div className="duo-device">
          <Laptop />
          <span>
            This Mac
            <small>Access allowed · while Ditto is open</small>
          </span>
        </div>
      </section>
      <section>
        <h3>Notes</h3>
        {!duo.notes.length && <p className="muted duo-hint">Things it learns about you and your work.</p>}
        <ul className="duo-notes">
          {duo.notes.map((n, i) => (
            <li key={i}>
              {n}
              <IconButton
                label={"Forget: " + n}
                onClick={() => p.patch((d) => ({ ...d, notes: d.notes.filter((_, j) => j !== i) }))}
              >
                <X />
              </IconButton>
            </li>
          ))}
        </ul>
        <form
          className="duo-add small"
          onSubmit={(e) => {
            e.preventDefault();
            if (!note.trim()) return;
            p.patch((d) => ({ ...d, notes: [...d.notes, note.trim()] }));
            setNote("");
          }}
        >
          <Plus />
          <input
            aria-label="Add a note"
            placeholder="Add a note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </form>
      </section>
      <section>
        <h3>Outputs</h3>
        {!p.sessions.length && <p className="muted duo-hint">Coding sessions and what they produced.</p>}
        {p.sessions.slice(0, 6).map((t) => (
          <button key={t.id} className="duo-output" onClick={() => p.openThread(t.id)}>
            <Code2 />
            {t.title}
          </button>
        ))}
      </section>
    </aside>
  );
}

/** Dictation into the companion's composer, with live words while recording. */
function useDictation(done: (text: string) => void) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState("");
  const [problem, setProblem] = useState("");
  const mounted = useRef(true);
  const recording = useRef<{ owner: string; start: Promise<boolean> } | null>(null);
  useEffect(
    () => () => {
      mounted.current = false;
      const active = recording.current;
      recording.current = null;
      if (active) void active.start.then(() => native("cancel_recording", { owner: active.owner })).catch(() => {});
    },
    [],
  );
  useEffect(() => {
    if (!on || !desktop) return;
    const off = listen<DictationPartial>("dictation-partial", (e) => {
      if (e.payload.owner === recording.current?.owner) setLive(e.payload.text);
    });
    const maximum = window.setTimeout(() => void stop(), 120_000);
    return () => {
      clearTimeout(maximum);
      void off.then((f) => f()).catch(() => {});
    };
  }, [on]);
  const stop = async () => {
    const active = recording.current;
    if (!active) return;
    recording.current = null;
    setBusy(true);
    setOn(false);
    setLive("");
    try {
      const text = await native<string>("stop_recording", { owner: active.owner });
      if (mounted.current && text.trim()) done(text.trim());
    } catch (error) {
      if (mounted.current) setProblem(String(error));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  return {
    on,
    busy,
    problem,
    live: on && live ? live : null,
    start: async () => {
      if (recording.current || busy) return;
      setProblem("");
      setBusy(true);
      const owner = crypto.randomUUID();
      const active = { owner, start: native<boolean>("start_recording", { owner }) };
      recording.current = active;
      try {
        await active.start;
        if (mounted.current) setOn(true);
      } catch (error) {
        recording.current = null;
        if (mounted.current) setProblem(String(error));
      } finally {
        if (mounted.current) setBusy(false);
      }
    },
    stop,
  };
}
