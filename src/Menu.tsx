import { keyLabel } from "./shortcuts";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, ChevronRight, Check, Search } from "lucide-react";

export type MenuItem =
  | "separator"
  | {
      label: string;
      icon?: ReactNode;
      shortcut?: string;
      hint?: string;
      /** A small pill after the label, like Claude's "Beta". */
      badge?: string;
      description?: string;
      danger?: boolean;
      disabled?: boolean;
      checked?: boolean;
      /** Shows a switch instead of a check, and the menu stays open when it flips, as in Claude's. */
      toggle?: boolean;
      /** Opens somewhere else (a page or the browser): shows ↗. */
      external?: boolean;
      onSelect?: () => void;
      items?: MenuItem[];
      /** For a submenu: a search box at its top with this placeholder. */
      search?: string;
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
/** Like Claude's composer menus: below the button when there's room (a centred new-chat composer), else above. */
export const anchorRoomy = (el: Element, room = 380): MenuAnchor =>
  window.innerHeight - el.getBoundingClientRect().bottom > room ? anchorBelow(el) : anchorAbove(el);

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
  search,
}: {
  items: MenuItem[];
  anchor: MenuAnchor;
  close: () => void;
  label?: string;
  nested?: boolean;
  /** A quiet first line, like the account email in Claude's menu. */
  header?: string;
  /** A search box at the top that filters the items, like Claude's plugin list. */
  search?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  // Switches flipped while the menu is open, by label.
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  const q = query.trim().toLowerCase();
  const all = items;
  // Search covers the list above the first separator; the actions below it stay.
  const listEnd = all.includes("separator") ? all.indexOf("separator") : all.length;
  const hit = (v: MenuItem) => v !== "separator" && v.label.toLowerCase().includes(q);
  const matches = all.slice(0, listEnd).filter(hit).length;
  items = q ? all.filter((v, i) => v !== "separator" && (i >= listEnd || hit(v))) : all;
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
    const row =
      ref.current?.querySelectorAll<HTMLElement>(":scope > .menu-item")[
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
    if (v.toggle) {
      setFlipped((f) => ({ ...f, [v.label]: !(f[v.label] ?? v.checked) }));
      v.onSelect?.();
      return;
    }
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
        {search && (
          <label className="menu-search">
            <Search />
            <input
              autoFocus
              aria-label={search}
              placeholder={search}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(-1);
              }}
              onKeyDown={(e) => {
                if (["ArrowDown", "ArrowUp", "Enter", "Escape"].includes(e.key)) key(e);
                e.stopPropagation();
              }}
            />
          </label>
        )}
        {search && q && !matches && <div className="menu-empty">No matches</div>}
        {items.map((v, i) =>
          v === "separator" ? (
            <div key={i} className="menu-sep" role="separator" />
          ) : (
            <button
              key={i}
              type="button"
              role={v.toggle ? "menuitemcheckbox" : "menuitem"}
              aria-checked={v.toggle ? (flipped[v.label] ?? !!v.checked) : undefined}
              aria-haspopup={v.items ? "menu" : undefined}
              aria-expanded={v.items ? sub?.index === i : undefined}
              className={"menu-item" + (i === active ? " active" : "") + (v.danger ? " danger" : "")}
              disabled={v.disabled}
              onPointerEnter={() => {
                setActive(i);
                if (v.items) openSub(i);
                else setSub(null);
              }}
              onClick={() => pick(i)}
            >
              {/* Rows with their own icon keep it, and show the check on the right, as Claude does. */}
              <span className="menu-icon">
                {v.checked !== undefined && !v.toggle && !v.icon ? v.checked ? <Check /> : null : v.icon}
              </span>
              <span className="menu-label">
                {v.label}
                {v.badge && <span className="menu-badge">{v.badge}</span>}
                {v.description && <small>{v.description}</small>}
              </span>
              {v.hint && <small className="menu-hint">{v.hint}</small>}
              {v.shortcut && <kbd>{keyLabel(v.shortcut)}</kbd>}
              {v.icon && v.checked && !v.toggle && !v.items && <Check className="menu-check" aria-hidden />}
              {v.items && <ChevronRight className="menu-more" />}
              {v.external && <ArrowUpRight className="menu-more" />}
              {v.toggle && (
                <span className={"menu-switch" + ((flipped[v.label] ?? v.checked) ? " on" : "")} aria-hidden="true" />
              )}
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
          search={subItem.search}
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
