import { Children, isValidElement, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowDownToLine, ArrowRight, Copy, Pencil, Trash2 } from "lucide-react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ExploreInteractions, MilestoneStatus, milestoneAt, type StarterId } from "./ExploreInteractions";
import { uid, type ExploreVersion } from "./model";
import { Modal } from "./UI";
import fieldNotes from "./explore/field-notes.webp";
import launchRoom from "./explore/launch-room.webp";
import weekendAtlas from "./explore/weekend-atlas.webp";
import decisionJournal from "./explore/decision-journal.webp";
import storyboardDesk from "./explore/storyboard-desk.webp";
import weeklyReset from "./explore/weekly-reset.webp";
import meetingBrief from "./explore/meeting-brief.webp";
import moodboardStudio from "./explore/moodboard-studio.webp";
import weeknightTable from "./explore/weeknight-table.webp";

type Example = {
  id: StarterId;
  title: string;
  cover: string;
  prompt: string;
};

const examples: Example[] = [
  {
    id: "field-notes",
    title: "Field Notes",
    cover: fieldNotes,
    prompt:
      "Make an illustrated field journal for a place or event I describe. Organize it around observations, moments to remember, and an open page for the next visit. Ask me what I noticed before filling in details.",
  },
  {
    id: "launch-room",
    title: "Launch Room",
    cover: launchRoom,
    prompt:
      "Make a release dashboard for my project. Include a concrete launch goal, a milestone table with owners and statuses, decisions to make, and rollback criteria. Ask for the project facts you need.",
  },
  {
    id: "weekend-atlas",
    title: "Weekend Atlas",
    cover: weekendAtlas,
    prompt:
      "Make a two-day itinerary for a place I choose. Keep travel times explicit, leave unscheduled space, and include a rain plan and a short packing checklist. Ask where I'm starting and what I like doing.",
  },
  {
    id: "decision-journal",
    title: "Decision Journal",
    cover: decisionJournal,
    prompt:
      "Create a decision journal for my team. Include the decision, the options we considered, what we know, what we're assuming, and a concrete trigger to revisit the choice.",
  },
  {
    id: "storyboard-desk",
    title: "Storyboard Desk",
    cover: storyboardDesk,
    prompt:
      "Create a storyboard for my short film or demo. Include timings, actions on screen, sound cues, and a shot list. Ask for the target length, audience, and what the viewer should remember.",
  },
  {
    id: "weekly-reset",
    title: "Weekly Reset",
    cover: weeklyReset,
    prompt:
      "Make me a short weekly review I can finish in 20 minutes. Include a way to collect loose ends, pick three priorities, and set aside time. Ask about my schedule before suggesting a routine.",
  },
  {
    id: "meeting-brief",
    title: "Meeting Brief",
    cover: meetingBrief,
    prompt:
      "Write a meeting brief for a meeting I describe. Ask what must be decided, who will attend, and how much time we have. Include preparation, a timed agenda, and space for decisions and follow-up owners.",
  },
  {
    id: "moodboard-studio",
    title: "Moodboard Studio",
    cover: moodboardStudio,
    prompt:
      "Build a creative moodboard brief from the project and references I share. Include a palette, materials, framing notes, and a small test to choose which direction to pursue. Ask me for the audience and intended medium.",
  },
  {
    id: "weeknight-table",
    title: "Weeknight Table",
    cover: weeknightTable,
    prompt:
      "Plan three simple weeknight dinners with overlapping ingredients. Ask about servings, dietary needs, what I already have, and how much time I can cook. Make a grocery list and include a plan for leftovers.",
  },
];

const findExample = (id: string) => examples.find((entry) => entry.id === id);

export function ExploreVersionCard({
  version,
  open,
}: {
  version: ExploreVersion;
  open: (button: HTMLButtonElement) => void;
}) {
  const example = findExample(version.starterId);
  if (!example) return null;
  return (
    <button
      className="explore-card"
      data-explore-version={version.id}
      aria-label={"Open " + version.title}
      onClick={(event) => open(event.currentTarget)}
    >
      <img className="explore-cover" src={example.cover} loading="lazy" alt="" />
      <div className="explore-card-copy">
        <h3>{version.title}</h3>
        <p>Based on {example.title}</p>
      </div>
    </button>
  );
}

export function SavedExplore({
  initial,
  close,
  copy,
  remix,
  download,
  versions,
  updateVersions,
}: {
  initial: ExploreVersion;
  close: () => void;
  copy: (text: string) => void;
  remix: (prompt: string) => void;
  download: (title: string, content: string) => void;
  versions: ExploreVersion[];
  updateVersions: (change: (current: ExploreVersion[]) => ExploreVersion[]) => void;
}) {
  const [id, setId] = useState(initial.id);
  const version = versions.find((item) => item.id === id);
  const example = version && findExample(version.starterId);
  if (!version || !example) return null;
  const update = (changes: Partial<Pick<ExploreVersion, "title" | "content">>) =>
    updateVersions((current) =>
      current.map((item) => (item.id === id ? { ...item, ...changes, updated: Date.now() } : item)),
    );
  const duplicate = (content: string) => {
    const base = version.title + " copy";
    const used = new Set(versions.map((item) => item.title.toLocaleLowerCase()));
    let title = base;
    for (let i = 2; used.has(title.toLocaleLowerCase()); i++) title = `${base} ${i}`;
    const next = { ...version, content, title, id: uid(), updated: Date.now() };
    updateVersions((current) => [next, ...current]);
    setId(next.id);
  };
  return (
    <section className="explore" aria-label="Saved Explore version">
      <SavedVersionPreview
        key={version.id}
        version={version}
        example={example}
        content={version.content}
        onChange={(content) => update({ content })}
        close={close}
        copy={copy}
        download={download}
        remix={remix}
        makeVersion={duplicate}
        rename={(title) => update({ title })}
        remove={() => {
          updateVersions((current) => current.filter((item) => item.id !== id));
          close();
        }}
      />
    </section>
  );
}

function SavedVersionPreview({
  example,
  version,
  content,
  onChange,
  close,
  copy,
  download,
  remix,
  makeVersion,
  rename,
  remove,
}: {
  example: Example;
  version: ExploreVersion;
  content: string;
  onChange: (content: string) => void;
  close: () => void;
  copy: (text: string) => void;
  download: (title: string, content: string) => void;
  remix: (prompt: string) => void;
  makeVersion: (content: string) => void;
  rename: (title: string) => void;
  remove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<"rename" | "remove" | null>(null);
  const [name, setName] = useState("");
  const back = useRef<HTMLButtonElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (editing) editor.current?.focus();
    else back.current?.focus({ preventScroll: true });
  }, [editing]);
  // Leave the opening title's newline so list-item positions still match the source.
  const body = content.startsWith(`# ${example.title}\n`) ? content.slice(example.title.length + 2) : content;
  const lines = content.split("\n");
  const adapt = () =>
    remix(example.prompt + "\n\nUse this template for structure. Adapt it to my situation.\n\n" + content);
  return (
    <>
      <article
        className="explore-starter"
        aria-labelledby="explore-starter-title"
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }}
      >
        <div className="explore-starter-toolbar">
          <button ref={back} onClick={close}>
            <ArrowLeft /> Back to artifacts
          </button>
          <div className="explore-starter-tools">
            <button onClick={() => setEditing((value) => !value)}>
              <Pencil /> {editing ? "Done editing" : "Edit version"}
            </button>
            <button onClick={() => copy(content)} disabled={!content.trim()}>
              <Copy /> Copy
            </button>
            <button onClick={() => download(version.title, content)} disabled={!content.trim()}>
              <ArrowDownToLine /> Save file
            </button>
          </div>
        </div>
        <div className="explore-starter-layout">
          <aside className="explore-starter-details" aria-label="Version details">
            <small>Your version</small>
            <h1 id="explore-starter-title">{version.title}</h1>
            <p>Based on {example.title}</p>
            <button className="explore-primary" onClick={adapt}>
              Adapt in chat <ArrowRight />
            </button>
            <div className="explore-version-actions" role="group" aria-label="Manage version">
              <button
                onClick={() => {
                  setName(version.title);
                  setDialog("rename");
                }}
              >
                <Pencil /> Rename
              </button>
              <button onClick={() => makeVersion(content)}>
                <Copy /> Duplicate
              </button>
              <button onClick={() => setDialog("remove")}>
                <Trash2 /> Remove
              </button>
            </div>
            <details className="explore-starter-prompt">
              <summary>Starting prompt</summary>
              <p>{example.prompt}</p>
            </details>
          </aside>
          <div className="explore-starter-canvas">
            {!editing && <img className="explore-starter-cover" src={example.cover} alt="" />}
            {editing ? (
              <div className="explore-starter-edit">
                <label htmlFor="explore-starter-source">Version text</label>
                <textarea
                  ref={editor}
                  id="explore-starter-source"
                  value={content}
                  onChange={(event) => onChange(event.target.value)}
                />
              </div>
            ) : (
              <div className="explore-starter-document message-text">
                <ExploreInteractions id={example.id} content={content} change={onChange} copy={copy} />
                <Markdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    h2: ({ node, ...props }) => {
                      const index = (node?.position?.start.line ?? 0) - 1;
                      const day = example.id === "weekend-atlas" && /^##\s+(Saturday|Sunday)\s*$/.exec(lines[index]);
                      return (
                        <h2
                          {...props}
                          id={day ? "starter-" + day[1].toLowerCase() : undefined}
                          tabIndex={day ? -1 : undefined}
                        />
                      );
                    },
                    td: ({ node, children, ...props }) => {
                      const start = node?.position?.start;
                      if (example.id !== "launch-room" || !start) return <td {...props}>{children}</td>;
                      const index = start.line - 1;
                      const milestone = milestoneAt(lines[index], start.column);
                      return (
                        <td {...props}>
                          {milestone ? (
                            <MilestoneStatus
                              title={milestone.title}
                              status={milestone.status}
                              change={(status) => {
                                const next = [...lines];
                                next[index] = milestone.before + status + milestone.after;
                                onChange(next.join("\n"));
                              }}
                            />
                          ) : (
                            children
                          )}
                        </td>
                      );
                    },
                    li: ({ node, children, ...props }) => {
                      const index = (node?.position?.start.line ?? 0) - 1;
                      const task = lines[index]?.match(/^(\s*(?:[-+*]|\d+[.)])\s+\[)([ xX])(\]\s+)(.*)$/);
                      if (!task) return <li {...props}>{children}</li>;
                      return (
                        <li {...props}>
                          {Children.map(children, (child) =>
                            isValidElement(child) && child.type === "input" ? (
                              <input
                                type="checkbox"
                                aria-label={task[4]}
                                checked={task[2].toLowerCase() === "x"}
                                onChange={(event) => {
                                  const next = [...lines];
                                  next[index] = task[1] + (event.target.checked ? "x" : " ") + task[3] + task[4];
                                  onChange(next.join("\n"));
                                }}
                              />
                            ) : (
                              child
                            ),
                          )}
                        </li>
                      );
                    },
                  }}
                >
                  {body}
                </Markdown>
              </div>
            )}
          </div>
        </div>
      </article>
      {dialog === "rename" && (
        <Modal title="Rename version" close={() => setDialog(null)}>
          <form
            className="explore-version-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!name.trim()) return;
              rename(name.trim());
              setDialog(null);
            }}
          >
            <label htmlFor="explore-version-name">Version name</label>
            <input
              id="explore-version-name"
              autoFocus
              value={name}
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
            />
            <div className="actions end">
              <button type="button" onClick={() => setDialog(null)}>
                Cancel
              </button>
              <button className="primary" disabled={!name.trim()}>
                Save name
              </button>
            </div>
          </form>
        </Modal>
      )}
      {dialog === "remove" && (
        <Modal title="Remove saved version?" close={() => setDialog(null)}>
          <div className="explore-version-form">
            <p>Remove “{version.title}” from Artifacts?</p>
            <div className="actions end">
              <button autoFocus onClick={() => setDialog(null)}>
                Cancel
              </button>
              <button className="danger" onClick={remove}>
                Remove version
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
