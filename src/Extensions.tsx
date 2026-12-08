import { useEffect, useState } from "react";
import {
  BookOpen,
  ChevronRight,
  Package,
  Download,
  FolderInput,
  Play,
  Plug,
  Plus,
  Trash2,
  Check,
  Hand,
  Search,
} from "lucide-react";
import { native } from "./bridge";
import { uid, type Store, type Skill, type Attachment, type Server } from "./model";
import { Modal, IconButton, Toggle } from "./UI";
import { kindLabel, toolLabel, type ClaudeCatalog, type CodexCatalog } from "./ClaudeCode";
import PluginLogo from "./PluginLogo";
import { Marketplace } from "./Marketplace";
import { Connectors, ConnectorLogo } from "./Connectors";

/** "1 skill", "2 skills". */
const count = (n: number, word: string) => n + " " + word + (n === 1 ? "" : "s");
type Tool = { name: string; description?: string; inputSchema?: unknown };
export type PluginTab = "all" | "skills" | "servers" | "claude" | "codex" | "browse" | "library";
type Props = {
  s: Store;
  update: (fn: (s: Store) => Store) => void;
  chooseSkill: (x: Skill) => void;
  attach: (v: Attachment) => void;
  notify: (v: string) => void;
  runCommand: (name: string) => void;
  initialTab?: PluginTab;
};
export function Extensions({ s, update, chooseSkill, attach, notify, runCommand, initialTab = "all" }: Props) {
  const [claude, setClaude] = useState<ClaudeCatalog | null>(null),
    [claudeIssue, setClaudeIssue] = useState("");
  const loadClaude = () =>
    native<ClaudeCatalog>("claude_catalog", { root: s.root || null })
      .then((v) => {
        setClaude(v);
        setClaudeIssue("");
      })
      .catch((e) => setClaudeIssue(String(e)));
  const [codex, setCodex] = useState<CodexCatalog | null>(null);
  const loadCodex = () =>
    native<CodexCatalog>("codex_catalog")
      .then(setCodex)
      .catch(() => setCodex(null));
  useEffect(() => {
    void loadCodex();
  }, []);
  useEffect(() => {
    void loadClaude();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.root]);
  const [bundle, setBundle] = useState<{
    name: string;
    skills: Omit<Skill, "id">[];
    servers: Omit<Server, "id">[];
    skipped: string[];
  } | null>(null);
  const [tab, setTab] = useState<PluginTab>(initialTab),
    [form, setForm] = useState(false),
    [installTick, setInstallTick] = useState(0),
    [active, setActive] = useState<Server | null>(null),
    [tools, setTools] = useState<Tool[]>([]),
    [tool, setTool] = useState<Tool | null>(null),
    [input, setInput] = useState("{}"),
    [result, setResult] = useState(""),
    [busy, setBusy] = useState(false),
    [issue, setIssue] = useState("");
  const open = (server: Server) => {
    setActive(server);
    setTools([]);
    setTool(null);
    setIssue("");
    setResult("");
    setBusy(true);
    native<{ tools: Tool[] }>("mcp", { server, tool: null, arguments: {} })
      .then((v) => setTools(v.tools))
      .catch((e) => setIssue(String(e)))
      .finally(() => setBusy(false));
  };
  const execute = async () => {
    setBusy(true);
    setIssue("");
    try {
      const values = JSON.parse(input);
      if (!values || Array.isArray(values) || typeof values !== "object")
        throw Error("Arguments must be a JSON object.");
      const v = await native("mcp", {
        server: active,
        tool: tool?.name,
        arguments: values,
      });
      setResult(JSON.stringify(v, null, 2));
    } catch (e) {
      setIssue(String(e));
    } finally {
      setBusy(false);
    }
  };
  const importSkills = async () => {
    try {
      const added = await native<Omit<Skill, "id">[]>("import_skills");
      if (added.length) {
        update((a) => ({
          ...a,
          skills: [
            ...a.skills.filter((v) => !added.some((n) => v.name === n.name)),
            ...added.map((v) => ({ ...v, id: uid() })),
          ],
        }));
        notify("Imported " + count(added.length, "skill"));
      }
    } catch (e) {
      notify(String(e));
    }
  };
  return (
    <div className="library">
      <div className="page-kicker">
        <Plug size={17} />
        Workspace
      </div>
      <div className="page-title">
        <h1>Plugins</h1>
        <div className="actions">
          <button
            onClick={() =>
              native<NonNullable<typeof bundle> | null>("import_plugin")
                .then(setBundle)
                .catch((e) => notify(String(e)))
            }
          >
            <Plug />
            Import plugin
          </button>
          {tab === "servers" && (
            <button onClick={() => setInstallTick((n) => n + 1)}>
              <Package />
              Install extension
            </button>
          )}
          <button onClick={() => (tab !== "servers" ? importSkills() : setForm(true))}>
            {tab !== "servers" ? <FolderInput /> : <Plus />}
            {tab !== "servers" ? "Import skills" : "Add custom connector"}
          </button>
        </div>
      </div>
      <div className="tabs">
        {(
          [
            ["all", "All"],
            ["claude", "Claude Code"],
            ["codex", "Codex"],
            ["servers", "Connectors"],
            ["skills", "Skills"],
            ["browse", "Browse plugins"],
            ["library", "Browse skills"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} aria-pressed={tab === id} className={tab === id ? "current" : ""} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {(tab === "browse" || tab === "library") && (
        <Marketplace
          kind={tab === "browse" ? "plugins" : "skills"}
          notify={notify}
          installed={s.skills.map((v) => v.name)}
          addSkill={(name, content) =>
            update((a) => ({
              ...a,
              skills: [...a.skills.filter((v) => v.name !== name), { id: uid(), name, content }],
            }))
          }
          changed={() => {
            void loadClaude();
            void loadCodex();
          }}
        />
      )}
      {(tab === "claude" || tab === "all") && (
        <section className="claude-plugins">
          {tab === "all" && <h2>Claude Code</h2>}
          {claudeIssue && <p className="notice">{claudeIssue}</p>}
          {claude?.plugins.length === 0 && tab === "claude" && (
            <div className="empty">
              <Plug />
              <h3>No Claude Code plugins installed</h3>
              <p>
                Install plugins with <code>/plugin</code> in Claude Code. They appear here and in the composer.
              </p>
            </div>
          )}
          {claude?.plugins.map((v) => (
            <div className="listrow plugin-row" key={v.id}>
              <PluginLogo
                name={v.name}
                logo={v.logo}
                marketplace={v.marketplace}
                developer={v.developer}
                authorUrl={v.authorUrl}
              />
              <div>
                <h3>{v.name}</h3>
                <small>
                  {[
                    v.description,
                    v.version && "v" + v.version,
                    v.marketplace,
                    v.skills && count(v.skills, "skill"),
                    v.commands && count(v.commands, "command"),
                    v.agents && v.agents + " agents",
                    v.mcpServers.length && count(v.mcpServers.length, "MCP server"),
                    v.hooks && "hooks",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </div>
              <Toggle
                label={(v.enabled ? "Disable " : "Enable ") + v.name}
                value={v.enabled}
                onChange={async (enabled) => {
                  try {
                    await native("set_claude_plugin", { id: v.id, enabled });
                    setClaude(
                      (c) =>
                        c && {
                          ...c,
                          plugins: c.plugins.map((p) => (p.id === v.id ? { ...p, enabled } : p)),
                        },
                    );
                    void loadClaude();
                    notify(
                      (enabled ? "Enabled " : "Disabled ") + v.name + ". New Claude Code sessions use the change.",
                    );
                  } catch (e) {
                    notify(String(e));
                  }
                }}
              />
            </div>
          ))}
          {tab === "claude" && !!claude?.commands.length && (
            <div className="cards">
              {claude.commands
                .filter((v) => v.kind !== "builtin")
                .map((v) => (
                  <article className="card" key={v.kind + v.name}>
                    <BookOpen />
                    <h3>/{v.name}</h3>
                    <p>{v.description || kindLabel(v.kind)}</p>
                    <div className="card-foot">
                      <small>
                        {kindLabel(v.kind)} · {v.source}
                      </small>
                      <button onClick={() => runCommand(v.name)}>
                        Use <ChevronRight size={14} />
                      </button>
                    </div>
                  </article>
                ))}
            </div>
          )}
        </section>
      )}
      {(tab === "codex" || tab === "all") && (
        <section className="claude-plugins">
          {tab === "all" && <h2>Codex</h2>}
          {!codex?.plugins.length && tab === "codex" && (
            <div className="empty">
              <Plug />
              <h3>No Codex plugins installed</h3>
              <p>
                Install plugins with <code>/plugins</code> in Codex. They appear here.
              </p>
            </div>
          )}
          {codex?.plugins.map((v) => (
            <div className="listrow plugin-row" key={v.id}>
              <PluginLogo
                name={v.name}
                logo={v.logo}
                marketplace={v.marketplace}
                developer={v.developer}
                authorUrl={v.authorUrl}
                brandColor={v.brandColor}
              />
              <div>
                <h3>{v.name}</h3>
                <small>
                  {[
                    v.description,
                    v.developer && "by " + v.developer,
                    v.version && "v" + v.version,
                    v.skills && count(v.skills, "skill"),
                    v.mcpServers && count(v.mcpServers, "MCP server"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </div>
              <span className={"plugin-state" + (v.enabled ? " on" : "")}>{v.enabled ? "Enabled" : "Off"}</span>
            </div>
          ))}
          {tab === "codex" && !!codex?.skills.length && (
            <div className="cards">
              {codex.skills.map((v) => (
                <article className="card" key={v.name}>
                  <BookOpen />
                  <h3>{v.name}</h3>
                  <p>{v.description || "Codex skill"}</p>
                  <div className="card-foot">
                    <small>Skill · Codex</small>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
      {(tab === "all" || tab === "skills") && (
        <div className="cards">
          {s.skills.map((v) => (
            <article className="card" key={v.id}>
              <BookOpen />
              <h3>{v.name}</h3>
              <p>{v.content.replace(/^---[\s\S]*?---/, "").slice(0, 155)}</p>
              <div className="card-foot">
                <button onClick={() => chooseSkill(v)}>
                  Use skill <ChevronRight size={14} />
                </button>
                <IconButton
                  label={"Remove " + v.name}
                  onClick={() =>
                    update((a) => ({
                      ...a,
                      skills: a.skills.filter((k) => k.id !== v.id),
                    }))
                  }
                >
                  <Trash2 />
                </IconButton>
              </div>
            </article>
          ))}
        </div>
      )}
      {(tab === "all" || tab === "servers") && (
        <Connectors
          s={s}
          update={update}
          notify={notify}
          openTools={open}
          adding={form}
          setAdding={setForm}
          installTick={installTick}
        />
      )}
      {bundle && (
        <Modal title={"Import " + bundle.name} close={() => setBundle(null)}>
          <div className="form">
            {bundle.skills.map((v, i) => (
              <div key={"sk" + i}>
                <strong>{v.name}</strong>
                <small>Skill</small>
              </div>
            ))}
            {bundle.servers.map((v, i) => (
              <div key={"sv" + i}>
                <strong>{v.name}</strong>
                <small>{[v.command, ...v.args].join(" ")}</small>
              </div>
            ))}
            {bundle.skipped.map((v) => (
              <small key={v}>{v}</small>
            ))}
            <small>Imported servers start when you connect to them.</small>
            <button
              disabled={!bundle.skills.length && !bundle.servers.length}
              className="primary"
              onClick={() => {
                update((a) => ({
                  ...a,
                  skills: [
                    ...a.skills.filter((v) => !bundle.skills.some((x) => x.name === v.name)),
                    ...bundle.skills.map((v) => ({ ...v, id: uid() })),
                  ],
                  servers: [
                    ...a.servers.filter((v) => !bundle.servers.some((x) => x.name === v.name)),
                    ...bundle.servers.map((v) => ({ ...v, id: uid() })),
                  ],
                }));
                notify("Imported " + bundle.name);
                setBundle(null);
              }}
            >
              Import components
            </button>
          </div>
        </Modal>
      )}
      {active && (
        <Modal
          title={tool ? active.name : "Tool permissions"}
          close={() => {
            if (!busy) setActive(null);
          }}
        >
          <div className="form">
            {!tool ? (
              <ToolPermissions
                server={s.servers.find((v) => v.id === active.id) ?? active}
                tools={tools}
                busy={busy}
                open={(t) => {
                  setTool(t);
                  setInput("{}");
                  setResult("");
                }}
                setAllowed={(allowed) =>
                  update((a) => ({
                    ...a,
                    servers: a.servers.map((v) => (v.id === active.id ? { ...v, allowed } : v)),
                  }))
                }
              />
            ) : (
              <>
                <h3>{tool.name}</h3>
                <p>{tool.description}</p>
                <details>
                  <summary>Input schema</summary>
                  <pre>{JSON.stringify(tool.inputSchema, null, 2)}</pre>
                </details>
                <label>
                  Arguments
                  <textarea value={input} onChange={(e) => setInput(e.target.value)} />
                </label>
                <button className="primary" disabled={busy} onClick={execute}>
                  <Play />
                  Run tool
                </button>
                {result && (
                  <>
                    <pre>{result}</pre>
                    <button
                      onClick={() => {
                        attach({
                          name: active.name + " / " + tool.name,
                          content: result,
                        });
                        setActive(null);
                      }}
                    >
                      <Download />
                      Add result to chat
                    </button>
                  </>
                )}
              </>
            )}
            {issue && (
              <p role="alert" className="notice">
                {issue}
              </p>
            )}
            {!busy && !tools.length && !issue && <small>This server has no tools.</small>}
          </div>
        </Modal>
      )}
    </div>
  );
}

/**
 * A connector's tools and who decides each call, like Claude's connector
 * settings: one control at the top sets every tool, each row can differ.
 */
function ToolPermissions({
  server,
  tools,
  busy,
  open,
  setAllowed,
}: {
  server: Server;
  tools: Tool[];
  busy: boolean;
  open: (t: Tool) => void;
  setAllowed: (allowed: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const allowed = new Set(server.allowed ?? []);
  const count = tools.filter((t) => allowed.has(t.name)).length;
  const all = tools.length > 0 && count === tools.length;
  const none = count === 0;
  const q = query.trim().toLowerCase();
  const shown = q
    ? tools.filter((t) => (t.name + " " + toolLabel(t.name) + " " + (t.description ?? "")).toLowerCase().includes(q))
    : tools;
  const choice = (label: string, value: "always" | "ask", on: boolean, pick: () => void, small = false) => (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={small ? label : undefined}
      title={small ? label : undefined}
      className={"plain" + (on ? " on" : "")}
      onClick={pick}
      data-value={value}
    >
      {value === "always" ? <Check /> : <Hand />}
      {!small && label}
    </button>
  );
  return (
    <div className="tool-perms">
      <header className="tool-perms-head">
        <ConnectorLogo server={server} size={28} />
        <div>
          <strong>{server.name}</strong>
          <small>
            {busy ? "Loading tools…" : `${tools.length} ${tools.length === 1 ? "tool" : "tools"}`}
            {!busy &&
              tools.length > 0 &&
              ` · ${all ? "all allowed" : none ? "all ask first" : `${count} always allowed`}`}
          </small>
        </div>
        <div className="seg" role="radiogroup" aria-label="Permission for all tools">
          {choice("Allow all", "always", all, () => setAllowed(tools.map((t) => t.name)))}
          {choice("Needs approval", "ask", none, () => setAllowed([]))}
        </div>
      </header>
      {tools.length > 6 && (
        <label className="tool-perms-search">
          <Search />
          <input
            aria-label="Search tools"
            placeholder="Search tools"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      )}
      <div className="tool-perms-list">
        {busy && !tools.length && <div className="tool-perms-empty">Waiting for {server.name}…</div>}
        {!busy && !tools.length && <div className="tool-perms-empty">This connector has no tools.</div>}
        {!!tools.length && !shown.length && <div className="tool-perms-empty">No tools match</div>}
        {shown.map((t) => {
          const on = allowed.has(t.name);
          const set = (always: boolean) =>
            setAllowed(always ? [...allowed, t.name] : [...allowed].filter((x) => x !== t.name));
          return (
            <div className="tool-perm" key={t.name}>
              <button type="button" className="tool-perm-main plain" onClick={() => open(t)} title="Try this tool">
                <strong>{toolLabel(t.name)}</strong>
                <code>{t.name}</code>
                {t.description && <small>{t.description}</small>}
              </button>
              <div className="seg compact" role="radiogroup" aria-label={"Permission for " + t.name}>
                {choice("Always allow", "always", on, () => set(true), true)}
                {choice("Needs approval", "ask", !on, () => set(false), true)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
