//! One MCP operation per connection: a local stdio server run as a child
//! process, or a remote server over Streamable HTTP (like Claude's connectors).
use serde::Deserialize;
use serde_json::{json, Value};
use std::{path::Path, process::Stdio, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::{ChildStdin, ChildStdout, Command},
};

#[derive(Deserialize)]
pub struct Server {
    #[serde(default)]
    id: String,
    #[serde(default)]
    command: String,
    #[serde(default)]
    args: Vec<String>,
    /// A remote server's address, for Streamable HTTP connectors.
    #[serde(default)]
    url: Option<String>,
    /// How a remote connector signs in: "github" uses the GitHub CLI's
    /// sign-in, "token" a saved access token, "oauth" a browser sign-in,
    /// anything else none.
    #[serde(default)]
    auth: Option<String>,
    /// Extra environment, e.g. from a desktop extension's settings.
    #[serde(default)]
    env: std::collections::HashMap<String, String>,
    /// The desktop extension it came from, whose sensitive settings fill in
    /// `${user_config.x}` placeholders at start.
    #[serde(default)]
    extension: Option<String>,
}
async fn send(w: &mut ChildStdin, v: Value) -> Result<(), String> {
    let mut bytes = serde_json::to_vec(&v).map_err(|e| e.to_string())?;
    bytes.push(b'\n');
    w.write_all(&bytes).await.map_err(|e| e.to_string())?;
    w.flush().await.map_err(|e| e.to_string())
}
async fn request(
    w: &mut ChildStdin,
    r: &mut BufReader<ChildStdout>,
    id: u32,
    method: &str,
    params: Value,
) -> Result<Value, String> {
    send(
        w,
        json!({"jsonrpc":"2.0","id":id,"method":method,"params":params}),
    )
    .await?;
    let mut row = Vec::new();
    loop {
        let buf = r.fill_buf().await.map_err(|e| e.to_string())?;
        if buf.is_empty() {
            return Err("MCP server closed its output.".into());
        }
        let end = buf.iter().position(|v| *v == b'\n');
        let n = end.map(|v| v + 1).unwrap_or(buf.len());
        if row.len() + n > 4 * 1024 * 1024 {
            return Err("MCP response exceeds 4 MiB.".into());
        }
        row.extend_from_slice(&buf[..n]);
        r.consume(n);
        if end.is_none() {
            continue;
        }
        let msg: Value = serde_json::from_slice(&row)
            .map_err(|_| "Server stdout must contain newline-delimited JSON-RPC.")?;
        row.clear();
        if msg.get("method").is_some() && msg.get("id").is_some() {
            send(w,json!({"jsonrpc":"2.0","id":msg["id"],"error":{"code":-32601,"message":"Client capability unavailable"}})).await?;
            continue;
        }
        if msg["id"] != id {
            continue;
        }
        if let Some(e) = msg.get("error") {
            return Err(e["message"]
                .as_str()
                .unwrap_or("MCP request failed.")
                .into());
        }
        return msg
            .get("result")
            .cloned()
            .ok_or_else(|| "Missing MCP result.".into());
    }
}
/// The GitHub CLI's current sign-in, like Claude's GitHub connector uses your
/// GitHub account. Never written anywhere; sent only to the connector.
async fn github_token() -> Result<String, String> {
    let gh = crate::harness::executable("gh").map_err(|_| {
        "Install the GitHub CLI (gh) and run “gh auth login”, or use an access token.".to_string()
    })?;
    let out = Command::new(gh)
        .args(["auth", "token"])
        .stdin(Stdio::null())
        .output()
        .await
        .map_err(|e| e.to_string())?;
    let token = String::from_utf8_lossy(&out.stdout).trim().to_owned();
    if !out.status.success() || token.is_empty() {
        return Err("Sign in to GitHub first: run “gh auth login” in Terminal.".into());
    }
    Ok(token)
}

/// A Streamable HTTP MCP session.
struct Remote {
    client: reqwest::Client,
    url: String,
    bearer: Option<String>,
    session: Option<String>,
    protocol: Option<String>,
    next: u32,
}
impl Remote {
    fn post(&self, body: &Value) -> reqwest::RequestBuilder {
        let mut req = self
            .client
            .post(&self.url)
            .header("Accept", "application/json, text/event-stream")
            .json(body);
        if let Some(b) = &self.bearer {
            req = req.bearer_auth(b);
        }
        if let Some(s) = &self.session {
            req = req.header("Mcp-Session-Id", s);
        }
        if let Some(p) = &self.protocol {
            req = req.header("MCP-Protocol-Version", p);
        }
        req
    }
    async fn send(&mut self, body: Value) -> Result<reqwest::Response, String> {
        let resp = self.post(&body).send().await.map_err(|e| {
            if e.is_timeout() {
                "The connector didn't answer in time.".to_string()
            } else {
                format!("Couldn't reach the connector: {e}")
            }
        })?;
        if let Some(s) = resp
            .headers()
            .get("mcp-session-id")
            .and_then(|v| v.to_str().ok())
        {
            self.session = Some(s.to_owned());
        }
        match resp.status().as_u16() {
            200..=299 => Ok(resp),
            401 | 403 => Err(match self.bearer {
                Some(_) => "The connector refused the sign-in. Check the account or token.".into(),
                None => "This connector needs you to sign in.".into(),
            }),
            404 if self.session.is_some() => Err("The connector ended the session.".into()),
            code => Err(format!("The connector answered HTTP {code}.")),
        }
    }
    async fn notify(&mut self, method: &str) -> Result<(), String> {
        self.send(json!({"jsonrpc":"2.0","method":method}))
            .await
            .map(drop)
    }
    async fn request(&mut self, method: &str, params: Value) -> Result<Value, String> {
        self.next += 1;
        let id = self.next;
        let mut resp = self
            .send(json!({"jsonrpc":"2.0","id":id,"method":method,"params":params}))
            .await?;
        let found = |msg: Value| -> Option<Result<Value, String>> {
            let msg = match msg {
                Value::Array(a) => a.into_iter().find(|m| m["id"] == id)?,
                m if m["id"] == id => m,
                _ => return None,
            };
            Some(match msg.get("error") {
                Some(e) => Err(e["message"]
                    .as_str()
                    .unwrap_or("MCP request failed.")
                    .into()),
                None => msg
                    .get("result")
                    .cloned()
                    .ok_or_else(|| "Missing MCP result.".into()),
            })
        };
        let sse = resp
            .headers()
            .get("content-type")
            .and_then(|v| v.to_str().ok())
            .is_some_and(|v| v.contains("text/event-stream"));
        if !sse {
            let text = resp.text().await.map_err(|e| e.to_string())?;
            let msg: Value = serde_json::from_str(&text)
                .map_err(|_| "The connector sent an unreadable answer.")?;
            return found(msg)
                .unwrap_or_else(|| Err("The connector didn't answer the request.".into()));
        }
        // Server-sent events: read until the event carrying our answer.
        let (mut bytes, mut data) = (Vec::new(), Vec::<String>::new());
        loop {
            let chunk = resp.chunk().await.map_err(|e| e.to_string())?;
            let done = chunk.is_none();
            if let Some(c) = chunk {
                bytes.extend_from_slice(&c);
            } else {
                bytes.push(b'\n');
            }
            if bytes.len() > 8 * 1024 * 1024 {
                return Err("MCP response exceeds 8 MiB.".into());
            }
            while let Some(end) = bytes.iter().position(|v| *v == b'\n') {
                let row: Vec<u8> = bytes.drain(..=end).collect();
                let line = String::from_utf8_lossy(&row);
                let line = line.trim_end_matches(['\r', '\n']);
                if let Some(v) = line.strip_prefix("data:") {
                    data.push(v.trim_start().to_owned());
                } else if line.is_empty() && !data.is_empty() {
                    let payload = data.join("\n");
                    data.clear();
                    if let Some(r) = serde_json::from_str(&payload).ok().and_then(found) {
                        return r;
                    }
                }
            }
            if done {
                if !data.is_empty() {
                    if let Some(r) = serde_json::from_str(&data.join("\n")).ok().and_then(found) {
                        return r;
                    }
                }
                return Err("The connector closed without answering.".into());
            }
        }
    }
}

async fn remote(
    server: &Server,
    url: &str,
    tool: Option<String>,
    arguments: Value,
) -> Result<Value, String> {
    let first = remote_once(server, url, tool.clone(), arguments.clone()).await;
    // An expired browser sign-in refreshes once, then tries again.
    match first {
        Err(e) if server.auth.as_deref() == Some("oauth") && e.contains("refused the sign-in") => {
            crate::oauth::token(&server.id, true).await?;
            remote_once(server, url, tool, arguments).await
        }
        other => other,
    }
}

async fn remote_once(
    server: &Server,
    url: &str,
    tool: Option<String>,
    arguments: Value,
) -> Result<Value, String> {
    let parsed =
        reqwest::Url::parse(url).map_err(|_| "Enter the connector's full https:// address.")?;
    let local = matches!(parsed.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if parsed.scheme() != "https" && !(local && parsed.scheme() == "http") {
        return Err("Connectors must use https://.".into());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("Put sign-in details in the token, not the address.".into());
    }
    let bearer = match server.auth.as_deref() {
        Some("github") => Some(github_token().await?),
        Some("token") => Some(
            crate::provider::connector_token(&server.id)
                .ok_or("Add an access token for this connector.")?,
        ),
        // Signed in: its token (refreshed when due). Not yet: try without, and
        // the server says if it needs a sign-in.
        Some("oauth") => crate::oauth::token(&server.id, false).await.ok(),
        _ => None,
    };
    // Name ourselves: some servers turn away requests with no User-Agent.
    let client = reqwest::Client::builder()
        .user_agent(concat!("Ditto/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?;
    let mut r = Remote {
        client,
        url: url.to_owned(),
        bearer,
        session: None,
        protocol: None,
        next: 0,
    };
    let init = r
        .request(
            "initialize",
            json!({"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"Ditto","version":env!("CARGO_PKG_VERSION")}}),
        )
        .await?;
    r.protocol = init["protocolVersion"].as_str().map(str::to_owned);
    r.notify("notifications/initialized").await?;
    let result = if let Some(t) = tool {
        r.request("tools/call", json!({"name":t,"arguments":arguments}))
            .await
    } else {
        let mut all = Vec::new();
        let mut params = json!({});
        let mut out = Err("Tool catalog exceeds 100 pages.".to_string());
        for _ in 0..100 {
            let page = match r.request("tools/list", params).await {
                Ok(p) => p,
                Err(e) => {
                    out = Err(e);
                    break;
                }
            };
            all.extend(page["tools"].as_array().cloned().unwrap_or_default());
            let Some(next) = page["nextCursor"].as_str() else {
                out = Ok(json!({"tools":all,"instructions":init["instructions"]}));
                break;
            };
            params = json!({"cursor":next});
        }
        out
    };
    // End the session politely; a server that doesn't track them ignores it.
    if let Some(s) = &r.session {
        let mut req = r.client.delete(url).header("Mcp-Session-Id", s);
        if let Some(b) = &r.bearer {
            req = req.bearer_auth(b);
        }
        let _ = tokio::time::timeout(Duration::from_secs(5), req.send()).await;
    }
    result
}

#[tauri::command]
pub async fn mcp(server: Server, tool: Option<String>, arguments: Value) -> Result<Value, String> {
    if let Some(url) = server.url.clone().filter(|u| !u.trim().is_empty()) {
        return remote(&server, url.trim(), tool, arguments).await;
    }
    if !Path::new(&server.command).is_absolute() {
        return Err("Enter the absolute path of the server executable.".into());
    }
    let fill = |v: String| match &server.extension {
        Some(ext) => crate::extension::reveal(ext, &v),
        None => v,
    };
    let args: Vec<String> = server.args.clone().into_iter().map(fill).collect();
    let env: Vec<(String, String)> = server
        .env
        .clone()
        .into_iter()
        .map(|(k, v)| (k, fill(v)))
        .collect();
    let mut child = Command::new(&server.command)
        .args(args)
        .envs(env)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| e.to_string())?;
    let mut w = child.stdin.take().unwrap();
    let mut r = BufReader::new(child.stdout.take().unwrap());
    let result=tokio::time::timeout(Duration::from_secs(60),async {
        let init=request(&mut w,&mut r,1,"initialize",json!({"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"Ditto","version":env!("CARGO_PKG_VERSION")}})).await?;
        if !matches!(init["protocolVersion"].as_str(),Some("2025-11-25"|"2025-06-18"|"2025-03-26"|"2024-11-05")){return Err("Server requires an unsupported MCP protocol version.".into())}
        send(&mut w,json!({"jsonrpc":"2.0","method":"notifications/initialized"})).await?;
        if let Some(t)=tool{
            request(&mut w,&mut r,2,"tools/call",json!({"name":t,"arguments":arguments})).await
        }else{
            let mut all=Vec::new();let mut params=json!({});
            for id in 2..102 {
                let page=request(&mut w,&mut r,id,"tools/list",params).await?;
                all.extend(page["tools"].as_array().ok_or("Missing tools array.")?.iter().cloned());
                let Some(next)=page["nextCursor"].as_str() else {return Ok(json!({"tools":all}))};
                params=json!({"cursor":next});
            }
            Err("Tool catalog exceeds 100 pages.".into())
        }
    }).await;
    let _ = child.kill().await;
    result.map_err(|_| "MCP server timed out.".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn discovers_and_calls_a_stdio_tool() {
        let script = r#"import sys,json
for line in sys.stdin:
 r=json.loads(line)
 if "id" not in r: continue
 m=r["method"]
 if m=="initialize": v={"protocolVersion":"2025-11-25","capabilities":{"tools":{}}}
 elif m=="tools/list": v={"tools":[{"name":"echo","inputSchema":{"type":"object"}}]}
 else: v={"content":[{"type":"text","text":r["params"]["arguments"]["text"]}]}
 print(json.dumps({"jsonrpc":"2.0","id":r["id"],"result":v}),flush=True)
"#;
        let py = if cfg!(windows) {
            crate::harness::executable("python")
                .map(|p| p.to_string_lossy().into_owned())
                .unwrap_or_else(|_| "python".into())
        } else {
            "/usr/bin/python3".into()
        };
        let fixture = || Server {
            command: py.clone(),
            args: vec!["-u".into(), "-c".into(), script.into()],
            env: Default::default(),
            extension: None,
            id: String::new(),
            url: None,
            auth: None,
        };
        let list = mcp(fixture(), None, json!({})).await.unwrap();
        assert_eq!(list["tools"][0]["name"], "echo");
        let result = mcp(fixture(), Some("echo".into()), json!({"text":"local tool"}))
            .await
            .unwrap();
        assert_eq!(result["content"][0]["text"], "local tool");
    }
    /// Against GitHub's real remote server, signed in with the GitHub CLI:
    /// `cargo test live_github -- --ignored`.
    #[tokio::test]
    #[ignore]
    async fn live_github() {
        let server = || Server {
            id: "github".into(),
            command: String::new(),
            args: vec![],
            env: Default::default(),
            extension: None,
            url: Some("https://api.githubcopilot.com/mcp/".into()),
            auth: Some("github".into()),
        };
        let list = mcp(server(), None, json!({})).await.unwrap();
        let tools = list["tools"].as_array().unwrap();
        println!("{} tools", tools.len());
        assert!(tools.iter().any(|t| t["name"] == "get_me"));
        let me = mcp(server(), Some("get_me".into()), json!({}))
            .await
            .unwrap();
        let text = me["content"][0]["text"].as_str().unwrap();
        let v: Value = serde_json::from_str(text).unwrap();
        println!("signed in as {}", v["login"]);
        assert!(v["login"].is_string());
    }
}
