import { useEffect, useState } from "react";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { native } from "./bridge";
import type { Settings as Prefs } from "./model";
import { Row } from "./UI";

type Check = { home: string; tmux: boolean; claude: boolean; codex: boolean; git: boolean };
type Space = { name: string; label: string; repository: string; state: string };

const summary = (c: Check, agent: "claude" | "codex") => {
  const missing = [
    !c.tmux && "tmux (sessions still run, but stop if the server restarts)",
    agent === "claude" && !c.claude && "Claude Code (npm i -g @anthropic-ai/claude-code, then sign in)",
    agent === "codex" && !c.codex && "Codex (npm i -g @openai/codex, then sign in)",
    !c.git && "git",
  ].filter(Boolean);
  return missing.length ? "Connected. Missing: " + missing.join(", ") + "." : "Ready.";
};

/**
 * Settings → Cloud: where cloud sessions run. Your own SSH servers (Ditto
 * signs in with your SSH keys) and GitHub Codespaces (through the GitHub CLI).
 */
export function CloudSettings({ prefs, patch }: { prefs: Prefs; patch: (p: Partial<Prefs>) => void }) {
  const hosts = prefs.cloudHosts ?? [];
  const spaces = prefs.cloudSpaces ?? [];
  const agent = prefs.cloudAgent ?? "claude";
  const [known, setKnown] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [checks, setChecks] = useState<Record<string, string>>({});
  const [found, setFound] = useState<Space[] | null>(null);
  const [spaceError, setSpaceError] = useState("");
  useEffect(() => {
    native<string[]>("cloud_hosts")
      .then(setKnown)
      .catch(() => setKnown([]));
  }, []);
  const check = async (kind: "ssh" | "codespace", name: string) => {
    setChecks((c) => ({ ...c, [name]: "Checking…" }));
    try {
      const r = await native<Check>("cloud_check", { target: { kind, name } });
      setChecks((c) => ({ ...c, [name]: summary(r, agent) }));
    } catch (e) {
      setChecks((c) => ({ ...c, [name]: String(e).replace(/^Error: /, "") }));
    }
  };
  const addHost = (name: string) => {
    const n = name.trim();
    if (!n || hosts.some((h) => h.name === n)) return;
    if (!/^[A-Za-z0-9._@:[\]-]+$/.test(n) || n.startsWith("-")) return;
    patch({ cloudHosts: [...hosts, { name: n }] });
    setDraft("");
    void check("ssh", n);
  };
  return (
    <>
      <p className="muted cloud-lede">
        Cloud sessions keep working while your Mac sleeps or is closed. The agent runs on the machine you pick, and
        Ditto catches up on what it did when you're back. Choose one under "This computer" when you start a Code
        session.
      </p>
      <Row name="Agent" help="Which agent runs cloud sessions. It needs to be installed and signed in on the machine.">
        <select
          aria-label="Cloud agent"
          value={agent}
          onChange={(e) => patch({ cloudAgent: e.target.value as "claude" | "codex" })}
        >
          <option value="claude">Claude Code</option>
          <option value="codex">Codex</option>
        </select>
      </Row>

      <h3 className="settings-subhead">Your servers</h3>
      <p className="muted cloud-help">Any Mac or Linux machine you can reach with SSH keys. Edits stay on it.</p>
      {hosts.map((h) => (
        <div className="cloud-host" key={h.name} role="group" aria-label={"Server " + h.name}>
          <div className="cloud-host-top">
            <strong>{h.name}</strong>
            <span className="spacer" />
            <button onClick={() => void check("ssh", h.name)}>Check</button>
            <button
              className="plain cloud-remove"
              aria-label={"Remove " + h.name}
              onClick={() => patch({ cloudHosts: hosts.filter((v) => v.name !== h.name) })}
            >
              <Trash2 size={13} />
            </button>
          </div>
          <label className="cloud-dir">
            Folder on the server
            <input
              value={h.dir ?? ""}
              placeholder="Empty: clone this project's repository for each session"
              onChange={(e) =>
                patch({ cloudHosts: hosts.map((v) => (v.name === h.name ? { ...v, dir: e.target.value } : v)) })
              }
            />
          </label>
          {checks[h.name] && (
            <small className="cloud-status" role="status">
              {checks[h.name]}
            </small>
          )}
        </div>
      ))}
      <form
        className="cloud-add"
        onSubmit={(e) => {
          e.preventDefault();
          addHost(draft);
        }}
      >
        <input
          aria-label="SSH host"
          placeholder="Host from ~/.ssh/config, or user@server"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button disabled={!draft.trim()}>
          <Plus size={13} /> Add server
        </button>
      </form>
      {known.filter((k) => !hosts.some((h) => h.name === k)).length > 0 && (
        <div className="cloud-known" aria-label="Hosts in your SSH config">
          {known
            .filter((k) => !hosts.some((h) => h.name === k))
            .map((k) => (
              <button key={k} className="plain" onClick={() => addHost(k)}>
                <Plus size={12} /> {k}
              </button>
            ))}
        </div>
      )}

      <h3 className="settings-subhead">GitHub Codespaces</h3>
      <p className="muted cloud-help">
        Uses the GitHub CLI's sign-in. The session works in the Codespace's repository; GitHub bills Codespaces after
        your free hours.
      </p>
      {spaces.map((c) => (
        <div className="cloud-host" key={c.name} role="group" aria-label={"Codespace " + c.label}>
          <div className="cloud-host-top">
            <strong>{c.label}</strong>
            <small className="muted">{c.repository}</small>
            <span className="spacer" />
            <button onClick={() => void check("codespace", c.name)}>Check</button>
            <button
              className="plain cloud-remove"
              aria-label={"Remove " + c.label}
              onClick={() => patch({ cloudSpaces: spaces.filter((v) => v.name !== c.name) })}
            >
              <Trash2 size={13} />
            </button>
          </div>
          {checks[c.name] && (
            <small className="cloud-status" role="status">
              {checks[c.name]}
            </small>
          )}
        </div>
      ))}
      <Row name="Your Codespaces" help="List the Codespaces on your GitHub account and add the ones to use.">
        <button
          onClick={async () => {
            setSpaceError("");
            try {
              setFound(await native<Space[]>("codespaces"));
            } catch (e) {
              setFound(null);
              setSpaceError(String(e).replace(/^Error: /, ""));
            }
          }}
        >
          <RefreshCw size={13} /> Find Codespaces
        </button>
      </Row>
      {spaceError && (
        <small className="cloud-status cloud-error" role="alert">
          {spaceError}
        </small>
      )}
      {found && (
        <div className="cloud-found">
          {found.length === 0 && <small className="muted">No Codespaces yet. Create one on github.com.</small>}
          {found
            .filter((f) => !spaces.some((c) => c.name === f.name))
            .map((f) => (
              <button
                key={f.name}
                className="plain"
                onClick={() =>
                  patch({ cloudSpaces: [...spaces, { name: f.name, label: f.label, repository: f.repository }] })
                }
              >
                <Plus size={12} /> {f.label} <small className="muted">{f.repository + " · " + f.state}</small>
              </button>
            ))}
        </div>
      )}
    </>
  );
}
