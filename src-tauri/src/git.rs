//! Code → Changes: the branch, Commit, Push and Create PR, with the pull
//! request's checks, like Claude Code's desktop app. Git does the work; pull
//! requests use the GitHub CLI (`gh`) when it's installed and signed in.
use crate::workspace::Workspaces;
use serde::Serialize;
use std::{path::Path, time::Duration};
use tauri::State;
use tokio::process::Command;

type Result<T> = std::result::Result<T, String>;

const GIT_BIN: &str = if cfg!(windows) { "git" } else { "/usr/bin/git" };

async fn run(dir: &Path, program: &Path, args: &[&str], secs: u64) -> Result<String> {
    let mut cmd = Command::new(program);
    #[cfg(unix)]
    {
        let path = format!(
            "/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin:{}",
            std::env::var("PATH").unwrap_or_default()
        );
        cmd.env("PATH", path);
    }
    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.current_dir(dir)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GH_PROMPT_DISABLED", "1")
        .env("GH_NO_UPDATE_NOTIFIER", "1")
        .stdin(std::process::Stdio::null())
        .kill_on_drop(true);
    let o = tokio::time::timeout(Duration::from_secs(secs), cmd.output())
        .await
        .map_err(|_| "That took too long, so Ditto stopped it.".to_string())?
        .map_err(|e| e.to_string())?;
    if !o.status.success() {
        let msg = String::from_utf8_lossy(&o.stderr).trim().to_string();
        return Err(if msg.is_empty() {
            String::from_utf8_lossy(&o.stdout).trim().to_string()
        } else {
            msg
        });
    }
    Ok(String::from_utf8_lossy(&o.stdout).trim_end().to_string())
}

async fn git(dir: &Path, args: &[&str]) -> Result<String> {
    run(dir, Path::new(GIT_BIN), args, 60).await
}

#[derive(Serialize, Default, Debug)]
pub struct Checks {
    passed: u32,
    failed: u32,
    pending: u32,
}

#[derive(Serialize, Debug)]
pub struct Pr {
    number: u64,
    url: String,
    title: String,
    state: String,
    draft: bool,
    checks: Checks,
    /** Reviews with a body plus conversation comments, to notice new feedback. */
    comments: u32,
}

#[derive(Serialize, Default, Debug)]
pub struct Info {
    branch: String,
    default_branch: String,
    upstream: Option<String>,
    ahead: u32,
    behind: u32,
    changes: u32,
    remote: bool,
    gh: bool,
    pr: Option<Pr>,
}

/// Counts check results from `gh pr view --json statusCheckRollup`.
fn checks(rollup: &serde_json::Value) -> Checks {
    let mut c = Checks::default();
    for item in rollup.as_array().into_iter().flatten() {
        let result = item["conclusion"]
            .as_str()
            .filter(|s| !s.is_empty())
            .or(item["state"].as_str())
            .unwrap_or("")
            .to_ascii_uppercase();
        match result.as_str() {
            "SUCCESS" | "NEUTRAL" | "SKIPPED" => c.passed += 1,
            "FAILURE" | "ERROR" | "CANCELLED" | "TIMED_OUT" | "ACTION_REQUIRED"
            | "STARTUP_FAILURE" => c.failed += 1,
            _ => c.pending += 1,
        }
    }
    c
}

/// Conversation comments plus reviews that say something.
fn feedback_count(v: &serde_json::Value) -> u32 {
    let comments = v["comments"].as_array().map_or(0, |a| a.len());
    let reviews = v["reviews"].as_array().map_or(0, |a| {
        a.iter()
            // Line comments arrive as a review with no body, so count those too.
            .filter(|r| {
                !r["body"].as_str().unwrap_or("").trim().is_empty()
                    || matches!(r["state"].as_str(), Some("COMMENTED" | "CHANGES_REQUESTED"))
            })
            .count()
    });
    (comments + reviews) as u32
}

pub async fn info(dir: &Path) -> Result<Info> {
    let status = git(dir, &["status", "--porcelain=v2", "--branch"])
        .await
        .map_err(|e| {
            if e.contains("not a git repository") {
                "This folder isn't a Git repository.".to_string()
            } else {
                e
            }
        })?;
    let mut i = Info::default();
    for line in status.lines() {
        if let Some(b) = line.strip_prefix("# branch.head ") {
            i.branch = b.to_string();
        } else if let Some(u) = line.strip_prefix("# branch.upstream ") {
            i.upstream = Some(u.to_string());
        } else if let Some(ab) = line.strip_prefix("# branch.ab ") {
            let mut parts = ab.split(' ');
            i.ahead = parts
                .next()
                .and_then(|v| v.trim_start_matches('+').parse().ok())
                .unwrap_or(0);
            i.behind = parts
                .next()
                .and_then(|v| v.trim_start_matches('-').parse().ok())
                .unwrap_or(0);
        } else if !line.starts_with('#') && !line.is_empty() {
            i.changes += 1;
        }
    }
    i.remote = git(dir, &["remote", "get-url", "origin"]).await.is_ok();
    i.default_branch = git(
        dir,
        &["symbolic-ref", "--short", "refs/remotes/origin/HEAD"],
    )
    .await
    .ok()
    .and_then(|v| v.strip_prefix("origin/").map(str::to_string))
    .unwrap_or_else(|| {
        if i.branch == "master" {
            "master".into()
        } else {
            "main".into()
        }
    });
    if let Ok(gh) = crate::harness::executable("gh") {
        i.gh = true;
        if i.remote && i.branch != i.default_branch {
            if let Ok(out) = run(
                dir,
                &gh,
                &[
                    "pr",
                    "view",
                    "--json",
                    "number,url,title,state,isDraft,statusCheckRollup,comments,reviews",
                ],
                20,
            )
            .await
            {
                if let Ok(v) = serde_json::from_str::<serde_json::Value>(&out) {
                    i.pr = Some(Pr {
                        number: v["number"].as_u64().unwrap_or(0),
                        url: v["url"].as_str().unwrap_or("").into(),
                        title: v["title"].as_str().unwrap_or("").into(),
                        state: v["state"].as_str().unwrap_or("").into(),
                        draft: v["isDraft"].as_bool().unwrap_or(false),
                        checks: checks(&v["statusCheckRollup"]),
                        comments: feedback_count(&v),
                    });
                }
            }
        }
    }
    Ok(i)
}

pub async fn commit(dir: &Path, message: &str, branch: Option<&str>) -> Result<String> {
    if message.trim().is_empty() {
        return Err("Write a commit message first.".into());
    }
    if let Some(b) = branch.map(str::trim).filter(|b| !b.is_empty()) {
        git(dir, &["check-ref-format", "--branch", b])
            .await
            .map_err(|_| format!("“{b}” isn't a valid branch name."))?;
        git(dir, &["switch", "-c", b]).await?;
    }
    git(dir, &["add", "-A"]).await?;
    git(dir, &["commit", "-m", message.trim()]).await?;
    git(dir, &["rev-parse", "--short", "HEAD"]).await
}

pub async fn push(dir: &Path) -> Result<()> {
    run(
        dir,
        Path::new(GIT_BIN),
        &["push", "-u", "origin", "HEAD"],
        120,
    )
    .await
    .map(|_| ())
}

#[tauri::command]
pub async fn git_info(root: String, ws: State<'_, Workspaces>) -> Result<Info> {
    info(&ws.root(&root)?).await
}

#[tauri::command]
pub async fn git_commit(
    root: String,
    message: String,
    branch: Option<String>,
    ws: State<'_, Workspaces>,
) -> Result<String> {
    commit(&ws.root(&root)?, &message, branch.as_deref()).await
}

#[tauri::command]
pub async fn git_push(root: String, ws: State<'_, Workspaces>) -> Result<()> {
    push(&ws.root(&root)?).await
}

/// Pushes the branch and opens a pull request with the GitHub CLI; returns its URL.
#[tauri::command]
pub async fn git_create_pr(
    root: String,
    title: String,
    body: String,
    draft: bool,
    ws: State<'_, Workspaces>,
) -> Result<String> {
    let dir = ws.root(&root)?;
    let gh = crate::harness::executable("gh").map_err(|_| {
        "Install the GitHub CLI (gh) and run `gh auth login` to create pull requests.".to_string()
    })?;
    if title.trim().is_empty() {
        return Err("Give the pull request a title.".into());
    }
    push(&dir).await?;
    let mut args = vec![
        "pr",
        "create",
        "--title",
        title.trim(),
        "--body",
        body.as_str(),
    ];
    if draft {
        args.push("--draft");
    }
    let out = run(&dir, &gh, &args, 60).await?;
    Ok(out
        .lines()
        .rev()
        .find(|l| l.starts_with("https://"))
        .unwrap_or(&out)
        .to_string())
}

/// The job id in a GitHub Actions check's details URL (…/runs/<run>/job/<job>).
fn job_id(url: &str) -> Option<&str> {
    let rest = &url[url.find("/job/")? + 5..];
    let id = rest.split(['/', '?', '#']).next()?;
    (!id.is_empty() && id.bytes().all(|b| b.is_ascii_digit())).then_some(id)
}

const MAX_LOG: usize = 12_000;

/// `gh run view --log-failed` starts each line with the job, the step and a
/// timestamp; keep only the message.
fn clean_log(log: &str) -> String {
    log.lines()
        .map(|l| {
            let msg = l.splitn(3, '\t').nth(2).unwrap_or(l);
            match msg.split_once(' ') {
                Some((ts, rest))
                    if ts.len() >= 20 && ts.as_bytes()[4] == b'-' && ts.ends_with('Z') =>
                {
                    rest
                }
                _ => msg,
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// Keeps the end of a log, where the error usually is.
fn tail(log: &str, max: usize) -> String {
    if log.len() <= max {
        return log.to_string();
    }
    let mut start = log.len() - max;
    while !log.is_char_boundary(start) {
        start += 1;
    }
    format!("…(earlier lines left out)\n{}", &log[start..])
}

/// What to fix on the open pull request, as Markdown: the failing checks with
/// the end of each GitHub Actions log, or the review comments.
#[tauri::command]
pub async fn git_pr_feedback(
    root: String,
    kind: String,
    ws: State<'_, Workspaces>,
) -> Result<String> {
    let dir = ws.root(&root)?;
    let gh = crate::harness::executable("gh")
        .map_err(|_| "Install the GitHub CLI (gh) first.".to_string())?;
    if kind == "comments" {
        let out = run(
            &dir,
            &gh,
            &["pr", "view", "--json", "number,reviews,comments"],
            30,
        )
        .await?;
        let v: serde_json::Value = serde_json::from_str(&out).map_err(|e| e.to_string())?;
        let mut md = format!("# Review comments on pull request #{}\n", v["number"]);
        let mut n = 0;
        for r in v["reviews"].as_array().into_iter().flatten() {
            let body = r["body"].as_str().unwrap_or("").trim();
            if body.is_empty() {
                continue;
            }
            n += 1;
            md += &format!(
                "\n## {} ({})\n{}\n",
                r["author"]["login"].as_str().unwrap_or("reviewer"),
                r["state"].as_str().unwrap_or(""),
                body
            );
        }
        for c in v["comments"].as_array().into_iter().flatten() {
            n += 1;
            md += &format!(
                "\n## {}\n{}\n",
                c["author"]["login"].as_str().unwrap_or("someone"),
                c["body"].as_str().unwrap_or("").trim()
            );
        }
        // Line comments on the code come from the API.
        if let Ok(out) = run(
            &dir,
            &gh,
            &[
                "api",
                "repos/{owner}/{repo}/pulls/{number}/comments"
                    .replace("{number}", &v["number"].to_string())
                    .as_str(),
                "--jq",
                ".[] | {path, line: (.line // .original_line), user: .user.login, body}",
            ],
            30,
        )
        .await
        {
            for line in out.lines() {
                if let Ok(c) = serde_json::from_str::<serde_json::Value>(line) {
                    n += 1;
                    md += &format!(
                        "\n## {} on {}:{}\n{}\n",
                        c["user"].as_str().unwrap_or("someone"),
                        c["path"].as_str().unwrap_or("?"),
                        c["line"],
                        c["body"].as_str().unwrap_or("").trim()
                    );
                }
            }
        }
        if n == 0 {
            return Err("The pull request has no comments yet.".into());
        }
        return Ok(tail(&md, 60_000));
    }
    let out = run(
        &dir,
        &gh,
        &["pr", "view", "--json", "number,statusCheckRollup"],
        30,
    )
    .await?;
    let v: serde_json::Value = serde_json::from_str(&out).map_err(|e| e.to_string())?;
    let mut md = format!("# Failing checks on pull request #{}\n", v["number"]);
    let mut n = 0;
    for c in v["statusCheckRollup"].as_array().into_iter().flatten() {
        let result = c["conclusion"]
            .as_str()
            .filter(|s| !s.is_empty())
            .or(c["state"].as_str())
            .unwrap_or("")
            .to_ascii_uppercase();
        if !matches!(
            result.as_str(),
            "FAILURE" | "ERROR" | "CANCELLED" | "TIMED_OUT" | "ACTION_REQUIRED" | "STARTUP_FAILURE"
        ) {
            continue;
        }
        n += 1;
        let name = c["name"]
            .as_str()
            .or(c["context"].as_str())
            .unwrap_or("check");
        let url = c["detailsUrl"]
            .as_str()
            .or(c["targetUrl"].as_str())
            .unwrap_or("");
        md += &format!("\n## {name} ({})\n{url}\n", result.to_lowercase());
        if let Some(job) = job_id(url) {
            match run(
                &dir,
                &gh,
                &["run", "view", "--job", job, "--log-failed"],
                60,
            )
            .await
            {
                Ok(log) if !log.trim().is_empty() => {
                    md += &format!("\n```\n{}\n```\n", tail(&clean_log(&log), MAX_LOG))
                }
                _ => md += "\n(Couldn't get this job's log.)\n",
            }
        }
    }
    if n == 0 {
        return Err("No checks are failing.".into());
    }
    Ok(md)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    async fn sh(dir: &Path, args: &[&str]) {
        git(dir, args).await.unwrap();
    }

    #[tokio::test]
    async fn commits_on_a_new_branch_and_pushes() {
        let tmp = tempfile::tempdir().unwrap();
        let remote = tmp.path().join("remote.git");
        let repo = tmp.path().join("repo");
        std::fs::create_dir_all(&repo).unwrap();
        sh(
            tmp.path(),
            &[
                "init",
                "-q",
                "--bare",
                "-b",
                "main",
                remote.to_str().unwrap(),
            ],
        )
        .await;
        sh(&repo, &["init", "-q", "-b", "main"]).await;
        sh(&repo, &["config", "user.email", "test@example.com"]).await;
        sh(&repo, &["config", "user.name", "Test"]).await;
        sh(&repo, &["config", "commit.gpgsign", "false"]).await;
        sh(
            &repo,
            &["remote", "add", "origin", remote.to_str().unwrap()],
        )
        .await;
        std::fs::write(repo.join("a.txt"), "one\n").unwrap();
        commit(&repo, "First", None).await.unwrap();
        push(&repo).await.unwrap();

        std::fs::write(repo.join("a.txt"), "two\n").unwrap();
        std::fs::write(repo.join("b.txt"), "new\n").unwrap();
        let i = info(&repo).await.unwrap();
        assert_eq!((i.branch.as_str(), i.changes, i.remote), ("main", 2, true));
        assert_eq!(i.upstream.as_deref(), Some("origin/main"));

        assert!(commit(&repo, "  ", None)
            .await
            .unwrap_err()
            .contains("commit message"));
        assert!(commit(&repo, "x", Some("bad..name"))
            .await
            .unwrap_err()
            .contains("valid branch"));
        commit(&repo, "Second", Some("feature/two")).await.unwrap();
        let i = info(&repo).await.unwrap();
        assert_eq!(
            (i.branch.as_str(), i.changes, i.upstream),
            ("feature/two", 0, None)
        );
        push(&repo).await.unwrap();
        let i = info(&repo).await.unwrap();
        assert_eq!(
            (i.upstream.as_deref(), i.ahead, i.behind),
            (Some("origin/feature/two"), 0, 0)
        );
        let log = git(&remote, &["log", "--format=%s", "feature/two"])
            .await
            .unwrap();
        assert_eq!(log, "Second\nFirst");
    }

    #[tokio::test]
    async fn says_when_a_folder_is_not_a_repository() {
        let tmp = tempfile::tempdir().unwrap();
        assert_eq!(
            info(tmp.path()).await.unwrap_err(),
            "This folder isn't a Git repository."
        );
    }

    #[test]
    fn finds_job_ids_and_keeps_log_ends() {
        assert_eq!(
            job_id("https://github.com/a/b/actions/runs/123/job/456"),
            Some("456")
        );
        assert_eq!(
            job_id("https://github.com/a/b/actions/runs/123/job/456?pr=7"),
            Some("456")
        );
        assert_eq!(job_id("https://ci.example.com/build/9"), None);
        let t = tail(&"é".repeat(100), 51);
        assert!(t.starts_with("…(earlier lines left out)\n") && t.ends_with('é'));
        assert_eq!(tail("short", 100), "short");
        let log = "test\tTest\t2026-12-07T20:37:36.0109008Z make: *** Error 1\ntest\tTest\t2026-12-07T20:37:36.0129083Z ##[error]exit code 2";
        assert_eq!(clean_log(log), "make: *** Error 1\n##[error]exit code 2");
    }

    #[test]
    fn counts_feedback() {
        let v = json!({"comments":[{"body":"a"},{"body":"b"}],"reviews":[{"body":"","state":"APPROVED"},{"body":"Rename this"},{"body":"","state":"COMMENTED"}]});
        assert_eq!(feedback_count(&v), 4);
        assert_eq!(feedback_count(&json!({})), 0);
    }

    #[test]
    fn counts_check_results() {
        let c = checks(&json!([
            {"conclusion":"SUCCESS"}, {"conclusion":"FAILURE"}, {"conclusion":"","status":"IN_PROGRESS"},
            {"state":"SUCCESS"}, {"state":"PENDING"}, {"conclusion":"SKIPPED"}
        ]));
        assert_eq!((c.passed, c.failed, c.pending), (3, 1, 2));
    }
}

// Checkpoints: a snapshot of the working folder (every file git doesn't ignore) taken
// before each Code turn, so "Restore code" can put the files back. The snapshot is a git
// tree written through a temporary index: the branch, the real index and the stash are
// never touched.

/// Git with its own index file.
async fn git_with_index(dir: &Path, index: &Path, args: &[&str]) -> Result<String> {
    let mut cmd = Command::new(GIT_BIN);
    cmd.current_dir(dir)
        .args(args)
        .env("GIT_INDEX_FILE", index)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .stdin(std::process::Stdio::null())
        .kill_on_drop(true);
    let o = tokio::time::timeout(Duration::from_secs(120), cmd.output())
        .await
        .map_err(|_| "Git took too long.".to_string())?
        .map_err(|e| e.to_string())?;
    if !o.status.success() {
        return Err(String::from_utf8_lossy(&o.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&o.stdout).trim_end().to_string())
}

/// A temporary index, seeded from the real one so unchanged files aren't hashed again.
async fn scratch_index(top: &Path) -> Result<tempfile::TempPath> {
    let tmp = tempfile::NamedTempFile::new()
        .map_err(|e| e.to_string())?
        .into_temp_path();
    let real = git(
        top,
        &["rev-parse", "--path-format=absolute", "--git-path", "index"],
    )
    .await?;
    if std::fs::copy(&real, &tmp).is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    Ok(tmp)
}

pub async fn checkpoint(dir: &Path) -> Result<Option<String>> {
    let Ok(top) = git(dir, &["rev-parse", "--show-toplevel"]).await else {
        return Ok(None);
    };
    let top = Path::new(&top);
    let index = scratch_index(top).await?;
    git_with_index(top, &index, &["add", "-A"]).await?;
    Ok(Some(git_with_index(top, &index, &["write-tree"]).await?))
}

pub async fn restore(dir: &Path, tree: &str) -> Result<u32> {
    if tree.len() < 7 || !tree.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("Not a checkpoint.".into());
    }
    let top = git(dir, &["rev-parse", "--show-toplevel"]).await?;
    let top = Path::new(&top);
    let kind = git(top, &["cat-file", "-t", tree])
        .await
        .map_err(|_| "That checkpoint is gone.".to_string())?;
    if kind != "tree" {
        return Err("Not a checkpoint.".into());
    }
    // Files there now that the checkpoint didn't have are removed.
    let now = git(top, &["ls-files", "-co", "--exclude-standard", "-z"]).await?;
    let then = git(top, &["ls-tree", "-r", "-z", "--name-only", tree]).await?;
    let keep: std::collections::HashSet<&str> =
        then.split('\0').filter(|p| !p.is_empty()).collect();
    let mut removed = 0;
    for p in now
        .split('\0')
        .filter(|p| !p.is_empty() && !keep.contains(p))
    {
        if std::fs::remove_file(top.join(p)).is_ok() {
            removed += 1;
        }
    }
    let index = tempfile::NamedTempFile::new()
        .map_err(|e| e.to_string())?
        .into_temp_path();
    let _ = std::fs::remove_file(&index);
    git_with_index(top, &index, &["read-tree", tree]).await?;
    git_with_index(top, &index, &["checkout-index", "-a", "-f"]).await?;
    Ok(removed + keep.len() as u32)
}

#[tauri::command]
pub async fn git_checkpoint(root: String, ws: State<'_, Workspaces>) -> Result<Option<String>> {
    checkpoint(&ws.root(&root)?).await
}

#[tauri::command]
pub async fn git_restore(root: String, tree: String, ws: State<'_, Workspaces>) -> Result<u32> {
    restore(&ws.root(&root)?, &tree).await
}

/// One file a turn changed, like a row of Claude Code's "Changed N files" card.
#[derive(Serialize, Debug, PartialEq)]
pub struct TurnFile {
    pub path: String,
    /// A (added), D (deleted) or M (modified).
    pub status: String,
    /// Lines added and removed; none for binary files.
    pub add: Option<u32>,
    pub del: Option<u32>,
}

fn is_tree_id(v: &str) -> bool {
    v.len() >= 7 && v.len() <= 64 && v.chars().all(|c| c.is_ascii_hexdigit())
}

/// What changed between two checkpoints, or between one and the files now.
pub async fn turn_changes(dir: &Path, from: &str, to: Option<&str>) -> Result<Vec<TurnFile>> {
    if !is_tree_id(from) || to.is_some_and(|t| !is_tree_id(t)) {
        return Err("Not a checkpoint.".into());
    }
    let top = git(dir, &["rev-parse", "--show-toplevel"]).await?;
    let top = Path::new(&top);
    let to = match to {
        Some(t) => t.to_string(),
        None => checkpoint(top)
            .await?
            .ok_or_else(|| "Not a git repository.".to_string())?,
    };
    let args = |kind: &'static str| ["diff-tree", "-r", "--no-renames", kind, "-z"];
    let mut names = args("--name-status").to_vec();
    names.extend([from, to.as_str()]);
    let mut nums = args("--numstat").to_vec();
    nums.extend([from, to.as_str()]);
    let names = git(top, &names).await?;
    let nums = git(top, &nums).await?;
    Ok(parse_turn_changes(&names, &nums))
}

fn parse_turn_changes(names: &str, nums: &str) -> Vec<TurnFile> {
    let mut counts = std::collections::HashMap::new();
    for entry in nums.split('\0').filter(|v| !v.is_empty()) {
        let mut it = entry.splitn(3, '\t');
        let (Some(a), Some(d), Some(path)) = (it.next(), it.next(), it.next()) else {
            continue;
        };
        counts.insert(path.to_string(), (a.parse().ok(), d.parse().ok()));
    }
    let parts: Vec<&str> = names.split('\0').filter(|v| !v.is_empty()).collect();
    parts
        .chunks(2)
        .filter_map(|c| {
            let [status, path] = c else { return None };
            let (add, del) = counts.get(*path).copied().unwrap_or((None, None));
            Some(TurnFile {
                path: path.to_string(),
                status: status.chars().next().unwrap_or('M').to_string(),
                add,
                del,
            })
        })
        .collect()
}

#[tauri::command]
pub async fn git_turn_changes(
    root: String,
    from: String,
    to: Option<String>,
    ws: State<'_, Workspaces>,
) -> Result<Vec<TurnFile>> {
    turn_changes(&ws.root(&root)?, &from, to.as_deref()).await
}

#[cfg(test)]
mod checkpoints {
    use super::*;
    #[test]
    fn parses_turn_changes() {
        let names = "M\0src/a.ts\0A\0b.png\0D\0old.txt\0";
        let nums = "10\t2\tsrc/a.ts\0-\t-\tb.png\x000\t5\told.txt\0";
        let v = parse_turn_changes(names, nums);
        assert_eq!(v.len(), 3);
        assert_eq!(
            (v[0].status.as_str(), v[0].add, v[0].del),
            ("M", Some(10), Some(2))
        );
        assert_eq!((v[1].path.as_str(), v[1].add), ("b.png", None));
        assert_eq!((v[2].status.as_str(), v[2].del), ("D", Some(5)));
    }

    #[tokio::test]
    async fn lists_a_turns_changes_and_refuses_bad_ids() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path();
        std::process::Command::new(GIT_BIN)
            .current_dir(p)
            .args(["init", "-q"])
            .output()
            .unwrap();
        std::fs::write(p.join("a.txt"), "one\n").unwrap();
        std::fs::write(p.join("gone.txt"), "x\n").unwrap();
        let tree = checkpoint(p).await.unwrap().unwrap();
        std::fs::write(p.join("a.txt"), "one\ntwo\n").unwrap();
        std::fs::remove_file(p.join("gone.txt")).unwrap();
        std::fs::write(p.join("new.txt"), "n\n").unwrap();
        let v = turn_changes(p, &tree, None).await.unwrap();
        let by = |f: &str| v.iter().find(|x| x.path == f).unwrap();
        assert_eq!(
            (by("a.txt").status.as_str(), by("a.txt").add),
            ("M", Some(1))
        );
        assert_eq!(by("gone.txt").status, "D");
        assert_eq!(by("new.txt").status, "A");
        assert!(turn_changes(p, "--output=x", None).await.is_err());
    }

    #[tokio::test]
    async fn restores_edits_new_and_deleted_files() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path();
        let sh = |a: &[&str]| {
            std::process::Command::new(GIT_BIN)
                .current_dir(p)
                .args(a)
                .output()
                .unwrap()
        };
        sh(&["init", "-q"]);
        sh(&[
            "-c",
            "user.email=t@t",
            "-c",
            "user.name=t",
            "commit",
            "-q",
            "--allow-empty",
            "-m",
            "init",
        ]);
        std::fs::write(p.join("a.txt"), "one").unwrap();
        std::fs::write(p.join("keep.txt"), "keep").unwrap();
        std::fs::write(p.join(".gitignore"), "ignored.txt\n").unwrap();
        std::fs::write(p.join("ignored.txt"), "secret").unwrap();
        let tree = checkpoint(p).await.unwrap().unwrap();
        // The agent edits, adds and deletes files.
        std::fs::write(p.join("a.txt"), "two").unwrap();
        std::fs::write(p.join("new.txt"), "new").unwrap();
        std::fs::remove_file(p.join("keep.txt")).unwrap();
        restore(p, &tree).await.unwrap();
        assert_eq!(std::fs::read_to_string(p.join("a.txt")).unwrap(), "one");
        assert_eq!(std::fs::read_to_string(p.join("keep.txt")).unwrap(), "keep");
        assert!(!p.join("new.txt").exists());
        assert_eq!(
            std::fs::read_to_string(p.join("ignored.txt")).unwrap(),
            "secret"
        );
        // The real index and HEAD are untouched.
        let status = String::from_utf8(sh(&["status", "--porcelain"]).stdout).unwrap();
        assert!(
            status.contains("?? a.txt") && status.contains("?? keep.txt"),
            "{status}"
        );
        // Not a repository: no checkpoint, no error.
        assert!(checkpoint(tempfile::tempdir().unwrap().path())
            .await
            .unwrap()
            .is_none());
    }
}
