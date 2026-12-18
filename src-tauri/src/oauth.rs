//! Browser sign-in for remote MCP connectors, the way Claude's connectors do
//! it: the MCP authorization flow (protected-resource and authorization-server
//! discovery, dynamic client registration, PKCE) with a one-time loopback
//! redirect. Tokens go into Ditto's private credentials file.
use base64::Engine;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

type Result<T> = std::result::Result<T, String>;

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}
fn b64(bytes: &[u8]) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}
fn random() -> String {
    format!(
        "{}{}",
        uuid::Uuid::new_v4().simple(),
        uuid::Uuid::new_v4().simple()
    )
}
fn client() -> reqwest::Client {
    // Name ourselves, as the MCP client does: some servers refuse anonymous requests.
    reqwest::Client::builder()
        .user_agent(concat!("Ditto/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(30))
        .build()
        .unwrap_or_default()
}
fn https(u: &str) -> Result<url::Url> {
    let p = url::Url::parse(u).map_err(|_| "The connector sent an invalid sign-in address.")?;
    let local = matches!(p.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if p.scheme() == "https" || (local && p.scheme() == "http") {
        Ok(p)
    } else {
        Err("The connector's sign-in must use https://.".into())
    }
}

async fn get_json(c: &reqwest::Client, url: &str) -> Option<Value> {
    let r = c
        .get(url)
        .header("Accept", "application/json")
        .send()
        .await
        .ok()?;
    if !r.status().is_success() {
        return None;
    }
    r.json().await.ok()
}

/// `https://host/.well-known/<name>/<path>`, then `https://host/.well-known/<name>`.
fn well_known(base: &url::Url, name: &str) -> Vec<String> {
    let origin = base.origin().ascii_serialization();
    let path = base.path().trim_end_matches('/');
    let mut v = vec![];
    if !path.is_empty() {
        v.push(format!("{origin}/.well-known/{name}{path}"));
    }
    v.push(format!("{origin}/.well-known/{name}"));
    v
}

/// Where and how to sign in to a connector.
pub(crate) struct Discovery {
    authorize: String,
    token: String,
    register: Option<String>,
    scope: Option<String>,
}

pub(crate) async fn discover(server: &str) -> Result<Discovery> {
    let c = client();
    let base = https(server)?;
    // The server names its resource metadata in a 401's WWW-Authenticate header.
    let probe = c
        .post(server)
        .header("Accept", "application/json, text/event-stream")
        .json(&json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"Ditto","version":env!("CARGO_PKG_VERSION")}}}))
        .send()
        .await
        .map_err(|e| format!("Couldn't reach the connector: {e}"))?;
    let header = probe
        .headers()
        .get("www-authenticate")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_owned();
    let field = |name: &str| {
        let key = format!("{name}=\"");
        header
            .find(&key)
            .map(|i| &header[i + key.len()..])
            .and_then(|r| r.split('"').next())
            .map(str::to_owned)
    };
    if probe.status().is_success() {
        return Err("This connector doesn't need a sign-in.".into());
    }
    let mut resource = None;
    let mut tries: Vec<String> = field("resource_metadata").into_iter().collect();
    tries.extend(well_known(&base, "oauth-protected-resource"));
    for u in tries {
        if https(&u).is_ok() {
            if let Some(v) = get_json(&c, &u).await {
                resource = Some(v);
                break;
            }
        }
    }
    let issuer = resource
        .as_ref()
        .and_then(|r| r["authorization_servers"][0].as_str().map(str::to_owned))
        .unwrap_or_else(|| base.origin().ascii_serialization());
    let issuer_url = https(&issuer)?;
    let mut meta = None;
    for name in ["oauth-authorization-server", "openid-configuration"] {
        for u in well_known(&issuer_url, name) {
            if let Some(v) = get_json(&c, &u).await {
                meta = Some(v);
                break;
            }
        }
        if meta.is_some() {
            break;
        }
    }
    let meta =
        meta.ok_or("This connector doesn't offer a sign-in Ditto can use. Try an access token.")?;
    let get = |k: &str| meta[k].as_str().map(str::to_owned);
    let authorize = get("authorization_endpoint")
        .ok_or("The connector's sign-in has no authorization page.")?;
    let token = get("token_endpoint").ok_or("The connector's sign-in has no token endpoint.")?;
    https(&authorize)?;
    https(&token)?;
    if let Some(methods) = meta["code_challenge_methods_supported"].as_array() {
        if !methods.iter().any(|m| m == "S256") {
            return Err(
                "The connector's sign-in doesn't support PKCE, so Ditto can't use it safely."
                    .into(),
            );
        }
    }
    let scope = field("scope").or_else(|| {
        resource.as_ref().and_then(|r| {
            r["scopes_supported"].as_array().map(|a| {
                a.iter()
                    .filter_map(Value::as_str)
                    .collect::<Vec<_>>()
                    .join(" ")
            })
        })
    });
    Ok(Discovery {
        authorize,
        token,
        register: get("registration_endpoint"),
        scope: scope.filter(|s| !s.is_empty()),
    })
}

/// Wait for the browser to come back to `http://127.0.0.1:<port>/callback`.
async fn callback(listener: tokio::net::TcpListener, state: &str) -> Result<String> {
    loop {
        let (mut sock, _) = listener.accept().await.map_err(|e| e.to_string())?;
        let mut buf = vec![0u8; 8192];
        let n = sock.read(&mut buf).await.unwrap_or(0);
        let req = String::from_utf8_lossy(&buf[..n]).to_string();
        let target = req.split_whitespace().nth(1).unwrap_or("/");
        let Ok(u) = url::Url::parse(&format!("http://127.0.0.1{target}")) else {
            continue;
        };
        if u.path() != "/callback" {
            let _ = sock
                .write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n")
                .await;
            continue;
        }
        let q: std::collections::HashMap<String, String> = u.query_pairs().into_owned().collect();
        let (ok, message) = match (q.get("code"), q.get("state"), q.get("error")) {
            (_, _, Some(e)) => (
                Err(format!("Sign-in was cancelled ({e}).")),
                "Sign-in was cancelled.",
            ),
            (Some(code), Some(s), None) if s == state => {
                (Ok(code.clone()), "Signed in. You can go back to Ditto.")
            }
            _ => (
                Err("The sign-in answer didn't match. Try again.".to_string()),
                "Something went wrong. Try again from Ditto.",
            ),
        };
        let page = format!(
            "<!doctype html><meta charset=utf-8><title>Ditto</title><body style=\"font:16px -apple-system,sans-serif;display:grid;place-items:center;height:90vh;background:#1f1e1d;color:#eee\"><p>{message}</p></body>"
        );
        let _ = sock
            .write_all(
                format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{page}",
                    page.len()
                )
                .as_bytes(),
            )
            .await;
        return ok;
    }
}

fn save(
    id: &str,
    token: &Value,
    d: &Discovery,
    client_id: &str,
    secret: Option<&str>,
    server: &str,
    old_refresh: Option<&str>,
) -> Result<()> {
    let access = token["access_token"]
        .as_str()
        .ok_or("The connector didn't send an access token.")?;
    crate::provider::set_connector_token(id.to_owned(), access.to_owned())?;
    crate::provider::set_credential(
        &format!("connector-oauth:{id}"),
        Some(json!({
            "client_id": client_id,
            "client_secret": secret,
            "token_endpoint": d.token,
            "authorize": d.authorize,
            "resource": server,
            "refresh_token": token["refresh_token"].as_str().or(old_refresh),
            "expires_at": token["expires_in"].as_u64().map(|s| now() + s),
        })),
    )
}

async fn exchange(token_url: &str, form: &[(&str, &str)]) -> Result<Value> {
    let body = url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs(form)
        .finish();
    let r = client()
        .post(token_url)
        .header("Accept", "application/json")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = r.status();
    let v: Value = r.json().await.unwrap_or_default();
    if !status.is_success() || v.get("error").is_some() {
        return Err(format!(
            "The connector refused the sign-in: {}",
            v["error_description"]
                .as_str()
                .or(v["error"].as_str())
                .unwrap_or(status.as_str())
        ));
    }
    Ok(v)
}

/// Sign in to a remote connector in the browser, like Claude's Connect button.
#[tauri::command]
pub async fn connector_sign_in(id: String, url: String) -> Result<()> {
    sign_in(&id, &url, |page| {
        #[cfg(target_os = "macos")]
        {
            std::process::Command::new("/usr/bin/open")
                .arg(page)
                .spawn()
                .map(drop)
                .map_err(|e| e.to_string())
        }
        #[cfg(target_os = "windows")]
        {
            std::process::Command::new("rundll32")
                .args(["url.dll,FileProtocolHandler", page])
                .spawn()
                .map(drop)
                .map_err(|e| e.to_string())
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        {
            std::process::Command::new("xdg-open")
                .arg(page)
                .spawn()
                .map(drop)
                .map_err(|e| e.to_string())
        }
    })
    .await
}

async fn sign_in(id: &str, url: &str, open: impl FnOnce(&str) -> Result<()>) -> Result<()> {
    let (id, url) = (id.to_owned(), url.to_owned());
    if id.is_empty() || id.len() > 100 {
        return Err("Invalid connector.".into());
    }
    let d = discover(&url).await?;
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect = format!("http://127.0.0.1:{port}/callback");
    // Register Ditto as a client, as MCP servers allow; else a fixed public id.
    let (client_id, secret) = match &d.register {
        Some(reg) => {
            https(reg)?;
            let r = client()
                .post(reg)
                .json(&json!({
                    "client_name": "Ditto",
                    "redirect_uris": [redirect],
                    "grant_types": ["authorization_code", "refresh_token"],
                    "response_types": ["code"],
                    "token_endpoint_auth_method": "none",
                }))
                .send()
                .await
                .map_err(|e| e.to_string())?;
            let v: Value = r
                .json()
                .await
                .map_err(|_| "The connector didn't register Ditto.")?;
            let cid = v["client_id"]
                .as_str()
                .ok_or("The connector didn't register Ditto.")?
                .to_owned();
            (cid, v["client_secret"].as_str().map(str::to_owned))
        }
        None => {
            return Err(
                "This connector needs an app registered by hand. Use an access token instead."
                    .into(),
            )
        }
    };
    let verifier = random();
    let challenge = b64(&Sha256::digest(verifier.as_bytes()));
    let state = random();
    let mut auth = url::Url::parse(&d.authorize).map_err(|e| e.to_string())?;
    {
        let mut q = auth.query_pairs_mut();
        q.append_pair("response_type", "code")
            .append_pair("client_id", &client_id)
            .append_pair("redirect_uri", &redirect)
            .append_pair("code_challenge", &challenge)
            .append_pair("code_challenge_method", "S256")
            .append_pair("state", &state)
            .append_pair("resource", &url);
        if let Some(s) = &d.scope {
            q.append_pair("scope", s);
        }
    }
    open(auth.as_str())?;
    let code = tokio::time::timeout(Duration::from_secs(300), callback(listener, &state))
        .await
        .map_err(|_| "Sign-in timed out. Try again.".to_string())??;
    let mut form = vec![
        ("grant_type", "authorization_code"),
        ("code", code.as_str()),
        ("redirect_uri", redirect.as_str()),
        ("client_id", client_id.as_str()),
        ("code_verifier", verifier.as_str()),
        ("resource", url.as_str()),
    ];
    if let Some(s) = &secret {
        form.push(("client_secret", s.as_str()));
    }
    let token = exchange(&d.token, &form).await?;
    save(&id, &token, &d, &client_id, secret.as_deref(), &url, None)
}

/// A signed-in connector's access token, refreshed first when it has expired
/// (or when `force`, after the server refused it).
pub(crate) async fn token(id: &str, force: bool) -> Result<String> {
    let rec = crate::provider::credential(&format!("connector-oauth:{id}"));
    let current = crate::provider::connector_token(id);
    let Some(rec) = rec else {
        return current.ok_or_else(|| "Sign in to this connector first.".into());
    };
    let expired = rec["expires_at"].as_u64().is_some_and(|t| t <= now() + 60);
    if let (Some(t), false, false) = (&current, expired, force) {
        return Ok(t.clone());
    }
    let refresh = rec["refresh_token"]
        .as_str()
        .ok_or("Your sign-in expired. Sign in again.")?;
    let client_id = rec["client_id"].as_str().unwrap_or_default();
    let token_url = rec["token_endpoint"].as_str().ok_or("Sign in again.")?;
    let resource = rec["resource"].as_str().unwrap_or_default();
    let mut form = vec![
        ("grant_type", "refresh_token"),
        ("refresh_token", refresh),
        ("client_id", client_id),
        ("resource", resource),
    ];
    if let Some(s) = rec["client_secret"].as_str() {
        form.push(("client_secret", s));
    }
    let t = exchange(token_url, &form)
        .await
        .map_err(|_| "Your sign-in expired. Sign in again.".to_string())?;
    let d = Discovery {
        authorize: rec["authorize"].as_str().unwrap_or_default().into(),
        token: token_url.into(),
        register: None,
        scope: None,
    };
    save(
        id,
        &t,
        &d,
        client_id,
        rec["client_secret"].as_str(),
        resource,
        Some(refresh),
    )?;
    Ok(t["access_token"].as_str().unwrap_or_default().to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn well_known_addresses_and_pkce() {
        let u = url::Url::parse("https://mcp.example.com/v1/mcp").unwrap();
        assert_eq!(
            well_known(&u, "oauth-protected-resource"),
            vec![
                "https://mcp.example.com/.well-known/oauth-protected-resource/v1/mcp",
                "https://mcp.example.com/.well-known/oauth-protected-resource"
            ]
        );
        // S256 = base64url(sha256(verifier)), checked against Python hashlib.
        let c = b64(&Sha256::digest(
            b"dBjftJeZ4CVP-mtG9z-AwkRaYjVH-8sPBM8KaLlZvBE",
        ));
        assert_eq!(c, "CuZUmkkPcIyTY_IJrZhDVMOMvettWiCpinLVzu_m7WY");
        assert!(https("http://evil.example/token").is_err());
        assert!(https("http://127.0.0.1:9/token").is_ok());
        assert_eq!(random().len(), 64);
    }
    /// The whole flow against a fake connector on localhost: discovery from the
    /// 401, registration, PKCE checked by the server, the browser redirect,
    /// the token exchange, then MCP calls with the token and a refresh.
    #[tokio::test]
    async fn signs_in_with_pkce_and_refreshes() {
        use std::io::{BufRead, BufReader, Read, Write};
        use std::sync::{Arc, Mutex};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let challenge = Arc::new(Mutex::new(String::new()));
        let tokens = Arc::new(Mutex::new(vec!["live-1".to_string()]));
        let (b, ch, tk) = (base.clone(), challenge.clone(), tokens.clone());
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let mut s = stream.unwrap();
                let mut r = BufReader::new(s.try_clone().unwrap());
                let mut line = String::new();
                r.read_line(&mut line).unwrap();
                let (mut len, mut auth) = (0usize, String::new());
                loop {
                    let mut h = String::new();
                    r.read_line(&mut h).unwrap();
                    if h.trim().is_empty() {
                        break;
                    }
                    let l = h.to_ascii_lowercase();
                    if let Some(v) = l.strip_prefix("content-length:") {
                        len = v.trim().parse().unwrap();
                    }
                    if l.starts_with("authorization:") {
                        auth = h["authorization:".len()..].trim().to_owned();
                    }
                }
                let mut body = vec![0; len];
                r.read_exact(&mut body).unwrap();
                let body = String::from_utf8(body).unwrap();
                let target = line.split_whitespace().nth(1).unwrap().to_owned();
                let u = url::Url::parse(&format!("{b}{target}")).unwrap();
                let q: std::collections::HashMap<String, String> =
                    u.query_pairs().into_owned().collect();
                let form: std::collections::HashMap<String, String> =
                    url::form_urlencoded::parse(body.as_bytes())
                        .into_owned()
                        .collect();
                let json_reply = |v: Value| {
                    format!("HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{v}", v.to_string().len())
                };
                let reply = match (line.split(' ').next().unwrap(), u.path()) {
                    ("POST", "/mcp") => {
                        let good = tk.lock().unwrap().last().map(|t| format!("Bearer {t}"))
                            == Some(auth.clone());
                        if !good {
                            format!("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nWWW-Authenticate: Bearer resource_metadata=\"{b}/.well-known/oauth-protected-resource/mcp\", scope=\"read\"\r\nContent-Length: 0\r\n\r\n")
                        } else {
                            let msg: Value = serde_json::from_str(&body).unwrap();
                            match msg["method"].as_str().unwrap() {
                                "initialize" => json_reply(
                                    json!({"jsonrpc":"2.0","id":msg["id"],"result":{"protocolVersion":"2025-06-18","capabilities":{}}}),
                                ),
                                "tools/list" => json_reply(
                                    json!({"jsonrpc":"2.0","id":msg["id"],"result":{"tools":[{"name":"list_issues"}]}}),
                                ),
                                _ => "HTTP/1.1 202 Accepted\r\nConnection: close\r\nContent-Length: 0\r\n\r\n".into(),
                            }
                        }
                    }
                    ("GET", "/.well-known/oauth-protected-resource/mcp") => json_reply(
                        json!({"resource":format!("{b}/mcp"),"authorization_servers":[b]}),
                    ),
                    ("GET", "/.well-known/oauth-authorization-server") => json_reply(
                        json!({"issuer":b,"authorization_endpoint":format!("{b}/authorize"),"token_endpoint":format!("{b}/token"),"registration_endpoint":format!("{b}/register"),"code_challenge_methods_supported":["S256"]}),
                    ),
                    ("POST", "/register") => json_reply(json!({"client_id":"ditto-client"})),
                    ("GET", "/authorize") => {
                        assert_eq!(q["code_challenge_method"], "S256");
                        assert_eq!(q["scope"], "read");
                        assert_eq!(q["resource"], format!("{b}/mcp"));
                        *ch.lock().unwrap() = q["code_challenge"].clone();
                        format!("HTTP/1.1 302 Found\r\nConnection: close\r\nLocation: {}?code=the-code&state={}\r\nContent-Length: 0\r\n\r\n", q["redirect_uri"], q["state"])
                    }
                    ("POST", "/token") if form["grant_type"] == "authorization_code" => {
                        let ok = b64(&Sha256::digest(form["code_verifier"].as_bytes()))
                            == *ch.lock().unwrap();
                        assert!(
                            ok && form["code"] == "the-code" && form["client_id"] == "ditto-client"
                        );
                        json_reply(
                            json!({"access_token":"live-1","refresh_token":"r-1","expires_in":3600}),
                        )
                    }
                    ("POST", "/token") => {
                        assert_eq!(form["refresh_token"], "r-1");
                        tk.lock().unwrap().push("live-2".into());
                        json_reply(json!({"access_token":"live-2","expires_in":3600}))
                    }
                    _ => "HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"
                        .into(),
                };
                let _ = s.write_all(reply.as_bytes());
            }
        });
        let id = format!("test-{}", uuid::Uuid::new_v4().simple());
        let mcp_url = format!("{base}/mcp");
        // The "browser": follow the authorize page's redirect to Ditto's callback.
        sign_in(&id, &mcp_url, |page| {
            let page = page.to_owned();
            tokio::spawn(async move {
                let c = reqwest::Client::new();
                let _ = c.get(page).send().await;
            });
            Ok(())
        })
        .await
        .unwrap();
        let server: crate::mcp::Server =
            serde_json::from_value(json!({"id":id,"url":mcp_url,"auth":"oauth"})).unwrap();
        let list = crate::mcp::mcp(server, None, json!({})).await.unwrap();
        assert_eq!(list["tools"][0]["name"], "list_issues");
        // The server stops accepting the first token: Ditto refreshes once and carries on.
        tokens.lock().unwrap().push("rotated-elsewhere".into());
        tokens.lock().unwrap().retain(|t| t != "live-1");
        let server: crate::mcp::Server =
            serde_json::from_value(json!({"id":id,"url":mcp_url,"auth":"oauth"})).unwrap();
        let list = crate::mcp::mcp(server, None, json!({})).await.unwrap();
        assert_eq!(list["tools"][0]["name"], "list_issues");
        assert_eq!(
            crate::provider::connector_token(&id).as_deref(),
            Some("live-2")
        );
        crate::provider::set_connector_token(id, String::new()).unwrap();
    }

    /// Reads Linear's real sign-in metadata: `cargo test live_discovery -- --ignored`.
    #[tokio::test]
    #[ignore]
    async fn live_discovery() {
        let d = discover("https://mcp.linear.app/mcp").await.unwrap();
        assert_eq!(d.authorize, "https://mcp.linear.app/authorize");
        assert!(d.register.is_some());
        println!("scope {:?}", d.scope);
    }
}
