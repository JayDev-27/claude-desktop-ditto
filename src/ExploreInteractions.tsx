import { useEffect, useState } from "react";
import { ArrowRight, Pause, Play, Plus, RotateCcw, SkipForward } from "lucide-react";

export type StarterId =
  | "field-notes"
  | "launch-room"
  | "weekend-atlas"
  | "decision-journal"
  | "storyboard-desk"
  | "weekly-reset"
  | "meeting-brief"
  | "moodboard-studio"
  | "weeknight-table";

const taskLine = /^\s*(?:[-+*]|\d+[.)])\s+\[([ xX])\]/;
const statusChoices = ["Draft", "In review", "Ready", "Blocked"];

export function milestoneAt(line: string, column: number) {
  const match = line.match(/^(\s*\|\s*([^|]+?)\s*\|[^|]+\|\s*)(Draft|In review|Ready|Blocked)(\s*\|\s*)$/);
  if (!match || column <= match[1].lastIndexOf("|")) return null;
  return { title: match[2], status: match[3], before: match[1], after: match[4] };
}

export function MilestoneStatus({
  title,
  status,
  change,
}: {
  title: string;
  status: string;
  change: (status: string) => void;
}) {
  return (
    <select
      className="starter-milestone"
      data-status={status}
      aria-label={title + " status"}
      value={status}
      onChange={(event) => change(event.target.value)}
    >
      {statusChoices.map((option) => (
        <option key={option}>{option}</option>
      ))}
    </select>
  );
}

function Progress({ label, done, total }: { label: string; done: number; total: number }) {
  if (!total) return null;
  return (
    <section className="starter-interaction starter-progress" aria-label={label}>
      <div>
        <strong>{label}</strong>
        <span>
          {done} of {total} complete
        </span>
      </div>
      <progress aria-label={label + " progress"} value={done} max={total} />
    </section>
  );
}

function Capture({ label, action, add }: { label: string; action: string; add: (value: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <form
      className="starter-interaction starter-entry"
      onSubmit={(event) => {
        event.preventDefault();
        if (!value.trim()) return;
        add(value.trim());
        setValue("");
      }}
    >
      <label htmlFor="starter-entry">{label}</label>
      <div>
        <input id="starter-entry" value={value} onChange={(event) => setValue(event.target.value)} />
        <button disabled={!value.trim()}>
          <Plus /> {action}
        </button>
      </div>
    </form>
  );
}

function timedSteps(content: string) {
  return content.split("\n").flatMap((line) => {
    const cells = line
      .trim()
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length !== 3 || !cells[1]) return [];
    const range = cells[0].match(/^(\d+)\s*[–-]\s*(\d+)s$/);
    const minutes = cells[0].match(/^(\d+)\s*min$/);
    const seconds = range ? Number(range[2]) - Number(range[1]) : minutes ? Number(minutes[1]) * 60 : 0;
    return seconds > 0 && Number.isSafeInteger(seconds) ? [{ seconds, title: cells[1], detail: cells[2] }] : [];
  });
}

function Timeline({ title, steps }: { title: string; steps: ReturnType<typeof timedSteps> }) {
  const [position, setPosition] = useState(0);
  const [running, setRunning] = useState(false);
  const total = steps.reduce((sum, step) => sum + step.seconds, 0);
  const playing = running && position < total;
  useEffect(() => {
    if (!playing) return;
    let previous = performance.now();
    const timer = window.setInterval(() => {
      const next = performance.now();
      const delta = (next - previous) / 1000;
      previous = next;
      setPosition((value) => Math.min(total, value + delta));
    }, 200);
    return () => clearInterval(timer);
  }, [playing, total]);
  if (!total) return null;
  let end = 0;
  const step = steps.find((item) => {
    end += item.seconds;
    return position < end;
  });
  const remaining = Math.max(0, Math.ceil(end - position));
  const time = Math.floor(remaining / 60) + ":" + String(remaining % 60).padStart(2, "0");
  return (
    <section className="starter-interaction starter-timeline" aria-label={title}>
      <div className="starter-timeline-info">
        <small>{title}</small>
        <strong>{step?.title ?? "Finished"}</strong>
        {step?.detail && <span>{step.detail}</span>}
      </div>
      <div className="starter-timeline-controls">
        <span aria-label="Time remaining">{time}</span>
        <button
          aria-label={playing ? "Pause" : "Play"}
          onClick={() => {
            if (!step) setPosition(0);
            setRunning(!playing);
          }}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <button disabled={!step} aria-label="Next step" onClick={() => setPosition(end)}>
          <SkipForward />
        </button>
        <button
          aria-label="Reset timer"
          onClick={() => {
            setPosition(0);
            setRunning(false);
          }}
        >
          <RotateCcw />
        </button>
      </div>
      <progress value={Math.min(position, total)} max={total} aria-label={title + " progress"} />
    </section>
  );
}

export function ExploreInteractions({
  id,
  content,
  change,
  copy,
}: {
  id: StarterId;
  content: string;
  change: (value: string) => void;
  copy: (value: string) => void;
}) {
  const lines = content.split("\n");
  switch (id) {
    case "field-notes":
    case "decision-journal": {
      const field = id === "field-notes";
      const heading = field ? "Observations" : "Follow-up log";
      return (
        <Capture
          label={field ? "New observation" : "Follow-up note"}
          action={field ? "Add observation" : "Record note"}
          add={(value) => {
            const headingLine = `## ${heading}`;
            const index = lines.indexOf(headingLine);
            if (index < 0) change(content.trimEnd() + `\n\n${headingLine}\n\n- ${value}\n`);
            else {
              const rest = lines.slice(index + 1);
              if (rest[0]?.trim() === "") rest.shift();
              change(
                [
                  ...lines.slice(0, index + 1),
                  "",
                  `- ${value}`,
                  ...(rest[0]?.startsWith("#") ? [""] : []),
                  ...rest,
                ].join("\n"),
              );
            }
          }}
        />
      );
    }
    case "launch-room": {
      const statuses = lines.flatMap((line) => milestoneAt(line, Infinity)?.status ?? []);
      return (
        <Progress
          label="Release readiness"
          done={statuses.filter((status) => status === "Ready").length}
          total={statuses.length}
        />
      );
    }
    case "weekly-reset":
    case "weeknight-table": {
      const tasks = lines.flatMap((line) => line.match(taskLine)?.[1] ?? []);
      return (
        <Progress
          label={id === "weekly-reset" ? "Reset progress" : "Shopping list"}
          done={tasks.filter((task) => task.toLowerCase() === "x").length}
          total={tasks.length}
        />
      );
    }
    case "storyboard-desk":
    case "meeting-brief":
      return <Timeline title={id === "storyboard-desk" ? "Shot timing" : "Agenda timer"} steps={timedSteps(content)} />;
    case "weekend-atlas": {
      const days = lines.flatMap((line) => /^##\s+(Saturday|Sunday)\s*$/.exec(line)?.[1] ?? []);
      if (!days.length) return null;
      return (
        <nav className="starter-interaction starter-itinerary" aria-label="Itinerary">
          {days.map((day) => (
            <a
              key={day}
              href={"#starter-" + day.toLowerCase()}
              onClick={(event) => {
                event.preventDefault();
                const heading = document.getElementById("starter-" + day.toLowerCase());
                heading?.focus({ preventScroll: true });
                heading?.scrollIntoView({ block: "start" });
              }}
            >
              {day} <ArrowRight />
            </a>
          ))}
        </nav>
      );
    }
    case "moodboard-studio": {
      const palette = [...content.matchAll(/^- \*\*([^\n*]+)\*\* \(`(#[\da-f]{6})`\)/gim)];
      if (!palette.length) return null;
      return (
        <section className="starter-interaction starter-palette" aria-label="Palette">
          <strong>Palette</strong>
          <div>
            {palette.map(([, label, color]) => (
              <button key={label + color} aria-label={"Copy " + label + " " + color} onClick={() => copy(color)}>
                <span style={{ background: color }} />
                <span>
                  {label}
                  <small>{color.toUpperCase()}</small>
                </span>
              </button>
            ))}
          </div>
        </section>
      );
    }
  }
}
