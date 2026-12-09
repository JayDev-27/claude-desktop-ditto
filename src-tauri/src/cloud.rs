//! Cloud sessions: an agent that keeps working on another machine while your
//! Mac sleeps, like Claude's cloud sessions. Ditto runs it on your own SSH
//! server or in a GitHub Codespace, inside tmux, writing its event stream to
//! `~/.ditto/cloud/<id>/out.jsonl` there. The desktop reads new events
//! whenever it can reach the machine, so nothing is lost while it's away;
//! follow-up messages resume the same agent session.
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::process::Stdio;
use tokio::{io::AsyncWriteExt, process::Command};

type Result<T> = std::result::Result<T, String>;

#[derive(Deserialize, Clone, Debug)]
pub struct Target {
    /// "ssh" or "codespace".
    pub kind: String,
    /// An SSH host (alias from ~/.ssh/config, or user@host) or a Codespace name.
    pub name: String,
}

/// Host and Codespace names reach `ssh` and `gh` as arguments, so they must
/// look like names: no spaces, quotes, or a leading dash that would read as an option.
pub fn valid_name(v: &str) -> bool {
    !v.is_empty()
        && v.len() <= 200
        && !v.starts_with('-')
        && v.chars()
            .all(|c| c.is_ascii_alphanumeric() || "._-@:[]".contains(c))
}
pub fn valid_id(v: &str) -> bool {
    !v.is_empty() && v.len() <= 64 && v.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}
/// Quote a value for a POSIX shell.
pub fn sh(v: &str) -> String {
    format!("'{}'", v.replace('\'', "'\\''"))
}
/// A folder on the remote: `~/x` stays relative to the remote home.
fn remote_dir(v: &str) -> String {
    match v.strip_prefix("~/") {
        Some(rest) => format!("\"$HOME\"/{}", sh(rest)),
        None if v == "~" => "\"$HOME\"".into(),
        None => sh(v),
    }
}

/// Non-interactive SSH shells often miss the user's PATH; look where agents usually install.
const PATHS: &str = r#"export PATH="$HOME/.local/bin:$HOME/.npm-global/bin:$HOME/.bun/bin:$HOME/.cargo/bin:/usr/local/bin:/opt/homebrew/bin:$PATH"; [ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1; "#;

fn command(t: &Target, script: &str) -> Result<Command> {
    if !valid_name(&t.name) {
        return Err("That doesn't look like a host or Codespace name.".into());
    }
    let mut c = match t.kind.as_str() {
        "ssh" => {
            let ssh_bin = if cfg!(windows) { "ssh" } else { "/usr/bin/ssh" };
            let mut c = Command::new(ssh_bin);
            // An SSH config of its own, when set (used to test against a private server).
            if let Some(cfg) = std::env::var_os("DITTO_SSH_CONFIG") {
                c.arg("-F").arg(cfg);
            }
            c.args([
                "-o",
                "BatchMode=yes",
                "-o",
                "ConnectTimeout=12",
                "-o",
                "ServerAliveInterval=15",
                "--",
                &t.name,
                script,
            ]);
            c
        }
        "codespace" => {
            let mut c = Command::new(
                crate::harness::executable("gh")
                    .map_err(|_| "Install the GitHub CLI (gh) to use Codespaces.")?,
            );
            c.args(["codespace", "ssh", "-c", &t.name, "--", script]);
            c
        }
        _ => return Err("Unknown cloud environment.".into()),
    };
    c.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    Ok(c)
}
async fn run(t: &Target, script: &str, input: Option<&str>) -> Result<String> {
    let mut child = command(t, script)?.spawn().map_err(|e| e.to_string())?;
    let mut stdin = child.stdin.take();
    if let (Some(w), Some(text)) = (stdin.as_mut(), input) {
        w.write_all(text.as_bytes())
            .await
            .map_err(|e| e.to_string())?;
    }
    drop(stdin);
    let out = tokio::time::timeout(std::time::Duration::from_secs(90), child.wait_with_output())
        .await
        .map_err(|_| format!("{} didn't answer in time.", t.name))?
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        let err = err.trim();
        return Err(
            if err.contains("Permission denied") || err.contains("Host key verification") {
                format!("Can't sign in to {}: {err}. Ditto uses your SSH keys; check `ssh {}` works in Terminal.", t.name, t.name)
            } else if err.is_empty() {
                format!("{} stopped with an error.", t.name)
            } else {
                err.lines().last().unwrap_or(err).to_string()
            },
        );
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

/// Hosts from ~/.ssh/config, skipping wildcard patterns.
pub fn hosts_in(config: &str) -> Vec<String> {
    let mut out = Vec::new();
    for line in config.lines() {
        let line = line.trim();
        let mut words = line.split_whitespace();
        if !words.next().is_some_and(|w| w.eq_ignore_ascii_case("host")) {
            continue;
        }
        for h in words {
            if !h.contains(['*', '?', '!']) && valid_name(h) && !out.iter().any(|v| v == h) {
                out.push(h.to_string());
            }
        }
    }
    out
}
#[tauri::command]
pub fn cloud_hosts() -> Vec<String> {
    crate::harness::home_dir()
        .map(|h| h.join(".ssh/config"))
        .and_then(|p| std::fs::read_to_string(p).ok())
        .map(|c| hosts_in(&c))
        .unwrap_or_default()
}

#[derive(Serialize, Default, Debug, PartialEq)]
pub struct Check {
    pub home: String,
    pub tmux: bool,
    pub claude: bool,
    pub codex: bool,
    pub git: bool,
}
pub fn parse_check(out: &str) -> Check {
    let mut c = Check::default();
    for line in out.lines() {
        match line.split_once('=') {
            Some(("home", v)) => c.home = v.trim().into(),
            Some(("tmux", v)) => c.tmux = v.trim() == "1",
            Some(("claude", v)) => c.claude = v.trim() == "1",
            Some(("codex", v)) => c.codex = v.trim() == "1",
            Some(("git", v)) => c.git = v.trim() == "1",
            _ => {}
        }
    }
    c
}
/// Can Ditto reach the machine, and which agents are installed there?
#[tauri::command]
pub async fn cloud_check(target: Target) -> Result<Check> {
    let script = format!(
        "{PATHS}echo home=$HOME; for b in tmux claude codex git; do if command -v $b >/dev/null 2>&1; then echo $b=1; else echo $b=0; fi; done"
    );
    Ok(parse_check(&run(&target, &script, None).await?))
}

#[derive(Serialize)]
pub struct Codespace {
    name: String,
    label: String,
    repository: String,
    state: String,
}
#[tauri::command]
pub async fn codespaces() -> Result<Vec<Codespace>> {
    let gh = crate::harness::executable("gh")
        .map_err(|_| "Install the GitHub CLI (gh) to use Codespaces.")?;
    let out = Command::new(gh)
        .args([
            "codespace",
            "list",
            "--json",
            "name,displayName,repository,state",
        ])
        .output()
        .await
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(if err.contains("codespace\" scope") {
            "Give the GitHub CLI access to Codespaces: run `gh auth refresh -h github.com -s codespace` in Terminal.".into()
        } else if err.contains("auth") || err.contains("login") {
            "Sign in with `gh auth login` (with the codespace scope) to use Codespaces.".into()
        } else {
            err.trim().to_string()
        });
    }
    let list: Vec<Value> = serde_json::from_slice(&out.stdout).map_err(|e| e.to_string())?;
    Ok(list
        .into_iter()
        .filter_map(|v| {
            let name = v["name"].as_str()?.to_string();
            valid_name(&name).then(|| Codespace {
                label: v["displayName"]
                    .as_str()
                    .filter(|s| !s.is_empty())
                    .unwrap_or(&name)
                    .to_string(),
                repository: v["repository"].as_str().unwrap_or_default().to_string(),
                state: v["state"].as_str().unwrap_or_default().to_string(),
                name,
            })
        })
        .collect())
}

#[derive(Deserialize, Debug)]
pub struct Start {
    pub id: String,
    /// "claude" or "codex".
    pub agent: String,
    /// Folder on the machine to work in; empty clones `repo` into the session's folder.
    pub dir: String,
    pub repo: String,
    pub prompt: String,
    /// The agent's own session id, to continue a conversation.
    pub session: Option<String>,
    pub model: Option<String>,
}
fn clean_token(v: &str) -> bool {
    !v.is_empty()
        && v.len() <= 120
        && v.chars()
            .all(|c| c.is_ascii_alphanumeric() || "-_.:/".contains(c))
}
/// The script that runs one turn of the agent, detached from the SSH connection.
pub fn turn_script(s: &Start) -> Result<String> {
    if !valid_id(&s.id) {
        return Err("Bad session id.".into());
    }
    let resume = s.session.as_deref().filter(|v| clean_token(v));
    let model = s
        .model
        .as_deref()
        .filter(|v| clean_token(v) && *v != "default");
    let agent = match s.agent.as_str() {
        "claude" => {
            let mut a = String::from(
                "claude -p \"$(cat \"$D/prompt\")\" --output-format stream-json --verbose --permission-mode acceptEdits",
            );
            if let Some(r) = resume {
                a += &format!(" --resume {}", sh(r));
            }
            if let Some(m) = model {
                a += &format!(" --model {}", sh(m));
            }
            a
        }
        "codex" => {
            // Options go before `resume` so follow-ups get them too; workspace-write
            // lets it edit the project, and nobody is
            // there to approve, so it never asks.
            let mut a = String::from(
                "codex exec --json --skip-git-repo-check -s workspace-write -c 'approval_policy=\"never\"'",
            );
            if let Some(m) = model {
                a += &format!(" -m {}", sh(m));
            }
            if let Some(r) = resume {
                a += &format!(" resume {}", sh(r));
            }
            a + " \"$(cat \"$D/prompt\")\""
        }
        _ => return Err("Cloud sessions run Claude Code or Codex.".into()),
    };
    let work = if !s.dir.trim().is_empty() {
        remote_dir(s.dir.trim())
    } else if !s.repo.trim().is_empty() {
        "\"$D/repo\"".into()
    } else {
        "\"$D\"".into()
    };
    let clone = if s.dir.trim().is_empty() && !s.repo.trim().is_empty() {
        let repo = s.repo.trim();
        if !(repo.starts_with("https://") || repo.starts_with("git@") || repo.starts_with("ssh://"))
        {
            return Err("The repository must be an https:// or git@ address.".into());
        }
        format!("[ -d \"$D/repo/.git\" ] || git clone --quiet {} \"$D/repo\" >> \"$D/err.log\" 2>&1 || {{ echo 128 > \"$D/exit\"; exit 0; }}\n", sh(repo))
    } else {
        String::new()
    };
    let run = format!(
        "{PATHS}\nD=\"$HOME/.ditto/cloud/{id}\"\n{clone}cd {work} || {{ echo 'Folder not found on this machine.' >> \"$D/err.log\"; echo 1 > \"$D/exit\"; exit 0; }}\n{agent} < /dev/null >> \"$D/out.jsonl\" 2>> \"$D/err.log\"\necho $? > \"$D/exit\"\n",
        id = s.id
    );
    Ok(format!(
        "set -e\nD=\"$HOME/.ditto/cloud/{id}\"\nmkdir -p \"$D\"\ncat > \"$D/prompt\"\nrm -f \"$D/exit\"\nprintf %s {run} > \"$D/run.sh\"\nif command -v tmux >/dev/null 2>&1; then tmux kill-session -t ditto-{id} 2>/dev/null || true; tmux new-session -d -s ditto-{id} \"sh '$D/run.sh'\"; else ( trap '' HUP; exec sh \"$D/run.sh\" ) </dev/null >/dev/null 2>&1 & fi\necho started\n",
        id = s.id,
        run = sh(&run)
    ))
}
/// Start a turn: the first message, or a follow-up that resumes the session.
#[tauri::command]
pub async fn cloud_start(target: Target, start: Start) -> Result<()> {
    if start.prompt.trim().is_empty() {
        return Err("Type a message.".into());
    }
    let script = turn_script(&start)?;
    let out = run(&target, &script, Some(&start.prompt)).await?;
    if out.contains("started") {
        Ok(())
    } else {
        Err(format!("{} didn't start the session.", target.name))
    }
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Poll {
    /// Complete new lines of the event stream.
    pub lines: Vec<String>,
    /// Where the next poll starts.
    pub offset: u64,
    pub running: bool,
    pub exit: Option<i32>,
    pub error: String,
}
const SEP: &str = "---DITTO-EVENTS---";
pub fn poll_script(id: &str, offset: u64) -> String {
    format!(
        "D=\"$HOME/.ditto/cloud/{id}\"; if tmux has-session -t ditto-{id} 2>/dev/null || pgrep -f \"$D/run.sh\" >/dev/null 2>&1; then echo running=1; else echo running=0; fi; [ -f \"$D/exit\" ] && echo exit=$(cat \"$D/exit\"); echo err=$(tail -c 300 \"$D/err.log\" 2>/dev/null | tr '\\n' ' '); echo {SEP}; tail -c +{} \"$D/out.jsonl\" 2>/dev/null | head -c 2000000",
        offset + 1
    )
}
pub fn parse_poll(out: &str, offset: u64) -> Poll {
    let (head, body) = out.split_once(&format!("{SEP}\n")).unwrap_or((out, ""));
    let mut p = Poll {
        lines: vec![],
        offset,
        running: false,
        exit: None,
        error: String::new(),
    };
    for line in head.lines() {
        match line.split_once('=') {
            Some(("exit", v)) => p.exit = v.trim().parse().ok(),
            Some(("running", v)) => p.running = v.trim() == "1",
            Some(("err", v)) => p.error = v.trim().to_string(),
            _ => {}
        }
    }
    // Only whole lines: a line still being written is read next time.
    if let Some(end) = body.rfind('\n') {
        let done = &body[..=end];
        p.offset += done.len() as u64;
        p.lines = done
            .lines()
            .filter(|l| !l.trim().is_empty())
            .map(str::to_string)
            .collect();
    }
    if p.exit.is_some() {
        p.running = false;
    } else if !p.running {
        // Checked before the exit file, so a finished turn always has its code by now:
        // the agent went away without one (killed, or the machine restarted).
        p.exit = Some(-1);
        if p.error.is_empty() {
            p.error = "The agent stopped without finishing. The machine may have restarted.".into();
        }
    }
    p
}
/// New events since `offset`, and whether the agent is still working.
#[tauri::command]
pub async fn cloud_poll(target: Target, id: String, offset: u64) -> Result<Poll> {
    if !valid_id(&id) {
        return Err("Bad session id.".into());
    }
    Ok(parse_poll(
        &run(&target, &poll_script(&id, offset), None).await?,
        offset,
    ))
}
#[tauri::command]
pub async fn cloud_stop(target: Target, id: String) -> Result<()> {
    if !valid_id(&id) {
        return Err("Bad session id.".into());
    }
    let script = format!(
        "D=\"$HOME/.ditto/cloud/{id}\"; tmux kill-session -t ditto-{id} 2>/dev/null; pkill -f \"$D/run.sh\" 2>/dev/null; [ -f \"$D/exit\" ] || echo 130 > \"$D/exit\"; echo stopped"
    );
    run(&target, &script, None).await.map(|_| ())
}
/// Forget a session's folder on the machine (its log and any clone).
#[tauri::command]
pub async fn cloud_forget(target: Target, id: String) -> Result<()> {
    if !valid_id(&id) {
        return Err("Bad session id.".into());
    }
    run(
        &target,
        &format!("tmux kill-session -t ditto-{id} 2>/dev/null; rm -rf \"$HOME/.ditto/cloud/{id}\""),
        None,
    )
    .await
    .map(|_| ())
}
/// The shell command that opens a terminal on the machine: attached to the
fn remote_shell_command(id: &str, dir: &str, repo: &str) -> String {
    let work = if !dir.trim().is_empty() {
        remote_dir(dir.trim())
    } else if !repo.trim().is_empty() {
        format!("\"$HOME/.ditto/cloud/{id}/repo\"")
    } else {
        format!("\"$HOME/.ditto/cloud/{id}\"")
    };
    format!("tmux attach -t ditto-{id} 2>/dev/null || {{ cd {work} 2>/dev/null; exec \"${{SHELL:-sh}}\" -l; }}")
}

/// running agent if there is one, else in the session's working folder.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn terminal_command(t: &Target, id: &str, dir: &str, repo: &str) -> Result<String> {
    if !valid_name(&t.name) || !valid_id(id) {
        return Err("Bad cloud session.".into());
    }
    let remote = remote_shell_command(id, dir, repo);
    Ok(match t.kind.as_str() {
        "ssh" => format!("exec /usr/bin/ssh -t -- {} {}", sh(&t.name), sh(&remote)),
        "codespace" => {
            let gh = crate::harness::executable("gh")
                .map_err(|_| "Install the GitHub CLI (gh) to use Codespaces.")?;
            format!(
                "exec {} codespace ssh -c {} -- -t {}",
                sh(&gh.to_string_lossy()),
                sh(&t.name),
                sh(&remote)
            )
        }
        _ => return Err("Unknown cloud environment.".into()),
    })
}
/// Open Terminal on the machine a cloud session runs on.
#[tauri::command]
pub fn cloud_terminal(target: Target, id: String, dir: String, repo: String) -> Result<()> {
    #[cfg(target_os = "macos")]
    {
        let cmd = terminal_command(&target, &id, &dir, &repo)?;
        let file = std::env::temp_dir().join(format!("ditto-cloud-{id}.command"));
        std::fs::write(&file, format!("#!/bin/sh\nrm -f \"$0\"\n{cmd}\n"))
            .map_err(|e| e.to_string())?;
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o700))
            .map_err(|e| e.to_string())?;
        std::process::Command::new("/usr/bin/open")
            .args(["-a", "Terminal"])
            .arg(&file)
            .status()
            .map_err(|e| e.to_string())
            .and_then(|s| {
                if s.success() {
                    Ok(())
                } else {
                    Err("Couldn't open Terminal.".into())
                }
            })
    }
    #[cfg(target_os = "windows")]
    {
        if !valid_name(&target.name) || !valid_id(&id) {
            return Err("Bad cloud session.".into());
        }
        let remote = remote_shell_command(&id, &dir, &repo);
        let mut c = std::process::Command::new("cmd.exe");
        match target.kind.as_str() {
            "ssh" => {
                c.args([
                    "/C",
                    "start",
                    "Ditto Cloud",
                    "ssh",
                    "-t",
                    "--",
                    &target.name,
                    &remote,
                ]);
            }
            "codespace" => {
                let gh = crate::harness::executable("gh")
                    .map_err(|_| "Install the GitHub CLI (gh) to use Codespaces.")?;
                c.args([
                    "/C",
                    "start",
                    "Ditto Cloud",
                    &gh.to_string_lossy(),
                    "codespace",
                    "ssh",
                    "-c",
                    &target.name,
                    "--",
                    "-t",
                    &remote,
                ]);
            }
            _ => return Err("Unknown cloud environment.".into()),
        }
        c.spawn().map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = (target, id, dir, repo);
        Err("Opening a cloud terminal is not supported on this platform.".into())
    }
}

/// The project's `origin`, so a server can clone it for a cloud session.
#[tauri::command]
pub async fn git_origin(root: String) -> Result<String> {
    let git_bin = if cfg!(windows) { "git" } else { "/usr/bin/git" };
    let out = Command::new(git_bin)
        .args(["-C", &root, "remote", "get-url", "origin"])
        .output()
        .await
        .map_err(|e| e.to_string())?;
    Ok(if out.status.success() {
        String::from_utf8_lossy(&out.stdout).trim().to_string()
    } else {
        String::new()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn names_cannot_become_options_or_commands() {
        for ok in [
            "devbox",
            "ada@10.0.0.4",
            "build.example.com",
            "fluffy-space-garbanzo-x7",
            "[::1]",
        ] {
            assert!(valid_name(ok), "{ok}");
        }
        for bad in [
            "",
            "-oProxyCommand=sh",
            "a b",
            "a;rm -rf ~",
            "$(id)",
            "a'b",
            "host\n",
        ] {
            assert!(!valid_name(bad), "{bad}");
        }
        assert!(valid_id("a1b2-c3") && !valid_id("../x") && !valid_id("a b"));
        assert_eq!(sh("it's"), "'it'\\''s'");
    }
    #[test]
    fn terminal_attaches_to_the_agent_or_opens_its_folder() {
        let t = Target {
            kind: "ssh".into(),
            name: "devbox".into(),
        };
        let c = terminal_command(&t, "abc-1", "~/code/app", "").unwrap();
        assert!(c.starts_with("exec /usr/bin/ssh -t -- 'devbox' "));
        assert!(c.contains("tmux attach -t ditto-abc-1"));
        assert!(c.contains("code/app"));
        let c = terminal_command(&t, "abc-1", "", "https://x/y.git").unwrap();
        assert!(c.contains(".ditto/cloud/abc-1/repo"));
        // Whatever the folder holds stays inside the quoted remote command.
        #[cfg(unix)]
        {
            let c = terminal_command(&t, "abc-1", "/x'; touch /tmp/p; '", "").unwrap();
            let out = std::process::Command::new("/bin/sh")
                .arg("-c")
                .arg(format!(
                    "set -- {}; printf '%s\\n' \"$@\"",
                    c.trim_start_matches("exec ")
                ))
                .output()
                .unwrap();
            let args: Vec<_> = String::from_utf8(out.stdout)
                .unwrap()
                .lines()
                .map(str::to_string)
                .collect();
            assert_eq!(args.len(), 5, "{args:?}");
        }
        assert!(terminal_command(
            &Target {
                kind: "ssh".into(),
                name: "-oProxyCommand=x".into()
            },
            "a",
            "",
            ""
        )
        .is_err());
    }
    #[test]
    fn hosts_come_from_ssh_config_without_patterns() {
        let cfg = "Host *\n  User me\nHost devbox gpu\n  HostName 1.2.3.4\nhost  build-*  pi\nMatch host x\nHost devbox\n";
        assert_eq!(hosts_in(cfg), vec!["devbox", "gpu", "pi"]);
    }
    #[test]
    fn check_and_poll_output_is_read() {
        assert_eq!(
            parse_check("home=/home/ada\ntmux=1\nclaude=1\ncodex=0\ngit=1\n"),
            Check {
                home: "/home/ada".into(),
                tmux: true,
                claude: true,
                codex: false,
                git: true
            }
        );
        let out = format!("running=1\nerr=\n{SEP}\n{{\"a\":1}}\n{{\"b\":2}}\n{{\"partial");
        let p = parse_poll(&out, 10);
        assert_eq!(p.lines, vec!["{\"a\":1}", "{\"b\":2}"]);
        assert_eq!(p.offset, 10 + "{\"a\":1}\n{\"b\":2}\n".len() as u64);
        assert!(p.running && p.exit.is_none());
        let gone = parse_poll(&format!("running=0\nerr=\n{SEP}\n"), 0);
        assert_eq!(gone.exit, Some(-1));
        assert!(gone.error.contains("stopped without finishing"));
        let p = parse_poll(&format!("exit=0\nrunning=1\nerr=oops \n{SEP}\n"), 5);
        assert_eq!(
            (p.exit, p.running, p.offset, p.error.as_str()),
            (Some(0), false, 5, "oops")
        );
    }
    #[test]
    fn turn_scripts_quote_everything_they_are_given() {
        let base = Start {
            id: "abc-1".into(),
            agent: "claude".into(),
            dir: "".into(),
            repo: "https://github.com/ada/app.git".into(),
            prompt: "hi".into(),
            session: None,
            model: None,
        };
        let s = turn_script(&base).unwrap();
        assert!(s.contains("tmux new-session -d -s ditto-abc-1"));
        assert!(s.contains("git clone --quiet"));
        let s = turn_script(&Start {
            session: Some("5f1e-22".into()),
            dir: "~/code/app".into(),
            ..base
        })
        .unwrap();
        assert!(s.contains("--resume"));
        assert!(!s.contains("git clone"));
        let bad = Start {
            id: "abc".into(),
            agent: "claude".into(),
            dir: "".into(),
            repo: "file:///etc".into(),
            prompt: "x".into(),
            session: None,
            model: None,
        };
        assert!(turn_script(&bad).is_err());
        let sneaky = Start {
            id: "abc".into(),
            agent: "codex".into(),
            dir: "/tmp/x'; rm -rf ~; '".into(),
            repo: "".into(),
            prompt: "x".into(),
            session: Some("$(id)".into()),
            model: None,
        };
        let s = turn_script(&sneaky).unwrap();
        // The folder is quoted and the bad session id is dropped.
        assert!(!s.contains("resume"));
        assert!(!s.contains("; rm -rf ~; ' ||"));
    }
    /// Runs a real turn through `sh` on this Mac with a stand-in agent, the way
    /// a server would: start detached, poll the events, see it finish.
    #[cfg(unix)]
    #[tokio::test]
    async fn a_turn_runs_detached_and_its_events_can_be_polled() {
        let home = tempfile::tempdir().unwrap();
        let bin = home.path().join("bin");
        std::fs::create_dir_all(&bin).unwrap();
        let fake = bin.join("claude");
        std::fs::write(&fake, "#!/bin/sh\necho '{\"type\":\"system\",\"subtype\":\"init\",\"session_id\":\"s1\"}'\necho '{\"type\":\"result\",\"result\":\"pong\"}'\n").unwrap();
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&fake, std::fs::Permissions::from_mode(0o755)).unwrap();
        let start = Start {
            id: "t1".into(),
            agent: "claude".into(),
            dir: home.path().to_string_lossy().into(),
            repo: "".into(),
            prompt: "say pong".into(),
            session: None,
            model: None,
        };
        let shell = |script: String, input: Option<&'static str>| {
            let home = home.path().to_path_buf();
            let bin = bin.clone();
            async move {
                let mut c = Command::new("/bin/sh");
                c.arg("-c")
                    .arg(script)
                    .env("HOME", &home)
                    .env("PATH", format!("{}:/usr/bin:/bin", bin.display()));
                // No tmux in the test: the script falls back to a hang-up-proof background job.
                c.env("TMUX_TMPDIR", home.join("no-tmux"));
                c.stdin(Stdio::piped()).stdout(Stdio::piped());
                let mut child = c.spawn().unwrap();
                let mut w = child.stdin.take().unwrap();
                if let Some(i) = input {
                    w.write_all(i.as_bytes()).await.unwrap();
                }
                drop(w);
                String::from_utf8(child.wait_with_output().await.unwrap().stdout).unwrap()
            }
        };
        let script = turn_script(&start)
            .unwrap()
            .replace("command -v tmux", "false && command -v tmux");
        assert!(shell(script, Some("say pong")).await.contains("started"));
        let mut p = parse_poll("", 0);
        for _ in 0..50 {
            p = parse_poll(&shell(poll_script("t1", 0), None).await, 0);
            if p.exit.is_some() {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        }
        assert_eq!(p.exit, Some(0));
        assert_eq!(p.lines.len(), 2);
        assert!(p.lines[1].contains("pong"));
        let prompt = std::fs::read_to_string(home.path().join(".ditto/cloud/t1/prompt")).unwrap();
        assert_eq!(prompt, "say pong");
        // Polling again from the new offset gives nothing new.
        let again = parse_poll(&shell(poll_script("t1", p.offset), None).await, p.offset);
        assert!(again.lines.is_empty());
    }
}

/// Runs a real turn with the agents installed on this Mac, through the same
/// script a server gets: `DITTO_REAL_AGENTS=1 cargo test real_agents -- --ignored`.
/// Writes each agent's event lines to $DITTO_EVENTS_OUT/<agent>.jsonl.
#[cfg(test)]
mod real {
    use super::*;
    #[tokio::test]
    #[ignore]
    async fn real_agents_run_through_the_turn_script() {
        let out_dir = std::env::var("DITTO_EVENTS_OUT").expect("set DITTO_EVENTS_OUT");
        for agent in ["claude", "codex"] {
            let id = format!("selftest-{agent}");
            let work = tempfile::tempdir().unwrap();
            let start = Start {
                id: id.clone(),
                agent: agent.into(),
                dir: work.path().to_string_lossy().into(),
                repo: "".into(),
                prompt: "Reply with just the word pong.".into(),
                session: None,
                model: None,
            };
            let sh = |script: String, input: Option<&str>| {
                let input = input.map(str::to_string);
                async move {
                    let mut c = Command::new("/bin/sh");
                    c.arg("-c")
                        .arg(script)
                        .stdin(Stdio::piped())
                        .stdout(Stdio::piped());
                    let mut child = c.spawn().unwrap();
                    let mut w = child.stdin.take().unwrap();
                    if let Some(i) = input {
                        w.write_all(i.as_bytes()).await.unwrap();
                    }
                    drop(w);
                    String::from_utf8(child.wait_with_output().await.unwrap().stdout).unwrap()
                }
            };
            assert!(sh(turn_script(&start).unwrap(), Some(&start.prompt))
                .await
                .contains("started"));
            let mut p = parse_poll("", 0);
            for _ in 0..240 {
                p = parse_poll(&sh(poll_script(&id, 0), None).await, 0);
                if p.exit.is_some() {
                    break;
                }
                tokio::time::sleep(std::time::Duration::from_millis(500)).await;
            }
            std::fs::write(format!("{out_dir}/{agent}.jsonl"), p.lines.join("\n")).unwrap();
            eprintln!(
                "{agent}: exit {:?}, {} lines, err {:?}",
                p.exit,
                p.lines.len(),
                p.error
            );
        }
    }
}

/// A whole cloud session over real SSH: point DITTO_SSH_CONFIG at a config
/// with a `dittotest` host, then
/// `cargo test cloud_over_ssh -- --ignored --nocapture`.
#[cfg(test)]
mod over_ssh {
    use super::*;
    #[tokio::test]
    #[ignore]
    async fn cloud_over_ssh() {
        let target = || Target {
            kind: "ssh".into(),
            name: "dittotest".into(),
        };
        let check = cloud_check(target()).await.expect("check");
        eprintln!("check: {check:?}");
        assert!(check.claude);
        let work = tempfile::tempdir().unwrap();
        let id = "ssh-e2e".to_string();
        let start = |prompt: &str, session: Option<String>| Start {
            id: id.clone(),
            agent: "claude".into(),
            dir: work.path().to_string_lossy().into(),
            repo: "".into(),
            prompt: prompt.into(),
            session,
            model: None,
        };
        let mut offset = 0;
        let mut session = None;
        for (turn, prompt) in [
            "Remember the word walrus. Reply with just: ok",
            "What word did I ask you to remember? Reply with just the word.",
        ]
        .iter()
        .enumerate()
        {
            cloud_start(target(), start(prompt, session.clone()))
                .await
                .expect("start");
            let mut lines = vec![];
            for _ in 0..180 {
                let p = cloud_poll(target(), id.clone(), offset)
                    .await
                    .expect("poll");
                offset = p.offset;
                lines.extend(p.lines);
                if let Some(code) = p.exit {
                    assert_eq!(code, 0, "turn {turn} failed: {}", p.error);
                    break;
                }
                tokio::time::sleep(std::time::Duration::from_secs(1)).await;
            }
            for l in &lines {
                if let Ok(v) = serde_json::from_str::<Value>(l) {
                    if let Some(s) = v["session_id"].as_str() {
                        session = Some(s.to_string());
                    }
                    if v["type"] == "result" {
                        eprintln!("turn {turn}: {}", v["result"]);
                    }
                }
            }
        }
        cloud_forget(target(), id.clone()).await.expect("forget");
        let gone = run(
            &target(),
            "test -d \"$HOME/.ditto/cloud/ssh-e2e\" && echo still || echo gone",
            None,
        )
        .await
        .unwrap();
        assert_eq!(gone.trim(), "gone");
    }
}
