//! OpenCode harness over the Agent Client Protocol (`opencode acp`).
//!
//! OpenCode uses its own models by default, including the free OpenCode Zen
//! models that it reserves for its own client. With a custom model, inference
//! goes through Ditto's per-session gateway instead.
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

/// Models OpenCode can use right now (`opencode models`), free ones first.
#[tauri::command]
pub async fn opencode_models() -> Result<Vec<Value>> {
    let out = Command::new(executable("opencode")?)
        .arg("models")
        .stdin(Stdio::null())
        .output()
        .await
        .map_err(err)?;
    let text = String::from_utf8_lossy(&out.stdout);
    let mut list: Vec<Value> = text
        .lines()
        .map(str::trim)
        .filter(|l| l.contains('/') && !l.contains(' '))
        .map(|id| {
            let free = id.ends_with("-free") || id == "opencode/big-pickle" || id.starts_with("ollama/") || id.starts_with("lmstudio/");
            json!({"id":id,"name":id.split_once('/').map(|x|x.1).unwrap_or(id),"provider":id.split('/').next(),"free":free})
        })
        .collect();
    list.sort_by_key(|v| {
        (
            !v["free"].as_bool().unwrap_or(false),
            v["id"].as_str().unwrap_or("").to_string(),
        )
    });
    Ok(list)
}

/// One line for a tool call, like the Claude Code transcript.
/// A step for the transcript; a subagent's steps say which subagent took them.
fn step_line(u: &Value) -> String {
    let line = tool_line(u);
    match (
        u.pointer("/_meta/opencode~1child-session"),
        u["title"].as_str().and_then(|t| t.split_once(": ")),
    ) {
        (Some(_), Some((what, _))) => format!("{what} · {line}"),
        _ => line,
    }
}

fn tool_line(u: &Value) -> String {
    let title = u["title"].as_str().or(u["name"].as_str()).unwrap_or("Tool");
    let input = &u["rawInput"];
    // OpenCode's task tool starts a subagent.
    if title == "subagent" || title == "task" {
        let what = input["description"].as_str().unwrap_or("Subagent");
        return format!("Agent · {what}");
    }
    // OpenCode's skill tool loads a skill by name.
    if title == "skill" {
        return match input["name"].as_str().filter(|n| !n.is_empty()) {
            Some(n) => format!("Skill · {n}"),
            None => "Skill".into(),
        };
    }
    let target = input["filePath"]
        .as_str()
        .or(input["path"].as_str())
        .map(|p| p.rsplit('/').next().unwrap_or(p).to_string())
        .or_else(|| {
            input["command"]
                .as_str()
                .map(|c| c.chars().take(80).collect())
        })
        .or_else(|| input["pattern"].as_str().map(str::to_string))
        .or_else(|| {
            u["locations"][0]["path"]
                .as_str()
                .map(|p| p.rsplit('/').next().unwrap_or(p).to_string())
        });
    let name = match u["kind"].as_str().unwrap_or("") {
        "read" => "Read",
        "edit" => "Edit",
        "delete" => "Delete",
        "move" => "Move",
        "search" => "Search",
        "execute" => "Bash",
        "fetch" => "Fetch",
        "think" => "Think",
        _ => title,
    };
    match target {
        Some(t) if !t.is_empty() => format!("{name} · {t}"),
        _ => name.to_string(),
    }
}

pub async fn run(
    t: &AgentTurn,
    root: &Path,
    g: Option<&Gateway>,
    ch: Channel<Value>,
    decisions: mpsc::Receiver<Decision>,
    cancel: CancellationToken,
) -> Result<()> {
    let mut cmd = Command::new(executable("opencode")?);
    cmd.arg("acp").current_dir(root).env("NO_COLOR", "1");
    crate::claude::clean_env(&mut cmd);
    // A custom model: OpenCode talks to Ditto's gateway as an OpenAI-compatible provider.
    let model = if let Some(g) = g {
        let config = json!({
            "$schema": "https://opencode.ai/config.json",
            "provider": {"ditto": {
                "npm": "@ai-sdk/openai-compatible",
                "name": "Ditto",
                "options": {"baseURL": format!("{}/v1", g.base), "apiKey": g.token},
                "models": {(t.model.clone()): {"name": t.model}}
            }},
            "model": format!("ditto/{}", t.model),
            "autoupdate": false,
            "share": "disabled"
        });
        cmd.env("OPENCODE_CONFIG_CONTENT", config.to_string());
        format!("ditto/{}", t.model)
    } else {
        t.model.clone()
    };
    run_acp("OpenCode", cmd, model, t, root, ch, decisions, cancel).await
}

/// DeepSeek Harness (`dsh acp`) on Ditto's selected provider: a profile patch
/// points its pi-ai adapter at the per-session gateway.
pub async fn run_deepseek(
    t: &AgentTurn,
    root: &Path,
    g: Option<&Gateway>,
    ch: Channel<Value>,
    decisions: mpsc::Receiver<Decision>,
    cancel: CancellationToken,
) -> Result<()> {
    let g =
        g.ok_or("DeepSeek Harness needs a model provider. Choose one in Settings → Providers.")?;
    let home = dirs_home().join(".ditto").join("dsh");
    std::fs::create_dir_all(&home).map_err(err)?;
    // Each turn gets its own patch: two sessions may use different gateways.
    let patch = tempfile::Builder::new()
        .suffix(".yml")
        .tempfile()
        .map_err(err)?;
    let model = t.model.replace('"', "");
    std::fs::write(
        patch.path(),
        format!(
            "- id: llm-pi-ai\n  config:\n    providers:\n      ditto:\n        apiKeyEnv: DITTO_GATEWAY_KEY\n        api: openai-completions\n        baseURL: {}/v1\n        models:\n          - id: \"{}\"\n",
            g.base, model
        ),
    )
    .map_err(err)?;
    let mut cmd = Command::new(executable("dsh")?);
    cmd.arg("acp")
        .arg("--patch")
        .arg(patch.path())
        .current_dir(root)
        .env("NO_COLOR", "1");
    crate::claude::clean_env(&mut cmd);
    cmd.env("DSH_HOME", &home)
        .env("DITTO_GATEWAY_KEY", &g.token);
    let value = serde_json::to_string(&json!(["ditto", model])).map_err(err)?;
    run_acp(
        "DeepSeek Harness",
        cmd,
        value,
        t,
        root,
        ch,
        decisions,
        cancel,
    )
    .await
}
fn dirs_home() -> std::path::PathBuf {
    std::env::var_os("HOME")
        .map(Into::into)
        .unwrap_or_else(std::env::temp_dir)
}

/// One turn with any Agent Client Protocol agent (OpenCode, DeepSeek Harness).
#[allow(clippy::too_many_arguments)]
async fn run_acp(
    name: &str,
    mut cmd: Command,
    model: String,
    t: &AgentTurn,
    root: &Path,
    ch: Channel<Value>,
    mut decisions: mpsc::Receiver<Decision>,
    cancel: CancellationToken,
) -> Result<()> {
    cmd.process_group(0)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let mut child = cmd.spawn().map_err(err)?;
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
        send(&mut w, json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{
            "protocolVersion":1,
            "clientCapabilities":{"fs":{"readTextFile":false,"writeTextFile":false},"terminal":false},
            "clientInfo":{"name":"ditto","version":env!("CARGO_PKG_VERSION")}}})).await?;
        let mut sid = String::new();
        let mut text = String::new();
        let mut thinking = String::new();
        let mut usage = (0u64, 0u64, 0f64); // context used, window, cost
        let mut tools: HashMap<String, bool> = HashMap::new();
        let mut approvals: HashMap<String, Value> = HashMap::new();
        let mut setup: Vec<Value> = vec![];
        let started = std::time::Instant::now();
        // Subagents (OpenCode's task tool) run in OpenCode's background service and
        // report back after the prompt has returned. Their tool calls, by id, with what each is for;
        // the child sessions they started; and once the prompt is back, what has been followed.
        let mut subagent_calls: HashMap<String, String> = HashMap::new();
        let mut children: Vec<(String, String)> = vec![];
        let mut follow: Option<Follow> = None;
        let mut last_message = String::new();
        loop {
            tokio::select! {
                _ = tokio::time::sleep(std::time::Duration::from_secs(2)), if follow.is_some() => {
                    let f = follow.as_mut().unwrap();
                    // Done: one more round lets the last streamed words arrive.
                    if f.finishing {
                        return Ok(());
                    }
                    f.finishing = follow_subagents(f, &sid, root, &children, &mut text, &ch).await?;
                    if f.started().elapsed() > std::time::Duration::from_secs(45 * 60) {
                        event(&ch, json!({"activity": "Stopped waiting for subagents after 45 minutes"}))?;
                        return Ok(());
                    }
                },
                _ = cancel.cancelled() => {
                    if !sid.is_empty() { let _ = send(&mut w, json!({"jsonrpc":"2.0","method":"session/cancel","params":{"sessionId":sid}})).await; }
                    return Err("Stopped".into())
                },
                Some((rid, allow, _)) = decisions.recv() => {
                    let Some(req) = approvals.remove(&rid) else { continue };
                    let options = req["params"]["options"].as_array().cloned().unwrap_or_default();
                    let want = if allow { ["allow_once", "allow_always"] } else { ["reject_once", "reject_always"] };
                    let pick = want.iter().find_map(|k| options.iter().find(|o| o["kind"] == *k)).or(if allow { options.first() } else { options.last() });
                    let result = match pick {
                        Some(o) => json!({"outcome":{"outcome":"selected","optionId":o["optionId"]}}),
                        None => json!({"outcome":{"outcome":"cancelled"}}),
                    };
                    send(&mut w, json!({"jsonrpc":"2.0","id":req["id"],"result":result})).await?;
                },
                line = lines.next_line() => {
                    let Some(line) = line.map_err(err)? else { return Err(format!("{name} closed before completing its turn.")) };
                    let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
                    let method = v["method"].as_str().unwrap_or("");
                    // Responses to our requests.
                    if method.is_empty() {
                        if let Some(e) = v.get("error").filter(|e| !e.is_null()) {
                            let msg = e["message"].as_str().unwrap_or("The harness request failed.");
                            let detail = e["data"]["message"].as_str().or(e["data"].as_str()).unwrap_or("");
                            return Err(crate::gateway::readable_error(&if detail.is_empty() { msg.to_string() } else { format!("{msg}: {detail}") }));
                        }
                        match v["id"].as_i64() {
                            Some(1) => {
                                let version = v.pointer("/result/agentInfo/version").and_then(Value::as_str).unwrap_or("");
                                event(&ch, json!({"activity": format!("{name} {version}")}))?;
                                let params = json!({"cwd":root,"mcpServers":[]});
                                match &t.session {
                                    Some(s) => { let mut p = params; p["sessionId"] = json!(s); send(&mut w, json!({"jsonrpc":"2.0","id":2,"method":"session/resume","params":p})).await? }
                                    None => send(&mut w, json!({"jsonrpc":"2.0","id":2,"method":"session/new","params":params})).await?,
                                }
                            }
                            Some(2) => {
                                if let Some(s) = v.pointer("/result/sessionId").and_then(Value::as_str) { sid = s.to_string() }
                                if sid.is_empty() { sid = t.session.clone().unwrap_or_default() }
                                if sid.is_empty() { return Err(format!("{name} returned no session id.")) }
                                let options = v.pointer("/result/configOptions").and_then(Value::as_array).cloned().unwrap_or_default();
                                let current = options.iter().find(|o| o["id"] == "model").and_then(|o| o["currentValue"].as_str()).unwrap_or("").to_string();
                                let has = |id: &str, val: &str| options.iter().any(|o| o["id"] == id && o["options"].as_array().is_some_and(|a| a.iter().any(|x| x["value"] == val)));
                                if !model.is_empty() && model != "default" && model != current {
                                    setup.push(json!({"configId":"model","value":model}));
                                }
                                let plan = t.plan_only;
                                if options.is_empty() || has("mode", if plan { "plan" } else { "build" }) {
                                    setup.push(json!({"configId":"mode","value": if plan { "plan" } else { "build" }}));
                                }
                                if let Some(e) = t.effort.as_deref().filter(|e| !e.is_empty()) {
                                    let e = if e == "xhigh" || e == "medium" { if e == "xhigh" { "max" } else { "default" } } else { e };
                                    if has("effort", e) { setup.push(json!({"configId":"effort","value":e})) }
                                    else if has("reasoning_effort", e) { setup.push(json!({"configId":"reasoning_effort","value":e})) }
                                }
                                let shown = if model.is_empty() || model == "default" { current.clone() } else { model.clone() };
                                event(&ch, json!({"session": sid, "init": {"model": shown}}))?;
                                if let Some(first) = setup.pop() {
                                    let mut p = first; p["sessionId"] = json!(sid);
                                    send(&mut w, json!({"jsonrpc":"2.0","id":3,"method":"session/set_config_option","params":p})).await?;
                                } else {
                                    send_prompt(&mut w, t, &sid).await?;
                                }
                            }
                            Some(3) => {
                                if let Some(nextp) = setup.pop() {
                                    let mut p = nextp; p["sessionId"] = json!(sid);
                                    send(&mut w, json!({"jsonrpc":"2.0","id":3,"method":"session/set_config_option","params":p})).await?;
                                } else {
                                    send_prompt(&mut w, t, &sid).await?;
                                }
                            }
                            Some(4) => {
                                let stop = v.pointer("/result/stopReason").and_then(Value::as_str).unwrap_or("end_turn");
                                let u = v.pointer("/result/usage").cloned().unwrap_or(Value::Null);
                                let n = |k: &str| u[k].as_u64().unwrap_or(0);
                                event(&ch, json!({"cost":{
                                    "usd": usage.2, "turns": 1, "durationMs": started.elapsed().as_millis() as u64,
                                    "input": n("inputTokens") + n("cachedReadTokens") + n("cachedWriteTokens"),
                                    "output": n("outputTokens") + n("thoughtTokens"),
                                    "cacheRead": n("cachedReadTokens"), "cacheWrite": n("cachedWriteTokens"),
                                    "context": if usage.0 > 0 { json!(usage.0) } else { Value::Null },
                                    "contextWindow": if usage.1 > 0 { json!(usage.1) } else { Value::Null },
                                }}))?;
                                // Subagents still at work: keep the turn open and follow them.
                                if stop == "end_turn" && !children.is_empty() && name == "OpenCode" {
                                    event(&ch, json!({"activity": format!(
                                        "Waiting for {} {}",
                                        children.len(),
                                        if children.len() == 1 { "subagent" } else { "subagents" }
                                    )}))?;
                                    follow = Some(Follow::default());
                                    continue;
                                }
                                if text.trim().is_empty() && thinking.is_empty() && tools.is_empty() && stop == "end_turn" {
                                    return Err(format!("{name} finished without a reply. Check that the model is available."));
                                }
                                return match stop {
                                    "end_turn" | "max_tokens" | "max_turn_requests" => Ok(()),
                                    "refusal" => Err("The model declined this request.".into()),
                                    "cancelled" => Err("Stopped".into()),
                                    other => Err(format!("{name} stopped: {other}")),
                                };
                            }
                            _ => {}
                        }
                        continue;
                    }
                    if method == "session/request_permission" {
                        let rid = Uuid::new_v4().to_string();
                        let call = &v["params"]["toolCall"];
                        let name = tool_line(call);
                        approvals.insert(rid.clone(), v.clone());
                        event(&ch, json!({"approval":{"id":rid,"name":name,"input":call["rawInput"]}}))?;
                        continue;
                    }
                    if method == "session/update" {
                        let u = &v["params"]["update"];
                        match u["sessionUpdate"].as_str().unwrap_or("") {
                            "agent_message_chunk" => if let Some(s) = u.pointer("/content/text").and_then(Value::as_str) {
                                // A subagent's own words stay out of the reply; its steps still show.
                                if u.pointer("/_meta/opencode~1child-session").is_some() { continue; }
                                let mid = u["messageId"].as_str().unwrap_or("");
                                if !mid.is_empty() && mid != last_message {
                                    if !last_message.is_empty() && !text.is_empty() && !text.ends_with("\n\n") { text.push_str("\n\n"); }
                                    last_message = mid.to_string();
                                }
                                text.push_str(s);
                                event(&ch, json!({"text": text}))?
                            },
                            "agent_thought_chunk" => if let Some(s) = u.pointer("/content/text").and_then(Value::as_str) { thinking.push_str(s); event(&ch, json!({"reasoning": thinking}))? },
                            "tool_call" => {
                                let id = u["toolCallId"].as_str().unwrap_or("").to_string();
                                if tools.insert(id, false).is_none() && u["rawInput"].as_object().is_some_and(|o| !o.is_empty()) {
                                    event(&ch, json!({"activity": step_line(u)}))?;
                                    tools.insert(u["toolCallId"].as_str().unwrap_or("").to_string(), true);
                                }
                                if !text.is_empty() && !text.ends_with("\n\n") { text.push_str("\n\n") }
                            }
                            "tool_call_update" => {
                                let id = u["toolCallId"].as_str().unwrap_or("").to_string();
                                if let Some(what) = u["rawInput"]["description"].as_str().filter(|_| u["title"] == "subagent" || u["title"] == "task") {
                                    subagent_calls.insert(id.clone(), what.to_string());
                                }
                                // A subagent started in the background: remember its session.
                                if let (Some(child), Some(what)) = (
                                    u.pointer("/rawOutput/metadata/sessionID").and_then(Value::as_str),
                                    subagent_calls.get(&id),
                                ) {
                                    if !children.iter().any(|(c, _)| c == child) {
                                        children.push((child.to_string(), what.clone()));
                                    }
                                }
                                // The first update with input names the step.
                                if tools.get(&id) != Some(&true) && u["rawInput"].as_object().is_some_and(|o| !o.is_empty()) {
                                    tools.insert(id, true);
                                    event(&ch, json!({"activity": step_line(u)}))?;
                                }
                            }
                            "plan" => {
                                let todos: Vec<Value> = u["entries"].as_array().map(|a| a.iter().map(|e| json!({"content": e["content"], "status": e["status"], "activeForm": e["content"]})).collect()).unwrap_or_default();
                                event(&ch, json!({"todos": todos}))?;
                            }
                            "usage_update" => {
                                usage.0 = u["used"].as_u64().unwrap_or(usage.0);
                                usage.1 = u["size"].as_u64().unwrap_or(usage.1);
                                usage.2 = u.pointer("/cost/amount").and_then(Value::as_f64).unwrap_or(usage.2);
                            }
                            "available_commands_update" => {
                                let names: Vec<Value> = u["availableCommands"].as_array().map(|a| a.iter().map(|c| c["name"].clone()).collect()).unwrap_or_default();
                                event(&ch, json!({"init": {"slashCommands": names}}))?;
                            }
                            _ => {}
                        }
                        continue;
                    }
                    // Client methods we don't offer (files, terminals).
                    if v.get("id").is_some() {
                        send(&mut w, json!({"jsonrpc":"2.0","id":v["id"],"error":{"code":-32601,"message":"Method not supported by Ditto"}})).await?;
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
    if tokio::time::timeout(std::time::Duration::from_secs(2), child.wait())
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
        Err(e) if e.ends_with("closed before completing its turn.") => {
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

/// Following subagents after the prompt has returned.
#[derive(Default)]
struct Follow {
    since: Option<std::time::Instant>,
    /// Session messages already shown.
    shown: usize,
    /// Children that have reported.
    reported: std::collections::HashSet<String>,
    finishing: bool,
}

impl Follow {
    fn started(&mut self) -> std::time::Instant {
        *self.since.get_or_insert_with(std::time::Instant::now)
    }
}

/// A session as `opencode session export` prints it.
async fn export(root: &Path, sid: &str) -> Option<Value> {
    let out = Command::new(executable("opencode").ok()?)
        .args(["session", "export", sid])
        .current_dir(root)
        .env("NO_COLOR", "1")
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .await
        .ok()?;
    serde_json::from_slice(&out.stdout).ok()
}

/// One step of following: adds the subagents' reports (their steps and the parent's
/// replies stream over ACP). True once every subagent has reported and the session is idle.
async fn follow_subagents(
    f: &mut Follow,
    sid: &str,
    root: &Path,
    children: &[(String, String)],
    text: &mut String,
    ch: &Channel<Value>,
) -> Result<bool> {
    f.started();
    let Some(d) = export(root, sid).await else {
        return Ok(false);
    };
    let msgs = d["messages"].as_array().cloned().unwrap_or_default();
    // What came after this turn's prompt and its first idle.
    let Some(prompt_at) = msgs.iter().rposition(|m| m["type"] == "user") else {
        return Ok(false);
    };
    let Some(idle_at) = msgs
        .iter()
        .skip(prompt_at)
        .position(|m| m["type"] == "idle")
        .map(|i| i + prompt_at)
    else {
        return Ok(false);
    };
    let after = &msgs[idle_at + 1..];
    for m in after.iter().skip(f.shown) {
        if m["metadata"]["source"] != "subagent" {
            continue;
        }
        let child = m["metadata"]["childID"].as_str().unwrap_or("").to_string();
        let what = m["description"].as_str().unwrap_or("Subagent");
        let state = m["metadata"]["state"].as_str().unwrap_or("completed");
        let report = m["text"].as_str().unwrap_or("");
        // The report without its <subagent …> wrapper.
        let body = report
            .split_once('>')
            .map(|(_, r)| r)
            .unwrap_or(report)
            .trim_end()
            .trim_end_matches("</subagent>")
            .trim();
        let done = if state == "completed" {
            "finished"
        } else {
            state
        };
        event(ch, json!({"activity": format!("Agent {done} · {what}")}))?;
        if !text.is_empty() && !text.ends_with("\n\n") {
            text.push_str("\n\n");
        }
        text.push_str(&format!(
            "> **{what}** (subagent)\n>\n> {}\n\n",
            body.replace('\n', "\n> ")
        ));
        event(ch, json!({"text": text}))?;
        f.reported.insert(child);
    }
    f.shown = after.len();
    let all_in = children.iter().all(|(c, _)| f.reported.contains(c));
    Ok(all_in && after.last().is_some_and(|m| m["type"] == "idle"))
}

async fn send_prompt(w: &mut ChildStdin, t: &AgentTurn, sid: &str) -> Result<()> {
    let mut prompt: Vec<Value> = t
        .images
        .iter()
        .map(|i| json!({"type":"image","mimeType":i.mime,"data":i.data}))
        .collect();
    prompt.push(json!({"type":"text","text":t.prompt}));
    send(w, json!({"jsonrpc":"2.0","id":4,"method":"session/prompt","params":{"sessionId":sid,"prompt":prompt}})).await
}

/// Runs Ditto's OpenCode harness for real: a free OpenCode model, then a custom
/// model through the gateway (Ollama). Needs the opencode CLI, and Ollama for the second part.
///   cargo test opencode_e2e -- --ignored --nocapture
#[cfg(test)]
mod e2e {
    use super::*;
    use crate::provider::{Network, Provider};
    use std::sync::{Arc, Mutex};
    use tauri::ipc::InvokeResponseBody;

    async fn turn(
        model: &str,
        inference: &str,
        g: Option<&Gateway>,
    ) -> (Result<()>, Vec<Value>, std::path::PathBuf) {
        turn_with(
            model,
            inference,
            g,
            "Create a file named hello.txt in the current folder containing exactly: hi from ditto. Then reply done.",
        )
        .await
    }

    async fn turn_with(
        model: &str,
        inference: &str,
        g: Option<&Gateway>,
        prompt: &str,
    ) -> (Result<()>, Vec<Value>, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("ditto-oc-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("calc.py"), "def add(a,b):\n    return a+b\n").unwrap();
        std::fs::write(dir.join("main.py"), "print(\"hi\")\n").unwrap();
        let seen = Arc::new(Mutex::new(vec![]));
        let keep = seen.clone();
        let (tx, rx) = mpsc::channel(4);
        let ch = Channel::new(move |m| {
            if let InvokeResponseBody::Json(s) = m {
                let v: Value = serde_json::from_str(&s).unwrap_or_default();
                if let Some(id) = v.pointer("/approval/id").and_then(Value::as_str) {
                    let _ = tx.try_send((id.to_string(), true, None));
                }
                keep.lock().unwrap().push(v);
            }
            Ok(())
        });
        let t = AgentTurn {
            engine: "opencode".into(),
            root: String::new(),
            model: model.into(),
            plan_only: false,
            prompt: prompt.into(),
            session: None,
            permission_mode: None,
            inference: Some(inference.into()),
            effort: None,
            output_style: None,
            fast: false,
            images: vec![],
            fork: false,
        };
        let cancel = CancellationToken::new();
        let stop = cancel.clone();
        let timer = tokio::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_secs(240)).await;
            stop.cancel()
        });
        let r = run(&t, &dir, g, ch, rx, cancel).await;
        timer.abort();
        let events = seen.lock().unwrap().clone();
        (r, events, dir)
    }

    /// Subagents report back after the prompt returns; the turn waits for them.
    ///   DITTO_OC_FREE=opencode/muse-ember-1.1-free cargo test opencode_subagents -- --ignored --nocapture
    #[tokio::test(flavor = "multi_thread")]
    #[ignore]
    async fn opencode_subagents() {
        let free = std::env::var("DITTO_OC_FREE").unwrap_or("opencode/big-pickle".into());
        let (r, ev, _) = turn_with(
            &free,
            "account",
            None,
            "Use the task tool to spawn 2 general subagents in parallel: one reviews calc.py, one reviews main.py. Each replies in one sentence. When both have reported, summarize their findings.",
        )
        .await;
        let acts: Vec<_> = ev.iter().filter_map(|v| v["activity"].as_str()).collect();
        let text = ev
            .iter()
            .rev()
            .find_map(|v| v["text"].as_str())
            .unwrap_or("");
        println!("{r:?}\nsteps={acts:#?}\ntext={text}");
        assert!(r.is_ok());
        assert_eq!(
            acts.iter().filter(|a| a.starts_with("Agent · ")).count(),
            2,
            "both subagents named"
        );
        assert_eq!(
            acts.iter()
                .filter(|a| a.starts_with("Agent finished · "))
                .count(),
            2,
            "both reported"
        );
        assert_eq!(
            text.matches("(subagent)").count(),
            2,
            "both reports in the reply"
        );
    }

    #[tokio::test(flavor = "multi_thread")]
    #[ignore]
    async fn opencode_e2e() {
        let free = std::env::var("DITTO_OC_FREE").unwrap_or("opencode/big-pickle".into());
        let t0 = std::time::Instant::now();
        let (r, ev, dir) = turn(&free, "account", None).await;
        let file = std::fs::read_to_string(dir.join("hello.txt")).unwrap_or_default();
        let cost = ev
            .iter()
            .find(|v| v.get("cost").is_some())
            .cloned()
            .unwrap_or_default();
        let acts: Vec<_> = ev.iter().filter_map(|v| v["activity"].as_str()).collect();
        println!(
            "free {free}: {:.1}s {:?} file={:?} steps={:?} cost={}",
            t0.elapsed().as_secs_f32(),
            r,
            file.trim(),
            acts,
            cost["cost"]
        );
        assert!(r.is_ok() && file.contains("hi from ditto"));

        if let Ok(local) = std::env::var("DITTO_OC_LOCAL") {
            let p = Provider {
                id: "ollama".into(),
                base: "http://127.0.0.1:11434/v1".into(),
                models_url: None,
                free_only: false,
            };
            let g = Gateway::open(p, local.clone(), &Network::default())
                .await
                .unwrap();
            let t0 = std::time::Instant::now();
            let (r, ev, dir) = turn(&local, "provider", Some(&g)).await;
            let file = std::fs::read_to_string(dir.join("hello.txt")).unwrap_or_default();
            let cost = ev
                .iter()
                .find(|v| v.get("cost").is_some())
                .cloned()
                .unwrap_or_default();
            println!(
                "custom {local}: {:.1}s {:?} file={:?} cost={}",
                t0.elapsed().as_secs_f32(),
                r,
                file.trim(),
                cost["cost"]
            );
            assert!(r.is_ok() && file.contains("hi from ditto"));
        }
    }
}

#[cfg(test)]
mod labels {
    use super::tool_line;
    use serde_json::json;
    #[test]
    fn names_skills_and_subagents() {
        assert_eq!(
            tool_line(&json!({"title": "skill", "rawInput": {"name": "readme-showcase"}})),
            "Skill · readme-showcase"
        );
        assert_eq!(
            tool_line(&json!({"title": "skill", "rawInput": {}})),
            "Skill"
        );
        assert_eq!(
            tool_line(&json!({"title": "task", "rawInput": {"description": "Review app.js"}})),
            "Agent · Review app.js"
        );
    }
}
