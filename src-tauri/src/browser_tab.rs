//! Add context → Current browser tab: the page you have open in Chrome (or
//! another Chromium browser, or Safari) as an attachment. The text comes from
//! the browser itself when it allows JavaScript from Apple Events, so signed-in
//! pages read as you see them; otherwise Ditto fetches the public page.
use std::time::Duration;

type Result<T> = std::result::Result<T, String>;

/// Browsers in the order they're tried, and whether they script like Chrome.
#[cfg(target_os = "macos")]
const BROWSERS: &[(&str, bool)] = &[
    ("Google Chrome", true),
    ("Arc", true),
    ("Brave Browser", true),
    ("Microsoft Edge", true),
    ("Safari", false),
];
#[cfg(target_os = "macos")]
const MAX_TEXT: usize = 200_000;

#[derive(serde::Serialize)]
pub struct Tab {
    browser: String,
    title: String,
    url: String,
    text: String,
    /// "browser" when the text came from the open page, "fetched" when Ditto downloaded it.
    source: &'static str,
}

#[cfg(target_os = "macos")]
fn osascript(script: &str) -> Option<String> {
    let out = std::process::Command::new("/usr/bin/osascript")
        .args(["-e", script])
        .output()
        .ok()?;
    out.status.success().then(|| {
        String::from_utf8_lossy(&out.stdout)
            .trim_end_matches('\n')
            .to_string()
    })
}

/// Title and URL of the browser's front tab, if it's running with a window.
#[cfg(target_os = "macos")]
fn front_tab(name: &str, chromium: bool) -> Option<(String, String)> {
    let running = osascript(&format!("application \"{name}\" is running"))?;
    if running != "true" {
        return None;
    }
    let script = if chromium {
        format!("tell application \"{name}\" to tell active tab of front window to return (URL & linefeed & title)")
    } else {
        format!(
            "tell application \"{name}\" to tell front document to return (URL & linefeed & name)"
        )
    };
    let out = osascript(&script)?;
    let (url, title) = out.split_once('\n')?;
    Some((url.to_string(), title.to_string()))
}

#[cfg(target_os = "macos")]
fn page_text(name: &str, chromium: bool) -> Option<String> {
    let js = "document.body ? document.body.innerText : ''";
    let script = if chromium {
        format!("tell application \"{name}\" to tell active tab of front window to execute javascript \"{js}\"")
    } else {
        format!("tell application \"{name}\" to do JavaScript \"{js}\" in front document")
    };
    osascript(&script).filter(|t| !t.trim().is_empty())
}

/// Readable text from HTML: no scripts, styles or tags, common entities decoded.
pub fn html_text(html: &str) -> String {
    let mut out = String::with_capacity(html.len() / 3);
    let lower = html.to_ascii_lowercase();
    let mut i = 0;
    while i < html.len() {
        if lower[i..].starts_with("<script")
            || lower[i..].starts_with("<style")
            || lower[i..].starts_with("<noscript")
        {
            let tag = if lower[i..].starts_with("<script") {
                "</script"
            } else if lower[i..].starts_with("<style") {
                "</style"
            } else {
                "</noscript"
            };
            i = lower[i..]
                .find(tag)
                .map_or(html.len(), |e| i + e + tag.len());
            i = lower[i..].find('>').map_or(html.len(), |e| i + e + 1);
            continue;
        }
        if html[i..].starts_with('<') {
            let end = html[i..].find('>').map_or(html.len(), |e| i + e + 1);
            let tag = &lower[i..end];
            if [
                "<br", "<p", "</p", "<div", "</div", "<li", "<h", "</h", "<tr",
            ]
            .iter()
            .any(|t| tag.starts_with(t))
            {
                out.push('\n');
            }
            i = end;
            continue;
        }
        let ch = html[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    let decoded = out
        .replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&amp;", "&");
    decoded
        .lines()
        .map(|l| l.split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
async fn fetch(url: &str) -> Result<String> {
    let parsed = url::Url::parse(url).map_err(|e| e.to_string())?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Only web pages can be added.".into());
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;
    let response = client
        .get(parsed)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| format!("Couldn't load the page: {e}"))?;
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;
    let html = String::from_utf8_lossy(&bytes[..bytes.len().min(3_000_000)]);
    Ok(html_text(&html))
}

/// The front tab of the first running browser, with its text.
#[tauri::command]
pub async fn browser_tab() -> Result<Tab> {
    #[cfg(target_os = "macos")]
    {
        let found = tauri::async_runtime::spawn_blocking(|| {
            BROWSERS.iter().find_map(|(name, chromium)| {
                front_tab(name, *chromium)
                    .map(|(url, title)| (name.to_string(), *chromium, url, title))
            })
        })
        .await
        .map_err(|e| e.to_string())?;
        let Some((browser, chromium, url, title)) = found else {
            return Err("Open a page in Chrome or Safari first.".into());
        };
        let name = browser.clone();
        let live = tauri::async_runtime::spawn_blocking(move || page_text(&name, chromium))
            .await
            .map_err(|e| e.to_string())?;
        let (text, source) = match live {
            Some(t) => (t, "browser"),
            None => (fetch(&url).await?, "fetched"),
        };
        Ok(Tab {
            browser,
            title,
            url,
            text: text.chars().take(MAX_TEXT).collect(),
            source,
        })
    }
    #[cfg(not(target_os = "macos"))]
    {
        Err("Current browser tab capture is available on macOS. Paste the page URL instead.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::html_text;

    #[test]
    fn strips_scripts_styles_and_tags() {
        let html = "<html><head><style>p{color:red}</style><script>alert('x')</script></head>\
            <body><h1>Title</h1><p>Fish &amp; chips&nbsp;now</p><SCRIPT type=x>bad()</SCRIPT><li>One</li></body></html>";
        assert_eq!(html_text(html), "Title\nFish & chips now\nOne");
    }

    #[test]
    fn survives_unclosed_markup() {
        assert_eq!(html_text("text <b"), "text");
        assert_eq!(html_text("<script>never closed"), "");
        assert_eq!(html_text("café <i>ok</i>"), "café ok");
    }
}
