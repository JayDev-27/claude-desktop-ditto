//! Ditto Code: Ditto's own harness, built on the Pi agent toolkit
//! (`pi --mode rpc`, github.com/earendil-works/pi).
//!
//! Pi supplies a small, fast agent loop. Ditto adds what the other harnesses
//! are known for:
//! - Claude Code's permission modes, as approval cards in Ditto, through a
//!   bundled Pi extension (Pi itself has no permission system).
//! - Codex-style read-only planning: plan mode declares only read tools.
//! - Token savings: long tool output is cut to its head and tail before it
//!   reaches the model, replies are kept terse, and Pi's auto-compaction is on.
//! - Any provider: inference always goes through Ditto's per-session gateway.
use crate::gateway::Gateway;
use crate::harness::{executable, AgentTurn, Decision};
use serde_json::{json, Value};
use std::{collections::HashMap, path::Path, process::Stdio};
use tauri::ipc::Channel;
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
async fn send(w: &mut ChildStdin, v: Value) -> Result<()> {
    w.write_all(format!("{v}\n").as_bytes())
        .await
        .map_err(err)?;
    w.flush().await.map_err(err)
}
fn event(ch: &Channel<Value>, v: Value) -> Result<()> {
    ch.send(v).map_err(err)
}

/// Rules added to Pi's system prompt. Short on purpose: every token here is
/// paid on every request.
pub const SYSTEM: &str = "You are Ditto Code, the coding agent inside the Ditto desktop app.
Work like a careful senior engineer and keep token use low:
- Read only what you need. Prefer grep/find/ls and ranged reads over whole files.
- Plan briefly, then act. Make the smallest change that fully solves the task.
- After editing, verify with the project's own checks (tests, type checks, build) when they exist.
- Follow AGENTS.md and CLAUDE.md in the project when present.
- Keep replies short: what changed, where, and how it was verified. No preamble, no repeated code.";

/// The bundled Pi extension: permission prompts and the tool-output trimmer.
pub const EXTENSION: &str = r#"// Ditto Code extension for Pi. Written by Ditto for each turn.
export default function (pi: any) {
  const mode = process.env.DITTO_PERMISSION_MODE || "acceptEdits";
  const readOnly = new Set(["read", "grep", "find", "ls"]);
  const edits = new Set(["write", "edit"]);
  pi.on("tool_call", async (event: any, ctx: any) => {
    const tool = String(event.toolName || "");
    if (readOnly.has(tool)) return;
    if (mode === "plan") return { block: true, reason: "Plan mode is read-only. Describe the change instead." };
    if (mode === "bypassPermissions" || mode === "auto") return;
    if (mode === "acceptEdits" && edits.has(tool)) return;
    const ok = await ctx.ui.confirm("ditto-approval", JSON.stringify({ tool, input: event.input ?? {} }));
    if (!ok) return { block: true, reason: "The user declined this step." };
  });
  // Token saver: very long tool output keeps its head and tail only.
  const LIMIT = 12000;
  pi.on("tool_result", async (event: any) => {
    const content = Array.isArray(event.content) ? event.content : [];
    let changed = false;
    const next = content.map((part: any) => {
      if (part?.type !== "text" || typeof part.text !== "string" || part.text.length <= LIMIT) return part;
      changed = true;
      const t = part.text;
      const cut = t.length - LIMIT;
      return { ...part, text: t.slice(0, LIMIT * 0.6) + `\n… ${cut} characters trimmed by Ditto Code to save tokens …\n` + t.slice(t.length - LIMIT * 0.4) };
    });
    if (changed) return { content: next };
  });
}
"#;

fn home() -> std::path::PathBuf {
    std::env::var_os("HOME")
        .map(Into::into)
        .unwrap_or_else(std::env::temp_dir)
}

/// One-line summary of a tool step for Ditto's activity list.
fn step(tool: &str, args: &Value) -> String {
    let s = |k: &str| args[k].as_str().unwrap_or("").to_string();
    let short = |v: String| v.chars().take(120).collect::<String>();
    match tool {
        "bash" => format!("Ran {}", short(s("command"))),
        "read" => format!("Read {}", s("path")),
        "edit" => format!("Edited {}", s("path")),
        "write" => format!("Wrote {}", s("path")),
        "grep" => format!("Searched for {}", short(s("pattern"))),
        "find" => format!("Found files matching {}", short(s("pattern"))),
        "ls" => format!(
            "Listed {}",
            if s("path").is_empty() {
                ".".into()
            } else {
                s("path")
            }
        ),
        other => format!("Used {other}"),
    }
}

pub async fn run(
    t: &AgentTurn,
    root: &Path,
    g: Option<&Gateway>,
    ch: Channel<Value>,
    mut decisions: mpsc::Receiver<Decision>,
    cancel: CancellationToken,
) -> Result<()> {
    let g = g.ok_or("Ditto Code needs a model provider. Choose one in Settings → Providers.")?;
    // Pi's config for this turn: Ditto's gateway as the only provider, plus the extension.
    let agent = tempfile::tempdir().map_err(err)?;
    std::fs::write(
        agent.path().join("models.json"),
        json!({"providers": {"ditto": {
            "baseUrl": format!("{}/v1", g.base),
            "api": "openai-completions",
            "apiKey": "$DITTO_GATEWAY_KEY",
            "models": [{"id": t.model}]
        }}})
        .to_string(),
    )
    .map_err(err)?;
    let ext = agent.path().join("ditto-code.ts");
    std::fs::write(&ext, EXTENSION).map_err(err)?;
    let system = agent.path().join("ditto-system.md");
    std::fs::write(&system, SYSTEM).map_err(err)?;
    let sessions = home().join(".ditto").join("ditto-code").join("sessions");
    std::fs::create_dir_all(&sessions).map_err(err)?;

    let plan = t.plan_only || t.permission_mode.as_deref() == Some("plan");
    let mode = if plan {
        "plan".to_string()
    } else {
        t.permission_mode
            .clone()
            .unwrap_or_else(|| "acceptEdits".into())
    };
    let thinking = match t.effort.as_deref() {
        Some("low") => "low",
        Some("medium") => "medium",
        Some("high") => "high",
        Some("xhigh") | Some("max") => "xhigh",
        _ => "medium",
    };
    let mut cmd = Command::new(executable("pi")?);
    cmd.args([
        "--mode",
        "rpc",
        "--provider",
        "ditto",
        "--model",
        &t.model,
        "--thinking",
        thinking,
    ])
    .arg("--agent-dir")
    .arg(agent.path())
    .arg("--session-dir")
    .arg(&sessions)
    .arg("--append-system-prompt")
    .arg(&system)
    .arg("-e")
    .arg(&ext)
    .args([
        "--tools",
        if plan {
            "read,grep,find,ls"
        } else {
            "read,bash,edit,write,grep,find,ls"
        },
    ]);
    let sid = match (&t.session, t.fork) {
        (Some(s), true) => {
            let new = Uuid::new_v4().to_string();
            cmd.args(["--fork", s, "--session-id", &new]);
            new
        }
        (Some(s), false) => {
            cmd.args(["--session", s]);
            s.clone()
        }
        (None, _) => {
            let new = Uuid::new_v4().to_string();
            cmd.args(["--session-id", &new]);
            new
        }
    };
    cmd.current_dir(root)
        .env("NO_COLOR", "1")
        .env("DITTO_GATEWAY_KEY", &g.token)
        .env("DITTO_PERMISSION_MODE", &mode);
    crate::claude::clean_env(&mut cmd);
    cmd.process_group(0)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Could not start Pi: {e}"))?;
    let pid = child.id().ok_or("Missing process id.")?;
    let mut w = child.stdin.take().unwrap();
    let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
    let stderr = child.stderr.take().unwrap();
    let diagnostics = tokio::spawn(async move {
        let mut r = BufReader::new(stderr).lines();
        let mut tail = String::new();
        while let Ok(Some(l)) = r.next_line().await {
            tail.push_str(&l);
            tail.push('\n');
            if tail.len() > 4000 {
                tail = tail.split_off(tail.len() - 1500);
            }
        }
        tail
    });

    let outcome: Result<()> = async {
        event(&ch, json!({"activity": "Ditto Code on Pi", "session": sid, "init": {"model": t.model}}))?;
        send(&mut w, json!({"id":"compact","type":"set_auto_compaction","enabled":true})).await?;
        let images: Vec<Value> = t
            .images
            .iter()
            .map(|i| json!({"type":"image","data":i.data,"mimeType":i.mime}))
            .collect();
        let mut prompt = json!({"id":"prompt","type":"prompt","message":t.prompt});
        if !images.is_empty() {
            prompt["images"] = json!(images);
        }
        send(&mut w, prompt).await?;
        let started = std::time::Instant::now();
        let mut text = String::new();
        let mut thinking = String::new();
        let mut approvals: HashMap<String, String> = HashMap::new();
        let mut used = (0u64, 0u64, 0u64, 0u64, 0f64); // input, output, cache read, cache write, usd
        let mut context = 0u64;
        let mut steps = 0usize;
        let mut failure: Option<String> = None;
        loop {
            tokio::select! {
                _ = cancel.cancelled() => {
                    let _ = send(&mut w, json!({"type":"abort"})).await;
                    return Err("Stopped".into());
                }
                Some((rid, allow, _)) = decisions.recv() => {
                    if let Some(id) = approvals.remove(&rid) {
                        send(&mut w, json!({"type":"extension_ui_response","id":id,"confirmed":allow})).await?;
                    }
                }
                line = lines.next_line() => {
                    let Some(line) = line.map_err(err)? else { return Err("Pi closed before completing its turn.".into()) };
                    let Ok(v) = serde_json::from_str::<Value>(line.trim_end_matches('\r')) else { continue };
                    match v["type"].as_str().unwrap_or("") {
                        "response" => {
                            if v["success"] == false {
                                let e = v["error"].as_str().unwrap_or("Pi refused the request.").to_string();
                                if v["id"] == "prompt" { return Err(e) }
                            } else if v["id"] == "prompt" && v.pointer("/data/disposition").and_then(Value::as_str) == Some("handled") {
                                return Ok(());
                            }
                        }
                        "message_update" => {
                            let e = &v["assistantMessageEvent"];
                            match e["type"].as_str().unwrap_or("") {
                                "text_delta" => {
                                    text.push_str(e["delta"].as_str().unwrap_or(""));
                                    event(&ch, json!({"text": text}))?;
                                }
                                "thinking_delta" => {
                                    thinking.push_str(e["delta"].as_str().unwrap_or(""));
                                    event(&ch, json!({"reasoning": thinking}))?;
                                }
                                "error" => failure = e["error"].as_str().map(str::to_string).or(failure),
                                _ => {}
                            }
                        }
                        "message_end" => {
                            let m = &v["message"];
                            if m["role"] == "assistant" {
                                let u = &m["usage"];
                                let n = |k: &str| u[k].as_u64().unwrap_or(0);
                                used.0 += n("input");
                                used.1 += n("output");
                                used.2 += n("cacheRead");
                                used.3 += n("cacheWrite");
                                used.4 += u.pointer("/cost/total").and_then(Value::as_f64).unwrap_or(0.0);
                                context = n("input") + n("cacheRead") + n("cacheWrite") + n("output");
                                if let Some(e) = m["errorMessage"].as_str() { failure = Some(e.to_string()) }
                                if !text.is_empty() && !text.ends_with("\n\n") { text.push_str("\n\n") }
                            }
                        }
                        "tool_execution_start" => {
                            steps += 1;
                            event(&ch, json!({"activity": step(v["toolName"].as_str().unwrap_or(""), &v["args"])}))?;
                        }
                        "compaction_start" => event(&ch, json!({"activity": "Compacting the conversation to save tokens"}))?,
                        "auto_retry_start" => event(&ch, json!({"activity": format!("Retrying: {}", crate::gateway::readable_error(v["errorMessage"].as_str().unwrap_or("provider error")))}))?,
                        "extension_ui_request" => {
                            let id = v["id"].as_str().unwrap_or("").to_string();
                            if v["method"] == "confirm" && v["title"] == "ditto-approval" {
                                let req: Value = serde_json::from_str(v["message"].as_str().unwrap_or("{}")).unwrap_or(Value::Null);
                                let tool = req["tool"].as_str().unwrap_or("tool");
                                let rid = Uuid::new_v4().to_string();
                                approvals.insert(rid.clone(), id);
                                event(&ch, json!({"approval":{"id":rid,"name":step(tool, &req["input"]),"input":req["input"]}}))?;
                            } else if matches!(v["method"].as_str(), Some("select" | "confirm" | "input" | "editor")) {
                                send(&mut w, json!({"type":"extension_ui_response","id":id,"cancelled":true})).await?;
                            }
                        }
                        "agent_settled" => {
                            event(&ch, json!({"cost":{
                                "usd": used.4, "turns": 1, "durationMs": started.elapsed().as_millis() as u64,
                                "input": used.0 + used.2 + used.3, "output": used.1,
                                "cacheRead": used.2, "cacheWrite": used.3,
                                "context": if context > 0 { json!(context) } else { Value::Null },
                            }}))?;
                            if v["aborted"] == true { return Err("Stopped".into()) }
                            if let Some(f) = failure.filter(|_| text.trim().is_empty()) { return Err(crate::gateway::readable_error(&f)) }
                            if text.trim().is_empty() && thinking.is_empty() && steps == 0 {
                                return Err("Ditto Code finished without a reply. Check that the model is available.".into());
                            }
                            return Ok(());
                        }
                        _ => {}
                    }
                }
            }
        }
    }
    .await;
    drop(w);
    unsafe {
        libc::kill(-(pid as i32), libc::SIGTERM);
    }
    if tokio::time::timeout(std::time::Duration::from_secs(3), child.wait())
        .await
        .is_err()
    {
        unsafe {
            libc::kill(-(pid as i32), libc::SIGKILL);
        }
        let _ = child.wait().await;
    }
    let tail = diagnostics.await.unwrap_or_default();
    match outcome {
        Err(e) if e.starts_with("Pi closed") => {
            let last = tail
                .lines()
                .rev()
                .find(|l| !l.trim().is_empty())
                .unwrap_or("")
                .chars()
                .take(300)
                .collect::<String>();
            Err(if last.is_empty() {
                e
            } else {
                format!("{e} {last}")
            })
        }
        Err(e) => Err(e),
        Ok(()) => event(&ch, json!({"complete": true})),
    }
}
