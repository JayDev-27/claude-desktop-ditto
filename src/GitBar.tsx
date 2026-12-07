import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Check, CircleDot, ExternalLink, GitBranch, GitPullRequest, X } from "lucide-react";
import { native } from "./bridge";
import type { Attachment } from "./model";

/** Code → Changes: branch, Commit, Push and Create PR, like Claude Code's desktop app. */
export type GitInfo = {
  branch: string;
  default_branch: string;
  upstream: string | null;
  ahead: number;
  behind: number;
  changes: number;
  remote: boolean;
  gh: boolean;
  pr: {
    number: number;
    url: string;
    title: string;
    state: string;
    draft: boolean;
    checks: { passed: number; failed: number; pending: number };
    comments?: number;
  } | null;
};

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

export function GitBar({
  root,
  refresh,
  changed,
  suggestion,
  notify,
  ask,
  autoFix,
}: {
  autoFix?: { on: boolean; set: (on: boolean) => void };
  ask?: (text: string, file: Attachment) => void;
  root: string;
  refresh: number;
  /** Called after a commit, so the diff below reloads. */
  changed: () => void;
  /** The session's title, used to suggest a commit message and branch. */
  suggestion?: string;
  notify?: (s: string) => void;
}) {
  const [info, setInfo] = useState<GitInfo | null>(null),
    [problem, setProblem] = useState(""),
    [form, setForm] = useState<"commit" | "pr" | null>(null),
    [message, setMessage] = useState(""),
    [branch, setBranch] = useState(""),
    [newBranch, setNewBranch] = useState(false),
    [title, setTitle] = useState(""),
    [body, setBody] = useState(""),
    [draft, setDraft] = useState(false),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [tick, setTick] = useState(0),
    [pending, setPending] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    native<GitInfo>("git_info", { root })
      .then((v) => {
        if (!live) return;
        setInfo(v);
        setProblem("");
      })
      .catch((e) => live && (setInfo(null), setProblem(String(e))));
    return () => {
      live = false;
    };
  }, [root, refresh, tick]);
  // A pull request's checks change on their own; look again every 30 seconds.
  useEffect(() => {
    if (!info?.pr || info.pr.state !== "OPEN") return;
    const timer = window.setInterval(() => setTick((t) => t + 1), 30_000);
    return () => window.clearInterval(timer);
  }, [info?.pr]);
  // Say when a pull request's checks finish, like Claude's PR monitor.
  const running = info?.pr?.checks.pending ?? null;
  useEffect(() => {
    if (running === null) return;
    if (pending && running === 0 && info?.pr) {
      const { failed } = info.pr.checks;
      notify?.(
        failed
          ? `${failed} ${failed === 1 ? "check" : "checks"} failed on #${info.pr.number}`
          : `Checks passed on #${info.pr.number}`,
      );
    }
    setPending(running);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);
  if (problem) return <p className="git-bar muted small">{problem}</p>;
  if (!info) return null;
  const onDefault = info.branch === info.default_branch;
  const act = async (name: string, job: () => Promise<unknown>, done: string) => {
    setBusy(name);
    setError("");
    try {
      await job();
      notify?.(done);
      setForm(null);
      setTick((t) => t + 1);
      changed();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy("");
    }
  };
  const openCommit = () => {
    setMessage(suggestion ?? "");
    setNewBranch(onDefault && info.remote);
    setBranch("ditto/" + (slug(suggestion ?? "") || "changes"));
    setError("");
    setForm("commit");
  };
  const openPr = () => {
    setTitle(suggestion || info.branch.replace(/^ditto\//, "").replace(/[-_/]+/g, " "));
    setBody("");
    setDraft(false);
    setError("");
    setForm("pr");
  };
  const feedback = (kind: "checks" | "comments") =>
    act(
      kind,
      async () => {
        const text = await native<string>("git_pr_feedback", { root, kind });
        const n = info.pr!.number;
        ask?.(
          kind === "checks"
            ? `Fix the failing checks on pull request #${n}. The failures are attached. Commit the fix when the checks would pass.`
            : `Address the review comments on pull request #${n}. They're attached. Make the changes and reply with what you did for each.`,
          { name: kind === "checks" ? `pr-${n}-failing-checks.md` : `pr-${n}-review-comments.md`, content: text },
        );
      },
      kind === "checks" ? "Failing checks added to your message" : "Review comments added to your message",
    );
  const open = (url: string) => native("open_link", { url, browser: null }).catch(() => {});
  const c = info.pr?.checks;
  return (
    <div className="git-bar" role="region" aria-label="Git">
      <div className="git-row">
        <span className="git-branch" title={info.upstream ?? "Not pushed yet"}>
          <GitBranch />
          {info.branch}
        </span>
        {info.ahead > 0 && (
          <span className="git-count" aria-label={`${info.ahead} to push`}>
            <ArrowUp />
            {info.ahead}
          </span>
        )}
        {info.behind > 0 && (
          <span className="git-count" aria-label={`${info.behind} to pull`}>
            <ArrowDown />
            {info.behind}
          </span>
        )}
        <span className="git-actions">
          {info.changes > 0 && (
            <button onClick={openCommit} disabled={!!busy}>
              Commit
            </button>
          )}
          {info.remote && info.changes === 0 && (info.ahead > 0 || !info.upstream) && (
            <button
              disabled={!!busy}
              onClick={() => act("push", () => native("git_push", { root }), "Pushed " + info.branch)}
            >
              {busy === "push" ? "Pushing…" : "Push"}
            </button>
          )}
          {info.remote && !onDefault && !info.pr && info.changes === 0 && (
            <button
              className="primary"
              onClick={openPr}
              disabled={!!busy || !info.gh}
              title={info.gh ? "" : "Install the GitHub CLI (gh) to create pull requests"}
            >
              <GitPullRequest />
              Create PR
            </button>
          )}
        </span>
      </div>
      {info.pr && (
        <button className="git-pr" onClick={() => open(info.pr!.url)} aria-label={`Pull request ${info.pr.number}`}>
          <GitPullRequest />
          <span>
            #{info.pr.number} {info.pr.title}
          </span>
          <small className={"pr-state " + info.pr.state.toLowerCase()}>
            {info.pr.draft ? "Draft" : info.pr.state[0] + info.pr.state.slice(1).toLowerCase()}
          </small>
          <ExternalLink />
          {c && c.passed + c.failed + c.pending > 0 && (
            <small className="pr-checks" aria-label="Checks">
              {c.failed > 0 && (
                <span className="failed">
                  <X />
                  {c.failed} failed
                </span>
              )}
              {c.pending > 0 && (
                <span className="pending">
                  <CircleDot />
                  {c.pending} running
                </span>
              )}
              {c.passed > 0 && (
                <span className="passed">
                  <Check />
                  {c.passed} passed
                </span>
              )}
            </small>
          )}
        </button>
      )}
      {info.pr && info.pr.state === "OPEN" && ask && (
        <div className="git-row git-fix">
          {info.pr.checks.failed > 0 && (
            <button onClick={() => feedback("checks")} disabled={!!busy}>
              {busy === "checks" ? "Getting logs…" : "Fix failing checks"}
            </button>
          )}
          <button onClick={() => feedback("comments")} disabled={!!busy}>
            {busy === "comments" ? "Getting comments…" : "Address comments"}
          </button>
          {autoFix && (
            <label
              className="git-check git-autofix"
              title="When the checks fail or new review comments arrive, Ditto sends them to this session to fix"
            >
              <input
                type="checkbox"
                role="switch"
                checked={autoFix.on}
                onChange={(e) => autoFix.set(e.target.checked)}
              />
              Auto-fix
            </label>
          )}
        </div>
      )}
      {form === "commit" && (
        <form
          className="git-form"
          aria-label="Commit changes"
          onSubmit={(e) => {
            e.preventDefault();
            act(
              "commit",
              () => native("git_commit", { root, message, branch: newBranch ? branch : null }),
              `Committed ${info.changes} ${info.changes === 1 ? "file" : "files"}` + (newBranch ? " to " + branch : ""),
            );
          }}
        >
          <textarea
            aria-label="Commit message"
            placeholder="Describe the change"
            value={message}
            autoFocus
            onChange={(e) => setMessage(e.target.value)}
          />
          {onDefault && (
            <label className="git-check">
              <input type="checkbox" checked={newBranch} onChange={(e) => setNewBranch(e.target.checked)} />
              Commit to a new branch
            </label>
          )}
          {newBranch && <input aria-label="Branch name" value={branch} onChange={(e) => setBranch(e.target.value)} />}
          <div className="git-form-row">
            <button type="button" onClick={() => setForm(null)}>
              Cancel
            </button>
            <button className="primary" disabled={!message.trim() || !!busy}>
              {busy === "commit" ? "Committing…" : `Commit ${info.changes} ${info.changes === 1 ? "file" : "files"}`}
            </button>
          </div>
        </form>
      )}
      {form === "pr" && (
        <form
          className="git-form"
          aria-label="Create pull request"
          onSubmit={(e) => {
            e.preventDefault();
            act("pr", () => native<string>("git_create_pr", { root, title, body, draft }), "Pull request created");
          }}
        >
          <input aria-label="Pull request title" value={title} autoFocus onChange={(e) => setTitle(e.target.value)} />
          <textarea
            aria-label="Pull request description"
            placeholder="What changed and why (optional)"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <label className="git-check">
            <input type="checkbox" checked={draft} onChange={(e) => setDraft(e.target.checked)} />
            Open as a draft
          </label>
          <div className="git-form-row">
            <button type="button" onClick={() => setForm(null)}>
              Cancel
            </button>
            <button className="primary" disabled={!title.trim() || !!busy}>
              {busy === "pr" ? "Creating…" : `Push and create PR into ${info.default_branch}`}
            </button>
          </div>
        </form>
      )}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
