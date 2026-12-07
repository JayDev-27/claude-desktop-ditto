//! Chrome control, like Claude in Chrome. Three parts:
//! - a bridge in Ditto on 127.0.0.1:47613, locked with a token saved in app data;
//! - the Ditto extension in Chrome, which asks the bridge for commands and runs
//!   them in your tabs (list, open, read, click, type);
//! - `Ditto --chrome-mcp <token file>`, a stdio MCP server that Ditto's
//!   connectors, Claude Code or Codex call, which forwards each tool to the bridge.
use bytes::Bytes;
use http_body_util::{BodyExt, Full, Limited};
use hyper::{body::Incoming, service::service_fn, Method, Request, Response, StatusCode};
use hyper_util::rt::TokioIo;
use serde_json::{json, Value};
use std::{
    collections::{HashMap, VecDeque},
    convert::Infallible,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};
use tokio::{net::TcpListener, sync::oneshot, sync::Notify};

pub const PORT: u16 = 47613;
/// The bridge's port; `DITTO_CHROME_PORT` moves it, for tests beside a running Ditto.
fn port() -> u16 {
    std::env::var("DITTO_CHROME_PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(PORT)
}
const POLL: Duration = Duration::from_secs(25);
const RUN: Duration = Duration::from_secs(45);

#[derive(Default)]
pub struct Bridge {
    token: String,
    queue: Mutex<VecDeque<Value>>,
    ready: Notify,
    waiting: Mutex<HashMap<String, oneshot::Sender<Value>>>,
    seen: Mutex<Option<Instant>>,
}

pub struct ChromeState(pub Arc<Bridge>);

impl Bridge {
    pub fn new(token: String) -> Self {
        Self {
            token,
            ..Default::default()
        }
    }
    fn connected(&self) -> bool {
        self.seen
            .lock()
            .unwrap()
            .is_some_and(|t| t.elapsed() < POLL + Duration::from_secs(10))
    }
    /// Queues a command for the extension and waits for its answer.
    async fn run(&self, command: Value) -> Result<Value, String> {
        if !self.connected() {
            return Err("The Ditto extension isn't connected. Open Chrome with the extension installed and paired (Settings → General → Chrome).".into());
        }
        let id = uuid::Uuid::new_v4().to_string();
        let (tx, rx) = oneshot::channel();
        self.waiting.lock().unwrap().insert(id.clone(), tx);
        let mut job = command;
        job["id"] = json!(id);
        self.queue.lock().unwrap().push_back(job);
        self.ready.notify_one();
        let answer = tokio::time::timeout(RUN, rx).await;
        self.waiting.lock().unwrap().remove(&id);
        match answer {
            Ok(Ok(v)) if v["ok"] == json!(true) => Ok(v["value"].clone()),
            Ok(Ok(v)) => Err(v["error"]
                .as_str()
                .unwrap_or("Chrome couldn't do that.")
                .to_string()),
            _ => Err("Chrome didn't answer in time.".into()),
        }
    }
    async fn next(&self) -> Option<Value> {
        *self.seen.lock().unwrap() = Some(Instant::now());
        let deadline = tokio::time::Instant::now() + POLL;
        loop {
            if let Some(job) = self.queue.lock().unwrap().pop_front() {
                return Some(job);
            }
            if tokio::time::timeout_at(deadline, self.ready.notified())
                .await
                .is_err()
            {
                return None;
            }
        }
    }
    fn finish(&self, answer: Value) {
        let id = answer["id"].as_str().unwrap_or_default().to_string();
        if let Some(tx) = self.waiting.lock().unwrap().remove(&id) {
            let _ = tx.send(answer);
        }
    }
}

fn reply(status: StatusCode, v: Value) -> Response<Full<Bytes>> {
    Response::builder()
        .status(status)
        .header("content-type", "application/json")
        .body(Full::new(Bytes::from(v.to_string())))
        .unwrap()
}

async fn handle(req: Request<Incoming>, bridge: Arc<Bridge>) -> Response<Full<Bytes>> {
    // Web pages can't use the bridge: only the extension and local tools may.
    if let Some(origin) = req.headers().get("origin").and_then(|v| v.to_str().ok()) {
        if !origin.starts_with("chrome-extension://") {
            return reply(StatusCode::FORBIDDEN, json!({"error":"Not allowed."}));
        }
    }
    let token = req
        .headers()
        .get("x-ditto-token")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    if bridge.token.is_empty() || token != bridge.token {
        return reply(
            StatusCode::UNAUTHORIZED,
            json!({"error":"Pair the extension with the token from Ditto's settings."}),
        );
    }
    let path = req.uri().path().to_string();
    let method = req.method().clone();
    let body = match Limited::new(req.into_body(), 4_000_000).collect().await {
        Ok(b) => b.to_bytes(),
        Err(_) => return reply(StatusCode::PAYLOAD_TOO_LARGE, json!({"error":"Too large."})),
    };
    let json_body = || serde_json::from_slice::<Value>(&body).unwrap_or(Value::Null);
    match (method, path.as_str()) {
        (Method::GET, "/ext/next") => match bridge.next().await {
            Some(job) => reply(StatusCode::OK, job),
            None => Response::builder()
                .status(StatusCode::NO_CONTENT)
                .body(Full::new(Bytes::new()))
                .unwrap(),
        },
        (Method::POST, "/ext/result") => {
            bridge.finish(json_body());
            reply(StatusCode::OK, json!({}))
        }
        (Method::POST, "/run") => match bridge.run(json_body()).await {
            Ok(v) => reply(StatusCode::OK, json!({"ok":true,"value":v})),
            Err(e) => reply(StatusCode::OK, json!({"ok":false,"error":e})),
        },
        (Method::GET, "/status") => reply(StatusCode::OK, json!({"connected":bridge.connected()})),
        _ => reply(StatusCode::NOT_FOUND, json!({"error":"Unknown."})),
    }
}

pub async fn serve(listener: TcpListener, bridge: Arc<Bridge>) {
    while let Ok((sock, _)) = listener.accept().await {
        let b = bridge.clone();
        tokio::spawn(async move {
            let service = service_fn(move |req| {
                let b = b.clone();
                async move { Ok::<_, Infallible>(handle(req, b).await) }
            });
            let _ = hyper::server::conn::http1::Builder::new()
                .serve_connection(TokioIo::new(sock), service)
                .await;
        });
    }
}

pub fn token_file(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("chrome-token"))
}

/// The saved pairing token, made on first use and readable only by you.
pub fn load_token(path: &Path) -> Result<String, String> {
    if let Ok(t) = std::fs::read_to_string(path) {
        if t.trim().len() >= 32 {
            return Ok(t.trim().to_string());
        }
    }
    let token =
        uuid::Uuid::new_v4().simple().to_string() + &uuid::Uuid::new_v4().simple().to_string();
    std::fs::write(path, &token).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600));
    }
    Ok(token)
}

/// Starts the bridge with the app; if the port is taken (another Ditto), Chrome control stays off here.
pub fn start(app: &AppHandle) -> Arc<Bridge> {
    let token = token_file(app)
        .and_then(|p| load_token(&p))
        .unwrap_or_default();
    let bridge = Arc::new(Bridge::new(token));
    let b = bridge.clone();
    tauri::async_runtime::spawn(async move {
        if let Ok(listener) = TcpListener::bind(("127.0.0.1", port())).await {
            serve(listener, b).await;
        }
    });
    bridge
}

fn extension_dir(app: &AppHandle) -> PathBuf {
    let bundled = app
        .path()
        .resource_dir()
        .map(|d| d.join("chrome-extension"))
        .unwrap_or_default();
    if bundled.join("manifest.json").is_file() {
        return bundled;
    }
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../chrome-extension")
}

#[derive(serde::Serialize)]
pub struct Status {
    connected: bool,
    token: String,
    extension: String,
    command: String,
    args: Vec<String>,
}

/// What Settings shows: whether Chrome is connected, the pairing token, where
/// the extension is and how to run the MCP server.
#[tauri::command]
pub fn chrome_status(
    app: AppHandle,
    state: tauri::State<'_, ChromeState>,
) -> Result<Status, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let dir = extension_dir(&app);
    Ok(Status {
        connected: state.0.connected(),
        token: state.0.token.clone(),
        extension: dir
            .canonicalize()
            .unwrap_or(dir)
            .to_string_lossy()
            .into_owned(),
        command: exe.to_string_lossy().into_owned(),
        args: vec![
            "--chrome-mcp".into(),
            token_file(&app)?.to_string_lossy().into_owned(),
        ],
    })
}

/// The MCP tools, each mapped to an extension command.
pub fn tools() -> Value {
    let tab = json!({"type":"integer","description":"Tab id from browser_tabs; the active tab if left out."});
    json!([
        {"name":"browser_tabs","description":"List the open Chrome tabs with their ids, titles and URLs.","inputSchema":{"type":"object","properties":{}}},
        {"name":"browser_open","description":"Open a URL in a new Chrome tab.","inputSchema":{"type":"object","properties":{"url":{"type":"string"}},"required":["url"]}},
        {"name":"browser_navigate","description":"Go to a URL in a tab.","inputSchema":{"type":"object","properties":{"url":{"type":"string"},"tab_id":tab},"required":["url"]}},
        {"name":"browser_read","description":"Read a tab: its title, URL, text, and the links, buttons and fields you can use, each with a ref.","inputSchema":{"type":"object","properties":{"tab_id":tab}}},
        {"name":"browser_click","description":"Click an element by the ref from browser_read.","inputSchema":{"type":"object","properties":{"ref":{"type":"integer"},"tab_id":tab},"required":["ref"]}},
        {"name":"browser_type","description":"Type into a field by the ref from browser_read; submit presses Enter.","inputSchema":{"type":"object","properties":{"ref":{"type":"integer"},"text":{"type":"string"},"submit":{"type":"boolean"},"tab_id":tab},"required":["ref","text"]}}
    ])
}

/// `Ditto --chrome-mcp <token file>`: a stdio MCP server forwarding to the bridge.
pub fn run_mcp(token_path: &str) {
    use std::io::{BufRead, Write};
    let token = std::fs::read_to_string(token_path)
        .unwrap_or_default()
        .trim()
        .to_string();
    let client = reqwest::Client::new();
    let stdin = std::io::stdin();
    let mut out = std::io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        let Ok(msg) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        let Some(id) = msg.get("id").cloned() else {
            continue;
        };
        let result = match msg["method"].as_str().unwrap_or_default() {
            "initialize" => {
                json!({"protocolVersion":"2025-06-18","capabilities":{"tools":{}},"serverInfo":{"name":"ditto-chrome","version":env!("CARGO_PKG_VERSION")}})
            }
            "tools/list" => json!({"tools":tools()}),
            "tools/call" => {
                let name = msg["params"]["name"].as_str().unwrap_or_default();
                let command = json!({"command": name.trim_start_matches("browser_"), "args": msg["params"]["arguments"]});
                let answer = tauri::async_runtime::block_on(async {
                    client
                        .post(format!("http://127.0.0.1:{}/run", port()))
                        .header("x-ditto-token", &token)
                        .json(&command)
                        .timeout(RUN + Duration::from_secs(5))
                        .send()
                        .await
                        .map_err(|_| {
                            "Ditto isn't running, so Chrome can't be reached.".to_string()
                        })?
                        .json::<Value>()
                        .await
                        .map_err(|e| e.to_string())
                });
                match answer {
                    Ok(v) if v["ok"] == json!(true) => {
                        let text = match &v["value"] {
                            Value::String(s) => s.clone(),
                            other => serde_json::to_string_pretty(other).unwrap_or_default(),
                        };
                        json!({"content":[{"type":"text","text":text}]})
                    }
                    Ok(v) => {
                        json!({"isError":true,"content":[{"type":"text","text":v["error"].as_str().unwrap_or("Failed.")}]})
                    }
                    Err(e) => json!({"isError":true,"content":[{"type":"text","text":e}]}),
                }
            }
            _ => json!({}),
        };
        let _ = writeln!(out, "{}", json!({"jsonrpc":"2.0","id":id,"result":result}));
        let _ = out.flush();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn bridge() -> (String, Arc<Bridge>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let b = Arc::new(Bridge::new("secret-token".into()));
        tokio::spawn(serve(listener, b.clone()));
        (base, b)
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn commands_reach_the_extension_and_answers_come_back() {
        let (base, _) = bridge().await;
        let c = reqwest::Client::new();
        // Before the extension polls, tools say it isn't connected.
        let v: Value = c
            .post(format!("{base}/run"))
            .header("x-ditto-token", "secret-token")
            .json(&json!({"command":"tabs"}))
            .send()
            .await
            .unwrap()
            .json()
            .await
            .unwrap();
        assert!(v["error"].as_str().unwrap().contains("isn't connected"));
        // The extension polls (and so connects); a tool call arrives; it answers.
        let ext = c.clone();
        let base2 = base.clone();
        let extension = tokio::spawn(async move {
            loop {
                let r = ext
                    .get(format!("{base2}/ext/next"))
                    .header("x-ditto-token", "secret-token")
                    .send()
                    .await
                    .unwrap();
                if r.status() == 200 {
                    let job: Value = r.json().await.unwrap();
                    assert_eq!(job["command"], "tabs");
                    ext.post(format!("{base2}/ext/result"))
                        .header("x-ditto-token", "secret-token")
                        .json(&json!({"id":job["id"],"ok":true,"value":[{"id":1,"title":"Docs"}]}))
                        .send()
                        .await
                        .unwrap();
                    break;
                }
            }
        });
        tokio::time::sleep(Duration::from_millis(200)).await;
        let v: Value = c
            .post(format!("{base}/run"))
            .header("x-ditto-token", "secret-token")
            .json(&json!({"command":"tabs"}))
            .send()
            .await
            .unwrap()
            .json()
            .await
            .unwrap();
        assert_eq!(v, json!({"ok":true,"value":[{"id":1,"title":"Docs"}]}));
        extension.await.unwrap();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn rejects_wrong_tokens_and_web_pages() {
        let (base, _) = bridge().await;
        let c = reqwest::Client::new();
        let r = c
            .get(format!("{base}/status"))
            .header("x-ditto-token", "nope")
            .send()
            .await
            .unwrap();
        assert_eq!(r.status(), 401);
        let r = c
            .get(format!("{base}/status"))
            .header("x-ditto-token", "secret-token")
            .header("origin", "https://evil.example")
            .send()
            .await
            .unwrap();
        assert_eq!(r.status(), 403);
        let r = c
            .get(format!("{base}/status"))
            .header("x-ditto-token", "secret-token")
            .header("origin", "chrome-extension://abc")
            .send()
            .await
            .unwrap();
        assert_eq!(r.status(), 200);
    }

    /// A bridge for trying the real extension: `DITTO_CHROME_PORT=47699 cargo test live_bridge -- --ignored`.
    #[tokio::test(flavor = "multi_thread")]
    #[ignore]
    async fn live_bridge() {
        let listener = TcpListener::bind(("127.0.0.1", port())).await.unwrap();
        let b = Arc::new(Bridge::new(
            "test-token-for-the-live-bridge-0000000000".into(),
        ));
        let _ = tokio::time::timeout(Duration::from_secs(180), serve(listener, b)).await;
    }

    #[test]
    fn token_is_made_once_and_private() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("t");
        let a = load_token(&path).unwrap();
        assert_eq!(a.len(), 64);
        assert_eq!(load_token(&path).unwrap(), a);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(
                std::fs::metadata(&path).unwrap().permissions().mode() & 0o777,
                0o600
            );
        }
    }
}
