import { useMemo, useState } from "react";
import { Archive, ArchiveRestore, MessagesSquare, Plus, Search, Trash2, X } from "lucide-react";
import type { Thread } from "./model";
import { Empty, Modal } from "./UI";

export const ago = (at: number) => {
  const m = Math.round((Date.now() - at) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return m + (m === 1 ? " minute ago" : " minutes ago");
  const h = Math.round(m / 60);
  if (h < 24) return h + (h === 1 ? " hour ago" : " hours ago");
  const d = Math.round(h / 24);
  if (d < 30) return d + (d === 1 ? " day ago" : " days ago");
  return new Date(at).toLocaleDateString();
};

/** Claude's "View all" page: search, select, archive and delete sessions. */
export function History({
  threads,
  running,
  open,
  setArchived,
  remove,
  initialTab = "recent",
  onNew,
}: {
  threads: Thread[];
  running: Record<string, string>;
  open: (t: Thread) => void;
  setArchived: (ids: string[], archived: boolean) => void;
  remove: (ids: string[]) => void;
  initialTab?: "recent" | "archived";
  /** Claude's Chats page has a New chat button at the top. */
  onNew?: () => void;
}) {
  const [tab, setTab] = useState(initialTab);
  const [query, setQuery] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return threads
      .filter((t) => !!t.archived === (tab === "archived"))
      .filter(
        (t) => !q || t.title.toLowerCase().includes(q) || t.messages.some((m) => m.content.toLowerCase().includes(q)),
      )
      .sort((a, b) => b.at - a.at);
  }, [threads, tab, query]);
  const selectable = list.filter((t) => !running[t.id]);
  const all = selectable.length > 0 && selectable.every((t) => picked.includes(t.id));
  const done = () => {
    setPicked([]);
    setSelecting(false);
  };
  const total = threads.filter((t) => !t.archived).length;
  return (
    <div className="page history">
      <div className="history-head">
        <h1>{tab === "archived" ? "Archived" : "Your chat history"}</h1>
        {onNew && (
          <button type="button" className="history-new" onClick={onNew}>
            <Plus />
            New chat
          </button>
        )}
      </div>
      <div className="history-tabs" role="tablist">
        {(
          [
            ["recent", "Recent"],
            ["archived", "Archived"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? "current" : ""}
            onClick={() => {
              setTab(id);
              done();
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <label className="history-search">
        <Search />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search your chats…"
          aria-label="Search your chats"
        />
        {query && (
          <button aria-label="Clear search" onClick={() => setQuery("")}>
            <X />
          </button>
        )}
      </label>
      <div className="history-bar" hidden={!list.length && !query && !selecting}>
        {selecting ? (
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={all}
                // Some but not all picked: the box shows a dash.
                ref={(el) => {
                  if (el) el.indeterminate = !all && picked.length > 0;
                }}
                aria-label="Select all"
                onChange={() => setPicked(all ? [] : selectable.map((t) => t.id))}
              />
              {picked.length ? picked.length + " selected" : "Select all"}
            </label>
            <span className="spacer" />
            {tab === "archived" ? (
              <button
                disabled={!picked.length}
                onClick={() => {
                  setArchived(picked, false);
                  done();
                }}
              >
                <ArchiveRestore /> Unarchive
              </button>
            ) : (
              <button
                disabled={!picked.length}
                onClick={() => {
                  setArchived(picked, true);
                  done();
                }}
              >
                <Archive /> Archive
              </button>
            )}
            <button className="danger-text" disabled={!picked.length} onClick={() => setConfirm(true)}>
              <Trash2 /> Delete
            </button>
            <button onClick={done}>Cancel</button>
          </>
        ) : (
          <>
            {(list.length > 0 || !!query) && (
              <small>
                {tab === "archived"
                  ? list.length + (list.length === 1 ? " archived chat" : " archived chats")
                  : "You have " + total + (total === 1 ? " previous chat" : " previous chats") + " in Ditto"}
              </small>
            )}
            <span className="spacer" />
            {list.length > 0 && <button onClick={() => setSelecting(true)}>Select</button>}
          </>
        )}
      </div>
      <div className={"history-list" + (list.length ? "" : " empty")}>
        {list.map((t) => (
          <div key={t.id} className={"history-row" + (picked.includes(t.id) ? " picked" : "")}>
            {selecting && (
              <input
                type="checkbox"
                aria-label={"Select " + t.title}
                disabled={!!running[t.id]}
                checked={picked.includes(t.id)}
                onChange={() => setPicked((p) => (p.includes(t.id) ? p.filter((x) => x !== t.id) : [...p, t.id]))}
              />
            )}
            <button
              onClick={() =>
                selecting
                  ? !running[t.id] && setPicked((p) => (p.includes(t.id) ? p.filter((x) => x !== t.id) : [...p, t.id]))
                  : open(t)
              }
            >
              <strong>{t.title}</strong>
              <small>
                {t.mode === "code" ? "Code" : t.mode === "cowork" ? "Cowork" : "Chat"} · Last message {ago(t.at)}
              </small>
            </button>
          </div>
        ))}
        {!list.length &&
          (query ? (
            <p className="quiet">No chats match “{query}”.</p>
          ) : (
            // Like Claude's, an empty list says what goes here and how to start.
            <Empty
              icon={tab === "archived" ? <Archive /> : <MessagesSquare />}
              title={tab === "archived" ? "No archived chats." : "No chats yet"}
            >
              <p>
                {tab === "archived"
                  ? "Chats you archive are kept here, out of your recents."
                  : "Your conversations will show up here."}
              </p>
              {tab !== "archived" && onNew && (
                <div className="empty-starters">
                  <button onClick={onNew}>
                    <Plus />
                    Start a chat
                  </button>
                </div>
              )}
            </Empty>
          ))}
      </div>
      {confirm && (
        <Modal
          confirm
          title={picked.length === 1 ? "Delete chat?" : "Delete " + picked.length + " chats?"}
          close={() => setConfirm(false)}
        >
          <div className="form">
            <p className="confirm-text">
              {picked.length === 1 ? "This chat" : "These chats"} and their messages will be permanently deleted from
              Ditto. This can't be undone.
            </p>
            <div className="actions end">
              <button onClick={() => setConfirm(false)}>Cancel</button>
              <button
                className="danger"
                data-autofocus
                onClick={() => {
                  remove(picked);
                  setConfirm(false);
                  done();
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
