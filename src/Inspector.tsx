import { lazy, Suspense, useEffect, useState } from "react";
import { diffLines } from "diff";
const BrowserPanel = lazy(() =>
  import("./BrowserPanel").then((v) => ({ default: v.BrowserPanel })),
);
import {
  ArrowLeft,
  Terminal,
  File,
  Files,
  GitPullRequest,
  Globe,
  Paperclip,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { native } from "./bridge";
import { IconButton, Modal } from "./UI";
import type { Attachment, ToolCall } from "./model";
export function Inspector({
  root,
  close,
  attach,
  claudeLayout,
  openTerminal,
  chooseProject,
  initialTab,
}: {
  root: string;
  claudeLayout: boolean;
  openTerminal: () => void;
  chooseProject: () => void;
  initialTab: "home" | "files" | "browser";
  close: () => void;
  attach: (v: Attachment) => void;
}) {
  const [tab, setTab] = useState<"home" | "files" | "diff" | "browser">(
      initialTab,
    ),
    [list, setList] = useState<string[]>([]),
    [query, setQuery] = useState(""),
    [path, setPath] = useState(""),
    [content, setContent] = useState(""),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    setPath("");
    setContent("");
    setError("");
    setList([]);
    if (!root || tab === "home" || tab === "browser") {
      setBusy(false);
      return;
    }
    setBusy(true);
    const load =
      tab === "files"
        ? native<string[]>("project_files", { root }).then(
            (v) => live && setList(v),
          )
        : native<string>("git_diff", { root }).then(
            (v) => live && setContent(v),
          );
    load
      .catch((e) => live && setError(String(e)))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [root, tab, refresh]);
  useEffect(() => {
    if (!path) return;
    let live = true;
    setContent("");
    setError("");
    setBusy(true);
    native<string | null>("read_file", { root, path })
      .then((v) => {
        if (live) {
          if (v === null) setError("File no longer exists.");
          else setContent(v);
        }
      })
      .catch((e) => live && setError(String(e)))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [path, root]);
  return (
    <aside className="inspector">
      <div className="panel-title">
        {claudeLayout && tab !== "home" && (
          <IconButton label="Back to side panel" onClick={() => setTab("home")}>
            <ArrowLeft />
          </IconButton>
        )}
        <b>
          {claudeLayout
            ? tab === "home"
              ? "Open in side panel"
              : tab === "files"
                ? "Files"
                : tab === "browser"
                  ? "Browser"
                  : "Changes"
            : "Project"}
        </b>
        {tab !== "home" && tab !== "browser" && root && (
          <IconButton
            onClick={() => setRefresh((n) => n + 1)}
            label="Refresh project"
          >
            <RefreshCw />
          </IconButton>
        )}
        <IconButton onClick={close} label="Close project panel">
          <X />
        </IconButton>
      </div>
      {tab === "home" && (
        <div className="panel-launcher">
          <button onClick={() => setTab("diff")}>
            <GitPullRequest />
            Changes
          </button>
          <button onClick={() => setTab("browser")}>
            <Globe />
            Browser
          </button>
          <button onClick={() => setTab("files")}>
            <Files />
            Files
          </button>
          <button onClick={openTerminal}>
            <Terminal />
            Terminal
          </button>
        </div>
      )}
      {claudeLayout && (
        <Suspense fallback={<small>Opening browser…</small>}>
          <BrowserPanel visible={tab === "browser"} />
        </Suspense>
      )}
      {!claudeLayout && (
        <div className="tabs">
          <button
            className={tab === "files" ? "current" : ""}
            onClick={() => setTab("files")}
          >
            <Files />
            Files
          </button>
          <button
            className={tab === "diff" ? "current" : ""}
            onClick={() => setTab("diff")}
          >
            <GitPullRequest />
            Changes
          </button>
        </div>
      )}
      {!root && (tab === "files" || tab === "diff") && (
        <button onClick={chooseProject}>
          <Files /> Choose a project folder
        </button>
      )}
      {busy && <small>Loading…</small>}
      {error && <p className="notice">{error}</p>}
      {root && tab === "files" && !path && (
        <>
          <label className="searchmini">
            <Search />
            <input
              placeholder="Find file"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="filelist">
            {list
              .filter((v) => v.toLowerCase().includes(query.toLowerCase()))
              .map((v) => (
                <button key={v} onClick={() => setPath(v)}>
                  <File />
                  {v}
                </button>
              ))}
          </div>
        </>
      )}
      {path && (
        <>
          <button className="subtle" onClick={() => setPath("")}>
            ← All files
          </button>
          <strong className="filepath">{path}</strong>
          {!error && !busy && (
            <button onClick={() => attach({ name: path, content })}>
              <Paperclip />
              Attach to message
            </button>
          )}
        </>
      )}
      {root && (path || tab === "diff") && !error && !busy && (
        <pre className="filetext">
          {content ||
            (tab === "diff" ? "Working tree is clean." : "Empty file.")}
        </pre>
      )}
    </aside>
  );
}
export function Review({
  root,
  call,
  close,
  finish,
}: {
  root: string;
  call: ToolCall;
  close: () => void;
  finish: (result: string) => void;
}) {
  const [before, setBefore] = useState<string | null>(null),
    [error, setError] = useState(""),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false);
  let args: { path?: string; content?: string } = {};
  try {
    args = JSON.parse(call.function.arguments);
  } catch {
    /* Invalid arguments are shown by the validation below. */
  }
  const path = args?.path,
    after = args?.content,
    write = call.function.name === "propose_file";
  useEffect(() => {
    let live = true;
    if (
      typeof path !== "string" ||
      (write && typeof after !== "string") ||
      !["propose_file", "read_project_file"].includes(call.function.name)
    ) {
      setError("Unsupported tool or invalid arguments.");
      return;
    }
    native<string | null>("read_file", { root, path })
      .then((v) => {
        if (live) {
          setBefore(v);
          if (v === null && !write) setError("File does not exist.");
          else setReady(true);
        }
      })
      .catch((e) => live && setError(String(e)));
    return () => {
      live = false;
    };
  }, [root, path, write, after, call.function.name]);
  const approve = async () => {
    setBusy(true);
    try {
      if (write) await native("apply_edit", { root, path, before, after });
      finish(write ? "Applied the reviewed edit to " + path : (before ?? ""));
    } catch (e) {
      setError(String(e));
      setReady(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={write ? "Review file edit" : "Review file read"}
      close={close}
      wide
    >
      <div className="form">
        <strong>{path}</strong>
        <small>
          {write
            ? "Applying writes this change to the selected project."
            : "Approving sends this file to the selected model."}
        </small>
        {error && <p className="notice">{error}</p>}
        {ready &&
          (write ? (
            <pre className="diff">
              {diffLines(before || "", after || "").map((part, i) => (
                <span
                  key={i}
                  className={part.added ? "add" : part.removed ? "remove" : ""}
                >
                  {part.value}
                </span>
              ))}
            </pre>
          ) : (
            <pre>{before}</pre>
          ))}
        <div className="actions">
          <button
            disabled={busy}
            onClick={() => finish("User declined this request.")}
          >
            Decline
          </button>
          <button
            disabled={!ready || busy}
            className="primary"
            onClick={approve}
          >
            {write ? "Apply edit" : "Allow read"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
