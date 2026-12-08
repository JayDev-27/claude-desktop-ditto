import { useState } from "react";
import { ago } from "./History";
import { Box, Code2, Folder, MessageCircle, Clock3, Search } from "lucide-react";
import { artifacts, leaf, type Thread, type Schedule } from "./model";
import { Modal } from "./UI";

// Chats covers every conversation (chat and code); Code narrows to code sessions.
const types = ["All", "Chats", "Code", "Artifacts", "Projects", "Scheduled"] as const;
type Artifact = ReturnType<typeof artifacts>[number];
export function WorkspaceSearch({
  threads,
  library,
  projects,
  schedules,
  openThread,
  openProject,
  openArtifact,
  openSchedule,
  close,
}: {
  threads: Thread[];
  library: Artifact[];
  projects: string[];
  schedules: Schedule[];
  openThread: (v: Thread) => void;
  openProject: (v: string) => void;
  openArtifact: (v: Artifact) => void;
  openSchedule: (v: Schedule) => void;
  close: () => void;
}) {
  const [type, setType] = useState<(typeof types)[number]>("All");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const term = query.trim().toLocaleLowerCase();
  const matches = (text: string) => text.toLocaleLowerCase().includes(term);
  const results = [
    ...(type === "All" || type === "Chats" || type === "Code"
      ? threads
          .filter(
            (t) =>
              (type !== "Code" || t.mode === "code") &&
              matches([t.title, ...t.messages.map((m) => m.content)].join(" ")),
          )
          .map((t) => ({
            id: t.id,
            title: t.title,
            detail: [t.mode === "chat" ? "Chat" : "Code session", t.root && leaf(t.root), ago(t.at)]
              .filter(Boolean)
              .join(" · "),
            icon: t.mode === "code" ? Code2 : MessageCircle,
            open: () => openThread(t),
          }))
      : []),
    ...(type === "All" || type === "Artifacts"
      ? library
          .filter((a) => matches([a.title, a.language, a.content].join(" ")))
          .map((a) => ({
            id: a.id,
            title: a.title,
            detail: a.language + " artifact",
            icon: Box,
            open: () => openArtifact(a),
          }))
      : []),
    ...(type === "All" || type === "Projects"
      ? projects.filter(matches).map((path) => ({
          id: path,
          title: leaf(path),
          detail: path,
          icon: Folder,
          open: () => openProject(path),
        }))
      : []),
    ...(type === "All" || type === "Scheduled"
      ? schedules
          .filter((s) => matches(s.name + " " + s.prompt))
          .map((s) => ({
            id: s.id,
            title: s.name,
            detail: "Scheduled task",
            icon: Clock3,
            open: () => openSchedule(s),
          }))
      : []),
  ];
  return (
    <Modal title="Search" close={close}>
      <div className="form workspace-search">
        <label className="searchmini">
          <Search />
          <input
            autoFocus
            placeholder="Search titles and messages"
            value={query}
            aria-label="Search"
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              // Like Claude's search: arrows move through the results, Enter opens one.
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const n = results.length;
                if (n) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
              } else if (e.key === "Enter" && results[active]) {
                e.preventDefault();
                results[active].open();
              }
            }}
          />
        </label>
        <div className="tabs search-chips" role="group" aria-label="Search type">
          {types.map((t) => (
            <button
              key={t}
              className={"plain" + (type === t ? " current" : "")}
              aria-pressed={type === t}
              onClick={() => {
                setType(t);
                setActive(0);
              }}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="choices">
          {results.map(({ id, title, detail, icon: Icon, open }, i) => (
            <button
              key={id}
              className={"listrow" + (i === active ? " active" : "")}
              onClick={open}
              onPointerMove={() => setActive(i)}
            >
              <Icon />
              <div>
                <strong>{title}</strong>
                <small>{detail}</small>
              </div>
            </button>
          ))}
          {!results.length && (
            <p className="muted">
              {query.trim()
                ? `Nothing matches “${query.trim()}”${type === "All" ? "" : " in " + type.toLowerCase()}.`
                : "Nothing here yet. Your chats, sessions, artifacts, projects and scheduled tasks will show up here."}
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}
