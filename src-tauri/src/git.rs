//! Code → Changes: the branch, Commit, Push and Create PR, with the pull
//! request's checks, like Claude Code's desktop app. Git does the work; pull
//! requests use the GitHub CLI (`gh`) when it's installed and signed in.
use crate::workspace::Workspaces;
use serde::Serialize;
use std::{path::Path, time::Duration};
use tauri::State;
use tokio::process::Command;

type Result<T> = std::result::Result<T, String>;

async fn run(dir: &Path, program: &Path, args: &[&str], secs: u64) -> Result<String> {
    let path = format!(
        "/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin:{}",
        std::env::var("PATH").unwrap_or_default()
    );
    let mut cmd = Command::new(program);
    cmd.current_dir(dir)
        .args(args)
        .env("PATH", path)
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
    run(dir, Path::new("/usr/bin/git"), args, 60).await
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
                    "number,url,title,state,isDraft,statusCheckRollup",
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
        Path::new("/usr/bin/git"),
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
    fn counts_check_results() {
        let c = checks(&json!([
            {"conclusion":"SUCCESS"}, {"conclusion":"FAILURE"}, {"conclusion":"","status":"IN_PROGRESS"},
            {"state":"SUCCESS"}, {"state":"PENDING"}, {"conclusion":"SKIPPED"}
        ]));
        assert_eq!((c.passed, c.failed, c.pending), (3, 1, 2));
    }
}
