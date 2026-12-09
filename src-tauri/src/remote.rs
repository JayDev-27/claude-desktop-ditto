//! Remote Control: follow and steer sessions from your phone, like Claude's.
//!
//! Ditto serves a small web app on your Wi-Fi. The pairing link carries a
//! random token in its `#fragment`, which browsers never send to the server:
//! the page itself is public, and every API call must present the token as a
//! bearer header. Sessions you turn Remote Control on for are published here
//! by the desktop UI; messages, approvals and Stop from the phone go back to
//! it as `remote-action` events. A future mobile app talks to the same API.
use bytes::Bytes;
use futures_util::stream;
use http_body_util::{combinators::UnsyncBoxBody, BodyExt, Full, Limited, StreamBody};
use hyper::{
    body::Frame, body::Incoming, service::service_fn, Method, Request, Response, StatusCode,
};
use hyper_util::rt::TokioIo;
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    convert::Infallible,
    error::Error,
    sync::{
        atomic::{AtomicUsize, Ordering},
        Arc, Mutex,
    },
};
use tauri::{AppHandle, Emitter};
use tokio::{net::TcpListener, sync::watch};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

type Body = UnsyncBoxBody<Bytes, Box<dyn Error + Send + Sync>>;
const PAGE: &str = include_str!("remote.html");
/// A stable port, so a pairing link saved on the phone keeps working across restarts of the server.
const PORT: u16 = 47_630;

struct Shared {
    token: String,
    snapshot: watch::Sender<String>,
    clients: AtomicUsize,
    app: Option<AppHandle>,
}
struct Server {
    shared: Arc<Shared>,
    stop: CancellationToken,
    info: Pairing,
}
#[derive(Default)]
pub struct RemoteState(Mutex<Option<Server>>);

#[derive(Clone, Serialize)]
pub struct Pairing {
    pub url: String,
    pub host: String,
    pub port: u16,
    /// The pairing link as a QR code, ready to show.
    pub qr: String,
}

fn reply(status: StatusCode, kind: &str, body: impl Into<Bytes>) -> Response<Body> {
    Response::builder()
        .status(status)
        .header("content-type", kind)
        .header("cache-control", "no-store")
        .header("referrer-policy", "no-referrer")
        .header("x-content-type-options", "nosniff")
        .body(
            Full::new(body.into())
                .map_err(|e| match e {})
                .boxed_unsync(),
        )
        .unwrap()
}
fn json_reply(status: StatusCode, v: Value) -> Response<Body> {
    reply(status, "application/json", v.to_string())
}
/// Constant-time comparison, so the token can't be guessed a byte at a time.
fn same(a: &str, b: &str) -> bool {
    a.len() == b.len()
        && a.bytes()
            .zip(b.bytes())
            .fold(0u8, |acc, (x, y)| acc | (x ^ y))
            == 0
}
fn authorized(req: &Request<Incoming>, token: &str) -> bool {
    req.headers()
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .is_some_and(|v| same(v.trim(), token))
}

/// Which actions the phone may send, and what each must carry.
pub fn action(path: &str, body: &Value) -> Result<Value, &'static str> {
    let thread = body
        .get("thread")
        .and_then(Value::as_str)
        .filter(|v| !v.is_empty() && v.len() <= 100)
        .ok_or("Missing session.")?;
    match path {
        "/api/send" => {
            let text = body
                .get("text")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|v| !v.is_empty())
                .ok_or("Type a message.")?;
            if text.len() > 20_000 {
                return Err("That message is too long.");
            }
            Ok(json!({"kind":"send","thread":thread,"text":text}))
        }
        "/api/decide" => {
            let request = body
                .get("request")
                .and_then(Value::as_str)
                .filter(|v| !v.is_empty() && v.len() <= 200)
                .ok_or("Missing request.")?;
            let allow = body
                .get("allow")
                .and_then(Value::as_bool)
                .ok_or("Missing choice.")?;
            Ok(json!({"kind":"decide","thread":thread,"request":request,"allow":allow}))
        }
        "/api/stop" => Ok(json!({"kind":"stop","thread":thread})),
        _ => Err("Unknown action."),
    }
}

async fn handle(req: Request<Incoming>, s: Arc<Shared>) -> Result<Response<Body>, Infallible> {
    let path = req.uri().path().to_string();
    if req.method() == Method::GET && (path == "/" || path == "/index.html") {
        return Ok(reply(StatusCode::OK, "text/html; charset=utf-8", PAGE));
    }
    if req.method() == Method::GET && path == "/manifest.webmanifest" {
        return Ok(reply(
            StatusCode::OK,
            "application/manifest+json",
            json!({"name":"Ditto","short_name":"Ditto","display":"standalone","background_color":"#262624","theme_color":"#262624","start_url":"/"}).to_string(),
        ));
    }
    if !path.starts_with("/api/") {
        return Ok(reply(StatusCode::NOT_FOUND, "text/plain", "Not found"));
    }
    if !authorized(&req, &s.token) {
        return Ok(json_reply(
            StatusCode::UNAUTHORIZED,
            json!({"error":"This pairing link has expired. Scan the new code in Ditto."}),
        ));
    }
    match (req.method().clone(), path.as_str()) {
        (Method::GET, "/api/state") => Ok(reply(
            StatusCode::OK,
            "application/json",
            s.snapshot.borrow().clone(),
        )),
        (Method::GET, "/api/events") => {
            // Server-sent events: the current state now, then every change.
            let rx = s.snapshot.subscribe();
            let guard = Connected::new(s.clone());
            let events = stream::unfold((rx, true, guard), |(mut rx, first, guard)| async move {
                if !first && rx.changed().await.is_err() {
                    return None;
                }
                let data = rx.borrow_and_update().clone();
                let frame = Frame::data(Bytes::from(format!("data: {data}\n\n")));
                Some((
                    Ok::<_, Box<dyn Error + Send + Sync>>(frame),
                    (rx, false, guard),
                ))
            });
            Ok(Response::builder()
                .header("content-type", "text/event-stream")
                .header("cache-control", "no-store")
                .header("x-accel-buffering", "no")
                .body(StreamBody::new(events).boxed_unsync())
                .unwrap())
        }
        (Method::POST, p) => {
            let body = match Limited::new(req.into_body(), 64 * 1024).collect().await {
                Ok(b) => b.to_bytes(),
                Err(_) => {
                    return Ok(json_reply(
                        StatusCode::PAYLOAD_TOO_LARGE,
                        json!({"error":"Too large."}),
                    ))
                }
            };
            let value: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
            match action(p, &value) {
                Ok(a) => {
                    if let Some(app) = &s.app {
                        let _ = app.emit("remote-action", a);
                    }
                    Ok(json_reply(StatusCode::OK, json!({"ok":true})))
                }
                Err(e) => Ok(json_reply(StatusCode::BAD_REQUEST, json!({"error":e}))),
            }
        }
        _ => Ok(reply(StatusCode::NOT_FOUND, "text/plain", "Not found")),
    }
}

/// Counts phones following along, and tells the desktop when that changes.
struct Connected(Arc<Shared>);
impl Connected {
    fn new(s: Arc<Shared>) -> Self {
        let n = s.clients.fetch_add(1, Ordering::SeqCst) + 1;
        if let Some(app) = &s.app {
            let _ = app.emit("remote-clients", n);
        }
        Connected(s)
    }
}
impl Drop for Connected {
    fn drop(&mut self) {
        let n = self
            .0
            .clients
            .fetch_sub(1, Ordering::SeqCst)
            .saturating_sub(1);
        if let Some(app) = &self.0.app {
            let _ = app.emit("remote-clients", n);
        }
    }
}

/// The machine's IP addresses, by interface name, for interfaces that are up.
#[cfg(unix)]
fn addresses() -> Vec<(String, std::net::IpAddr)> {
    use nix::net::if_::InterfaceFlags;
    let Ok(list) = nix::ifaddrs::getifaddrs() else {
        return Vec::new();
    };
    list.filter(|i| i.flags.contains(InterfaceFlags::IFF_UP))
        .filter_map(|i| {
            let a = i.address?;
            let ip: std::net::IpAddr = if let Some(v4) = a.as_sockaddr_in() {
                v4.ip().into()
            } else {
                a.as_sockaddr_in6()?.ip().into()
            };
            Some((i.interface_name, ip))
        })
        .collect()
}

#[cfg(target_os = "windows")]
fn addresses() -> Vec<(String, std::net::IpAddr)> {
    // Probe local interface selection across private LAN targets (works without an external route)
    // and global targets, plus loopback.
    let mut out = vec![(
        "Loopback".to_string(),
        std::net::IpAddr::V4(std::net::Ipv4Addr::LOCALHOST),
    )];
    for target in [
        "192.168.0.1:80",
        "10.0.0.1:80",
        "172.16.0.1:80",
        "8.8.8.8:80",
    ] {
        if let Ok(sock) = std::net::UdpSocket::bind("0.0.0.0:0") {
            if sock.connect(target).is_ok() {
                if let Ok(addr) = sock.local_addr() {
                    if !out.iter().any(|(_, ip)| *ip == addr.ip()) {
                        out.push(("en-probe".to_string(), addr.ip()));
                    }
                }
            }
        }
    }
    if let Ok(sock) = std::net::UdpSocket::bind("[::]:0") {
        if sock.connect("[2001:4860:4860::8888]:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                out.push(("en-probe".to_string(), addr.ip()));
            }
        }
    }
    out
}

#[cfg(not(any(unix, target_os = "windows")))]
fn addresses() -> Vec<(String, std::net::IpAddr)> {
    Vec::new()
}

/// Where a phone on the same network can reach this Mac: a private IPv4
/// address on Wi-Fi or Ethernet when there is one, otherwise the Bonjour
/// name, which also works on IPv6-only networks (phone hotspots, some
/// carriers), where the Mac's only IPv4 address is a translated 192.0.0.x
/// that nothing else can reach.
pub fn pick_host(addrs: &[(String, std::net::IpAddr)], bonjour: Option<&str>) -> String {
    let usable = |ip: &std::net::Ipv4Addr| {
        let [a, b, ..] = ip.octets();
        ip.is_private() && !(a == 192 && b == 0)
    };
    let v4 = |prefer: fn(&str) -> bool| {
        addrs.iter().find_map(|(name, ip)| match ip {
            std::net::IpAddr::V4(v) if prefer(name) && usable(v) => Some(v.to_string()),
            _ => None,
        })
    };
    v4(|n| n.starts_with("en"))
        .or_else(|| v4(|n| n.starts_with("bridge")))
        .or_else(|| {
            bonjour
                .filter(|b| !b.is_empty())
                .map(|b| format!("{b}.local"))
        })
        .or_else(|| v4(|_| true))
        .or_else(|| {
            addrs.iter().find_map(|(_, ip)| match ip {
                std::net::IpAddr::V6(v) if !v.is_loopback() && !v.is_unicast_link_local() => {
                    Some(format!("[{v}]"))
                }
                _ => None,
            })
        })
        .unwrap_or_else(|| "127.0.0.1".into())
}
fn bonjour_name() -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        let out = std::process::Command::new("/usr/sbin/scutil")
            .args(["--get", "LocalHostName"])
            .output()
            .ok()?;
        let name = String::from_utf8_lossy(&out.stdout).trim().to_string();
        (out.status.success()
            && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
            && !name.is_empty())
        .then_some(name)
    }
    #[cfg(target_os = "windows")]
    {
        let name = std::env::var("COMPUTERNAME").ok()?;
        let name = name.trim().to_string();
        (name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') && !name.is_empty())
            .then_some(name)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        None
    }
}

fn qr_svg(text: &str) -> Result<String, String> {
    let code = qrcode::QrCode::new(text.as_bytes()).map_err(|e| e.to_string())?;
    Ok(code
        .render::<qrcode::render::svg::Color>()
        .min_dimensions(200, 200)
        .quiet_zone(true)
        .dark_color(qrcode::render::svg::Color("#1f1e1d"))
        .light_color(qrcode::render::svg::Color("#ffffff"))
        .build())
}

#[cfg(target_os = "windows")]
fn bind_dual_stack_v6(port: u16) -> std::io::Result<TcpListener> {
    use std::os::windows::io::FromRawSocket;
    #[repr(C)]
    struct SockAddrIn6 {
        sin6_family: u16,
        sin6_port: u16,
        sin6_flowinfo: u32,
        sin6_addr: [u8; 16],
        sin6_scope_id: u32,
    }
    #[link(name = "ws2_32")]
    unsafe extern "system" {
        fn WSAStartup(version: u16, lp_wsa_data: *mut [u8; 512]) -> i32;
        fn socket(af: i32, ty: i32, proto: i32) -> usize;
        fn setsockopt(s: usize, level: i32, optname: i32, optval: *const u8, optlen: i32) -> i32;
        fn bind(s: usize, name: *const SockAddrIn6, namelen: i32) -> i32;
        fn listen(s: usize, backlog: i32) -> i32;
        fn closesocket(s: usize) -> i32;
    }
    const AF_INET6: i32 = 23;
    const SOCK_STREAM: i32 = 1;
    const IPPROTO_TCP: i32 = 6;
    const IPPROTO_IPV6: i32 = 41;
    const IPV6_V6ONLY: i32 = 27;
    const INVALID_SOCKET: usize = !0usize;

    let mut wsa = [0u8; 512];
    unsafe {
        WSAStartup(0x0202, &mut wsa);
    }
    let s = unsafe { socket(AF_INET6, SOCK_STREAM, IPPROTO_TCP) };
    if s == INVALID_SOCKET {
        return Err(std::io::Error::last_os_error());
    }
    let zero: i32 = 0;
    if unsafe {
        setsockopt(
            s,
            IPPROTO_IPV6,
            IPV6_V6ONLY,
            (&raw const zero).cast(),
            std::mem::size_of::<i32>() as i32,
        )
    } != 0
    {
        let err = std::io::Error::last_os_error();
        unsafe {
            closesocket(s);
        }
        return Err(err);
    }
    let addr = SockAddrIn6 {
        sin6_family: AF_INET6 as u16,
        sin6_port: port.to_be(),
        sin6_flowinfo: 0,
        sin6_addr: [0u8; 16],
        sin6_scope_id: 0,
    };
    if unsafe {
        bind(
            s,
            &raw const addr,
            std::mem::size_of::<SockAddrIn6>() as i32,
        )
    } != 0
        || unsafe { listen(s, 128) } != 0
    {
        let err = std::io::Error::last_os_error();
        unsafe {
            closesocket(s);
        }
        return Err(err);
    }
    let std_listener = unsafe { std::net::TcpListener::from_raw_socket(s as u64) };
    std_listener.set_nonblocking(true)?;
    TcpListener::from_std(std_listener)
}

async fn start_server(app: Option<AppHandle>, bind: &str) -> Result<Server, String> {
    #[cfg(target_os = "windows")]
    let listener = if bind == "::" {
        match bind_dual_stack_v6(PORT) {
            Ok(l) => l,
            Err(_) => bind_dual_stack_v6(0).map_err(|e| e.to_string())?,
        }
    } else {
        match TcpListener::bind((bind, PORT)).await {
            Ok(l) => l,
            Err(_) => TcpListener::bind((bind, 0))
                .await
                .map_err(|e| e.to_string())?,
        }
    };
    #[cfg(not(target_os = "windows"))]
    let listener = match TcpListener::bind((bind, PORT)).await {
        Ok(l) => l,
        Err(_) => TcpListener::bind((bind, 0))
            .await
            .map_err(|e| e.to_string())?,
    };
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let token = Uuid::new_v4().simple().to_string();
    let (snapshot, _) = watch::channel(json!({"sessions":[]}).to_string());
    let shared = Arc::new(Shared {
        token: token.clone(),
        snapshot,
        clients: AtomicUsize::new(0),
        app,
    });
    let stop = CancellationToken::new();
    let (cancel, s) = (stop.clone(), shared.clone());
    tokio::spawn(async move {
        loop {
            let sock = tokio::select! {
                _ = cancel.cancelled() => break,
                r = listener.accept() => match r { Ok((sock, _)) => sock, Err(_) => continue },
            };
            let (s, cancel) = (s.clone(), cancel.clone());
            tokio::spawn(async move {
                let service = service_fn(move |req| handle(req, s.clone()));
                let conn = hyper::server::conn::http1::Builder::new()
                    .serve_connection(TokioIo::new(sock), service);
                tokio::select! { _ = conn => {}, _ = cancel.cancelled() => {} }
            });
        }
    });
    let host = if bind == "127.0.0.1" {
        bind.to_string()
    } else {
        pick_host(&addresses(), bonjour_name().as_deref())
    };
    let url = format!("http://{host}:{port}/#t={token}");
    let qr = qr_svg(&url)?;
    Ok(Server {
        shared,
        stop,
        info: Pairing {
            url,
            host,
            port,
            qr,
        },
    })
}

/// Start serving (or return the running server's pairing). `fresh` makes a new
/// pairing link, which signs out every phone that had the old one.
#[tauri::command]
pub async fn remote_start(
    app: AppHandle,
    state: tauri::State<'_, RemoteState>,
    fresh: bool,
) -> Result<Pairing, String> {
    {
        let mut slot = state.0.lock().unwrap();
        if let Some(s) = slot.as_ref() {
            if !fresh {
                return Ok(s.info.clone());
            }
            s.stop.cancel();
            *slot = None;
        }
    }
    let server = start_server(Some(app), "::").await?;
    let info = server.info.clone();
    *state.0.lock().unwrap() = Some(server);
    Ok(info)
}
#[tauri::command]
pub fn remote_stop(state: tauri::State<'_, RemoteState>) {
    if let Some(s) = state.0.lock().unwrap().take() {
        s.stop.cancel();
    }
}
/// The desktop's latest view of the shared sessions.
#[tauri::command]
pub fn remote_publish(
    state: tauri::State<'_, RemoteState>,
    snapshot: String,
) -> Result<(), String> {
    if snapshot.len() > 4_000_000 {
        return Err("Too much to share at once.".into());
    }
    if let Some(s) = state.0.lock().unwrap().as_ref() {
        s.shared.snapshot.send_replace(snapshot);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    async fn get(url: &str, token: Option<&str>) -> (u16, String) {
        let mut req = reqwest::Client::new().get(url);
        if let Some(t) = token {
            req = req.bearer_auth(t);
        }
        let r = req.send().await.unwrap();
        (r.status().as_u16(), r.text().await.unwrap())
    }
    #[tokio::test]
    async fn api_needs_the_pairing_token_and_the_page_holds_none() {
        let s = start_server(None, "127.0.0.1").await.unwrap();
        let base = format!("http://127.0.0.1:{}", s.info.port);
        let token = s.shared.token.clone();
        assert!(s.info.url.ends_with(&format!("/#t={token}")));
        assert!(s.info.qr.starts_with("<?xml") || s.info.qr.contains("<svg"));
        let (status, page) = get(&format!("{base}/"), None).await;
        assert_eq!(status, 200);
        assert!(!page.contains(&token));
        assert_eq!(get(&format!("{base}/api/state"), None).await.0, 401);
        assert_eq!(
            get(&format!("{base}/api/state"), Some("wrong")).await.0,
            401
        );
        s.shared
            .snapshot
            .send_replace(r#"{"sessions":[{"id":"a"}]}"#.into());
        assert_eq!(
            get(&format!("{base}/api/state"), Some(&token)).await,
            (200, r#"{"sessions":[{"id":"a"}]}"#.into())
        );
        // A POST without the token does nothing.
        let r = reqwest::Client::new()
            .post(format!("{base}/api/send"))
            .body(r#"{"thread":"a","text":"hi"}"#)
            .send()
            .await
            .unwrap();
        assert_eq!(r.status().as_u16(), 401);
        let r = reqwest::Client::new()
            .post(format!("{base}/api/send"))
            .bearer_auth(&token)
            .body(r#"{"thread":"a","text":"hi"}"#)
            .send()
            .await
            .unwrap();
        assert_eq!(r.status().as_u16(), 200);
        s.stop.cancel();
    }
    #[test]
    fn phones_get_an_address_they_can_reach() {
        use std::net::IpAddr;
        let a = |n: &str, ip: &str| (n.to_string(), ip.parse::<IpAddr>().unwrap());
        // Home Wi-Fi: its private address, not a VPN's.
        let home = [
            a("lo0", "127.0.0.1"),
            a("utun3", "10.8.0.2"),
            a("en0", "192.168.1.20"),
        ];
        assert_eq!(pick_host(&home, Some("Mac")), "192.168.1.20");
        // An IPv6-only network (a phone hotspot): the 192.0.0.2 address is translated, so use Bonjour.
        let hotspot = [
            a("lo0", "127.0.0.1"),
            a("en0", "192.0.0.2"),
            a("en0", "2409:40e5:2053:d71b::1"),
        ];
        assert_eq!(
            pick_host(&hotspot, Some("Ada-MacBook")),
            "Ada-MacBook.local"
        );
        // No Bonjour name either: any private address beats nothing.
        assert_eq!(pick_host(&[a("utun3", "10.8.0.2")], None), "10.8.0.2");
        assert_eq!(pick_host(&[], None), "127.0.0.1");
        // The real interface list reads without crashing and includes loopback.
        assert!(addresses().iter().any(|(_, ip)| ip.is_loopback()));
    }
    #[tokio::test]
    async fn serves_ipv4_and_ipv6_from_one_listener() {
        let s = start_server(None, "::").await.unwrap();
        let port = s.info.port;
        for host in ["127.0.0.1", "[::1]"] {
            assert_eq!(
                get(&format!("http://{host}:{port}/"), None).await.0,
                200,
                "{host}"
            );
        }
        s.stop.cancel();
    }
    #[test]
    fn actions_are_checked() {
        assert_eq!(
            action("/api/send", &json!({"thread":"t","text":"  hi "})).unwrap(),
            json!({"kind":"send","thread":"t","text":"hi"})
        );
        assert!(action("/api/send", &json!({"thread":"t","text":"  "})).is_err());
        assert!(action("/api/send", &json!({"text":"hi"})).is_err());
        assert_eq!(
            action(
                "/api/decide",
                &json!({"thread":"t","request":"r","allow":false})
            )
            .unwrap(),
            json!({"kind":"decide","thread":"t","request":"r","allow":false})
        );
        assert!(action("/api/decide", &json!({"thread":"t","request":"r"})).is_err());
        assert_eq!(
            action("/api/stop", &json!({"thread":"t"})).unwrap(),
            json!({"kind":"stop","thread":"t"})
        );
        assert!(action("/api/rm", &json!({"thread":"t"})).is_err());
        assert!(same("abc", "abc") && !same("abc", "abd") && !same("abc", "ab"));
    }
}
