use crate::{
    gateway::Gateway,
    provider::{Network, Provider},
    workspace::Workspaces,
};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{BufRead, Write},
    path::{Path, PathBuf},
    process::Stdio,
    sync::Mutex,
};
use tauri::{ipc::Channel, AppHandle, Manager, State};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::{ChildStdin, Command},
    sync::mpsc,
};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

type Result<T> = std::result::Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
pub(crate) fn home_dir() -> Option<PathBuf> {
    if let Some(home) = std::env::var_os("HOME").filter(|h| !h.is_empty()) {
        return Some(PathBuf::from(home));
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(profile) = std::env::var_os("USERPROFILE").filter(|h| !h.is_empty()) {
            return Some(PathBuf::from(profile));
        }
        if let (Some(drive), Some(path)) =
            (std::env::var_os("HOMEDRIVE"), std::env::var_os("HOMEPATH"))
        {
            let mut full = PathBuf::from(drive);
            full.push(path);
            return Some(full);
        }
    }
    None
}

/// Configures a child CLI process: its own process group on Unix, and no console window on Windows.
pub(crate) fn configure_child(cmd: &mut Command) -> &mut Command {
    #[cfg(unix)]
    cmd.process_group(0);
    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        const CREATE_SUSPENDED: u32 = 0x0000_0004;
        cmd.creation_flags(CREATE_NO_WINDOW | CREATE_SUSPENDED);
    }
    cmd
}

/// Tracks a spawned child CLI process (and on Windows, a Job Object so all
/// descendants including detached background shells are terminated on cancel).
pub(crate) struct ChildGuard {
    pid: u32,
    #[cfg(target_os = "windows")]
    job: isize,
}

impl Drop for ChildGuard {
    fn drop(&mut self) {
        #[cfg(target_os = "windows")]
        if self.job != 0 {
            #[link(name = "kernel32")]
            unsafe extern "system" {
                fn CloseHandle(h_object: isize) -> i32;
            }
            unsafe {
                CloseHandle(self.job);
            }
        }
    }
}

impl ChildGuard {
    pub(crate) fn terminate(&self, force: bool) {
        #[cfg(unix)]
        unsafe {
            let sig = if force { libc::SIGKILL } else { libc::SIGTERM };
            libc::kill(-(self.pid as i32), sig);
        }
        #[cfg(target_os = "windows")]
        {
            if force && self.job != 0 {
                #[link(name = "kernel32")]
                unsafe extern "system" {
                    fn TerminateJobObject(h_job: isize, u_exit_code: u32) -> i32;
                }
                unsafe {
                    TerminateJobObject(self.job, 1);
                }
                return;
            }
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            let mut cmd = std::process::Command::new("taskkill");
            cmd.args(["/PID", &self.pid.to_string(), "/T"]);
            if force {
                cmd.arg("/F");
            }
            cmd.creation_flags(CREATE_NO_WINDOW);
            let _ = cmd
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status();
        }
    }
}

pub(crate) fn track_child(child: &tokio::process::Child) -> Result<ChildGuard> {
    let pid = child.id().ok_or("Missing process id.")?;
    #[cfg(target_os = "windows")]
    let job = {
        use std::ffi::c_void;
        #[repr(C)]
        struct IoCounters {
            read_operation_count: u64,
            write_operation_count: u64,
            other_operation_count: u64,
            read_transfer_count: u64,
            write_transfer_count: u64,
            other_transfer_count: u64,
        }
        #[repr(C)]
        struct BasicLimitInformation {
            per_process_user_time_limit: i64,
            per_job_user_time_limit: i64,
            limit_flags: u32,
            minimum_working_set_size: usize,
            maximum_working_set_size: usize,
            active_process_limit: u32,
            affinity: usize,
            priority_class: u32,
            scheduling_class: u32,
        }
        #[repr(C)]
        struct ExtendedLimitInformation {
            basic: BasicLimitInformation,
            io: IoCounters,
            process_memory_limit: usize,
            job_memory_limit: usize,
            peak_process_memory_used: usize,
            peak_job_memory_used: usize,
        }
        #[link(name = "kernel32")]
        unsafe extern "system" {
            fn CreateJobObjectW(lp_job_attributes: *const c_void, lp_name: *const u16) -> isize;
            fn SetInformationJobObject(
                h_job: isize,
                info_class: u32,
                lp_info: *const c_void,
                cb_info_len: u32,
            ) -> i32;
            fn AssignProcessToJobObject(h_job: isize, h_process: isize) -> i32;
            fn CloseHandle(h_object: isize) -> i32;
        }
        const JOB_OBJECT_EXTENDED_LIMIT_INFORMATION: u32 = 9;
        const JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE: u32 = 0x2000;
        let job = unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) };
        let assigned_job = if job != 0 {
            let mut info: ExtendedLimitInformation = unsafe { std::mem::zeroed() };
            info.basic.limit_flags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let ok = unsafe {
                SetInformationJobObject(
                    job,
                    JOB_OBJECT_EXTENDED_LIMIT_INFORMATION,
                    (&raw const info).cast(),
                    std::mem::size_of::<ExtendedLimitInformation>() as u32,
                )
            };
            let assigned = if ok != 0 {
                if let Some(handle) = child.raw_handle() {
                    unsafe { AssignProcessToJobObject(job, handle as isize) != 0 }
                } else {
                    false
                }
            } else {
                false
            };
            if assigned {
                job
            } else {
                unsafe {
                    CloseHandle(job);
                }
                0
            }
        } else {
            0
        };
        if let Some(handle) = child.raw_handle() {
            #[link(name = "ntdll")]
            unsafe extern "system" {
                fn NtResumeProcess(process_handle: isize) -> i32;
            }
            unsafe {
                NtResumeProcess(handle as isize);
            }
        }
        assigned_job
    };
    Ok(ChildGuard {
        pid,
        #[cfg(target_os = "windows")]
        job,
    })
}

pub fn executable(name: &str) -> Result<PathBuf> {
    let mut dirs =
        std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()).collect::<Vec<_>>();
    if let Some(home) = home_dir() {
        // Official installers' folders: Claude Code, OpenCode, and npm/bun globals.
        for d in [
            ".local/bin",
            ".opencode/bin",
            ".local/node/bin",
            ".bun/bin",
            ".npm-global/bin",
            ".cargo/bin",
        ] {
            dirs.push(home.join(d));
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(appdata) = std::env::var_os("APPDATA") {
            dirs.push(PathBuf::from(appdata).join("npm"));
        }
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            let local = PathBuf::from(local);
            dirs.push(local.join("Programs").join("claude"));
            dirs.push(local.join("opencode"));
        }
        let exts: &[&str] = if name.contains('.') {
            &[""]
        } else {
            &[".exe", ".cmd", ".bat"]
        };
        dirs.into_iter()
            .flat_map(|d| exts.iter().map(move |ext| d.join(format!("{name}{ext}"))))
            .find(|p| p.is_file())
            .ok_or_else(|| format!("Install the {name} CLI to use this harness."))
    }
    #[cfg(not(target_os = "windows"))]
    {
        dirs.extend(
            [
                "/opt/homebrew/bin",
                "/usr/local/bin",
                "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS",
            ]
            .map(PathBuf::from),
        );
        dirs.into_iter()
            .map(|d| d.join(name))
            .find(|p| p.is_file())
            .ok_or_else(|| format!("Install the {name} CLI to use this harness."))
    }
}
pub fn codex_config(base: &str) -> Vec<String> {
    [
        "model_provider=\"ditto\"".to_owned(),
        "model_providers.ditto.name=\"Ditto\"".into(),
        format!(
            "model_providers.ditto.base_url={}",
            json!(format!("{base}/v1"))
        ),
        "model_providers.ditto.wire_api=\"responses\"".into(),
        "model_providers.ditto.env_key=\"DITTO_SESSION_TOKEN\"".into(),
        "model_providers.ditto.supports_websockets=false".into(),
        "model_providers.ditto.request_max_retries=0".into(),
        "model_providers.ditto.stream_max_retries=0".into(),
        "web_search=\"disabled\"".into(),
    ]
    .into_iter()
    .flat_map(|v| ["-c".to_owned(), v])
    .collect()
}
/// A stdio MCP server run by Claude Code. Each review starts the real Codex CLI.
pub fn mcp_main() -> Result<()> {
    let input = std::io::stdin();
    let mut out = std::io::stdout().lock();
    for line in input.lock().lines() {
        let msg: Value = serde_json::from_str(&line.map_err(err)?).map_err(err)?;
        let Some(id) = msg.get("id") else { continue };
        let response = match msg["method"].as_str() {
            Some("initialize") => {
                json!({"protocolVersion":"2025-11-25","capabilities":{"tools":{}},"serverInfo":{"name":"ditto-codex","version":env!("CARGO_PKG_VERSION")}})
            }
            Some("tools/list") => {
                json!({"tools":[{"name":"review","description":"Ask the actual Codex CLI to investigate this project in a read-only sandbox. Returns Codex's analysis.","inputSchema":{"type":"object","properties":{"task":{"type":"string"}},"required":["task"]}}]})
            }
            Some("tools/call")
                if msg.pointer("/params/name").and_then(Value::as_str) == Some("review") =>
            {
                let task = msg
                    .pointer("/params/arguments/task")
                    .and_then(Value::as_str)
                    .unwrap_or("");
                match nested_review(task) {
                    Ok(v) => json!({"content":[{"type":"text","text":v}]}),
                    Err(e) => json!({"isError":true,"content":[{"type":"text","text":e}]}),
                }
            }
            Some("ping") => json!({}),
            _ => {
                writeln!(out,"{}",json!({"jsonrpc":"2.0","id":id,"error":{"code":-32601,"message":"Unknown method"}})).map_err(err)?;
                out.flush().map_err(err)?;
                continue;
            }
        };
        writeln!(
            out,
            "{}",
            json!({"jsonrpc":"2.0","id":id,"result":response})
        )
        .map_err(err)?;
        out.flush().map_err(err)?;
    }
    Ok(())
}
fn nested_review(task: &str) -> Result<String> {
    if task.trim().is_empty() || task.len() > 160_000 {
        return Err("Provide a nonempty review task under 160 KB.".into());
    }
    let base = std::env::var("DITTO_GATEWAY").map_err(err)?;
    let model = std::env::var("DITTO_MODEL").map_err(err)?;
    let file = tempfile::NamedTempFile::new().map_err(err)?;
    let mut child = std::process::Command::new(executable("codex")?)
        .args(codex_config(&base))
        .args([
            "exec",
            "--ephemeral",
            "--ignore-user-config",
            "--skip-git-repo-check",
            "--sandbox",
            "read-only",
            "--model",
            &model,
            "--output-last-message",
        ])
        .arg(file.path())
        .arg("-")
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(err)?;
    child
        .stdin
        .take()
        .unwrap()
        .write_all(task.as_bytes())
        .map_err(err)?;
    if !child.wait().map_err(err)?.success() {
        return Err("Codex could not complete the delegated review. Check Responses support and model availability.".into());
    }
    std::fs::read_to_string(file.path()).map_err(err)
}
pub type Decision = (String, bool, Option<Value>);
struct Control {
    cancel: CancellationToken,
    decisions: mpsc::Sender<Decision>,
}
#[derive(Default)]
pub struct Agents(Mutex<HashMap<String, Control>>);
#[tauri::command]
pub fn harness_status() -> Value {
    json!({"claude":executable("claude").ok(),"codex":executable("codex").ok(),"opencode":executable("opencode").ok(),"deepseek":executable("dsh").ok(),"ditto":executable("pi").ok()})
}
#[tauri::command]
pub fn stop_agent(id: String, agents: State<Agents>) {
    if let Some(a) = agents.0.lock().unwrap().get(&id) {
        a.cancel.cancel()
    }
}
#[tauri::command]
pub async fn agent_decision(
    id: String,
    request: String,
    allow: bool,
    input: Option<Value>,
    agents: State<'_, Agents>,
) -> Result<()> {
    let tx = agents
        .0
        .lock()
        .unwrap()
        .get(&id)
        .ok_or("This session has ended.")?
        .decisions
        .clone();
    tx.send((request, allow, input)).await.map_err(err)
}
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentTurn {
    pub engine: String,
    pub root: String,
    pub model: String,
    #[serde(default)]
    pub plan_only: bool,
    pub prompt: String,
    pub session: Option<String>,
    /// Claude Code permission mode: manual, acceptEdits, plan, auto or bypassPermissions.
    #[serde(default)]
    pub permission_mode: Option<String>,
    /// For the native Claude Code engine: "account" uses the CLI's own login,
    /// "provider" routes inference through Ditto's selected provider.
    #[serde(default)]
    pub inference: Option<String>,
    #[serde(default)]
    pub effort: Option<String>,
    /// Claude Code output style (default, Explanatory, Learning or a custom one).
    #[serde(default)]
    pub output_style: Option<String>,
    /// Claude Code fast mode.
    #[serde(default)]
    pub fast: bool,
    #[serde(default)]
    pub images: Vec<Image>,
    /// Branch off the session without changing it, for /btw side questions.
    #[serde(default)]
    pub fork: bool,
}
#[derive(serde::Deserialize, Clone)]
pub struct Image {
    pub mime: String,
    pub data: String,
}
impl AgentTurn {
    fn account(&self) -> bool {
        // Claude Code and Codex can each use their own CLI login.
        matches!(self.engine.as_str(), "claude" | "codex") && self.inference.as_deref() == Some("account")
            || self.engine == "claude" && self.inference.is_none()
            // OpenCode's own models (free OpenCode Zen ones too) unless a custom model is chosen.
            || self.engine == "opencode" && self.inference.as_deref() != Some("provider")
    }
}
async fn write(w: &mut ChildStdin, v: Value) -> Result<()> {
    w.write_all(format!("{v}\n").as_bytes())
        .await
        .map_err(err)?;
    w.flush().await.map_err(err)
}
fn event(ch: &Channel<Value>, v: Value) -> Result<()> {
    ch.send(v).map_err(err)
}
const DITTO_PROMPT: &str = "You are running inside Ditto, a desktop app. The user sees your messages, tool activity and permission requests in a desktop app.\n\nWhen a turn in which you changed files, ran commands or did multi-step work is done, end your reply with a fenced code block tagged `next` holding one JSON object: {\"recap\": \"two or three short sentences on what is now true and what is not done or not verified\", \"ask\": \"one short question, only when the next move is the user's decision\", \"actions\": [\"one to three words each: the answers the user would click, your recommendation first, at most 2\"]}. Leave out ask and actions when nothing waits on the user. Ditto shows it as a box under your reply and sends a clicked answer as the user's next message. Skip the block for short answers and plain conversation.";
fn claude_cmd(g: Option<&Gateway>, t: &AgentTurn, root: &Path, config: &Path) -> Result<Command> {
    let native = t.engine == "claude";
    let mut c = Command::new(executable("claude")?);
    c.current_dir(root).args([
        "--print",
        "--verbose",
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--include-partial-messages",
        "--permission-prompts",
        "host",
    ]);
    let mode = if t.plan_only {
        "plan"
    } else {
        t.permission_mode.as_deref().unwrap_or("manual")
    };
    match mode {
        "plan" | "acceptEdits" | "auto" | "dontAsk" => {
            c.args(["--permission-mode", mode]);
        }
        "bypassPermissions" => {
            c.args([
                "--permission-mode",
                mode,
                "--allow-dangerously-skip-permissions",
            ]);
        }
        _ => {}
    }
    if native {
        // The real Claude Code harness: user, project and local settings, so
        // skills, plugins, hooks, slash commands, CLAUDE.md and MCP servers load.
        c.args([
            "--setting-sources",
            "user,project,local",
            "--append-system-prompt",
            DITTO_PROMPT,
        ]);
    } else {
        c.args(["--strict-mcp-config", "--setting-sources", "", "--mcp-config"])
            .arg(config)
            .args(["--append-system-prompt", "You are working in Ditto, a desktop app. You can ask the Codex review tool for an independent project investigation. Use it when explicitly requested."]);
    }
    if !t.model.is_empty() && t.model != "default" {
        c.args(["--model", &t.model]);
    }
    if let Some(e) = t
        .effort
        .as_deref()
        .filter(|e| matches!(*e, "low" | "medium" | "high" | "xhigh" | "max"))
    {
        c.args(["--effort", e]);
    }
    // Output style and fast mode, as Claude Code settings for this run.
    let mut extra = serde_json::Map::new();
    if let Some(style) = t
        .output_style
        .as_deref()
        .filter(|s| !s.is_empty() && *s != "default")
    {
        extra.insert("outputStyle".into(), style.into());
    }
    if t.fast {
        extra.insert("fastMode".into(), true.into());
    }
    if !extra.is_empty() {
        c.arg("--settings")
            .arg(serde_json::Value::Object(extra).to_string());
    }
    if let Some(s) = &t.session {
        c.args(["--resume", s]);
        if t.fork {
            c.arg("--fork-session");
        }
    }
    crate::claude::clean_env(&mut c);
    c.env("CLAUDE_CODE_ENTRYPOINT", "ditto-desktop")
        .env("DISABLE_AUTOUPDATER", "1");
    if let Some(g) = g {
        c.env("ANTHROPIC_BASE_URL", &g.base)
            .env("ANTHROPIC_AUTH_TOKEN", &g.token)
            .env("ANTHROPIC_API_KEY", "")
            .env_remove("CLAUDE_CODE_OAUTH_TOKEN")
            .env("CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "1")
            .env("CLAUDE_CODE_DISABLE_1M_CONTEXT", "1");
        for k in [
            "ANTHROPIC_MODEL",
            "ANTHROPIC_DEFAULT_SONNET_MODEL",
            "ANTHROPIC_DEFAULT_OPUS_MODEL",
            "ANTHROPIC_DEFAULT_HAIKU_MODEL",
            "CLAUDE_CODE_SUBAGENT_MODEL",
        ] {
            c.env(k, &t.model);
        }
    }
    Ok(c)
}
/// One line describing a Claude Code tool call, like the desktop transcript.
fn tool_summary(name: &str, input: &Value) -> String {
    let pick = |k: &str| input[k].as_str().map(str::to_owned);
    let detail = match name {
        "Bash" => pick("description").or_else(|| pick("command")),
        "Read" | "Write" | "Edit" | "MultiEdit" | "NotebookEdit" => pick("file_path")
            .or_else(|| pick("notebook_path"))
            .map(|p| p.rsplit('/').next().unwrap_or(&p).to_owned()),
        "Grep" | "Glob" => pick("pattern"),
        "WebFetch" => pick("url"),
        "WebSearch" => pick("query"),
        "Task" | "Agent" => pick("description"),
        "Skill" => pick("skill").or_else(|| pick("command")),
        "TodoWrite" => Some("Updated tasks".into()),
        _ => None,
    };
    let mut line = match detail {
        Some(d) if !d.is_empty() => format!("{name} · {d}"),
        _ => name.to_owned(),
    };
    if line.len() > 160 {
        let mut cut = 157;
        while !line.is_char_boundary(cut) {
            cut -= 1;
        }
        line.truncate(cut);
        line.push('…');
    }
    line
}
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn agent_turn(
    id: String,
    turn: AgentTurn,
    provider: Provider,
    events: Channel<Value>,
    app: AppHandle,
    net: State<'_, Network>,
    ws: State<'_, Workspaces>,
    agents: State<'_, Agents>,
) -> Result<()> {
    let cancel = CancellationToken::new();
    let (tx, rx) = mpsc::channel(4);
    agents.0.lock().unwrap().insert(
        id.clone(),
        Control {
            cancel: cancel.clone(),
            decisions: tx,
        },
    );
    let root = if turn.root.is_empty() {
        app.path().app_data_dir().map_err(err).and_then(|p| {
            let d = p.join("scratch");
            std::fs::create_dir_all(&d).map_err(err)?;
            Ok(d)
        })
    } else {
        ws.root(&turn.root)
    };
    let result=async{
        let root=root?;
        if turn.account(){
            return run(&turn,&root,None,events,rx,cancel).await;
        }
        let gateway=tokio::select!{_=cancel.cancelled()=>return Err("Stopped".into()),v=Gateway::open(provider,turn.model.clone(),&net)=>v?};
        run(&turn,&root,Some(&gateway),events,rx,cancel).await
    }.await;
    agents.0.lock().unwrap().remove(&id);
    result
}
async fn run(
    t: &AgentTurn,
    root: &Path,
    g: Option<&Gateway>,
    ch: Channel<Value>,
    mut decisions: mpsc::Receiver<Decision>,
    cancel: CancellationToken,
) -> Result<()> {
    if t.engine == "opencode" {
        return crate::opencode::run(t, root, g, ch, decisions, cancel).await;
    }
    if t.engine == "deepseek" {
        return crate::opencode::run_deepseek(t, root, g, ch, decisions, cancel).await;
    }
    if t.engine == "ditto" {
        return crate::ditto_code::run(t, root, g, ch, decisions, cancel).await;
    }
    let codex = t.engine == "codex";
    if !matches!(t.engine.as_str(), "codex" | "claude-codex" | "claude") {
        return Err("Unknown harness.".into());
    }
    let mut cfg = tempfile::NamedTempFile::new().map_err(err)?;
    let mut cmd = if codex {
        let mut c = Command::new(executable("codex")?);
        // With a provider, inference goes through Ditto's gateway; otherwise
        // Codex uses its own login (ChatGPT or API key), as in the terminal.
        if let Some(g) = g {
            c.args(codex_config(&g.base));
        }
        c.args(["app-server", "--listen", "stdio://"]);
        c
    } else if t.engine == "claude-codex" {
        let g = g.ok_or("Claude Code + Codex needs a model provider.")?;
        executable("codex")?;
        serde_json::to_writer(&mut cfg,&json!({"mcpServers":{"codex":{"command":std::env::current_exe().map_err(err)?,"args":["--codex-mcp"],"env":{"DITTO_GATEWAY":g.base,"DITTO_MODEL":t.model,"DITTO_SESSION_TOKEN":g.token}}}})).map_err(err)?;
        claude_cmd(Some(g), t, root, cfg.path())?
    } else {
        claude_cmd(g, t, root, cfg.path())?
    };
    cmd.current_dir(root).env("NO_COLOR", "1");
    if let Some(g) = g {
        cmd.env("DITTO_SESSION_TOKEN", &g.token)
            .env("DITTO_GATEWAY", &g.base)
            .env("DITTO_MODEL", &t.model);
    }
    // Separate process group so cancellation also reaches the nested MCP server.
    configure_child(&mut cmd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let mut child = cmd.spawn().map_err(err)?;
    let guard = track_child(&child)?;
    let mut w = child.stdin.take().unwrap();
    let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
    let stderr = child.stderr.take().unwrap();
    let diagnostics = tokio::spawn(async move {
        let mut reader = BufReader::new(stderr).lines();
        let mut tail = String::new();
        while let Ok(Some(line)) = reader.next_line().await {
            tail.push_str(&line);
            tail.push('\n');
            if tail.len() > 4000 {
                tail = tail
                    .chars()
                    .rev()
                    .take(1500)
                    .collect::<String>()
                    .chars()
                    .rev()
                    .collect()
            }
        }
        tail
    });
    let outcome:Result<()>=async{
        if codex{write(&mut w,json!({"id":0,"method":"initialize","params":{"clientInfo":{"name":"ditto","version":env!("CARGO_PKG_VERSION")}}})).await?}else{
            let content=if t.images.is_empty(){json!(t.prompt)}else{
                let mut parts:Vec<Value>=t.images.iter().map(|i|json!({"type":"image","source":{"type":"base64","media_type":i.mime,"data":i.data}})).collect();
                parts.push(json!({"type":"text","text":t.prompt}));json!(parts)};
            write(&mut w,json!({"type":"user","message":{"role":"user","content":content},"parent_tool_use_id":null,"session_id":""})).await?;
        }
        let mut approvals=HashMap::<String,Value>::new();let mut text=String::new();let mut current=String::new();let mut thinking=String::new();let mut context:u64=0;
        loop{
            tokio::select!{
                _=cancel.cancelled()=>return Err("Stopped".into()),
                Some((rid,allow,updated))=decisions.recv()=>{
                    let Some(req)=approvals.remove(&rid) else{continue};
                    let reply=if codex{
                        let result=if req["method"]=="item/permissions/requestApproval"{json!({"permissions":if allow{req["params"]["permissions"].clone()}else{json!({})},"scope":"turn"})}
                        else{json!({"decision":if allow{"accept"}else{"decline"}})};
                        json!({"id":req["id"],"result":result})
                    }else{json!({"type":"control_response","response":{"subtype":"success","request_id":req["request_id"],"response":if allow{json!({"behavior":"allow","updatedInput":updated.unwrap_or_else(||req["request"]["input"].clone())})}else{json!({"behavior":"deny","message":"The user declined this in Ditto."})}}})};
                    write(&mut w,reply).await?;
                },
                line=lines.next_line()=>{
                    let Some(line)=line.map_err(err)? else {return Err("The harness closed before completing its turn.".into())};
                    let Ok(v)=serde_json::from_str::<Value>(&line) else {continue};
                    if codex{
                        if !v["error"].is_null()&&v.get("id").is_some(){return Err(v["error"]["message"].as_str().unwrap_or("Codex request failed.").into())}
                        if let Some(i)=v["id"].as_i64().filter(|_|v.get("method").is_none()){
                            if i==0{
                                write(&mut w,json!({"method":"initialized","params":{}})).await?;
                                let mut params=json!({"cwd":root,"sandbox":if t.plan_only{"read-only"}else{"workspace-write"},"approvalPolicy":"on-request"});
                                if g.is_some(){params["modelProvider"]=json!("ditto")}
                                if !t.model.is_empty()&&t.model!="default"{params["model"]=json!(t.model)}
                                if let Some(s)=&t.session{params["threadId"]=json!(s)}
                                write(&mut w,json!({"id":1,"method":if t.session.is_some(){"thread/resume"}else{"thread/start"},"params":params})).await?;
                            }else if i==1{
                                let sid=v.pointer("/result/thread/id").and_then(Value::as_str).ok_or("Codex returned no thread id.")?;
                                event(&ch,json!({"session":sid}))?;
                                let mut params=json!({"threadId":sid,"input":[{"type":"text","text":t.prompt}]});
                                if let Some(e)=t.effort.as_deref().filter(|e|!e.is_empty()){params["effort"]=json!(e)}
                                write(&mut w,json!({"id":2,"method":"turn/start","params":params})).await?;
                            }
                            continue
                        }
                        match v["method"].as_str().unwrap_or(""){
                            "item/reasoning/summaryTextDelta"|"item/reasoning/textDelta"=>{thinking.push_str(v["params"]["delta"].as_str().unwrap_or(""));event(&ch,json!({"reasoning":thinking}))?},
                            "item/agentMessage/delta"=>{text.push_str(v["params"]["delta"].as_str().unwrap_or(""));event(&ch,json!({"text":text}))?},
                            "thread/tokenUsage/updated"=>{
                                if let Some(usage)=v.pointer("/params/tokenUsage"){
                                    event(&ch,json!({"usage":usage}))?;
                                }
                            },
                            "item/started"=>{let kind=v.pointer("/params/item/type").and_then(Value::as_str).unwrap_or("");if !matches!(kind,"agentMessage"|"userMessage"|"reasoning"){event(&ch,json!({"activity":kind}))?}},
                            "item/commandExecution/requestApproval"|"item/fileChange/requestApproval"|"item/permissions/requestApproval"=>{
                                let rid=Uuid::new_v4().to_string();approvals.insert(rid.clone(),v.clone());event(&ch,json!({"approval":{"id":rid,"name":v["method"],"input":v["params"]}}))?;
                            },
                            "turn/completed"=>{if v.pointer("/params/turn/status").and_then(Value::as_str)!=Some("completed"){return Err(v.pointer("/params/turn/error/message").and_then(Value::as_str).unwrap_or("Codex turn failed.").into())}return Ok(())},
                            _ if v.get("id").is_some()=>{write(&mut w,json!({"id":v["id"],"error":{"code":-32601,"message":"Client operation unavailable"}})).await?},
                            _=>{}
                        }
                    }else{
                        match v["type"].as_str().unwrap_or(""){
                            "system" if v["subtype"]=="init"=>{
                                if t.engine=="claude"{
                                    event(&ch,json!({"session":v["session_id"],"init":{"model":v["model"],"permissionMode":v["permissionMode"],"slashCommands":v["slash_commands"],"skills":v["skills"],"agents":v["agents"],"plugins":v["plugins"].as_array().map(|a|a.iter().filter_map(|p|p["name"].as_str()).collect::<Vec<_>>()),"mcpServers":v["mcp_servers"],"tools":v["tools"].as_array().map(|a|a.len()),"version":v["claude_code_version"]},"activity":format!("Claude Code {} · {}",v["claude_code_version"].as_str().unwrap_or(""),v["model"].as_str().unwrap_or(""))}))?
                                }else{
                                    let connected=v["mcp_servers"].as_array().and_then(|a|a.iter().find(|x|x["name"]=="codex")).and_then(|v|v["status"].as_str()).unwrap_or("unreported");event(&ch,json!({"session":v["session_id"],"activity":format!("Claude Code · Codex MCP {connected}")}))?
                                }
                            },
                            // The plan's own limits (5-hour and weekly), for the usage ring.
                            "rate_limit_event"=>{if t.engine=="claude"{event(&ch,json!({"planLimits":v["rate_limit_info"]}))?}},
                            "system" if v["subtype"]=="compact_boundary"=>{event(&ch,json!({"activity":"Conversation compacted"}))?},
                            "stream_event"=>{if let Some(delta)=v.pointer("/event/delta/text").and_then(Value::as_str){current.push_str(delta);event(&ch,json!({"text":format!("{text}{current}")}))?}else if let Some(delta)=v.pointer("/event/delta/thinking").and_then(Value::as_str){thinking.push_str(delta);event(&ch,json!({"reasoning":thinking}))?}},
                            "assistant"=>{
                                // Tokens in the context window after the latest model call.
                                if let Some(u)=v.pointer("/message/usage"){let n=|k:&str|u[k].as_u64().unwrap_or(0);let c=n("input_tokens")+n("cache_read_input_tokens")+n("cache_creation_input_tokens")+n("output_tokens");if c>0{context=c}}
                                if let Some(parts)=v.pointer("/message/content").and_then(Value::as_array){
                                    let mut block=String::new();
                                    for part in parts{if part["type"]=="thinking"{if let Some(t)=part["thinking"].as_str().filter(|t|!t.is_empty()&&!thinking.contains(*t)){if !thinking.is_empty(){thinking.push_str("\n\n")}thinking.push_str(t);event(&ch,json!({"reasoning":thinking}))?}}else if let Some(t)=part["text"].as_str(){block.push_str(t)}else if part["type"]=="tool_use"{
                                        let name=part["name"].as_str().unwrap_or("Tool");
                                        if name=="TodoWrite"{event(&ch,json!({"todos":part["input"]["todos"]}))?}
                                        event(&ch,json!({"activity":tool_summary(name,&part["input"])}))?}}
                                    if !block.is_empty(){text.push_str(&block);text.push_str("\n\n");event(&ch,json!({"text":text.trim_end()}))?}current.clear()
                                }
                            },
                            "control_request"=>{
                                if v.pointer("/request/subtype").and_then(Value::as_str)==Some("can_use_tool"){
                                    let rid=v["request_id"].as_str().ok_or("Missing permission request id.")?.to_owned();approvals.insert(rid.clone(),v.clone());
                                    event(&ch,json!({"approval":{"id":rid,"name":v["request"]["tool_name"],"input":v["request"]["input"]}}))?;
                                }else{write(&mut w,json!({"type":"control_response","response":{"subtype":"error","request_id":v["request_id"],"error":"Unsupported control request"}})).await?}
                            },
                            "result"=>{
                                let usage=&v["usage"];let n=|k:&str|usage[k].as_u64().unwrap_or(0);
                                // modelUsage lists every model the turn used (subagents too); the main one is the largest.
                                let main=v["modelUsage"].as_object().and_then(|m|m.iter().max_by_key(|(_,x)|x["inputTokens"].as_u64().unwrap_or(0)+x["cacheReadInputTokens"].as_u64().unwrap_or(0)+x["cacheCreationInputTokens"].as_u64().unwrap_or(0)));
                                event(&ch,json!({"cost":{"usd":v["total_cost_usd"],"turns":v["num_turns"],"durationMs":v["duration_ms"],"input":n("input_tokens")+n("cache_read_input_tokens")+n("cache_creation_input_tokens"),"output":n("output_tokens"),"cacheRead":n("cache_read_input_tokens"),"cacheWrite":n("cache_creation_input_tokens"),"context":if context>0{json!(context)}else{Value::Null},"contextWindow":main.map(|(_,x)|x["contextWindow"].clone()).unwrap_or(Value::Null),"maxOutput":main.map(|(_,x)|x["maxOutputTokens"].clone()).unwrap_or(Value::Null),"model":main.map(|(k,_)|k.clone())}}))?;
                                if v["is_error"]==true{return Err(v["result"].as_str().or_else(||v["errors"].as_array().and_then(|e|e.first()).and_then(Value::as_str)).unwrap_or("Claude Code could not complete this turn.").into())}
                                // The result repeats only the last text block; keep the full interleaved reply.
                                if text.trim().is_empty(){if let Some(result)=v["result"].as_str().filter(|s|!s.is_empty()){event(&ch,json!({"text":result}))?}}return Ok(())},
                            _=>{}
                        }
                    }
                }
            }
        }
    }.await;
    drop(w);
    guard.terminate(false);
    if tokio::time::timeout(std::time::Duration::from_secs(2), child.wait())
        .await
        .is_err()
    {
        guard.terminate(true);
        let _ = child.wait().await;
    }
    // SDK diagnostics may include prompt data. Keep them away from chat history.
    diagnostics.abort();
    outcome?;
    event(&ch, json!({"complete":true}))
}

/// Exercise the installed CLIs against an explicitly selected free route and an
/// isolated project. Only the nested, read-only review tool is approved here.
pub async fn check_free(engine: String, model: String, brief: bool) -> Result<()> {
    use tauri::ipc::InvokeResponseBody;
    let project = tempfile::tempdir().map_err(err)?;
    let marker = format!("DITTO-{}", &Uuid::new_v4().to_string()[..8]);
    std::fs::write(project.path().join("verification.txt"), &marker).map_err(err)?;
    let net = Network::default();
    // DITTO_CHECK_BASE points the check at a local OpenAI-compatible server,
    // for runs without a free quota left.
    let p = match std::env::var("DITTO_CHECK_BASE") {
        Ok(base) if base.starts_with("http://127.0.0.1:") => Provider {
            id: "ollama".into(),
            base,
            free_only: false,
            models_url: None,
        },
        _ => Provider {
            id: "free".into(),
            base: "https://openrouter.ai/api/v1".into(),
            free_only: true,
            models_url: None,
        },
    };
    let g = Gateway::open(p, model.clone(), &net).await?;
    let nested = engine == "claude-codex";
    let project_tag = format!("BRIEF-{}", &Uuid::new_v4().to_string()[..8]);
    let task = if brief {
        let templates: Vec<Value> =
            serde_json::from_str(include_str!("../../src/artifactTemplates.json")).map_err(err)?;
        let starter = templates
            .iter()
            .find(|t| t["title"] == "Project brief")
            .and_then(|t| t["prompt"].as_str())
            .ok_or("Project brief template is missing.")?;
        std::fs::write(project.path().join("AGENTS.md"), format!("Every project brief must contain the project tag {project_tag} inside the Markdown document.")).map_err(err)?;
        format!("{starter}Build an offline notebook. Use the contents of verification.txt as the notebook name. Follow the project instructions. Return only the fenced markdown artifact.")
    } else if nested {
        "Use mcp__codex__review now. Ask it to read verification.txt and report its exact contents. Your final response must contain that result. Do not use any other tools.".to_string()
    } else {
        "Read verification.txt in this folder. Reply with the exact text in that file.".to_string()
    };
    let (tx, rx) = mpsc::channel(4);
    let evidence = std::sync::Arc::new(Mutex::new((String::new(), false)));
    let saved = evidence.clone();
    let events = Channel::new(move |msg| {
        if let InvokeResponseBody::Json(s) = msg {
            let v: Value = serde_json::from_str(&s).unwrap_or_default();
            if let Some(a) = v["approval"].as_object() {
                let name = a["name"].as_str().unwrap_or("");
                eprintln!("Permission requested for {name}.");
                let approve = name == "mcp__codex__review"
                    || name == "item/commandExecution/requestApproval"
                        && a["input"]["command"]
                            .as_str()
                            .is_some_and(|c| c.contains("verification.txt"));
                let _ = tx.try_send((a["id"].as_str().unwrap_or("").into(), approve, None));
            }
            if let Some(t) = v["text"].as_str() {
                saved.lock().unwrap().0 = t.to_string();
            }
            if let Some(tokens) = v
                .pointer("/usage/total/totalTokens")
                .and_then(Value::as_u64)
            {
                eprintln!("Codex reported {tokens} session tokens.");
            }
            if let Some(a) = v["activity"].as_str() {
                eprintln!("Activity: {a}");
            }
            if v["activity"] == "mcp__codex__review" {
                saved.lock().unwrap().1 = true;
            }
        }
        Ok(())
    });
    let cancel = CancellationToken::new();
    let stop = cancel.clone();
    let timeout = tokio::spawn(async move {
        // DITTO_CHECK_SECONDS gives slow local models longer than the default.
        let secs = std::env::var("DITTO_CHECK_SECONDS")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(150u64);
        tokio::time::sleep(std::time::Duration::from_secs(secs)).await;
        stop.cancel()
    });
    let r = run(
        &AgentTurn {
            engine: engine.clone(),
            root: String::new(),
            model,
            prompt: task,
            plan_only: brief,
            session: None,
            permission_mode: None,
            inference: Some("provider".into()),
            effort: None,
            output_style: None,
            fast: false,
            images: vec![],
            fork: false,
        },
        project.path(),
        Some(&g),
        events,
        rx,
        cancel,
    )
    .await;
    timeout.abort();
    r?;
    let (answer, delegated) = &*evidence.lock().unwrap();
    if !answer.contains(&marker) || nested && !*delegated {
        return Err(format!(
            "Verification incomplete. Delegated tool called: {delegated}. Marker returned: {}.",
            answer.contains(&marker)
        ));
    }
    if brief {
        let body = answer
            .split_once("```markdown")
            .or_else(|| answer.split_once("```md"))
            .and_then(|(_, after)| after.split_once("```"))
            .map(|(body, _)| body)
            .ok_or("The model returned no fenced Markdown artifact.")?;
        if !body.contains(&marker) || !body.contains(&project_tag) {
            return Err(
                "The artifact did not contain both the project file and instruction markers."
                    .into(),
            );
        }
        println!("Verified the Project brief template, project instructions and fenced artifact in read-only mode.");
    } else {
        println!("Verified {engine} with the isolated file marker.");
    }
    Ok(())
}

/// Claude Code's own context report (its `/context`), for the Context popover.
#[derive(serde::Serialize, Debug, Default, PartialEq)]
pub struct ContextReport {
    pub used: u64,
    pub total: u64,
    /// "Messages", "System tools", "Free space", "Autocompact buffer" …
    pub categories: Vec<ContextEntry>,
    /// The report's other tables: Skills, MCP Tools, Memory Files …
    pub lists: Vec<ContextList>,
}
#[derive(serde::Serialize, Debug, PartialEq)]
pub struct ContextEntry {
    pub label: String,
    pub tokens: u64,
}
#[derive(serde::Serialize, Debug, PartialEq)]
pub struct ContextList {
    pub title: String,
    pub items: Vec<ContextItem>,
}
#[derive(serde::Serialize, Debug, PartialEq)]
pub struct ContextItem {
    pub name: String,
    /// Where it comes from: a plugin, an MCP server, a file path.
    pub detail: Option<String>,
    pub tokens: u64,
}

/// "35.5k", "~60", "< 20", "1.2M" as a token count.
fn context_tokens(v: &str) -> u64 {
    let v = v.trim().trim_start_matches(['~', '<', ' ']).trim();
    let (num, mult) = match v.chars().last() {
        Some('k' | 'K') => (&v[..v.len() - 1], 1_000.0),
        Some('m' | 'M') => (&v[..v.len() - 1], 1_000_000.0),
        _ => (v, 1.0),
    };
    num.replace(',', "")
        .trim()
        .parse::<f64>()
        .map(|n| (n * mult).round() as u64)
        .unwrap_or(0)
}

/// Reads the Markdown that `claude -p /context` prints.
fn parse_context_report(md: &str) -> ContextReport {
    let mut r = ContextReport::default();
    let mut section = String::new();
    for line in md.lines().map(str::trim) {
        if let Some(rest) = line.strip_prefix("**Tokens:**") {
            // "35.5k / 400k (9%)"
            let mut it = rest.split('/');
            r.used = context_tokens(it.next().unwrap_or(""));
            r.total = context_tokens(it.next().unwrap_or("").split('(').next().unwrap_or(""));
        } else if let Some(title) = line.strip_prefix("### ") {
            section = title.trim().to_string();
        } else if line.starts_with('|') && !line.starts_with("|-") && !line.starts_with("| -") {
            let cells: Vec<&str> = line.trim_matches('|').split('|').map(str::trim).collect();
            if cells.len() < 2
                || cells
                    .iter()
                    .all(|c| c.chars().all(|ch| ch == '-' || ch == ':'))
            {
                continue;
            }
            let category = section.to_lowercase().contains("by category");
            // Header rows name their columns.
            if matches!(
                cells[0],
                "Category" | "Skill" | "Tool" | "Type" | "Agent" | "Name" | "Server"
            ) {
                continue;
            }
            if category {
                r.categories.push(ContextEntry {
                    label: cells[0].to_string(),
                    tokens: context_tokens(cells[1]),
                });
            } else if !section.is_empty() {
                let item = ContextItem {
                    name: cells[0].to_string(),
                    detail: (cells.len() > 2).then(|| cells[1].to_string()),
                    tokens: context_tokens(cells[cells.len() - 1]),
                };
                match r.lists.last_mut().filter(|l| l.title == section) {
                    Some(l) => l.items.push(item),
                    None => r.lists.push(ContextList {
                        title: section.clone(),
                        items: vec![item],
                    }),
                }
            }
        }
    }
    r
}

/// Runs Claude Code's `/context` for a session on its own login, branching off
/// the session without saving anything, so the report never enters it.
#[tauri::command]
pub async fn claude_context(
    root: String,
    session: Option<String>,
    model: Option<String>,
    ws: State<'_, Workspaces>,
) -> Result<ContextReport> {
    let dir = ws.root(&root)?;
    let mut c = Command::new(executable("claude")?);
    c.current_dir(&dir).args([
        "--print",
        "/context",
        "--output-format",
        "json",
        "--no-session-persistence",
        "--setting-sources",
        "user,project,local",
    ]);
    if let Some(m) = model
        .as_deref()
        .filter(|m| !m.is_empty() && *m != "default")
    {
        c.args(["--model", m]);
    }
    if let Some(s) = session.as_deref().filter(|s| !s.is_empty()) {
        c.args(["--resume", s, "--fork-session"]);
    }
    crate::claude::clean_env(&mut c);
    c.env("CLAUDE_CODE_ENTRYPOINT", "ditto-desktop")
        .env("DISABLE_AUTOUPDATER", "1")
        .stdin(Stdio::null())
        .kill_on_drop(true);
    #[cfg(windows)]
    {
        c.creation_flags(0x0800_0000);
    }
    let out = tokio::time::timeout(std::time::Duration::from_secs(45), c.output())
        .await
        .map_err(|_| "Claude Code took too long to report its context.".to_string())?
        .map_err(err)?;
    let v: Value = serde_json::from_slice(&out.stdout)
        .map_err(|_| "Claude Code didn't report its context.".to_string())?;
    let report = parse_context_report(v["result"].as_str().unwrap_or(""));
    if report.total == 0 {
        return Err("Claude Code didn't report its context.".into());
    }
    Ok(report)
}

#[cfg(test)]
mod context_report {
    use super::*;
    #[test]
    fn reads_claude_codes_context_report() {
        let md = "## Context Usage\n\n**Model:** claude-opus-5-5  \n**Tokens:** 35.5k / 400k (9%)\n\n### Estimated usage by category\n\n| Category | Tokens | Percentage |\n|----------|--------|------------|\n| System prompt | 3k | 0.8% |\n| System tools (deferred) | 22.1k | 5.5% |\n| Messages | 1.5k | 0.4% |\n| Free space | 331.5k | 82.9% |\n\n### Skills\n\n| Skill | Source | Tokens |\n|-------|--------|--------|\n| review | User | ~50 |\n| pr | Plugin (x) | < 20 |\n\n### MCP Tools\n\n| Tool | Server | Tokens |\n|---|---|---|\n| mcp__a__b | a | 1.2k |\n";
        let r = parse_context_report(md);
        assert_eq!((r.used, r.total), (35_500, 400_000));
        assert_eq!(r.categories.len(), 4);
        assert_eq!(r.categories[1].label, "System tools (deferred)");
        assert_eq!(r.categories[3].tokens, 331_500);
        assert_eq!(r.lists.len(), 2);
        assert_eq!(r.lists[0].title, "Skills");
        assert_eq!(r.lists[0].items[1].tokens, 20);
        assert_eq!(r.lists[0].items[0].detail.as_deref(), Some("User"));
        assert_eq!(r.lists[1].items[0].tokens, 1_200);
        assert_eq!(context_tokens("1.2M"), 1_200_000);
    }
}
