import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { Thread } from "./model";

/** One limit in the popover: a name, when it resets and how full it is. */
export type UsageLimit = {
  label: string;
  detail?: string;
  /** 0–100; leave out for a line with nothing to fill. */
  pct?: number;
  action?: { label: string; run: () => void };
};

const startOfDay = (now: number) => {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Tokens and dollars spent on replies since midnight, across every conversation. */
export function spentToday(threads: Thread[], now = Date.now()) {
  const since = startOfDay(now);
  let tokens = 0;
  let usd = 0;
  for (const t of threads)
    for (const m of t.messages) {
      if (m.role !== "assistant" || (m.at ?? t.at) < since) continue;
      if (m.usage) tokens += m.usage.last.totalTokens;
      else if (m.cost) tokens += (m.cost.input ?? 0) + (m.cost.output ?? 0);
      usd += m.cost?.usd ?? 0;
    }
  return { tokens, usd };
}

/** "Resets 12:00 AM": when today's counters start again. */
/** Claude's plan rows: "5-hour limit · Resets at 7:10 AM" and "Weekly · all models · Resets Fri 4:30 AM". */
export function planLimitRows(
  windows: Record<string, { utilization?: number; resetsAt?: number }>,
  now = Date.now(),
): UsageLimit[] {
  const names: Record<string, string> = {
    five_hour: "5-hour limit",
    seven_day: "Weekly · all models",
    seven_day_opus: "Weekly · Opus",
    seven_day_sonnet: "Weekly · Sonnet",
  };
  const resets = (sec?: number) => {
    if (!sec) return undefined;
    const d = new Date(sec * 1000);
    if (d.getTime() <= now) return undefined;
    const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    const sameDay = new Date(now).toDateString() === d.toDateString();
    return "Resets " + (sameDay ? "at " + time : d.toLocaleDateString("en-US", { weekday: "short" }) + " " + time);
  };
  return Object.entries(windows)
    .filter(([k]) => names[k])
    .sort(([a], [b]) => Object.keys(names).indexOf(a) - Object.keys(names).indexOf(b))
    .map(([k, w]) => {
      // Once a window has reset, it starts again from nothing.
      const over = !!w.resetsAt && w.resetsAt * 1000 <= now;
      return { label: names[k], detail: resets(w.resetsAt), pct: over ? 0 : (w.utilization ?? 0) * 100 };
    });
}
export const midnight = (now = Date.now()) =>
  new Date(startOfDay(now) + 86_400_000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** "12.4K", "1.2M": short token counts. */
export const tokens = (n: number) =>
  n < 1000 ? String(n) : n < 1e6 ? (n / 1000).toFixed(n < 1e4 ? 1 : 0) + "K" : (n / 1e6).toFixed(1) + "M";

const level = (pct: number) => (pct >= 90 ? " full" : pct >= 75 ? " high" : "");

/** The ring by your name, filled as far as the fullest limit; a click shows them all, like Claude's. */
export function UsageRing({ limits, title, seeAll }: { limits: UsageLimit[]; title: string; seeAll: () => void }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; bottom: number }>({ left: 8, bottom: 56 });
  const fullest = Math.max(0, ...limits.map((l) => l.pct ?? 0));
  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const r = button.current.getBoundingClientRect();
    const width = Math.min(380, window.innerWidth - 16);
    setPlace({
      left: Math.max(8, Math.min(r.right - width + 40, window.innerWidth - width - 8)),
      bottom: window.innerHeight - r.top + 8,
    });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const away = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key, true);
    };
  }, [open]);
  const r = 7;
  const around = 2 * Math.PI * r;
  return (
    <>
      <button
        ref={button}
        className={"usage-ring" + level(fullest)}
        aria-label={`Usage limits, ${Math.round(fullest)}% used`}
        title="Usage limits"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <svg viewBox="0 0 18 18" aria-hidden>
          <circle cx="9" cy="9" r={r} className="track" />
          <circle
            cx="9"
            cy="9"
            r={r}
            className="fill"
            strokeDasharray={around}
            strokeDashoffset={around * (1 - Math.min(100, fullest) / 100)}
          />
        </svg>
      </button>
      {open && (
        <div
          ref={panel}
          className="usage-pop"
          role="dialog"
          aria-label="Usage limits"
          tabIndex={-1}
          style={{ left: place.left, bottom: place.bottom }}
        >
          <header>
            <span>{title}</span>
            <button
              className="link"
              onClick={() => {
                setOpen(false);
                seeAll();
              }}
            >
              See all <ArrowRight />
            </button>
          </header>
          {limits.map((l) => (
            <div key={l.label} className="usage-limit">
              <div className="usage-line">
                <strong>{l.label}</strong>
                <span>
                  {l.detail}
                  {l.pct != null && <b>{Math.round(l.pct)}%</b>}
                  {l.action && (
                    <button
                      className="link"
                      onClick={() => {
                        setOpen(false);
                        l.action!.run();
                      }}
                    >
                      {l.action.label}
                    </button>
                  )}
                </span>
              </div>
              {l.pct != null && (
                <div
                  className={"usage-bar" + level(l.pct)}
                  role="progressbar"
                  aria-label={l.label}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(l.pct)}
                >
                  <i style={{ width: Math.min(100, Math.max(l.pct > 0 ? 2 : 0, l.pct)) + "%" }} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** Settings → Usage, like Claude's: each limit with when it resets, a bar and how much is used. */
export function UsageSettings({ title, limits }: { title: string; limits: UsageLimit[] }) {
  return (
    <section className="usage-settings" aria-label={title}>
      <h3>{title}</h3>
      {limits.map((l) => (
        <div key={l.label} className="usage-settings-row">
          <div className="usage-settings-name">
            <strong>{l.label}</strong>
            {l.detail && <small>{l.detail}</small>}
          </div>
          {l.pct != null ? (
            <>
              <div
                className={"usage-bar" + level(l.pct)}
                role="progressbar"
                aria-label={l.label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(l.pct)}
              >
                <i style={{ width: Math.min(100, Math.max(l.pct > 0 ? 2 : 0, l.pct)) + "%" }} />
              </div>
              <span className="usage-settings-pct">{Math.round(l.pct)}% used</span>
            </>
          ) : l.action ? (
            <button className="usage-settings-action" onClick={l.action.run}>
              {l.action.label}
            </button>
          ) : null}
        </div>
      ))}
    </section>
  );
}
