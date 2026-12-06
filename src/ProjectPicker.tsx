import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Folder, FolderPlus, ListFilter, MessageCircle, Plus, Search } from "lucide-react";
import { leaf } from "./model";

/**
 * Claude's "Project or folder" picker under the chat composer: search,
 * the project list, New project and Add folder.
 */
export default function ProjectPicker({
  anchor,
  projects,
  current,
  order,
  setOrder,
  choose,
  create,
  addFolder,
  close,
}: {
  anchor: DOMRect;
  projects: string[];
  current: string;
  order: "recent" | "name";
  setOrder: (v: "recent" | "name") => void;
  choose: (path: string) => void;
  create: (name: string) => Promise<void>;
  addFolder: () => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [naming, setNaming] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const h = el.offsetHeight,
      w = el.offsetWidth;
    let top = anchor.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, anchor.top - h - 6);
    setPos({ left: Math.max(8, Math.min(anchor.left, window.innerWidth - w - 8)), top });
  }, [anchor, naming !== null, projects.length]);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      if (!t.closest?.(".project-picker, [aria-haspopup=dialog][aria-expanded=true]")) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (naming !== null) setNaming(null);
      else close();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", close);
    };
  }, [close, naming]);
  const list = (order === "recent" ? [...projects].reverse() : [...projects].sort((a, b) => leaf(a).localeCompare(leaf(b))))
    .filter((p) => leaf(p).toLowerCase().includes(query.trim().toLowerCase()));
  const submit = async () => {
    if (!naming?.trim()) return;
    setError("");
    try {
      await create(naming.trim());
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    }
  };
  return createPortal(
    <div
      ref={ref}
      className="project-picker"
      role="dialog"
      aria-label="Project or folder"
      style={pos ? { left: pos.left, top: pos.top } : { visibility: "hidden" }}
    >
      <div className="picker-search">
        <Search />
        <input
          autoFocus
          aria-label="Search projects"
          placeholder="Search projects"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && list[0]) choose(list[0]);
          }}
        />
        <button
          type="button"
          className="iconbutton"
          title={order === "recent" ? "Sorted by recent · sort by name" : "Sorted by name · sort by recent"}
          aria-label="Sort projects"
          onClick={() => setOrder(order === "recent" ? "name" : "recent")}
        >
          <ListFilter />
        </button>
      </div>
      <div className="picker-list">
        {current && (
          <button type="button" onClick={() => choose("")}>
            <MessageCircle />
            <span>No project</span>
          </button>
        )}
        {!projects.length ? (
          <p className="picker-empty">No projects yet.</p>
        ) : !list.length ? (
          <p className="picker-empty">No matching projects.</p>
        ) : (
          list.map((p) => (
            <button
              type="button"
              key={p}
              title={p}
              aria-current={p === current || undefined}
              onClick={() => choose(p)}
            >
              <Folder />
              <span>{leaf(p)}</span>
              {p === current && <Check className="picked" />}
            </button>
          ))
        )}
      </div>
      {naming === null ? (
        <div className="picker-actions">
          <button type="button" onClick={() => setNaming("")}>
            <Plus />
            <span>New project</span>
          </button>
          <button type="button" onClick={addFolder}>
            <FolderPlus />
            <span>Add folder</span>
          </button>
        </div>
      ) : (
        <form
          className="picker-new"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <input
            autoFocus
            aria-label="Project name"
            placeholder="Project name"
            value={naming}
            onChange={(e) => setNaming(e.target.value)}
          />
          <small>Creates a folder in Documents/Ditto.</small>
          {error && <small className="notice">{error}</small>}
          <div className="actions end">
            <button type="button" onClick={() => setNaming(null)}>
              Cancel
            </button>
            <button className="primary" disabled={!naming.trim()}>
              Create
            </button>
          </div>
        </form>
      )}
    </div>,
    document.body,
  );
}
