import { useState } from "react";
import { Box, Code2, Folder, MessageCircle, Clock3, Search } from "lucide-react";
import { artifacts, leaf, type Thread, type Schedule } from "./model";
import { Modal } from "./UI";

const types = ["All", "Artifacts", "Sessions", "Code", "Projects", "Scheduled"] as const;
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
  const term = query.trim().toLocaleLowerCase();
  const matches = (text: string) => text.toLocaleLowerCase().includes(term);
  const results = [
    ...(type === "All" || type === "Sessions" || type === "Code"
      ? threads
          .filter(
            (t) =>
              (type !== "Code" || t.mode === "code") &&
              matches([t.title, ...t.messages.map((m) => m.content)].join(" ")),
          )
          .map((t) => ({
            id: t.id,
            title: t.title,
            detail: t.root ? leaf(t.root) : "Session",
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
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="tabs" aria-label="Search type">
          {types.map((t) => (
            <button
              key={t}
              className={type === t ? "current" : ""}
              aria-pressed={type === t}
              onClick={() => setType(t)}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="choices">
          {results.map(({ id, title, detail, icon: Icon, open }) => (
            <button key={id} className="listrow" onClick={open}>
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
