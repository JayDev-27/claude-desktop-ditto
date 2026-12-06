use reqwest::{Client, RequestBuilder};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{collections::HashMap, sync::Mutex, time::Duration};
use tauri::{ipc::Channel, State};
use tokio_util::sync::CancellationToken;
use url::Url;

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Provider {
    pub id: String,
    pub base: String,
    pub models_url: Option<String>,
    pub free_only: bool,
}
#[derive(Serialize)]
pub struct Model {
    pub id: String,
    name: String,
}

pub struct Network {
    pub client: Client,
    runs: Mutex<HashMap<String, CancellationToken>>,
}
impl Default for Network {
    fn default() -> Self {
        Self {
            client: Client::builder()
                .connect_timeout(Duration::from_secs(15))
                .timeout(Duration::from_secs(600))
                .redirect(reqwest::redirect::Policy::none())
                .build()
                .expect("HTTP client"),
            runs: Mutex::default(),
        }
    }
}
fn validated(raw: &str) -> Result<Url, String> {
    let u = Url::parse(raw).map_err(|_| "Enter an absolute provider URL.")?;
    let local = matches!(u.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if !u.username().is_empty()
        || u.password().is_some()
        || u.query().is_some()
        || u.fragment().is_some()
    {
        return Err("Use a base URL without credentials, a query or a fragment.".into());
    }
    if u.host().is_none() || !(u.scheme() == "https" || (u.scheme() == "http" && local)) {
        return Err("Use HTTPS for remote providers or HTTP on localhost.".into());
    }
    Ok(u)
}
impl Provider {
    pub(crate) fn endpoint(&self, path: &str) -> Result<Url, String> {
        validated(&format!("{}/{}", self.base.trim_end_matches('/'), path))
    }
    fn credential_id(&self) -> Result<String, String> {
        Ok(format!(
            "{}@{}",
            self.id,
            validated(&self.base)?.as_str().trim_end_matches('/')
        ))
    }
    pub(crate) fn authorize(&self, req: RequestBuilder) -> Result<RequestBuilder, String> {
        Ok(match secret(&self.credential_id()?)? {
            Some(k) => req.bearer_auth(k),
            None => req,
        })
    }
}
#[cfg(target_os = "macos")]
fn secret(account: &str) -> Result<Option<String>, String> {
    use security_framework::passwords::get_generic_password;
    match get_generic_password("dev.ditto.workspace", account) {
        Ok(v) => String::from_utf8(v)
            .map(Some)
            .map_err(|_| "Invalid saved credential.".into()),
        Err(e) if e.code() == -25300 => Ok(None),
        Err(e) => Err(format!("Keychain: {e}")),
    }
}
#[cfg(not(target_os = "macos"))]
fn secret(_: &str) -> Result<Option<String>, String> {
    Ok(None)
}

#[tauri::command]
pub fn set_key(provider: Provider, key: String) -> Result<(), String> {
    let account = provider.credential_id()?;
    #[cfg(target_os = "macos")]
    {
        use security_framework::passwords::{delete_generic_password, set_generic_password};
        if key.trim().is_empty() {
            return match delete_generic_password("dev.ditto.workspace", &account) {
                Err(e) if e.code() != -25300 => Err(e.to_string()),
                _ => Ok(()),
            };
        }
        set_generic_password("dev.ditto.workspace", &account, key.trim().as_bytes())
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (account, key);
        Err("Key storage requires macOS.".into())
    }
}

pub(crate) fn allowed_model(id: &str) -> bool {
    let s = id.to_lowercase();
    !s.is_empty()
        && !s.contains("anthropic/")
        && !s.contains("openai/")
        && !s.starts_with("openrouter/")
        && !s.split('/').any(|p| {
            p.starts_with("claude")
                || p.starts_with("gpt-")
                || p.starts_with("chatgpt")
                || ["o1", "o3", "o4"]
                    .iter()
                    .any(|v| p == *v || p.starts_with(&format!("{v}-")))
        })
}
async fn checked(r: reqwest::Response) -> Result<reqwest::Response, String> {
    if r.status().is_success() {
        return Ok(r);
    }
    let status = r.status();
    let body = r.json::<Value>().await.unwrap_or_default();
    let msg = body
        .pointer("/error/message")
        .or(body.get("message"))
        .and_then(Value::as_str)
        .unwrap_or("Check the endpoint, model access and API key.");
    Err(format!(
        "Provider returned {status}. {}",
        msg.chars().take(600).collect::<String>()
    ))
}
#[tauri::command]
pub async fn list_models(
    provider: Provider,
    net: State<'_, Network>,
) -> Result<Vec<Model>, String> {
    fetch_models(&provider, &net).await
}
pub(crate) async fn fetch_models(provider: &Provider, net: &Network) -> Result<Vec<Model>, String> {
    let default = provider.endpoint("models")?;
    let target = match &provider.models_url {
        Some(s) if !s.is_empty() => validated(s)?,
        _ => default.clone(),
    };
    if default.origin() != target.origin() {
        return Err("Model discovery must use the provider's origin.".into());
    }
    let req = provider
        .authorize(net.client.get(target))?
        .timeout(Duration::from_secs(30));
    let response = checked(req.send().await.map_err(|e| e.to_string())?).await?;
    let data = response.json::<Value>().await.map_err(|e| e.to_string())?;
    let list = data["data"]
        .as_array()
        .ok_or("Expected a model catalog with a data array.")?;
    let mut result = Vec::new();
    for entry in list {
        let Some(id) = entry["id"].as_str() else {
            continue;
        };
        if provider.id == "opencode"
            && (entry["type"] != "chat"
                || entry.pointer("/api/chat-completions").is_none()
                || entry
                    .pointer("/cost/text/input/price")
                    .and_then(Value::as_f64)
                    == Some(0.0)
                    && entry
                        .pointer("/cost/text/output/price")
                        .and_then(Value::as_f64)
                        == Some(0.0))
        {
            continue;
        }
        if !allowed_model(id) {
            continue;
        }
        if provider.free_only
            && (!id.ends_with(":free")
                || entry
                    .pointer("/architecture/output_modalities")
                    .and_then(Value::as_array)
                    .is_some_and(|a| !a.iter().any(|v| v == "text")))
        {
            continue;
        }
        if provider.free_only
            && !["prompt", "completion"].iter().all(|k| {
                entry["pricing"][k]
                    .as_str()
                    .and_then(|v| v.parse::<f64>().ok())
                    == Some(0.0)
            })
        {
            continue;
        }
        result.push(Model {
            id: id.into(),
            name: entry["name"].as_str().unwrap_or(id).into(),
        });
    }
    result.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(result)
}

#[tauri::command]
pub fn stop_run(id: String, net: State<Network>) {
    if let Some(token) = net.runs.lock().unwrap().get(&id) {
        token.cancel()
    }
}

fn dispatch(raw: &str, events: &Channel<Value>) -> Result<bool, String> {
    let s = raw.trim();
    if s.is_empty() {
        return Ok(false);
    }
    if s == "[DONE]" {
        return Ok(true);
    }
    let data: Value =
        serde_json::from_str(s).map_err(|e| format!("Invalid provider stream: {e}"))?;
    if let Some(e) = data.get("error") {
        return Err(e
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("Provider stream failed.")
            .to_string());
    }
    events
        .send(data)
        .map_err(|_| "Conversation window closed.".to_string())?;
    Ok(false)
}
async fn completion(
    net: &Network,
    provider: Provider,
    body: Value,
    events: Channel<Value>,
) -> Result<(), String> {
    if !body["model"].as_str().is_some_and(allowed_model) {
        return Err("Choose a model from an independent provider.".into());
    }
    if provider.free_only
        && !fetch_models(&provider, net)
            .await?
            .iter()
            .any(|m| body["model"] == m.id)
    {
        return Err("Choose a currently zero-priced model from the free catalog.".into());
    }
    let mut body = body;
    if provider.free_only {
        body["provider"] = serde_json::json!({"max_price":{"prompt":0,"completion":0}});
    }
    let req = provider
        .authorize(net.client.post(provider.endpoint("chat/completions")?))?
        .json(&body);
    let mut resp = checked(req.send().await.map_err(|e| e.to_string())?).await?;
    if resp
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.contains("application/json"))
    {
        let data = resp.text().await.map_err(|e| e.to_string())?;
        dispatch(&data, &events)?;
        return Ok(());
    }
    let mut bytes = Vec::new();
    let mut data = Vec::new();
    let mut finished = false;
    while let Some(chunk) = resp.chunk().await.map_err(|e| e.to_string())? {
        bytes.extend_from_slice(&chunk);
        while let Some(end) = bytes.iter().position(|v| *v == b'\n') {
            let row: Vec<u8> = bytes.drain(..=end).collect();
            let line = std::str::from_utf8(&row)
                .map_err(|_| "Invalid UTF-8 from provider.")?
                .trim_end_matches(['\r', '\n']);
            if let Some(value) = line.strip_prefix("data:") {
                data.push(value.trim_start().to_owned())
            }
            if line.is_empty() && !data.is_empty() {
                let payload = data.join("\n");
                data.clear();
                if dispatch(&payload, &events)? {
                    return Ok(());
                }
                finished |= serde_json::from_str::<Value>(&payload)
                    .ok()
                    .is_some_and(|v| {
                        v.pointer("/choices/0/finish_reason")
                            .is_some_and(|r| !r.is_null())
                    });
            }
        }
        if bytes.len() > 8 * 1024 * 1024 {
            return Err("Provider event exceeded 8 MB.".into());
        }
    }
    let tail = std::str::from_utf8(&bytes)
        .map_err(|_| "Invalid provider response.")?
        .trim();
    if let Some(value) = tail.strip_prefix("data:") {
        data.push(value.trim().into())
    }
    if !data.is_empty() {
        let payload = data.join("\n");
        finished |= dispatch(&payload, &events)?
            || serde_json::from_str::<Value>(&payload)
                .ok()
                .is_some_and(|v| {
                    v.pointer("/choices/0/finish_reason")
                        .is_some_and(|r| !r.is_null())
                });
    }
    if finished {
        Ok(())
    } else {
        Err("The provider disconnected before completing its response.".into())
    }
}
#[tauri::command]
pub async fn chat(
    id: String,
    provider: Provider,
    body: Value,
    events: Channel<Value>,
    net: State<'_, Network>,
) -> Result<(), String> {
    let token = CancellationToken::new();
    net.runs.lock().unwrap().insert(id.clone(), token.clone());
    let result = tokio::select! { _=token.cancelled()=>Err("Stopped".into()), r=completion(&net,provider,body,events.clone())=>r };
    net.runs.lock().unwrap().remove(&id);
    result?;
    events
        .send(serde_json::json!({"ditto_complete":true}))
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn provider_boundaries() {
        for url in [
            "http://remote.example/v1",
            "file:///tmp/key",
            "https://me:pass@example.org/v1",
            "https://x.io/v1?key=test",
        ] {
            assert!(validated(url).is_err())
        }
        assert!(validated("http://127.0.0.1:11434/v1").is_ok());
        for model in [
            "gpt-5",
            "anthropic/claude-sonnet",
            "openai/gpt-oss-20b",
            "openrouter/free",
            "o3-mini",
        ] {
            assert!(!allowed_model(model))
        }
        assert!(allowed_model("qwen3.5:4b"));
        assert!(allowed_model("google/gemini-flash"));
    }
    #[tokio::test]
    async fn fragmented_stream_preserves_content_and_detects_disconnect() {
        use std::{
            io::{Read, Write},
            net::TcpListener,
            sync::{Arc, Mutex},
        };
        use tauri::ipc::InvokeResponseBody;
        for complete in [false, true] {
            let listener = TcpListener::bind("127.0.0.1:0").unwrap();
            let address = listener.local_addr().unwrap();
            let hits = Arc::new(Mutex::new(String::new()));
            let capture = hits.clone();
            let server = std::thread::spawn(move || {
                let (mut client, _) = listener.accept().unwrap();
                let mut request = [0; 4096];
                let _ = client.read(&mut request);
                client.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\n").unwrap();
                let payload =
                    "data: {\"choices\":[{\"delta\":{\"content\":\"hello 🌙\"}}]}\r\n\r\n";
                for bytes in payload.as_bytes().chunks(3) {
                    client.write_all(bytes).unwrap()
                }
                if complete {
                    client.write_all(b"data: [DONE]\n\n").unwrap()
                }
            });
            let p = Provider {
                id: "fixture".into(),
                base: format!("http://{address}/v1"),
                models_url: None,
                free_only: false,
            };
            let events = Channel::new(move |v| {
                if let InvokeResponseBody::Json(s) = v {
                    let json: Value = serde_json::from_str(&s).unwrap();
                    capture
                        .lock()
                        .unwrap()
                        .push_str(json["choices"][0]["delta"]["content"].as_str().unwrap());
                }
                Ok(())
            });
            let result = completion(
                &Network::default(),
                p,
                serde_json::json!({"model":"test","stream":true,"messages":[]}),
                events,
            )
            .await;
            assert_eq!(result.is_ok(), complete, "{result:?}");
            assert_eq!(&*hits.lock().unwrap(), "hello 🌙");
            server.join().unwrap();
        }
    }
}

/// Read the credential from a pipe so it never appears in shell history or argv.
pub async fn connect_free() -> Result<(), String> {
    use std::io::{IsTerminal, Read};
    if std::io::stdin().is_terminal() {
        return Err("Pass the API key through standard input from a password reader.".into());
    }
    let mut key = String::new();
    std::io::stdin()
        .take(1024)
        .read_to_string(&mut key)
        .map_err(|e| e.to_string())?;
    let key = key.trim();
    if key.is_empty() {
        return Err("Missing API key.".into());
    }
    let p = Provider {
        id: "free".into(),
        base: "https://openrouter.ai/api/v1".into(),
        models_url: None,
        free_only: true,
    };
    let net = Network::default();
    let result = net
        .client
        .get(p.endpoint("key")?)
        .bearer_auth(key)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !result.status().is_success() {
        return Err(format!(
            "OpenRouter key validation returned HTTP {}.",
            result.status()
        ));
    }
    set_key(p.clone(), key.into())?;
    let models = fetch_models(&p, &net).await?;
    for preferred in [
        "nvidia/nemotron-3-ultra-550b-a55b:free",
        "google/gemma-4-31b-it:free",
        "nvidia/nemotron-3.5-lightning:free",
    ] {
        if !models.iter().any(|m| m.id == preferred) {
            continue;
        }
        let resp=net.client.post(p.endpoint("chat/completions")?).bearer_auth(key)
          .json(&serde_json::json!({"model":preferred,"stream":false,"messages":[{"role":"user","content":"Reply with the single word READY."}],"max_tokens":128,"provider":{"max_price":{"prompt":0,"completion":0}}}))
          .timeout(Duration::from_secs(40)).send().await.map_err(|e|e.to_string())?;
        let status = resp.status();
        let body: Value = resp.json().await.unwrap_or_default();
        if status.is_success()
            && body
                .pointer("/choices/0/message/content")
                .and_then(Value::as_str)
                .is_some_and(|s| !s.trim().is_empty())
        {
            println!("Verified model {preferred}");
            return Ok(());
        }
        eprintln!("No text completion for {preferred} (HTTP {status}).");
    }
    Err("Key saved. The tested free routes did not return a text response.".into())
}
