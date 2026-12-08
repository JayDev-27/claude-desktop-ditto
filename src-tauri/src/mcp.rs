//! One user-initiated stdio MCP operation per child process.
use serde::Deserialize;
use serde_json::{json, Value};
use std::{path::Path, process::Stdio, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::{ChildStdin, ChildStdout, Command},
};

#[derive(Deserialize)]
pub struct Server {
    command: String,
    args: Vec<String>,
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
#[tauri::command]
pub async fn mcp(server: Server, tool: Option<String>, arguments: Value) -> Result<Value, String> {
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
        let fixture = || Server {
            command: "/usr/bin/python3".into(),
            args: vec!["-u".into(), "-c".into(), script.into()],
            env: Default::default(),
            extension: None,
        };
        let list = mcp(fixture(), None, json!({})).await.unwrap();
        assert_eq!(list["tools"][0]["name"], "echo");
        let result = mcp(fixture(), Some("echo".into()), json!({"text":"local tool"}))
            .await
            .unwrap();
        assert_eq!(result["content"][0]["text"], "local tool");
    }
}
