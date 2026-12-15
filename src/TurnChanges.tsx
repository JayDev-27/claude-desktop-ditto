import { useEffect, useState } from "react";
import { Code2 } from "lucide-react";
import { native } from "./bridge";

type TurnFile = { path: string; status: string; add: number | null; del: number | null };

/**
 * Claude Code's "Changed N files" card at the end of a turn: each file with
 * its line counts (red when deleted, green when added), Show more, Undo and
 * View changes with the totals.
 */
export function TurnChanges({
  root,
  from,
  to,
  undo,
  view,
}: {
  root: string;
  /** Checkpoint taken before the turn ran. */
  from: string;
  /** The next turn's checkpoint; the files now for the latest turn. */
  to?: string;
  undo?: () => void;
  view: () => void;
}) {
  const [files, setFiles] = useState<TurnFile[] | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    native<TurnFile[]>("git_turn_changes", { root, from, to: to ?? null })
      .then((v) => live && setFiles(v))
      .catch(() => live && setFiles([]));
    return () => {
      live = false;
    };
  }, [root, from, to]);
  if (!files?.length) return null;
  const shown = all ? files : files.slice(0, 3);
  const add = files.reduce((n, f) => n + (f.add ?? 0), 0);
  const del = files.reduce((n, f) => n + (f.del ?? 0), 0);
  const n = (v: number) => v.toLocaleString();
  return (
    <section className="turn-changes" aria-label={`Changed ${files.length} ${files.length === 1 ? "file" : "files"}`}>
      <header>
        <span>
          Changed {files.length} {files.length === 1 ? "file" : "files"}
        </span>
        {undo && (
          <button className="plain" onClick={undo}>
            Undo
          </button>
        )}
      </header>
      <ul>
        {shown.map((f) => (
          <li key={f.path}>
            <button className={"turn-file " + f.status} title={f.path} onClick={view}>
              <Code2 aria-hidden="true" />
              <span className="turn-file-name">{f.path.split("/").at(-1)}</span>
              {f.status !== "M" && <span className="turn-file-status">{f.status}</span>}
              {f.add !== null ? (
                <>
                  <span className="diff-add">+{n(f.add)}</span>
                  <span className="diff-del">−{n(f.del ?? 0)}</span>
                </>
              ) : (
                <span className="turn-file-binary">Binary</span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {files.length > 3 && (
        <button className="turn-more plain" onClick={() => setAll((v) => !v)}>
          {all ? "Show less" : `Show ${files.length - 3} more`}
        </button>
      )}
      <button className="turn-view plain" onClick={view}>
        View changes <span className="diff-add">+{n(add)}</span> <span className="diff-del">−{n(del)}</span>
      </button>
    </section>
  );
}
