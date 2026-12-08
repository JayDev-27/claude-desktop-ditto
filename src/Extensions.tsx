import { useEffect, useState } from "react";
import { BookOpen, Cable, ChevronRight, Download, FolderInput, Play, Plug, Plus, Trash2 } from "lucide-react";
import { native } from "./bridge";
import { uid, type Store, type Skill, type Attachment, type Server } from "./model";
import { Modal, IconButton, Toggle } from "./UI";
import { kindLabel, type ClaudeCatalog, type CodexCatalog } from "./ClaudeCode";
import PluginLogo from "./PluginLogo";
import { Marketplace } from "./Marketplace";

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
    [name, setName] = useState(""),
    [command, setCommand] = useState(""),
    [args, setArgs] = useState(""),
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
          <button onClick={() => (tab !== "servers" ? importSkills() : setForm(true))}>
            {tab !== "servers" ? <FolderInput /> : <Plus />}
            {tab !== "servers" ? "Import skills" : "Add server"}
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
        <>
          {tab === "servers" && s.servers.length === 0 && (
            <div className="empty">
              <Cable />
              <h3>Connect an MCP server</h3>
              <p>Add a local stdio server to discover and run its tools.</p>
            </div>
          )}
          {s.servers.map((v) => (
            <div className="listrow" key={v.id}>
              <Cable />
              <div>
                <strong>{v.name}</strong>
                <small>{v.command}</small>
              </div>
              <button onClick={() => open(v)}>Connect</button>
              <IconButton
                label={"Remove " + v.name}
                onClick={() =>
                  update((a) => ({
                    ...a,
                    servers: a.servers.filter((x) => x.id !== v.id),
                  }))
                }
              >
                <Trash2 />
              </IconButton>
            </div>
          ))}
        </>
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
      {form && (
        <Modal title="Add MCP server" close={() => setForm(false)}>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!command.startsWith("/")) return setIssue("Use an absolute executable path.");
              update((a) => ({
                ...a,
                servers: [
                  ...a.servers,
                  {
                    id: uid(),
                    name: name.trim(),
                    command: command.trim(),
                    args: args.split("\n").filter(Boolean),
                  },
                ],
              }));
              setForm(false);
              setName("");
              setCommand("");
              setArgs("");
              setIssue("");
            }}
          >
            <label>
              Name
              <input required value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Executable
              <input
                required
                placeholder="/absolute/path/to/server"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
              />
            </label>
            <label>
              Arguments, one per line
              <textarea value={args} onChange={(e) => setArgs(e.target.value)} />
            </label>
            <small>Connecting starts this program on your Mac under your account.</small>
            {issue && <p className="notice">{issue}</p>}
            <button className="primary">Save server</button>
          </form>
        </Modal>
      )}
      {active && (
        <Modal
          title={active.name}
          close={() => {
            if (!busy) setActive(null);
          }}
        >
          <div className="form">
            {busy && <p>Waiting for server…</p>}
            {!tool ? (
              tools.map((t) => (
                <button
                  className="listrow"
                  key={t.name}
                  onClick={() => {
                    setTool(t);
                    setInput("{}");
                    setResult("");
                  }}
                >
                  <Play />
                  <div>
                    <strong>{t.name}</strong>
                    <small>{t.description}</small>
                  </div>
                  <ChevronRight />
                </button>
              ))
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
