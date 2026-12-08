import { useEffect, useState } from "react";
import { Cable, Check, Globe, Loader2, Plus, Terminal, Trash2, Wrench } from "lucide-react";
import { native } from "./bridge";
import { uid, type Server, type Store } from "./model";
import { IconButton, Modal, Toggle } from "./UI";
import PluginLogo from "./PluginLogo";

export const GITHUB_MCP = "https://api.githubcopilot.com/mcp/";

/** What a connection check found: its tools, or why it failed. */
type Status = { busy?: boolean; tools?: number; error?: string };
// Checks are kept while Ditto is open, so the page doesn't reconnect each visit.
const checked: Record<string, Status> = {};

const host = (url?: string) => {
  try {
    return url ? new URL(url).host : "";
  } catch {
    return url ?? "";
  }
};

/** The logo for a connector: GitHub's mark, or the connector site's icon. */
export function ConnectorLogo({ server, size = 34 }: { server: Pick<Server, "name" | "url" | "auth">; size?: number }) {
  const github = server.auth === "github" || host(server.url).endsWith("githubcopilot.com");
  if (!server.url)
    return (
      <span className="plugin-logo plugin-mark" style={{ width: size, height: size }}>
        <Terminal size={size * 0.5} />
      </span>
    );
  return (
    <PluginLogo
      name={server.name}
      size={size}
      authorUrl={github ? "https://github.com/github" : "https://" + host(server.url).replace(/^(mcp|api)\./, "")}
    />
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
}: {
  s: Store;
  update: (fn: (s: Store) => Store) => void;
  notify: (v: string) => void;
  openTools: (v: Server) => void;
  adding: boolean;
  setAdding: (v: boolean) => void;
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
  const add = async (server: Server, token?: string) => {
    if (token) await native("set_connector_token", { id: server.id, token });
    update((a) => ({ ...a, servers: [...a.servers.filter((v) => v.id !== server.id), server] }));
    if (await check(server)) notify("Connected " + server.name);
  };
  const remove = (v: Server) => {
    update((a) => ({ ...a, servers: a.servers.filter((x) => x.id !== v.id) }));
    if (v.auth === "token") native("set_connector_token", { id: v.id, token: "" }).catch(() => {});
    delete checked[v.id];
    notify("Removed " + v.name);
  };
  const hasGithub = s.servers.some((v) => v.url === GITHUB_MCP);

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
                {st?.busy ? (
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
                  host(v.url)
                ) : (
                  [v.command, ...v.args].join(" ")
                )}
              </small>
            </div>
            {st?.error && (
              <button disabled={st.busy} onClick={() => void check(v)}>
                Retry
              </button>
            )}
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
      {adding && <AddConnector close={() => setAdding(false)} add={add} />}
    </section>
  );
}

function AddConnector({ close, add }: { close: () => void; add: (v: Server, token?: string) => Promise<void> }) {
  const [kind, setKind] = useState<"remote" | "local">("remote"),
    [name, setName] = useState(""),
    [url, setUrl] = useState(""),
    [auth, setAuth] = useState<"none" | "token" | "github">("none"),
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
