import { useEffect, useMemo, useState } from "react";
import { BookOpen, Check, ExternalLink, Loader2, Plus, RefreshCw, Search } from "lucide-react";
import { native } from "./bridge";
import { Modal } from "./UI";
import PluginLogo from "./PluginLogo";

export type MarketPlugin = {
  id: string;
  tool: "claude" | "codex";
  marketplace: string;
  name: string;
  description: string;
  category: string;
  developer: string;
  homepage?: string | null;
  brandColor?: string | null;
  logo?: string | null;
  installed: boolean;
};
export type MarketSkill = {
  id: string;
  name: string;
  description: string;
  plugin: string;
  tool: "claude" | "codex";
  marketplace: string;
};
type Market = { plugins: MarketPlugin[]; skills: MarketSkill[]; marketplaces: { tool: string; name: string }[] };

// Reading every catalog takes a moment, so the page keeps it while Ditto is open.
let cached: Market | null = null;
const toolName = { claude: "Claude Code", codex: "Codex" };
const PAGE = 60;
const title = (s: string) => (s ? s[0].toUpperCase() + s.slice(1).replace(/[-_]/g, " ") : "Other");

/** Browse and install plugins (and add skills) from the marketplaces Claude Code
 * and Codex keep on this Mac, like Claude's directory and ChatGPT's plugin page. */
export function Marketplace({
  kind,
  notify,
  installed,
  addSkill,
  changed,
}: {
  kind: "plugins" | "skills";
  notify: (v: string) => void;
  /** Names of skills already in Ditto. */
  installed: string[];
  addSkill: (name: string, content: string) => void;
  /** After an install or removal, so installed lists can reload. */
  changed: () => void;
}) {
  const [market, setMarket] = useState<Market | null>(cached),
    [problem, setProblem] = useState(""),
    [query, setQuery] = useState(""),
    [tool, setTool] = useState<"all" | "claude" | "codex">("all"),
    [category, setCategory] = useState(""),
    [shown, setShown] = useState(PAGE),
    [busy, setBusy] = useState(""),
    [confirm, setConfirm] = useState<MarketPlugin | null>(null),
    [refreshing, setRefreshing] = useState(false);
  const load = () =>
    native<Market>("plugin_market")
      .then((v) => {
        cached = v;
        setMarket(v);
        setProblem("");
      })
      .catch((e) => setProblem(String(e)));
  useEffect(() => {
    if (!cached) void load();
  }, []);
  useEffect(() => setShown(PAGE), [query, tool, category, kind]);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (...fields: string[]) => {
    const text = fields.join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  };
  const plugins = useMemo(
    () =>
      (market?.plugins ?? []).filter(
        (p) =>
          (tool === "all" || p.tool === tool) &&
          (!category || title(p.category) === category) &&
          hit(p.name, p.description, p.developer, p.category),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [market, tool, category, query],
  );
  const skills = useMemo(
    () =>
      (market?.skills ?? []).filter((v) => (tool === "all" || v.tool === tool) && hit(v.name, v.description, v.plugin)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [market, tool, query],
  );
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of market?.plugins ?? [])
      if (tool === "all" || p.tool === tool) counts.set(title(p.category), (counts.get(title(p.category)) ?? 0) + 1);
    // The biggest few, like a store's shelves; search finds the rest.
    return [...counts]
      .filter(([c]) => c !== "Other")
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([c]) => c);
  }, [market, tool]);

  const setInstalled = (id: string, value: boolean) => {
    setMarket((m) => {
      const next = m && { ...m, plugins: m.plugins.map((p) => (p.id === id ? { ...p, installed: value } : p)) };
      cached = next;
      return next;
    });
  };
  const install = async (p: MarketPlugin, value: boolean) => {
    setConfirm(null);
    setBusy(p.id);
    try {
      await native("market_plugin", { tool: p.tool, id: p.id, install: value });
      setInstalled(p.id, value);
      changed();
      notify(
        value
          ? `Installed ${p.name}. New ${toolName[p.tool]} sessions can use it.`
          : `Removed ${p.name} from ${toolName[p.tool]}.`,
      );
    } catch (e) {
      notify(`Couldn't ${value ? "install" : "remove"} ${p.name}: ${String(e)}`);
    } finally {
      setBusy("");
    }
  };
  const add = async (v: MarketSkill) => {
    setBusy(v.id);
    try {
      const content = await native<string>("market_skill", { path: v.id });
      addSkill(v.name, content);
      notify(`Added ${v.name} to your skills`);
    } catch (e) {
      notify(String(e));
    } finally {
      setBusy("");
    }
  };
  const refresh = async () => {
    setRefreshing(true);
    try {
      await native("refresh_market");
      await load();
      notify("Marketplaces are up to date");
    } catch (e) {
      notify("Couldn't refresh: " + String(e));
    } finally {
      setRefreshing(false);
    }
  };

  const total = kind === "plugins" ? plugins.length : skills.length;
  return (
    <section className="market" aria-label={kind === "plugins" ? "Plugin marketplace" : "Skill library"}>
      <div className="market-bar">
        <label className="market-search">
          <Search />
          <input
            aria-label={kind === "plugins" ? "Search plugins" : "Search skills"}
            placeholder={kind === "plugins" ? "Search plugins" : "Search skills"}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="segmented" role="group" aria-label="Made for">
          {(["all", "claude", "codex"] as const).map((t) => (
            <button
              key={t}
              aria-pressed={tool === t}
              onClick={() => {
                setTool(t);
                setCategory("");
              }}
            >
              {t === "all" ? "All" : toolName[t]}
            </button>
          ))}
        </div>
        <button className="market-refresh" disabled={refreshing} onClick={refresh} aria-label="Refresh marketplaces">
          <RefreshCw className={refreshing ? "spin" : ""} />
          Refresh
        </button>
      </div>
      {kind === "plugins" && categories.length > 1 && (
        <div className="market-chips" role="group" aria-label="Categories">
          {["", ...categories].map((c) => (
            <button key={c || "all"} aria-pressed={category === c} onClick={() => setCategory(c)}>
              {c || "All categories"}
            </button>
          ))}
        </div>
      )}
      {problem && <p className="notice">{problem}</p>}
      {!market && !problem && (
        <p className="muted market-loading">
          <Loader2 className="spin" /> Reading your marketplaces…
        </p>
      )}
      {market && !market.marketplaces.length && (
        <div className="empty">
          <BookOpen />
          <h3>No marketplaces yet</h3>
          <p>Install Claude Code or Codex. Their plugin marketplaces show up here.</p>
        </div>
      )}
      {market && !!market.marketplaces.length && (
        <p className="muted market-count">
          {total === 1 ? "1 " + (kind === "plugins" ? "plugin" : "skill") : total + " " + kind}
          {words.length ? " match “" + query.trim() + "”" : ""} · from{" "}
          {(() => {
            const n = market.marketplaces.filter((m) => tool === "all" || m.tool === tool).length;
            return n === 1 ? "1 marketplace" : n + " marketplaces";
          })()}
        </p>
      )}
      {kind === "plugins" && (
        <div className="market-grid">
          {plugins.slice(0, shown).map((p) => (
            <article className="market-card" key={p.id}>
              <div className="market-card-head">
                <PluginLogo
                  name={p.name}
                  logo={p.logo}
                  marketplace={
                    /anthropic/i.test(p.developer) || p.marketplace === "openai-bundled" ? p.marketplace : ""
                  }
                  developer={p.developer}
                  authorUrl={p.homepage}
                  brandColor={p.brandColor}
                  size={38}
                />
                <div>
                  <h3>{p.name}</h3>
                  <small>{[p.developer, toolName[p.tool]].filter(Boolean).join(" · ")}</small>
                </div>
              </div>
              <p>{p.description || "No description."}</p>
              <div className="market-card-foot">
                <small>{title(p.category)}</small>
                {p.homepage && /^https:\/\//.test(p.homepage) && (
                  <a href={p.homepage} target="_blank" rel="noreferrer" aria-label={"Open " + p.name + " website"}>
                    <ExternalLink />
                  </a>
                )}
                {p.installed ? (
                  <button
                    className="market-installed"
                    disabled={busy === p.id}
                    onClick={() => void install(p, false)}
                    aria-label={"Remove " + p.name}
                    title="Remove"
                  >
                    {busy === p.id ? <Loader2 className="spin" /> : <Check />}
                    {busy === p.id ? "Removing" : "Installed"}
                  </button>
                ) : (
                  <button
                    className="primary"
                    disabled={busy === p.id}
                    onClick={() => setConfirm(p)}
                    aria-label={"Install " + p.name}
                  >
                    {busy === p.id ? <Loader2 className="spin" /> : <Plus />}
                    {busy === p.id ? "Installing" : "Install"}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      {kind === "skills" && (
        <div className="market-grid">
          {skills.slice(0, shown).map((v) => {
            const have = installed.includes(v.name);
            return (
              <article className="market-card" key={v.id}>
                <div className="market-card-head">
                  <span className="market-skill-icon">
                    <BookOpen />
                  </span>
                  <div>
                    <h3>{v.name}</h3>
                    <small>
                      {v.plugin} · {toolName[v.tool]}
                    </small>
                  </div>
                </div>
                <p>{v.description || "No description."}</p>
                <div className="market-card-foot">
                  <small>Skill</small>
                  <button
                    className={have ? "market-installed" : "primary"}
                    disabled={have || busy === v.id}
                    onClick={() => void add(v)}
                    aria-label={(have ? "Added " : "Add ") + v.name}
                  >
                    {have ? <Check /> : busy === v.id ? <Loader2 className="spin" /> : <Plus />}
                    {have ? "Added" : "Add"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {total > shown && (
        <button className="market-more" onClick={() => setShown((n) => n + PAGE)}>
          Show more ({total - shown} left)
        </button>
      )}
      {confirm && (
        <Modal title={"Install " + confirm.name + "?"} close={() => setConfirm(null)}>
          <div className="form">
            <p>
              {confirm.name}
              {confirm.developer ? " by " + confirm.developer : ""} installs into {toolName[confirm.tool]} from the{" "}
              <strong>{confirm.marketplace}</strong> marketplace, using {toolName[confirm.tool]}'s own installer.
            </p>
            <small>
              Plugins can add skills, commands, hooks and MCP servers that run on your Mac. Install only ones you trust.
            </small>
            <div className="actions">
              <button onClick={() => setConfirm(null)}>Cancel</button>
              <button className="primary" onClick={() => void install(confirm, true)}>
                Install
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
