//! Live previews for HTML and SVG artifacts. Each preview is served from its own
//! `ditto-preview:` origin with a strict CSP: scripts and styles inside the page
//! run, but it cannot load anything from the network or reach the app.
use std::{
    collections::VecDeque,
    sync::{Mutex, OnceLock},
};
use tauri::http::{Request, Response};

const KEEP: usize = 24;
pub const CSP: &str = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'";

fn pages() -> &'static Mutex<VecDeque<(String, String)>> {
    static PAGES: OnceLock<Mutex<VecDeque<(String, String)>>> = OnceLock::new();
    PAGES.get_or_init(Default::default)
}

/// Stores a page and returns its id; only the most recent few are kept.
pub fn store(html: String) -> String {
    let id = uuid::Uuid::new_v4().simple().to_string();
    let mut pages = pages().lock().unwrap();
    pages.push_back((id.clone(), html));
    while pages.len() > KEEP {
        pages.pop_front();
    }
    id
}

/// The preview's id; the page loads at ditto-preview://localhost/<id>.
#[tauri::command]
pub fn preview_html(html: String) -> Result<String, String> {
    if html.len() > 5_000_000 {
        return Err("This artifact is too large to preview.".into());
    }
    Ok(store(html))
}

pub fn serve(request: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let id = request.uri().path().trim_start_matches('/').to_string();
    let page = pages()
        .lock()
        .unwrap()
        .iter()
        .find(|(k, _)| *k == id)
        .map(|(_, v)| v.clone());
    let builder = Response::builder()
        .header("Content-Security-Policy", CSP)
        .header("X-Content-Type-Options", "nosniff")
        .header("Cache-Control", "no-store");
    match page {
        Some(html) => builder
            .status(200)
            .header("Content-Type", "text/html; charset=utf-8")
            .body(html.into_bytes()),
        None => builder.status(404).body(Vec::new()),
    }
    .unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn get(id: &str) -> Response<Vec<u8>> {
        serve(
            Request::builder()
                .uri(format!("ditto-preview://localhost/{id}"))
                .body(Vec::new())
                .unwrap(),
        )
    }

    #[test]
    fn serves_recent_pages_with_a_locked_down_policy() {
        let id = preview_html("<h1>Hi</h1>".into()).unwrap();
        let r = get(&id);
        assert_eq!(r.status(), 200);
        assert_eq!(r.body(), b"<h1>Hi</h1>");
        let csp = r.headers()["Content-Security-Policy"].to_str().unwrap();
        assert!(csp.starts_with("default-src 'none'"));
        assert!(!csp.contains("connect-src"));
        assert_eq!(get("missing").status(), 404);
        // Only the most recent pages are kept.
        let first = store("old".into());
        for _ in 0..KEEP {
            store("new".into());
        }
        assert_eq!(get(&first).status(), 404);
    }
}
