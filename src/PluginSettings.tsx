import { useEffect, useState } from "react";
import { MoreHorizontal, Search, Sparkles } from "lucide-react";
import { ConnectorLogo } from "./Connectors";
import type { Server, Skill } from "./model";

/** Claude's plug mark, as in the sidebar. */
export function PlugMark() {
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
    >
      <path d="m3 21 3.6-3.6" />
      <path d="M6.2 17.8a4.2 4.2 0 0 1 0-5.9L9 9.1l5.9 5.9-2.8 2.8a4.2 4.2 0 0 1-5.9 0Z" />
      <path d="m12.5 6.6 2.9-2.9" />
      <path d="m17.4 11.5 2.9-2.9" />
      <path d="m8 8.1 7.9 7.9" />
    </svg>
  );
}

type Kind = "All" | "Connectors" | "Skills";

/** What a connector is, in Claude's words. */
const serverKind = (v: Server) => (v.extension ? "Desktop extension" : v.url ? "Connector" : "Local MCP server");

/**
 * Settings → Plugins, like Claude's: filter your plugins, narrow to connectors
 * or skills, and manage each active one from its ··· menu.
 */
export function PluginSettings({
  servers,
  skills,
  disconnect,
  removeSkill,
  browse,
}: {
  servers: Server[];
  skills: Skill[];
  disconnect?: (v: Server) => void;
  removeSkill?: (id: string) => void;
  browse?: () => void;
}) {
  const [kind, setKind] = useState<Kind>("All");
  const [filter, setFilter] = useState("");
  const [menu, setMenu] = useState<string | null>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (!(e.target as Element).closest?.(".plugin-settings-menu, .plugin-settings-more")) setMenu(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setMenu(null);
      }
    };
    document.addEventListener("pointerdown", close);
    window.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", key, true);
    };
  }, [menu]);
  const q = filter.trim().toLowerCase();
  const match = (name: string) => !q || name.toLowerCase().includes(q);
  const shownServers =
    kind === "Skills" ? [] : servers.filter((v) => match(v.name)).sort((a, b) => a.name.localeCompare(b.name));
  const shownSkills =
    kind === "Connectors" ? [] : skills.filter((v) => match(v.name)).sort((a, b) => a.name.localeCompare(b.name));
  const more = (id: string, name: string, action: string, run: () => void) => (
    <span className="plugin-settings-end">
      <button
        type="button"
        className="plugin-settings-more"
        aria-label={"More for " + name}
        aria-haspopup="menu"
        aria-expanded={menu === id}
        onClick={() => setMenu((m) => (m === id ? null : id))}
      >
        <MoreHorizontal size={16} />
      </button>
      {menu === id && (
        <div className="plugin-settings-menu" role="menu" aria-label={name}>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenu(null);
              run();
            }}
          >
            {action}
          </button>
        </div>
      )}
    </span>
  );
  return (
    <div className="plugin-settings">
      <div className="plugin-settings-bar">
        <label className="plugin-settings-filter">
          <Search size={15} />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter your plugins"
            aria-label="Filter your plugins"
          />
        </label>
        <div className="plugin-settings-kinds" role="tablist" aria-label="Plugin kind">
          {(["All", "Connectors", "Skills"] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)}>
              {k}
            </button>
          ))}
        </div>
      </div>
      <h3 className="plugin-settings-title">Active</h3>
      {kind !== "Skills" && (
        <section aria-label="Connectors">
          <div className="plugin-settings-group">Connectors</div>
          {shownServers.map((v) => (
            <div className="plugin-settings-row" key={v.id}>
              <ConnectorLogo server={v} size={26} />
              <span className="plugin-settings-name">
                <strong>{v.name}</strong>
                <small>{serverKind(v)}</small>
              </span>
              {disconnect && more(v.id, v.name, v.url ? "Disconnect" : "Remove", () => disconnect(v))}
            </div>
          ))}
          {!shownServers.length && (
            <p className="plugin-settings-empty">
              {q ? "No connectors match." : "No connectors yet."}
              {!q && browse && (
                <button type="button" onClick={browse}>
                  Browse plugins
                </button>
              )}
            </p>
          )}
        </section>
      )}
      {kind !== "Connectors" && (
        <section aria-label="Skills">
          <div className="plugin-settings-group">Skills</div>
          {shownSkills.map((v) => (
            <div className="plugin-settings-row" key={v.id}>
              <span className="plugin-logo plugin-mark" style={{ width: 26, height: 26 }}>
                <Sparkles size={14} />
              </span>
              <span className="plugin-settings-name">
                <strong>{v.name}</strong>
                <small>Skill · Saved in Ditto</small>
              </span>
              {removeSkill && more(v.id, v.name, "Remove", () => removeSkill(v.id))}
            </div>
          ))}
          {!shownSkills.length && <p className="plugin-settings-empty">{q ? "No skills match." : "No skills yet."}</p>}
        </section>
      )}
    </div>
  );
}
