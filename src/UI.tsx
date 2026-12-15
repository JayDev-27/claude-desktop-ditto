import { useEffect, useRef, useState, type ReactNode } from "react";
import { X, Check } from "lucide-react";
import brand from "./brand.json";
export function Mark({ size = 23 }: { size?: number }) {
  return (
    <svg className="mark" aria-hidden="true" width={size} height={size} viewBox={brand.viewBox} fill="currentColor">
      {brand.columns.flatMap((x) => brand.rows.map((y) => <rect key={x + "," + y} x={x} y={y} {...brand.tile} />))}
    </svg>
  );
}
/**
 * The Ditto mark while a reply is in progress. Like Claude's spark, it keeps
 * changing: the four tiles orbit, swap corners, pulse, ripple and fold, with a
 * different motion every couple of seconds. Thinking and writing each have
 * their own set.
 */
const motions = {
  thinking: ["orbit", "swap", "pulse", "fold", "spin"],
  writing: ["ripple", "hop", "breathe", "swap", "orbit"],
} as const;
export function LiveMark({ size = 22, phase = "writing" }: { size?: number; phase?: keyof typeof motions }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    const t = window.setInterval(() => setN((v) => v + 1), 2400);
    return () => clearInterval(t);
  }, [phase]);
  const set = motions[phase];
  const motion = set[n % set.length];
  return (
    <svg
      className={"mark mark-live m-" + motion}
      data-motion={motion}
      role="img"
      aria-label={phase === "thinking" ? "Thinking" : "Writing"}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="currentColor"
    >
      <g className="tiles" key={motion}>
        {[
          [4, 6],
          [17, 6],
          [17, 18],
          [4, 18],
        ].map(([x, y], i) => (
          <rect key={i} className={"t t" + (i + 1)} x={x} y={y} width="11" height="8" rx="4" />
        ))}
      </g>
    </svg>
  );
}
/** Claude Code's spinner words, shown while a turn works. */
const verbs = [
  "Thinking",
  "Pondering",
  "Cogitating",
  "Considering",
  "Deliberating",
  "Ruminating",
  "Mulling",
  "Musing",
  "Percolating",
  "Brewing",
  "Simmering",
  "Marinating",
  "Crafting",
  "Forging",
  "Synthesizing",
  "Computing",
  "Processing",
  "Working",
  "Noodling",
  "Puzzling",
  "Conjuring",
  "Hatching",
  "Churning",
  "Inferring",
];
function useTicker() {
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(start);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return Math.floor((now - start) / 1000);
}
export function Verb() {
  const secs = useTicker();
  const [pick] = useState(() => Math.floor(Math.random() * verbs.length));
  // A new word every few seconds, like the Claude Code spinner.
  return <>{verbs[(pick + Math.floor(secs / 4)) % verbs.length]}…</>;
}
/** How long a turn has run, as Claude shows it: "40s", "3m 5s", "1h 26m 39s". */
export function duration(secs: number) {
  const h = Math.floor(secs / 3600),
    m = Math.floor((secs % 3600) / 60),
    s = secs % 60;
  return h ? `${h}h ${m}m ${s}s` : m ? `${m}m ${s}s` : `${s}s`;
}
/** The time beside the working line, like Claude's. */
export function Elapsed() {
  const secs = useTicker();
  return <small className="verb-meta">{duration(secs)}</small>;
}
/** Claude Code's working spinner: four dots that swap with their opposite pair, then line up and bounce. */
export function DotSpinner() {
  return (
    <svg className="dot-spinner" role="img" aria-label="Working" width="18" height="18" viewBox="0 0 20 20">
      <g className="ring">
        {[
          [6, 6],
          [14, 6],
          [14, 14],
          [6, 14],
        ].map(([cx, cy], i) => (
          <circle key={i} className={"d d" + (i + 1)} cx={cx} cy={cy} r="2.3" />
        ))}
      </g>
    </svg>
  );
}
/**
 * Reveal streamed text at a steady pace instead of in network-sized jumps,
 * like Claude: it types at least ~90 characters a second and speeds up to
 * clear any backlog within about a quarter second, then finishes smoothly
 * after the stream ends.
 */
export function useSmoothText(target: string, live: boolean) {
  // A reply that mounts mid-stream (often with its first chunk) types in from
  // the start; a finished one shows in full.
  const [n, setN] = useState(live ? 0 : target.length);
  const shown = useRef(live ? 0 : target.length);
  const latest = useRef(target);
  latest.current = target;
  useEffect(() => {
    if (
      document.documentElement.dataset.motion === "reduce" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      shown.current = target.length;
      setN(target.length);
      return;
    }
    if (shown.current > target.length) shown.current = live ? 0 : target.length;
    if (!live && shown.current >= target.length) {
      setN(target.length);
      return;
    }
    // Timers, not animation frames: frames stop while the window is hidden or
    // on another Space, which left replies cut off mid-word.
    let timer = 0,
      last = performance.now();
    const tick = () => {
      const now = performance.now();
      const t = latest.current;
      if (document.hidden) {
        shown.current = t.length;
        setN(t.length);
        return;
      }
      const dt = Math.min(64, now - last);
      last = now;
      const backlog = t.length - shown.current;
      if (backlog <= 0) {
        shown.current = t.length;
        setN(t.length);
        return;
      }
      const speed = Math.max(90, backlog * 4);
      shown.current = Math.min(t.length, shown.current + Math.max(1, Math.round((speed * dt) / 1000)));
      setN(shown.current);
      timer = window.setTimeout(tick, 16);
    };
    timer = window.setTimeout(tick, 16);
    const show = () => document.hidden && tick();
    document.addEventListener("visibilitychange", show);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", show);
    };
  }, [target, live]);
  return target.slice(0, n);
}
export function Smooth({
  text,
  live,
  children,
}: {
  text: string;
  live: boolean;
  children: (text: string) => ReactNode;
}) {
  return <>{children(useSmoothText(text, live))}</>;
}
/** A draggable column edge. Live width while dragging, saved on release. */
export function Divider({
  label,
  value,
  min,
  max,
  edge,
  reset = edge === "right" ? 260 : 320,
  onLive,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  edge: "left" | "right";
  reset?: number;
  onLive: (v: number | null) => void;
  onCommit: (v: number) => void;
}) {
  const start = useRef<{ x: number; w: number; v: number } | null>(null);
  const clamp = (v: number) => Math.round(Math.min(max, Math.max(min, v)));
  const cancel = () => {
    if (!start.current) return;
    start.current = null;
    document.body.classList.remove("resizing");
    onLive(null);
  };
  useEffect(
    () => () => {
      if (start.current) document.body.classList.remove("resizing");
    },
    [],
  );
  return (
    <div
      className={"col-divider " + edge}
      role="separator"
      aria-label={label}
      title="Drag to resize. Double-click to reset."
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, w: value, v: value };
        document.body.classList.add("resizing");
      }}
      onPointerMove={(e) => {
        const st = start.current;
        if (!st) return;
        const dx = e.clientX - st.x;
        st.v = clamp(st.w + (edge === "right" ? dx : -dx));
        onLive(st.v);
      }}
      onPointerUp={(e) => {
        const st = start.current;
        start.current = null;
        document.body.classList.remove("resizing");
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
        if (st) onCommit(st.v);
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onDoubleClick={() => onCommit(clamp(reset))}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const grow = (e.key === "ArrowRight") === (edge === "right");
        onCommit(clamp(value + (grow ? 8 : -8)));
      }}
    />
  );
}
export function IconButton({
  label,
  onClick,
  children,
  active = false,
  disabled = false,
  className = "",
}: {
  label: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={"iconbutton " + (active ? "selected " : "") + className}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
export function Modal({
  title,
  close,
  children,
  wide = false,
  confirm = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
  /** A yes-or-no question, like Claude's "Delete chat?": a title and buttons, no close button or divider. */
  confirm?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    // A button the dialog focused itself (autoFocus) keeps focus; otherwise
    // showModal would move it to the close button and draw its focus ring.
    const wanted = document.activeElement;
    if (el && !el.open) el.showModal();
    const marked = el?.querySelector<HTMLElement>("[data-autofocus]");
    if (marked) marked.focus();
    else if (el && wanted instanceof HTMLElement && el.contains(wanted)) wanted.focus();
    else if (el && document.activeElement?.closest(".modal-head")) el.focus();
    // A menu that opened this dialog hands focus back to its button as it
    // closes; bring it back inside on the next frame.
    const back = requestAnimationFrame(() => {
      if (!el || el.contains(document.activeElement)) return;
      if (marked) marked.focus();
      else if (wanted instanceof HTMLElement && el.contains(wanted)) wanted.focus();
      else el.focus();
    });
    return () => {
      cancelAnimationFrame(back);
      el?.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={"modal" + (wide ? " wide" : "") + (confirm ? " confirm" : "")}
      tabIndex={-1}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const b = ref.current!.getBoundingClientRect();
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close();
        }
      }}
    >
      {confirm ? (
        <h2 className="modal-title">{title}</h2>
      ) : (
        <div className="modal-head">
          <strong>{title}</strong>
          <IconButton label="Close dialog" onClick={close}>
            <X />
          </IconButton>
        </div>
      )}
      {children}
    </dialog>
  );
}
export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      className={"toggle " + (value ? "on" : "")}
      role="switch"
      aria-checked={value}
      aria-label={label}
      onClick={() => onChange(!value)}
    >
      <i />
    </button>
  );
}
export function Row({
  name,
  help,
  badge,
  children,
}: {
  name: string;
  help?: string;
  /** A small tag after the name, like Claude's "Local only". */
  badge?: string;
  children: ReactNode;
}) {
  return (
    <div className="row">
      <div>
        <strong>
          {name}
          {badge && <span className="row-badge">{badge}</span>}
        </strong>
        {help && <small>{help}</small>}
      </div>
      <div className="row-end">{children}</div>
    </div>
  );
}
export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Choice({
  checked,
  children,
  onClick,
  radio,
}: {
  checked: boolean;
  children: ReactNode;
  onClick: () => void;
  /** Part of a radiogroup: announced as a radio button. */
  radio?: boolean;
}) {
  return (
    <button
      type="button"
      className={"choice " + (checked ? "chosen" : "")}
      onClick={onClick}
      {...(radio ? { role: "radio", "aria-checked": checked } : {})}
    >
      {children}
      {checked && <Check size={15} />}
    </button>
  );
}
