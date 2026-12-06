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
            "Provider key is unavailable in Keychain.",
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
