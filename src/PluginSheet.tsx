import { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  FlaskConical,
  ListChecks,
  Loader2,
  Palette,
  Pause,
  Play,
  Search,
  Shuffle,
  TrendingUp,
  Unplug,
  X,
  type LucideIcon,
} from "lucide-react";
import { connectorDirectory, type DirectoryEntry } from "./connectorDirectory";
import { ConnectorLogo } from "./Connectors";
import type { Server } from "./model";

/** Claude Duet's tab names for Ditto's directory categories. */
const categoryNames: Record<DirectoryEntry["category"], string> = {
  Work: "Work & tasks",
  Developer: "Engineering",
  Design: "Design & media",
  Data: "Data",
  Business: "Business & finance",
  Research: "Research",
};

/** Like Duet's category chips, each category leads with a small line icon. */
const categoryIcons: Record<DirectoryEntry["category"], LucideIcon> = {
  Work: ListChecks,
  Developer: Code2,
  Design: Palette,
  Data: BarChart3,
  Business: TrendingUp,
  Research: FlaskConical,
};

/**
 * Claude Duet's Plugins sheet: drifting rows of apps, category tabs, a few
 * hand-picked shelves with Connect buttons, and a floating search bar.
 * It connects through the same directory as the Plugins page.
 */
export default function PluginSheet({
  servers,
  connect,
  disconnect,
  close,
}: {
  servers: Server[];
  connect: (e: DirectoryEntry) => Promise<boolean>;
  disconnect: (v: Server) => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"" | "connected" | DirectoryEntry["category"]>("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [paused, setPaused] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  const [seed, setSeed] = useState(0);
  // Which connected app has its small menu open (Disconnect).
  const [menuFor, setMenuFor] = useState<string | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);
  const connected = servers.filter((v) => v.enabled !== false);
  const serverFor = (e: DirectoryEntry) => servers.find((v) => v.url === e.url);
  // "✓ Connected" opens a small menu to disconnect the app.
  const status = (v: Server) => (
    <div className="plugin-sheet-status">
      <button
        className="plugin-sheet-on"
        aria-label={v.name + " is connected"}
        aria-haspopup="menu"
        aria-expanded={menuFor === v.id}
        onClick={() => setMenuFor((m) => (m === v.id ? null : v.id))}
      >
        <Check /> Connected
        <ChevronDown className="plugin-sheet-caret" />
      </button>
      {menuFor === v.id && (
        <div className="plugin-sheet-menu" role="menu" aria-label={v.name}>
          <button
            role="menuitem"
            onClick={() => {
              setMenuFor(null);
              disconnect(v);
            }}
          >
            <Unplug />
            Disconnect
          </button>
        </div>
      )}
    </div>
  );
  // Three drifting rows, reshuffled by the shuffle button.
  const rows = useMemo(() => {
    const all = [...connectorDirectory];
    for (let i = all.length - 1; seed && i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    const per = Math.ceil(all.length / 3);
    return [0, 1, 2].map((r) => all.slice(r * per, r * per + per));
  }, [seed]);
  const categories = [...new Set(connectorDirectory.map((e) => e.category))];
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = connectorDirectory.filter((e) =>
    words.every((w) => (e.name + " " + e.description + " " + categoryNames[e.category]).toLowerCase().includes(w)),
  );
  const add = async (e: DirectoryEntry) => {
    setBusy((v) => [...v, e.url]);
    try {
      await connect(e);
    } finally {
      setBusy((v) => v.filter((u) => u !== e.url));
    }
  };
  const row = (e: DirectoryEntry) => (
    <li key={e.url} className="plugin-sheet-item">
      <ConnectorLogo server={e} size={44} />
      <div>
        <strong>{e.name}</strong>
        <small>{e.description}</small>
      </div>
      {serverFor(e) ? (
        status(serverFor(e)!)
      ) : (
        <button aria-label={"Connect " + e.name} disabled={busy.includes(e.url)} onClick={() => void add(e)}>
          {busy.includes(e.url) ? <Loader2 className="spin" /> : "Connect"}
        </button>
      )}
    </li>
  );
  const shelf = (id: string, title: string, list: DirectoryEntry[], more?: () => void) =>
    !hidden.includes(id) &&
    list.length > 0 && (
      <section className="plugin-sheet-shelf" aria-label={title}>
        <div className="plugin-sheet-shelf-head">
          <h3>
            {more ? (
              <button onClick={more}>
                {title}
                <ChevronRight />
              </button>
            ) : (
              title
            )}
          </h3>
          <button className="plugin-sheet-hide" onClick={() => setHidden((v) => [...v, id])}>
            Hide
          </button>
        </div>
        <ul>{list.map(row)}</ul>
      </section>
    );
  return (
    <dialog
      ref={ref}
      className="plugin-sheet"
      aria-label="Plugins"
      onCancel={(e) => {
        e.preventDefault();
        if (menuFor) setMenuFor(null);
        else if (query) setQuery("");
        else close();
      }}
      onClick={(e) => {
        if (menuFor && !(e.target as Element).closest?.(".plugin-sheet-status")) setMenuFor(null);
        if (e.target === ref.current) close();
      }}
    >
      <div className="plugin-sheet-body">
        <div className="plugin-sheet-top">
          <button className="plugin-sheet-close" aria-label="Close plugins" onClick={close}>
            <X />
          </button>
          <button className="plugin-sheet-count" onClick={() => setTab("connected")}>
            {connected.slice(0, 3).map((v) => (
              <ConnectorLogo key={v.id} server={v} size={18} />
            ))}
            {connected.length} connected
          </button>
        </div>
        <div className="plugin-sheet-title">
          <h2>Plugins</h2>
          <div className="plugin-sheet-motion" role="group" aria-label="Moving apps">
            <button
              aria-label={paused ? "Play" : "Pause"}
              title={paused ? "Play" : "Pause"}
              onClick={() => setPaused((v) => !v)}
            >
              {paused ? <Play /> : <Pause />}
            </button>
            <button aria-label="Shuffle" title="Shuffle" onClick={() => setSeed((v) => v + 1)}>
              <Shuffle />
            </button>
          </div>
        </div>
        <div className={"plugin-marquee" + (paused ? " paused" : "")} aria-hidden="true">
          {rows.map((list, r) => (
            <div key={r} className={"plugin-marquee-row" + (r % 2 ? " reverse" : "")}>
              {/* Twice over, so the row loops without a seam. Like Duet's, a category
                  chip with a few of its apps' logos sits among the apps. */}
              {[0, 1].map((pass) =>
                list.flatMap((e, i) => {
                  const app = (
                    <button key={pass + e.url} tabIndex={-1} onClick={() => setQuery(e.name)}>
                      <ConnectorLogo server={e} size={24} />
                      {e.name}
                    </button>
                  );
                  if (i % 5 !== 2) return [app];
                  const c = categories[(r * 2 + Math.floor(i / 5)) % categories.length];
                  return [
                    <button
                      key={pass + "cat" + i}
                      className="plugin-marquee-category"
                      tabIndex={-1}
                      onClick={() => {
                        setQuery("");
                        setTab(c);
                      }}
                    >
                      {(() => {
                        const Icon = categoryIcons[c];
                        return <Icon className="plugin-marquee-icon" aria-hidden="true" />;
                      })()}
                      {categoryNames[c]}
                      <span>
                        {connectorDirectory
                          .filter((v) => v.category === c)
                          .slice(0, 3)
                          .map((v) => (
                            <ConnectorLogo key={v.url} server={v} size={16} />
                          ))}
                      </span>
                    </button>,
                    app,
                  ];
                }),
              )}
            </div>
          ))}
        </div>
        <div className="plugin-sheet-tabs" role="tablist" aria-label="Plugin categories">
          {(["", "connected", ...categories] as const).map((c) => (
            <button
              key={c || "all"}
              role="tab"
              aria-selected={!query && tab === c}
              onClick={() => {
                setQuery("");
                setTab(c);
              }}
            >
              {c === "" ? "All" : c === "connected" ? "Connected" : categoryNames[c]}
            </button>
          ))}
        </div>
        <div className="plugin-sheet-list">
          {query ? (
            <section className="plugin-sheet-shelf" aria-label="Results">
              <ul>{matches.map(row)}</ul>
              {!matches.length && <p className="muted">No plugins match “{query}”.</p>}
            </section>
          ) : tab === "connected" ? (
            <section className="plugin-sheet-shelf" aria-label="Connected">
              {connected.length ? (
                <ul>
                  {connected.map((v) => (
                    <li key={v.id} className="plugin-sheet-item">
                      <ConnectorLogo server={v} size={44} />
                      <div>
                        <strong>{v.name}</strong>
                        <small>{v.url ? new URL(v.url).hostname : [v.command, ...v.args].join(" ")}</small>
                      </div>
                      {status(v)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Nothing is connected yet. Pick an app below or search for one.</p>
              )}
            </section>
          ) : tab ? (
            <section className="plugin-sheet-shelf" aria-label={categoryNames[tab]}>
              <ul>{connectorDirectory.filter((e) => e.category === tab).map(row)}</ul>
            </section>
          ) : (
            <>
              {shelf(
                "engineers",
                "Popular with engineers",
                connectorDirectory.filter((e) => e.category === "Developer").slice(0, 6),
                () => setTab("Developer"),
              )}
              <p className="plugin-sheet-note">
                Connectors are shared across Ditto. Connecting or disconnecting one here does the same in Chat and Code.
              </p>
              {shelf(
                "most-used",
                "Most used",
                connectorDirectory.filter((e) => e.category === "Work").slice(0, 6),
                () => setTab("Work"),
              )}
              {shelf(
                "more",
                "More to explore",
                connectorDirectory.filter((e) => !["Developer", "Work"].includes(e.category)),
              )}
            </>
          )}
        </div>
        <label className="plugin-sheet-search">
          <Search />
          <input
            aria-label="Search plugins"
            placeholder={`Search ${connectorDirectory.length} plugins`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
    </dialog>
  );
}
