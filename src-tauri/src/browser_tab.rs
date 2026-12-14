//! Add context → Current browser tab: the page you have open in Chrome (or
//! another Chromium browser, or Safari) as an attachment. The text comes from
//! the browser itself when it allows JavaScript from Apple Events, so signed-in
//! pages read as you see them; otherwise Ditto fetches the public page.
//!
//! On Windows there's no Apple Events: Ditto finds the most recent Chrome,
//! Edge, Brave, Vivaldi or Firefox window, takes the page title from its window
//! title and the address from its address bar (UI Automation), then fetches
//! the public page. Without an address it attaches the title alone.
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
#[cfg(any(target_os = "macos", target_os = "windows"))]
const MAX_TEXT: usize = 200_000;

#[derive(serde::Serialize)]
pub struct Tab {
    browser: String,
    title: String,
    url: String,
    text: String,
    /// "browser" when the text came from the open page, "fetched" when Ditto
    /// downloaded it, "title" when only the title (and maybe address) is known.
    source: &'static str,
    /// What to tell you instead of the usual message, when there is something to say.
    #[serde(skip_serializing_if = "Option::is_none")]
    note: Option<String>,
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

/// The browser a Windows program is, by its file name.
#[cfg(any(target_os = "windows", test))]
fn browser_name(exe: &str) -> Option<&'static str> {
    Some(match exe {
        "chrome.exe" => "Google Chrome",
        "msedge.exe" => "Microsoft Edge",
        "brave.exe" => "Brave",
        "vivaldi.exe" => "Vivaldi",
        "firefox.exe" => "Firefox",
        _ => return None,
    })
}

/// The page title in a Windows browser's window title, which ends with the
/// browser's name (and in Edge, the profile and how many other tabs are open).
#[cfg(any(target_os = "windows", test))]
fn page_title(window: &str) -> String {
    const SUFFIXES: &[&str] = &[
        " - Google Chrome",
        " - Microsoft\u{200b} Edge",
        " - Microsoft Edge",
        " - Brave",
        " - Vivaldi",
        " \u{2014} Mozilla Firefox Private Browsing",
        " - Mozilla Firefox Private Browsing",
        " \u{2014} Mozilla Firefox",
        " - Mozilla Firefox",
        " \u{2014} Firefox Developer Edition",
        " \u{2014} Firefox Nightly",
    ];
    let mut title = window.trim_end();
    if let Some(rest) = SUFFIXES.iter().find_map(|s| title.strip_suffix(s)) {
        title = rest;
    }
    // Edge adds the other tabs and the profile: "Page and 3 more pages - Work".
    if let Some(at) = title.rfind(" and ") {
        let tail = &title[at + 5..];
        let digits = tail.chars().take_while(char::is_ascii_digit).count();
        if digits > 0
            && (tail[digits..].starts_with(" more page") || tail[digits..].starts_with(" more tab"))
        {
            title = &title[..at];
        }
    }
    title.trim().to_string()
}

/// A web address from a browser's address bar, which usually hides "https://".
/// Text that isn't an address (a half-typed search) gives None.
#[cfg(any(target_os = "windows", test))]
fn address_url(value: &str) -> Option<String> {
    let value = value.trim();
    if value.is_empty() || value.chars().any(char::is_whitespace) {
        return None;
    }
    if value.contains("://") || value.starts_with("about:") {
        return url::Url::parse(value).ok().map(String::from);
    }
    let host = value.split(['/', '?', '#']).next()?;
    let name = host.rsplit_once(':').map_or(host, |(name, port)| {
        if port.chars().all(|c| c.is_ascii_digit()) {
            name
        } else {
            host
        }
    });
    let local = matches!(name, "localhost" | "127.0.0.1" | "[::1]");
    if !local && !(name.contains('.') && !name.starts_with('.') && !name.ends_with('.')) {
        return None;
    }
    let scheme = if local { "http" } else { "https" };
    url::Url::parse(&format!("{scheme}://{value}"))
        .ok()
        .map(String::from)
}

/// The front window of the most recently used browser: its name, page title
/// and, when its address bar can be read, the page's address.
#[cfg(target_os = "windows")]
fn windows_front_tab() -> Option<(&'static str, String, Option<String>)> {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindow, GetWindowLongW, GetWindowTextW, IsWindowVisible, GWL_EXSTYLE,
        GW_OWNER, WS_EX_TOOLWINDOW,
    };

    // EnumWindows goes from the top of the stack down, so the first browser
    // window it meets is the one you used last.
    unsafe extern "system" fn each(hwnd: HWND, found: LPARAM) -> BOOL {
        let found = unsafe { &mut *(found.0 as *mut Option<(HWND, &'static str, String)>) };
        let visible = unsafe { IsWindowVisible(hwnd) }.as_bool();
        let owned = unsafe { GetWindow(hwnd, GW_OWNER) }.is_ok_and(|o| !o.is_invalid());
        let tool = (unsafe { GetWindowLongW(hwnd, GWL_EXSTYLE) } as u32 & WS_EX_TOOLWINDOW.0) != 0;
        if !visible || owned || tool {
            return true.into();
        }
        let mut buf = [0u16; 512];
        let len = unsafe { GetWindowTextW(hwnd, &mut buf) }.max(0) as usize;
        if len == 0 {
            return true.into();
        }
        let Some(browser) = crate::win::window_exe(hwnd).and_then(|exe| browser_name(&exe)) else {
            return true.into();
        };
        *found = Some((hwnd, browser, String::from_utf16_lossy(&buf[..len])));
        false.into()
    }

    let mut found: Option<(HWND, &'static str, String)> = None;
    // Stopping early makes EnumWindows report an error; `found` says what happened.
    let _ = unsafe { EnumWindows(Some(each), LPARAM(&mut found as *mut _ as isize)) };
    let (hwnd, browser, window) = found?;
    let title = Some(page_title(&window))
        .filter(|t| !t.is_empty())
        .unwrap_or_else(|| browser.to_string());
    let url = address_bar(hwnd).and_then(|v| address_url(&v));
    Some((browser, title, url))
}

/// The text in a browser window's address bar: the first edit box in its
/// UI Automation tree. Chromium builds that tree on first request, so a
/// second try follows a short pause.
#[cfg(target_os = "windows")]
fn address_bar(hwnd: windows::Win32::Foundation::HWND) -> Option<String> {
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
        COINIT_MULTITHREADED,
    };
    use windows::Win32::System::Variant::{VARIANT, VT_I4};
    use windows::Win32::UI::Accessibility::{
        CUIAutomation, IUIAutomation, IUIAutomationValuePattern, TreeScope_Descendants,
        UIA_ControlTypePropertyId, UIA_EditControlTypeId, UIA_ValuePatternId,
    };

    let inited = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok();
    let value = (|| {
        let uia: IUIAutomation =
            unsafe { CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER) }.ok()?;
        let window = unsafe { uia.ElementFromHandle(hwnd) }.ok()?;
        let mut edit = VARIANT::default();
        unsafe {
            (*edit.Anonymous.Anonymous).vt = VT_I4;
            (*edit.Anonymous.Anonymous).Anonymous.lVal = UIA_EditControlTypeId.0;
        }
        let is_edit =
            unsafe { uia.CreatePropertyCondition(UIA_ControlTypePropertyId, &edit) }.ok()?;
        for attempt in 0..2 {
            if attempt > 0 {
                std::thread::sleep(std::time::Duration::from_millis(300));
            }
            let Ok(field) = (unsafe { window.FindFirst(TreeScope_Descendants, &is_edit) }) else {
                continue;
            };
            let value = unsafe {
                field
                    .GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId)
                    .and_then(|p| p.CurrentValue())
            };
            if let Ok(v) = value {
                return Some(v.to_string());
            }
        }
        None
    })();
    if inited {
        unsafe { CoUninitialize() };
    }
    value
}

#[cfg_attr(not(any(target_os = "macos", target_os = "windows")), allow(dead_code))]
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
            note: None,
        })
    }
    #[cfg(target_os = "windows")]
    {
        let found = tauri::async_runtime::spawn_blocking(windows_front_tab)
            .await
            .map_err(|e| e.to_string())?;
        let Some((browser, title, url)) = found else {
            return Err("Open a page in Chrome, Edge, Brave or Firefox first.".into());
        };
        let fetched = match url.as_deref() {
            Some(u) if u.starts_with("http://") || u.starts_with("https://") => {
                Some(fetch(u).await)
            }
            _ => None,
        };
        let (text, source, note) = match fetched {
            Some(Ok(text)) => (
                text,
                "fetched",
                format!(
                    "Added \"{title}\" by loading it again. Pages that need you to sign in may read differently from what you see in {browser}."
                ),
            ),
            Some(Err(e)) => (
                String::new(),
                "title",
                format!("Added the title and address of \"{title}\" only. {e}"),
            ),
            None if url.is_some() => (
                String::new(),
                "title",
                format!("Added the title and address of \"{title}\" only: Ditto can only load web pages."),
            ),
            None => (
                String::new(),
                "title",
                format!("Added \"{title}\" by its title only: Ditto couldn't read {browser}'s address bar. Paste the address to add the page."),
            ),
        };
        Ok(Tab {
            browser: browser.to_string(),
            title,
            url: url.unwrap_or_default(),
            text: text.chars().take(MAX_TEXT).collect(),
            source,
            note: Some(note),
        })
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Err("Current browser tab capture is available on macOS and Windows. Paste the page URL instead.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::{address_url, browser_name, html_text, page_title};

    #[test]
    fn windows_browsers_by_program() {
        assert_eq!(browser_name("chrome.exe"), Some("Google Chrome"));
        assert_eq!(browser_name("msedge.exe"), Some("Microsoft Edge"));
        assert_eq!(browser_name("firefox.exe"), Some("Firefox"));
        // Edge's web view hosts other apps, Ditto included.
        assert_eq!(browser_name("msedgewebview2.exe"), None);
        assert_eq!(browser_name("explorer.exe"), None);
    }

    #[test]
    fn page_titles_lose_the_browser_name() {
        assert_eq!(page_title("Release notes - Google Chrome"), "Release notes");
        assert_eq!(page_title("Docs - Microsoft\u{200b} Edge"), "Docs");
        assert_eq!(
            page_title("Inbox - Mail and 3 more pages - Work - Microsoft\u{200b} Edge"),
            "Inbox - Mail"
        );
        assert_eq!(
            page_title("One and 1 more page - Personal - Microsoft Edge"),
            "One"
        );
        assert_eq!(page_title("MDN \u{2014} Mozilla Firefox"), "MDN");
        assert_eq!(page_title("Search - Brave"), "Search");
        // A title that merely mentions pages keeps them.
        assert_eq!(page_title("Cats and dogs - Google Chrome"), "Cats and dogs");
        assert_eq!(
            page_title("Mozilla Firefox Private Browsing"),
            "Mozilla Firefox Private Browsing"
        );
        assert_eq!(page_title(" - Google Chrome"), "");
    }

    #[test]
    fn address_bar_text_becomes_a_url() {
        assert_eq!(
            address_url("example.com/notes").as_deref(),
            Some("https://example.com/notes")
        );
        assert_eq!(
            address_url("https://example.com/a?b=c#d").as_deref(),
            Some("https://example.com/a?b=c#d")
        );
        assert_eq!(
            address_url("localhost:5173/app").as_deref(),
            Some("http://localhost:5173/app")
        );
        assert_eq!(
            address_url("127.0.0.1:8080").as_deref(),
            Some("http://127.0.0.1:8080/")
        );
        assert_eq!(
            address_url("sub.example.co.uk:8443/x").as_deref(),
            Some("https://sub.example.co.uk:8443/x")
        );
        assert_eq!(
            address_url("chrome://settings").as_deref(),
            Some("chrome://settings")
        );
        assert_eq!(address_url("about:blank").as_deref(), Some("about:blank"));
        for not_an_address in [
            "",
            "  ",
            "how to cook rice",
            "notes",
            ".com",
            "example.",
            "http://",
        ] {
            assert_eq!(address_url(not_an_address), None, "{not_an_address}");
        }
    }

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
