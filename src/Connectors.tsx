import { useEffect, useState } from "react";
import { Cable, Check, Globe, Loader2, Plus, Search, Terminal, Trash2, Wrench } from "lucide-react";
import { connectorDirectory, type DirectoryEntry } from "./connectorDirectory";
import { native } from "./bridge";
import { uid, type Server, type Store } from "./model";
import { IconButton, Modal, Toggle } from "./UI";
import PluginLogo from "./PluginLogo";

export const GITHUB_MCP = "https://api.githubcopilot.com/mcp/";

/** What a connection check found: its tools, or why it failed. */
type Status = { busy?: boolean; signing?: boolean; tools?: number; error?: string };
const needsSignIn = (e?: string) => !!e && /sign in|sign-in/i.test(e);
// Checks are kept while Ditto is open, so the page doesn't reconnect each visit.
const checked: Record<string, Status> = {};

/** A URL's host name, or "" when it isn't a URL. */
const host = (url?: string) => {
  if (!url) return "";
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
};

/** The logo for a connector: GitHub's mark, or the connector site's icon. */
export function ConnectorLogo({
  server,
  size = 34,
}: {
  server: Pick<Server, "name" | "url" | "auth" | "site" | "icon">;
  size?: number;
}) {
  const github = server.auth === "github" || /(^|\.)githubcopilot\.com$/.test(host(server.url));
  if (server.icon) return <PluginLogo name={server.name} logo={server.icon} size={size} />;
  if (!server.url)
    return (
      <span className="plugin-logo plugin-mark" style={{ width: size, height: size }}>
        <Terminal size={size * 0.5} />
      </span>
    );
  // The company's own domain: mcp.linear.app → linear.app.
  const site = server.site || host(server.url).split(":")[0].split(".").slice(-2).join(".");
  return (
    <PluginLogo name={server.name} size={size} authorUrl={github ? "https://github.com/github" : "https://" + site} />
  );
}

/**
 * Connectors, like Claude's: remote MCP servers (GitHub signs in with your
 * GitHub CLI account) and local ones, each switched on or off for chats.
 */
export function Connectors({
  s,
  update,
  notify,
  openTools,
  adding,
  setAdding,
  installTick = 0,
}: {
  s: Store;
  update: (fn: (s: Store) => Store) => void;
  notify: (v: string) => void;
  openTools: (v: Server) => void;
  adding: boolean;
  setAdding: (v: boolean) => void;
  /** Bumped by the page's Install extension button. */
  installTick?: number;
}) {
  const [status, setStatus] = useState<Record<string, Status>>(checked);
  const check = async (server: Server) => {
    const put = (v: Status) => {
      checked[server.id] = v;
      setStatus({ ...checked });
    };
    put({ busy: true });
    try {
      const v = await native<{ tools: unknown[] }>("mcp", { server, tool: null, arguments: {} });
      put({ tools: v.tools.length });
      return true;
    } catch (e) {
      put({ error: String(e).replace(/^Error: /, "") });
      return false;
    }
  };
  useEffect(() => {
    for (const v of s.servers) if (!checked[v.id] && v.url) void check(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** Browser sign-in, like Claude's Connect: Ditto opens the page and waits. */
  const signIn = async (server: Server) => {
    checked[server.id] = { busy: true, signing: true };
    setStatus({ ...checked });
    try {
      await native("connector_sign_in", { id: server.id, url: server.url });
    } catch (e) {
      checked[server.id] = { error: String(e).replace(/^Error: /, "") };
      setStatus({ ...checked });
      return;
    }
    if (await check(server)) notify("Connected " + server.name);
  };
  const add = async (server: Server, token?: string) => {
    if (token) await native("set_connector_token", { id: server.id, token });
    update((a) => ({ ...a, servers: [...a.servers.filter((v) => v.id !== server.id), server] }));
    if (await check(server)) notify("Connected " + server.name);
    else if (server.auth === "oauth" && needsSignIn(checked[server.id]?.error)) await signIn(server);
  };
  const remove = (v: Server) => disconnectServer(v, update, notify);
  const hasGithub = s.servers.some((v) => v.url === GITHUB_MCP);
  // Desktop extensions (.mcpb/.dxt), like Claude Desktop's Install Extension.
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const pick = () =>
    native<Bundle | null>("pick_extension")
      .then((v) => v && setBundle(v))
      .catch((e) => notify(String(e).replace(/^Error: /, "")));
  useEffect(() => {
    if (installTick) void pick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [installTick]);

  return (
    <section className="connectors" aria-label="Connectors">
      {!hasGithub && (
        <article className="connector-featured">
          <ConnectorLogo server={{ name: "GitHub", url: GITHUB_MCP, auth: "github" }} size={40} />
          <div>
            <strong>GitHub</strong>
            <small>Search code, read and open issues and pull requests in your repositories.</small>
          </div>
          <button
            className="primary"
            onClick={() =>
              void add({ id: uid(), name: "GitHub", command: "", args: [], url: GITHUB_MCP, auth: "github" })
            }
          >
            <Plus />
            Connect
          </button>
        </article>
      )}
      {s.servers.length === 0 && hasGithub === false && (
        <p className="muted connectors-hint">
          Connectors let chats use your apps and data. Ditto asks before each tool runs.
        </p>
      )}
      {s.servers.map((v) => {
        const st = status[v.id];
        return (
          <div className="listrow connector-row" key={v.id}>
            <ConnectorLogo server={v} />
            <div>
              <strong>{v.name}</strong>
              <small>
                {st?.signing ? (
                  <>
                    <Loader2 className="spin" size={11} /> Finish signing in in your browser…
                  </>
                ) : st?.busy ? (
                  <>
                    <Loader2 className="spin" size={11} /> Connecting…
                  </>
                ) : st?.error ? (
                  <span className="connector-error">{st.error}</span>
                ) : st?.tools !== undefined ? (
                  <>
                    <Check size={11} /> Connected · {st.tools === 1 ? "1 tool" : st.tools + " tools"}
                    {v.auth === "github" ? " · your GitHub CLI account" : ""}
                  </>
                ) : v.url ? (
                  host(v.url) || v.url
                ) : (
                  [v.command, ...v.args].join(" ")
                )}
              </small>
            </div>
            {st?.error &&
              (v.auth === "oauth" && needsSignIn(st.error) ? (
                <button className="primary" onClick={() => void signIn(v)}>
                  Sign in
                </button>
              ) : (
                <button disabled={st.busy} onClick={() => void check(v)}>
                  Retry
                </button>
              ))}
            <IconButton label={"Tools of " + v.name} onClick={() => openTools(v)}>
              <Wrench />
            </IconButton>
            <Toggle
              label={"Use " + v.name + " in chats"}
              value={v.enabled !== false}
              onChange={(on) =>
                update((a) => ({
                  ...a,
                  servers: a.servers.map((x) => (x.id === v.id ? { ...x, enabled: on } : x)),
                }))
              }
            />
            <IconButton label={"Remove " + v.name} onClick={() => remove(v)}>
              <Trash2 />
            </IconButton>
          </div>
        );
      })}
      <Directory
        added={s.servers.map((v) => v.url ?? "")}
        connect={(e) =>
          void add({ id: uid(), name: e.name, command: "", args: [], url: e.url, auth: e.auth, site: e.site })
        }
      />
      {adding && <AddConnector close={() => setAdding(false)} add={add} />}
      {bundle && (
        <InstallExtension
          bundle={bundle}
          close={() => setBundle(null)}
          installed={(v) => {
            setBundle(null);
            // Reinstalling replaces the same extension.
            const old = s.servers.find((x) => x.extension && x.extension === v.extension);
            void add({ ...v, id: old?.id ?? uid() });
          }}
        />
      )}
    </section>
  );
}

function AddConnector({ close, add }: { close: () => void; add: (v: Server, token?: string) => Promise<void> }) {
  const [kind, setKind] = useState<"remote" | "local">("remote"),
    [name, setName] = useState(""),
    [url, setUrl] = useState(""),
    [auth, setAuth] = useState<"oauth" | "none" | "token" | "github">("oauth"),
    [token, setToken] = useState(""),
    [command, setCommand] = useState(""),
    [args, setArgs] = useState(""),
    [issue, setIssue] = useState("");
  return (
    <Modal title="Add custom connector" close={close}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          const id = uid();
          if (kind === "remote") {
            let parsed: URL;
            try {
              parsed = new URL(url.trim());
            } catch {
              return setIssue("Enter the full address, starting with https://.");
            }
            if (parsed.protocol !== "https:" && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(parsed.hostname))
              return setIssue("Connectors must use https://.");
            if (auth === "token" && !token.trim()) return setIssue("Paste the access token.");
            close();
            void add(
              { id, name: name.trim() || parsed.host, command: "", args: [], url: parsed.href, auth },
              auth === "token" ? token : undefined,
            );
          } else {
            if (!command.startsWith("/")) return setIssue("Use the program's full path, starting with /.");
            close();
            void add({ id, name: name.trim(), command: command.trim(), args: args.split("\n").filter(Boolean) });
          }
        }}
      >
        <div className="segmented" role="group" aria-label="Connector type">
          <button type="button" aria-pressed={kind === "remote"} onClick={() => setKind("remote")}>
            <Globe size={14} /> Remote
          </button>
          <button type="button" aria-pressed={kind === "local"} onClick={() => setKind("local")}>
            <Cable size={14} /> Local program
          </button>
        </div>
        <label>
          Name
          <input
            required={kind === "local"}
            placeholder={kind === "remote" ? "Optional" : ""}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {kind === "remote" ? (
          <>
            <label>
              Remote MCP server URL
              <input
                required
                placeholder="https://example.com/mcp"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </label>
            <label>
              Sign-in
              <select value={auth} onChange={(e) => setAuth(e.target.value as typeof auth)}>
                <option value="oauth">Sign in with browser, if needed</option>
                <option value="none">None</option>
                <option value="token">Access token</option>
                <option value="github">My GitHub CLI account</option>
              </select>
            </label>
            {auth === "token" && (
              <label>
                Access token
                <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
                <small>Kept in Ditto's private credentials file and sent only to this server.</small>
              </label>
            )}
            <small>Only add connectors from developers you trust.</small>
          </>
        ) : (
          <>
            <label>
              Program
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
          </>
        )}
        {issue && <p className="notice">{issue}</p>}
        <div className="actions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary">
            <Plus /> Add
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Claude-style directory of remote connectors, searchable by name or kind. */
function Directory({ added, connect }: { added: string[]; connect: (e: DirectoryEntry) => void }) {
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState("");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const list = connectorDirectory.filter(
    (e) =>
      !added.includes(e.url) &&
      (!category || e.category === category) &&
      words.every((w) => (e.name + " " + e.description + " " + e.category).toLowerCase().includes(w)),
  );
  const categories = [...new Set(connectorDirectory.map((e) => e.category))];
  return (
    <section className="connector-directory" aria-label="Connector directory">
      <div className="market-bar">
        <h2>Browse connectors</h2>
        <label className="market-search">
          <Search />
          <input
            aria-label="Search connectors"
            placeholder="Search connectors"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className="market-chips" role="group" aria-label="Connector categories">
        {["", ...categories].map((c) => (
          <button key={c || "all"} aria-pressed={category === c} onClick={() => setCategory(c)}>
            {c || "All"}
          </button>
        ))}
      </div>
      <div className="market-grid">
        {list.map((e) => (
          <article className="market-card" key={e.url}>
            <div className="market-card-head">
              <ConnectorLogo server={e} size={38} />
              <div>
                <h3>{e.name}</h3>
                <small>{e.auth === "oauth" ? "Sign in with " + e.name : "No sign-in needed"}</small>
              </div>
            </div>
            <p>{e.description}</p>
            <div className="market-card-foot">
              <small>{e.category}</small>
              <button className="primary" aria-label={"Connect " + e.name} onClick={() => connect(e)}>
                <Plus />
                Connect
              </button>
            </div>
          </article>
        ))}
        {!list.length && <p className="muted">No connectors match.</p>}
      </div>
    </section>
  );
}

type Field = {
  key: string;
  title: string;
  description: string;
  type: string;
  required: boolean;
  sensitive: boolean;
  default: unknown;
};
type Bundle = {
  path: string;
  name: string;
  displayName: string;
  version: string;
  description: string;
  author: string;
  icon?: string | null;
  fields: Field[];
};

function InstallExtension({
  bundle,
  close,
  installed,
}: {
  bundle: Bundle;
  close: () => void;
  installed: (v: Server) => void;
}) {
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(bundle.fields.map((f) => [f.key, f.default ?? (f.type === "boolean" ? false : "")])),
  );
  const [issue, setIssue] = useState(""),
    [busy, setBusy] = useState(false);
  const install = async () => {
    setBusy(true);
    setIssue("");
    try {
      const v = await native<Omit<Server, "id">>("install_extension", { path: bundle.path, values });
      installed({ ...v, id: "", icon: bundle.icon ?? undefined });
    } catch (e) {
      setIssue(String(e).replace(/^Error: /, ""));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={"Install " + bundle.displayName + "?"} close={close}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void install();
        }}
      >
        <div className="extension-head">
          <PluginLogo name={bundle.displayName} logo={bundle.icon} size={44} />
          <div>
            <strong>{bundle.displayName}</strong>
            <small>
              {[bundle.author && "by " + bundle.author, bundle.version && "v" + bundle.version]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </div>
        </div>
        {bundle.description && <p>{bundle.description}</p>}
        {bundle.fields.map((f) => (
          <label key={f.key} className={f.type === "boolean" ? "check" : ""}>
            {f.type === "boolean" ? (
              <>
                <input
                  type="checkbox"
                  checked={!!values[f.key]}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.checked }))}
                />
                {f.title}
              </>
            ) : (
              <>
                {f.title}
                {f.required ? "" : " (optional)"}
                <input
                  type={f.sensitive ? "password" : f.type === "number" ? "number" : "text"}
                  autoComplete="off"
                  required={f.required}
                  placeholder={f.type === "directory" ? "/path/to/folder" : f.type === "file" ? "/path/to/file" : ""}
                  value={String(values[f.key] ?? "")}
                  onChange={(e) =>
                    setValues((v) => ({
                      ...v,
                      [f.key]: f.type === "number" && e.target.value !== "" ? Number(e.target.value) : e.target.value,
                    }))
                  }
                />
              </>
            )}
            {f.description && <small>{f.description}</small>}
          </label>
        ))}
        <small>
          Extensions run on your Mac with your permissions. Install only ones you trust. Secret settings are kept in
          Ditto's private credentials file.
        </small>
        {issue && <p className="notice">{issue}</p>}
        <div className="actions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            {busy ? <Loader2 className="spin" /> : <Plus />}
            Install
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Remove a connector from anywhere, forgetting its token or browser sign-in too. */
export function disconnectServer(v: Server, update: (fn: (s: Store) => Store) => void, notify: (v: string) => void) {
  update((a) => ({ ...a, servers: a.servers.filter((x) => x.id !== v.id) }));
  if (v.auth === "token" || v.auth === "oauth") native("set_connector_token", { id: v.id, token: "" }).catch(() => {});
  delete checked[v.id];
  notify("Disconnected " + v.name);
}

/**
 * Connect a directory entry from anywhere (the Plugins page or the companion's
 * Plugins sheet): add it, check it, and open the browser sign-in if it needs one.
 * Resolves to whether it ended up connected.
 */
export async function connectDirectoryEntry(
  e: DirectoryEntry,
  update: (fn: (s: Store) => Store) => void,
  notify: (v: string) => void,
) {
  const server: Server = { id: uid(), name: e.name, command: "", args: [], url: e.url, auth: e.auth, site: e.site };
  update((a) => ({ ...a, servers: [...a.servers.filter((v) => v.url !== e.url), server] }));
  const probe = async () => {
    try {
      const v = await native<{ tools: unknown[] }>("mcp", { server, tool: null, arguments: {} });
      checked[server.id] = { tools: v.tools.length };
      return true;
    } catch (err) {
      checked[server.id] = { error: String(err).replace(/^Error: /, "") };
      return false;
    }
  };
  let ok = await probe();
  if (!ok && e.auth === "oauth" && needsSignIn(checked[server.id]?.error)) {
    try {
      await native("connector_sign_in", { id: server.id, url: server.url });
      ok = await probe();
    } catch (err) {
      checked[server.id] = { error: String(err).replace(/^Error: /, "") };
    }
  }
  notify(ok ? "Connected " + e.name : e.name + ": " + (checked[server.id]?.error ?? "couldn't connect"));
  return ok;
}
