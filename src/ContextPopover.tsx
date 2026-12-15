import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight } from "lucide-react";

export type ContextPart = { label: string; tokens: number };
/** Claude Code's own `/context` report: every category and the lists behind them. */
export type ContextReport = {
  used: number;
  total: number;
  categories: ContextPart[];
  lists: { title: string; items: { name: string; detail?: string | null; tokens: number }[] }[];
};
/** Space Claude Code holds back or loads on demand: shown apart, as in Claude Code. */
const reserved = (label: string) => /^(free space|autocompact buffer)$/i.test(label);
const deferred = (label: string) => /\(deferred\)/i.test(label);

const short = (n: number) =>
  n >= 1_000_000
    ? (n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0).replace(/\.0$/, "") + "M"
    : n >= 1000
      ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "K"
      : String(n);

/**
 * Claude Code's Context popover, opened from the ring beside the composer:
 * how full the window is, a split bar, Auto-compact and what fills it.
 */
export function ContextPopover({
  anchor,
  used,
  total,
  parts: estimated,
  report,
  autoCompact,
  details,
  close,
}: {
  anchor: DOMRect;
  used: number;
  total: number;
  parts: ContextPart[];
  /** When Claude Code reported its context, its categories replace Ditto's estimate. */
  report?: ContextReport | null;
  autoCompact?: { at: number; set: (at: number) => void };
  details: () => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, bottom: 0 });
  useLayoutEffect(() => {
    const w = ref.current?.offsetWidth ?? 300;
    setPos({
      left: Math.max(8, Math.min(anchor.right - w, window.innerWidth - w - 8)),
      bottom: window.innerHeight - anchor.top + 8,
    });
  }, [anchor]);
  useEffect(() => {
    ref.current?.focus();
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && close();
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    // Wait a tick so the click that opened it doesn't close it.
    const t = setTimeout(() => document.addEventListener("pointerdown", down), 0);
    document.addEventListener("keydown", key);
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [close]);
  const [open, setOpen] = useState<string | null>(null);
  if (report?.total) {
    used = report.used;
    total = report.total;
  }
  const parts = report?.total
    ? report.categories.filter((p) => !reserved(p.label) && !deferred(p.label) && p.tokens > 0)
    : estimated;
  const held = report?.total ? report.categories.filter((p) => reserved(p.label)) : [];
  const later = report?.total ? report.categories.filter((p) => deferred(p.label)) : [];
  const pct = Math.min(100, Math.round((used / total) * 100));
  const free = Math.max(0, total - used);
  const share = (n: number) => ((n / total) * 100).toFixed(1) + "%";
  return createPortal(
    <div
      ref={ref}
      className="context-popover"
      role="dialog"
      aria-label="Context"
      tabIndex={-1}
      style={{ left: pos.left, bottom: pos.bottom }}
    >
      <div className="context-popover-head">Context</div>
      <div className="context-popover-total">
        <strong>{pct}% used</strong>
        <span>
          {short(used)} / {short(total)}
        </span>
      </div>
      <div
        className="context-popover-bar"
        role="meter"
        aria-label="Context used"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={used}
      >
        {(parts.length ? parts : [{ label: "Used", tokens: used }]).map((p, i) => (
          <i key={p.label} className={"part-" + i} style={{ width: Math.min(100, (p.tokens / total) * 100) + "%" }} />
        ))}
      </div>
      {autoCompact && (
        <div className="context-popover-compact">
          <label>
            Auto-compact at
            <select
              aria-label="Auto-compact at"
              value={autoCompact.at}
              onChange={(e) => autoCompact.set(Number(e.target.value))}
            >
              <option value={0}>Off</option>
              <option value={75}>75%</option>
              <option value={90}>90%</option>
            </select>
          </label>
          <small>Lower uses less of your limit. Claude summarizes older messages sooner.</small>
        </div>
      )}
      <ul className="context-popover-parts" aria-label="Context breakdown">
        {parts.map((p, i) => (
          <li key={p.label}>
            <i className={"part-" + i} />
            {p.label}
            <span>{short(p.tokens)}</span>
            <span>{share(p.tokens)}</span>
          </li>
        ))}
        {report?.total ? (
          <>
            {held.map((p, n) => (
              <li key={p.label} className={"free" + (n === 0 ? " gap" : "")}>
                <i />
                {p.label}
                <span>{short(p.tokens)}</span>
                <span>{share(p.tokens)}</span>
              </li>
            ))}
            {later.map((p, n) => (
              <li key={p.label} className={"free" + (n === 0 ? " gap" : "")}>
                <i />
                {p.label}
                <span>{short(p.tokens)}</span>
                <span>—</span>
              </li>
            ))}
          </>
        ) : (
          <li className="free">
            <i />
            Free space
            <span>{short(free)}</span>
            <span>{share(free)}</span>
          </li>
        )}
      </ul>
      {!!report?.lists.length && (
        // Claude Code's lists under the breakdown: MCP tools, Skills … each opens to its items.
        <ul className="context-popover-lists" aria-label="Context details">
          {report.lists.map((l) => (
            <li key={l.title}>
              <button aria-expanded={open === l.title} onClick={() => setOpen((v) => (v === l.title ? null : l.title))}>
                <ChevronRight className="chev" />
                {l.title}
                <span>{l.items.length}</span>
              </button>
              {open === l.title && (
                <ul aria-label={l.title}>
                  {l.items.map((it) => (
                    <li key={it.name + (it.detail ?? "")} title={it.detail ?? undefined}>
                      <span className="name">{it.name}</span>
                      <span>{short(it.tokens)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      <button className="context-popover-more" onClick={details}>
        Session usage details
      </button>
    </div>,
    document.body,
  );
}
