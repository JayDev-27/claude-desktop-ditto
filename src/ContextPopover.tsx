import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type ContextPart = { label: string; tokens: number };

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
  parts,
  autoCompact,
  details,
  close,
}: {
  anchor: DOMRect;
  used: number;
  total: number;
  parts: ContextPart[];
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
        <li className="free">
          <i />
          Free space
          <span>{short(free)}</span>
          <span>{share(free)}</span>
        </li>
      </ul>
      <button className="context-popover-more" onClick={details}>
        Session usage details
      </button>
    </div>,
    document.body,
  );
}
