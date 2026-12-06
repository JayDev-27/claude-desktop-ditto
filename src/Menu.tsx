import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Check } from "lucide-react";

export type MenuItem =
  | "separator"
  | {
      label: string;
      icon?: ReactNode;
      shortcut?: string;
      hint?: string;
      description?: string;
      danger?: boolean;
      disabled?: boolean;
      checked?: boolean;
      onSelect?: () => void;
      items?: MenuItem[];
    };
export type MenuAnchor = {
  x: number;
  y: number;
  align?: "start" | "end";
  above?: boolean;
  /** Submenus flip to this x (the parent's left edge) when there is no room on the right. */
  flipX?: number;
};

/** Where a menu opens: under a button, or at the pointer for right-clicks. */
export const anchorBelow = (el: Element, align: "start" | "end" = "start"): MenuAnchor => {
  const r = el.getBoundingClientRect();
  return { x: align === "end" ? r.right : r.left, y: r.bottom + 4, align };
};
export const anchorAbove = (el: Element): MenuAnchor => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top - 4, above: true };
};

/**
 * Claude-style dropdown and context menu: arrow keys move, Enter selects,
 * Right opens a submenu, Left or Escape closes it.
 */
export function Menu({
  items,
  anchor,
  close,
  label = "Menu",
  nested = false,
  header,
}: {
  items: MenuItem[];
  anchor: MenuAnchor;
  close: () => void;
  label?: string;
  nested?: boolean;
  /** A quiet first line, like the account email in Claude's menu. */
  header?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(-1);
  const [sub, setSub] = useState<{ index: number; anchor: MenuAnchor } | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const live = items.flatMap((v, i) => (v !== "separator" && !v.disabled ? [i] : []));

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth,
      h = el.offsetHeight;
    let left = anchor.align === "end" ? anchor.x - w : anchor.x;
    if (anchor.flipX !== undefined && left + w > window.innerWidth - 6) left = anchor.flipX - w;
    let top = anchor.above ? anchor.y - h : anchor.y;
    left = Math.max(6, Math.min(left, window.innerWidth - w - 6));
    if (top + h > window.innerHeight - 6) top = Math.max(6, (anchor.above ? anchor.y : anchor.y) - h - 8);
    top = Math.max(6, top);
    setPos({ left, top });
    if (!nested) el.focus();
  }, [anchor.x, anchor.y, anchor.align, anchor.above, anchor.flipX, nested]);

  useEffect(() => {
    if (nested) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      // The button that opened this menu toggles it on click instead.
      if (!t.closest?.(".menu, [aria-haspopup=menu][aria-expanded=true]")) close();
    };
    const blur = () => close();
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("blur", blur);
    window.addEventListener("resize", blur);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("blur", blur);
      window.removeEventListener("resize", blur);
    };
  }, [close, nested]);

  const openSub = (i: number) => {
    const row = ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]")[
      items.slice(0, i).filter((v) => v !== "separator").length
    ];
    if (!row) return;
    const r = row.getBoundingClientRect();
    const box = ref.current!.getBoundingClientRect();
    setSub({ index: i, anchor: { x: box.right + 2, y: r.top - 5, flipX: box.left - 2 } });
  };
  const pick = (i: number) => {
    const v = items[i];
    if (v === "separator" || v.disabled) return;
    if (v.items) return openSub(i);
    close();
    v.onSelect?.();
  };
  const key = (e: React.KeyboardEvent) => {
    if (sub && e.key !== "Escape" && e.key !== "ArrowLeft") return;
    const at = live.indexOf(active);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = live.length;
      if (!n) return;
      const next = at < 0 ? (e.key === "ArrowDown" ? 0 : n - 1) : (at + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      setActive(live[next]);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (active >= 0) pick(active);
    } else if (e.key === "ArrowRight") {
      const v = items[active];
      if (v && v !== "separator" && v.items) {
        e.preventDefault();
        openSub(active);
      }
    } else if (e.key === "Escape" || (e.key === "ArrowLeft" && nested)) {
      e.preventDefault();
      e.stopPropagation();
      if (sub) setSub(null);
      else close();
    } else if (/^[1-9]$/.test(e.key) && live[+e.key - 1] !== undefined) {
      e.preventDefault();
      pick(live[+e.key - 1]);
    }
  };
  const subItem = sub && items[sub.index];
  const body = (
    <>
      <div
        ref={ref}
        className="menu"
        role="menu"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={key}
        onContextMenu={(e) => e.preventDefault()}
        style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: -9999 }}
      >
        {header && <div className="menu-header">{header}</div>}
        {items.map((v, i) =>
          v === "separator" ? (
            <div key={i} className="menu-sep" role="separator" />
          ) : (
            <button
              key={i}
              type="button"
              role="menuitem"
              aria-haspopup={v.items ? "menu" : undefined}
              aria-expanded={v.items ? sub?.index === i : undefined}
              className={
                "menu-item" +
                (i === active ? " active" : "") +
                (v.danger ? " danger" : "")
              }
              disabled={v.disabled}
              onPointerEnter={() => {
                setActive(i);
                if (v.items) openSub(i);
                else setSub(null);
              }}
              onClick={() => pick(i)}
            >
              <span className="menu-icon">
                {v.checked !== undefined ? v.checked ? <Check /> : null : v.icon}
              </span>
              <span className="menu-label">
                {v.label}
                {v.description && <small>{v.description}</small>}
              </span>
              {v.hint && <small className="menu-hint">{v.hint}</small>}
              {v.shortcut && <kbd>{v.shortcut}</kbd>}
              {v.items && <ChevronRight className="menu-more" />}
            </button>
          ),
        )}
      </div>
      {sub && subItem && subItem !== "separator" && subItem.items && (
        <Menu
          nested
          items={subItem.items}
          anchor={sub.anchor}
          label={subItem.label}
          close={() => {
            setSub(null);
            close();
          }}
        />
      )}
    </>
  );
  return nested ? body : createPortal(body, document.body);
}
