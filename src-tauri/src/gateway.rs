//! Per-session loopback gateway. The child gets a short-lived bearer token.
//! Every forwarded request uses the model and provider chosen in the desktop UI.
use crate::provider::{allowed_model, fetch_models, Network, Provider};
use bytes::Bytes;
use futures_util::TryStreamExt;
use http_body_util::{combinators::UnsyncBoxBody, BodyExt, Full, Limited, StreamBody};
use hyper::{
    body::{Frame, Incoming},
    service::service_fn,
    Request, Response, StatusCode,
};
use hyper_util::rt::TokioIo;
use serde_json::{json, Value};
use std::{convert::Infallible, error::Error, sync::Arc};
use tokio::{net::TcpListener, task::JoinHandle};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

type Body = UnsyncBoxBody<Bytes, Box<dyn Error + Send + Sync>>;
struct Route {
    provider: Provider,
    model: String,
    token: String,
    client: reqwest::Client,
}
pub struct Gateway {
    pub base: String,
    pub token: String,
    stop: CancellationToken,
    _task: JoinHandle<()>,
}
impl Drop for Gateway {
    fn drop(&mut self) {
        self.stop.cancel()
    }
}
fn message(status: StatusCode, v: Value) -> Response<Body> {
    Response::builder()
        .status(status)
        .header("content-type", "application/json")
        .body(
            Full::new(Bytes::from(v.to_string()))
                .map_err(|e| match e {})
                .boxed_unsync(),
        )
        .unwrap()
}
fn fail(status: StatusCode, msg: &str) -> Response<Body> {
    message(
        status,
        json!({"error":{"message":msg,"type":"invalid_request_error"}}),
    )
}
impl Gateway {
    pub async fn open(p: Provider, model: String, net: &Network) -> Result<Self, String> {
        if !allowed_model(&model) {
            return Err("Choose an independent model before starting a harness.".into());
        }
        if p.free_only && !fetch_models(&p, net).await?.iter().any(|m| m.id == model) {
            return Err("This model is absent from the current free catalog.".into());
        }
        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .map_err(|e| e.to_string())?;
        let base = format!(
            "http://{}",
            listener.local_addr().map_err(|e| e.to_string())?
        );
        let token = Uuid::new_v4().to_string();
        let stop = CancellationToken::new();
        let cancel = stop.clone();
        let route = Arc::new(Route {
            provider: p,
            model,
            token: token.clone(),
            client: net.client.clone(),
        });
        let task = tokio::spawn(async move {
            loop {
                let Ok((sock, _)) =
                    (tokio::select! {_=cancel.cancelled()=>break,r=listener.accept()=>r})
                else {
                    break;
                };
                let r = route.clone();
                let child = cancel.clone();
                tokio::spawn(async move {
                    let handler = service_fn(move |req| {
                        let r = r.clone();
                        async move { Ok::<_, Infallible>(forward(req, r).await) }
                    });
                    tokio::select! {_=child.cancelled()=>{},_=hyper::server::conn::http1::Builder::new().serve_connection(TokioIo::new(sock),handler)=>{}}
                });
            }
        });
        Ok(Self {
            base,
            token,
            stop,
            _task: task,
        })
    }
}
async fn forward(req: Request<Incoming>, r: Arc<Route>) -> Response<Body> {
    let bearer = req
        .headers()
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "));
    let api_key = req.headers().get("x-api-key").and_then(|v| v.to_str().ok());
    if bearer != Some(&r.token) && api_key != Some(&r.token) {
        return fail(StatusCode::UNAUTHORIZED, "Invalid local session.");
    }
    let path = req.uri().path().to_string();
    if path == "/v1/models" && req.method() == hyper::Method::GET {
        return message(
            StatusCode::OK,
            json!({"object":"list","data":[{"id":r.model,"object":"model"}]}),
        );
    }
    if req.method() != hyper::Method::POST
        || !matches!(
            path.as_str(),
            "/v1/messages" | "/v1/messages/count_tokens" | "/v1/responses" | "/v1/chat/completions"
        )
    {
        return fail(
            StatusCode::NOT_FOUND,
            "This session supports model inference only.",
        );
    }
    let version = req.headers().get("anthropic-version").cloned();
    let Ok(buf) = Limited::new(req.into_body(), 16 * 1024 * 1024)
        .collect()
        .await
    else {
        return fail(StatusCode::PAYLOAD_TOO_LARGE, "Request exceeded 16 MiB.");
    };
    let Ok(mut v) = serde_json::from_slice::<Value>(&buf.to_bytes()) else {
        return fail(StatusCode::BAD_REQUEST, "Invalid JSON.");
    };
    let Some(obj) = v.as_object_mut() else {
        return fail(StatusCode::BAD_REQUEST, "Expected a JSON object.");
    };
    obj.insert("model".into(), json!(r.model));
    for key in ["models", "route", "plugins", "provider"] {
        obj.remove(key);
    }
    if r.provider.free_only {
        obj.insert(
            "provider".into(),
            json!({"max_price":{"prompt":0,"completion":0}}),
        );
        if let Some(tools) = obj.get_mut("tools").and_then(Value::as_array_mut) {
            tools.retain(|t| {
                t.get("type").is_none() || t["type"] == "function" || t["type"] == "custom"
            })
        }
    }
    let suffix = if r.provider.id == "deepseek" && path.starts_with("/v1/messages") {
        format!("anthropic{path}")
    } else {
        path.trim_start_matches("/v1/").to_string()
    };
    let Ok(url) = r.provider.endpoint(&suffix) else {
        return fail(StatusCode::BAD_REQUEST, "Invalid provider endpoint.");
    };
    let Ok(mut request) = r.provider.authorize(r.client.post(url)) else {
        return fail(
            StatusCode::UNAUTHORIZED,
            "The saved provider key is unavailable.",
        );
    };
    if let Some(version) = version {
        request = request.header("anthropic-version", version)
    }
    let Ok(response) = request.json(&v).send().await else {
        return fail(
            StatusCode::BAD_GATEWAY,
            "Could not reach the selected model provider.",
        );
    };
    let mut b = Response::builder().status(response.status());
    if let Some(h) = response.headers().get("content-type") {
        b = b.header("content-type", h)
    }
    let stream = response
        .bytes_stream()
        .map_ok(Frame::data)
        .map_err(|e| Box::new(e) as Box<dyn Error + Send + Sync>);
    b.body(StreamBody::new(stream).boxed_unsync()).unwrap()
}

/// End-to-end check of both harnesses on a custom model through this gateway.
/// Needs Ollama running with the model pulled, and both CLIs installed:
///   DITTO_E2E_MODEL=qwen3.5:4b cargo test --release harness_on_custom_model -- --ignored --nocapture
#[cfg(test)]
mod e2e {
    use super::*;
    use tokio::process::Command;

    fn task_dir(name: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("ditto-e2e-{name}-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }
    const PROMPT: &str = "Create a file named hello.txt in the current folder containing exactly the text: hi from ditto. Then reply done.";

    #[tokio::test(flavor = "multi_thread")]
    #[ignore]
    async fn harness_on_custom_model() {
        let model = std::env::var("DITTO_E2E_MODEL").unwrap_or("qwen3.5:4b".into());
        let p = Provider {
            id: "ollama".into(),
            base: std::env::var("DITTO_E2E_BASE").unwrap_or("http://localhost:11434/v1".into()),
            models_url: None,
            free_only: false,
        };
        let net = Network::default();
        let g = Gateway::open(p, model.clone(), &net).await.unwrap();
        let mut failures = vec![];

        // Claude Code, with the environment Ditto sets for a custom model.
        let dir = task_dir("claude");
        let t0 = std::time::Instant::now();
        let mut c = Command::new("claude");
        crate::claude::clean_env(&mut c);
        c.current_dir(&dir)
            .args([
                "--print",
                "--output-format",
                "json",
                "--permission-mode",
                "acceptEdits",
                "--setting-sources",
                "",
                PROMPT,
            ])
            .env("ANTHROPIC_BASE_URL", &g.base)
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
            c.env(k, &model);
        }
        let out = c.output().await.unwrap();
        let v: Value = serde_json::from_slice(&out.stdout).unwrap_or(Value::Null);
        let file = std::fs::read_to_string(dir.join("hello.txt")).unwrap_or_default();
        println!(
            "claude: {:.1}s exit={} file={:?} turns={} usage={} modelUsage={}",
            t0.elapsed().as_secs_f32(),
            out.status,
            file.trim(),
            v["num_turns"],
            v["usage"],
            v["modelUsage"]
        );
        if !file.contains("hi from ditto") {
            failures.push(format!(
                "claude: {} {}",
                String::from_utf8_lossy(&out.stdout),
                String::from_utf8_lossy(&out.stderr)
            ));
        }

        // Codex, with the provider config Ditto passes.
        let dir = task_dir("codex");
        let t0 = std::time::Instant::now();
        let mut c = Command::new("codex");
        c.current_dir(&dir)
            .arg("exec")
            .arg("--json")
            .arg("--skip-git-repo-check")
            .args(["--sandbox", "workspace-write"]);
        c.args(crate::harness::codex_config(&g.base));
        c.args(["-m", &model])
            .arg(PROMPT)
            .env("DITTO_SESSION_TOKEN", &g.token);
        let out = c.output().await.unwrap();
        let stdout = String::from_utf8_lossy(&out.stdout).to_string();
        let usage = stdout
            .lines()
            .rfind(|l| l.contains("usage"))
            .unwrap_or("")
            .to_string();
        let file = std::fs::read_to_string(dir.join("hello.txt")).unwrap_or_default();
        println!(
            "codex: {:.1}s exit={} file={:?} usage={}",
            t0.elapsed().as_secs_f32(),
            out.status,
            file.trim(),
            usage
        );
        if !file.contains("hi from ditto") {
            failures.push(format!(
                "codex: {} {}",
                stdout
                    .chars()
                    .rev()
                    .take(1500)
                    .collect::<String>()
                    .chars()
                    .rev()
                    .collect::<String>(),
                String::from_utf8_lossy(&out.stderr)
            ));
        }
        assert!(failures.is_empty(), "{}", failures.join("\n---\n"));
    }
}

/// Turns a provider error such as `429: {"message":"Rate limit exceeded: …", …}`
/// into one short sentence for the activity line or error card.
pub(crate) fn readable_error(raw: &str) -> String {
    let lower = raw.to_lowercase();
    if lower.contains("free-models-per-day") || lower.contains("openrouter_free_tier_daily") {
        return "The free model limit for today is used up. It resets at midnight UTC, or switch to a local model or another provider.".into();
    }
    let status = raw
        .split(|c: char| !c.is_ascii_digit())
        .find(|s| s.len() == 3 && s.starts_with(['4', '5']))
        .unwrap_or("");
    let msg = raw
        .find('{')
        .and_then(|i| serde_json::from_str::<serde_json::Value>(&raw[i..]).ok())
        .and_then(|v| {
            v.pointer("/error/message")
                .or(v.get("message"))
                .and_then(|m| m.as_str())
                .map(str::to_string)
        })
        .unwrap_or_else(|| raw.to_string());
    let mut out = match status {
        "429" if !msg.to_lowercase().contains("rate") => {
            format!("Rate limited by the provider: {msg}")
        }
        "" => msg,
        s if raw.find('{').is_some() => format!("{s}: {msg}"),
        _ => msg,
    };
    if out.chars().count() > 220 {
        out = out.chars().take(217).collect::<String>() + "…";
    }
    out
}

#[cfg(test)]
mod readable_error_tests {
    use super::readable_error;
    #[test]
    fn free_limit() {
        let r = readable_error(
            r#"429: {"message":"Rate limit exceeded: free-models-per-day. Add 10 credits","code":429}"#,
        );
        assert!(r.starts_with("The free model limit for today is used up"));
    }
    #[test]
    fn json_message() {
        assert_eq!(
            readable_error(r#"500: {"error":{"message":"Upstream down"}}"#),
            "500: Upstream down"
        );
        assert_eq!(readable_error("plain words"), "plain words");
    }
}
