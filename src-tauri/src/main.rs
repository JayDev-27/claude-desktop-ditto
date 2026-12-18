mod browser_tab;
mod chrome;
mod claude;
mod cloud;
mod ditto_code;
mod embedded_browser;
mod extension;
mod gateway;
mod git;
mod harness;
mod login;
mod market;
mod mcp;
mod oauth;
mod opencode;
mod pets;
mod preview;
mod provider;
mod quick_write;
mod remote;
mod simulator;
#[cfg(any(target_os = "windows", test))]
mod snip;
mod terminal;
mod tts;
mod voice;
mod web;
#[cfg(target_os = "windows")]
mod win;
mod workspace;
use tauri::{
    menu::{Menu, MenuItemBuilder, SubmenuBuilder},
    Emitter, Manager,
};

#[tauri::command]
fn open_link(url: String, browser: Option<String>) -> Result<(), String> {
    let u = url::Url::parse(&url).map_err(|e| e.to_string())?;
    if !matches!(u.scheme(), "https" | "http") || u.host().is_none() {
        return Err("Only web links can be opened.".into());
    }
    #[cfg(target_os = "macos")]
    {
        let mut cmd = std::process::Command::new("/usr/bin/open");
        // Settings → General → Open links in: only a browser from the known list.
        if let Some(name) = browser.filter(|b| !b.is_empty()) {
            if !installed_browsers().contains(&name) {
                return Err(format!("{name} isn't installed."));
            }
            cmd.args(["-a", &name]);
        }
        cmd.arg(u.as_str()).spawn().map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(name) = browser.filter(|b| !b.is_empty()) {
            let exe =
                windows_browser_exe(&name).ok_or_else(|| format!("{name} isn't installed."))?;
            std::process::Command::new(exe)
                .arg(u.as_str())
                .spawn()
                .map_err(|e| e.to_string())?;
        } else {
            std::process::Command::new("rundll32")
                .args(["url.dll,FileProtocolHandler", u.as_str()])
                .spawn()
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = browser;
        std::process::Command::new("xdg-open")
            .arg(u.as_str())
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}
#[cfg(target_os = "macos")]
const KNOWN_BROWSERS: [&str; 11] = [
    "Safari",
    "Google Chrome",
    "Firefox",
    "Arc",
    "Microsoft Edge",
    "Brave Browser",
    "Orion",
    "Vivaldi",
    "Zen",
    "Dia",
    "Chromium",
];
#[cfg(target_os = "macos")]
fn installed_browsers() -> Vec<String> {
    let home = std::env::var_os("HOME").map(std::path::PathBuf::from);
    KNOWN_BROWSERS
        .iter()
        .filter(|name| {
            let app = format!("{name}.app");
            std::path::Path::new("/Applications").join(&app).exists()
                || home
                    .as_ref()
                    .is_some_and(|h| h.join("Applications").join(&app).exists())
        })
        .map(|n| n.to_string())
        .collect()
}
#[cfg(target_os = "windows")]
const WINDOWS_BROWSERS: [(&str, &[&str]); 7] = [
    (
        "Microsoft Edge",
        &[r"Microsoft\Edge\Application\msedge.exe"],
    ),
    ("Google Chrome", &[r"Google\Chrome\Application\chrome.exe"]),
    ("Firefox", &[r"Mozilla Firefox\firefox.exe"]),
    (
        "Brave Browser",
        &[r"BraveSoftware\Brave-Browser\Application\brave.exe"],
    ),
    ("Vivaldi", &[r"Vivaldi\Application\vivaldi.exe"]),
    ("Chromium", &[r"Chromium\Application\chrome.exe"]),
    ("Opera", &[r"Programs\Opera\opera.exe", r"Opera\opera.exe"]),
];
#[cfg(target_os = "windows")]
fn windows_browser_exe(name: &str) -> Option<std::path::PathBuf> {
    let (_, rels) = WINDOWS_BROWSERS.iter().find(|(n, _)| *n == name)?;
    let roots = [
        std::env::var_os("ProgramFiles"),
        std::env::var_os("ProgramFiles(x86)"),
        std::env::var_os("LOCALAPPDATA"),
    ];
    for root in roots.into_iter().flatten() {
        let base = std::path::PathBuf::from(root);
        for rel in *rels {
            let candidate = base.join(rel);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}
#[cfg(target_os = "windows")]
fn installed_browsers() -> Vec<String> {
    WINDOWS_BROWSERS
        .iter()
        .filter(|(name, _)| windows_browser_exe(name).is_some())
        .map(|(name, _)| (*name).to_string())
        .collect()
}
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn installed_browsers() -> Vec<String> {
    Vec::new()
}
#[tauri::command]
fn browsers() -> Vec<String> {
    installed_browsers()
}
/// Keeps the machine awake while a session runs (Settings → General), like Claude Desktop.
/// On macOS, holds a `caffeinate -i` process; on Windows, holds `SetThreadExecutionState`.
#[derive(Default)]
struct KeepAwake(std::sync::Mutex<KeepAwakeHandle>);

#[cfg(target_os = "macos")]
type KeepAwakeHandle = Option<std::process::Child>;
#[cfg(target_os = "windows")]
type KeepAwakeHandle = Option<std::sync::mpsc::Sender<()>>;
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
type KeepAwakeHandle = bool;

impl KeepAwake {
    fn set(&self, on: bool) -> Result<bool, String> {
        let mut held = self.0.lock().map_err(|e| e.to_string())?;
        #[cfg(target_os = "macos")]
        {
            if on {
                let alive = held
                    .as_mut()
                    .is_some_and(|c| matches!(c.try_wait(), Ok(None)));
                if !alive {
                    let child = std::process::Command::new("/usr/bin/caffeinate")
                        .args(["-i", "-w", &std::process::id().to_string()])
                        .spawn()
                        .map_err(|e| e.to_string())?;
                    *held = Some(child);
                }
            } else if let Some(mut child) = held.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
        #[cfg(target_os = "windows")]
        {
            if on {
                if held.is_none() {
                    let (tx, rx) = std::sync::mpsc::channel::<()>();
                    std::thread::spawn(move || {
                        const ES_CONTINUOUS: u32 = 0x8000_0000;
                        const ES_SYSTEM_REQUIRED: u32 = 0x0000_0001;
                        #[link(name = "kernel32")]
                        unsafe extern "system" {
                            fn SetThreadExecutionState(es_flags: u32) -> u32;
                        }
                        unsafe {
                            SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED);
                        }
                        let _ = rx.recv();
                        unsafe {
                            SetThreadExecutionState(ES_CONTINUOUS);
                        }
                    });
                    *held = Some(tx);
                }
            } else {
                *held = None;
            }
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        {
            *held = on;
        }
        Ok(on)
    }

    #[cfg(all(test, target_os = "macos"))]
    fn active(&self) -> bool {
        #[cfg(target_os = "macos")]
        {
            self.0
                .lock()
                .map(|mut g| g.as_mut().is_some_and(|c| matches!(c.try_wait(), Ok(None))))
                .unwrap_or(false)
        }
        #[cfg(target_os = "windows")]
        {
            self.0.lock().map(|g| g.is_some()).unwrap_or(false)
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        {
            self.0.lock().map(|g| *g).unwrap_or(false)
        }
    }
}

#[tauri::command]
fn set_keep_awake(state: tauri::State<'_, KeepAwake>, on: bool) -> Result<bool, String> {
    state.set(on)
}

#[cfg(all(test, target_os = "macos"))]
mod keep_awake_tests {
    use super::KeepAwake;

    #[test]
    fn starts_once_and_stops() {
        let k = KeepAwake::default();
        assert!(!k.active());
        k.set(true).unwrap();
        assert!(k.active());
        let pid = k.0.lock().unwrap().as_ref().unwrap().id();
        // Turning it on again keeps the same process.
        k.set(true).unwrap();
        assert_eq!(k.0.lock().unwrap().as_ref().unwrap().id(), pid);
        k.set(false).unwrap();
        assert!(!k.active());
        k.set(false).unwrap();
    }
}

/// Desktop notification when a session finishes in the background, like Claude.
/// Text is passed as arguments/env vars, never spliced into the script.
#[tauri::command]
fn notify_done(title: String, body: String) -> Result<(), String> {
    let clip = |s: String| s.chars().take(180).collect::<String>();
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("/usr/bin/osascript")
            .args([
                "-e",
                "on run argv",
                "-e",
                "display notification (item 2 of argv) with title (item 1 of argv)",
                "-e",
                "end run",
            ])
            .arg(clip(title))
            .arg(clip(body))
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let script = r#"
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml('<toast><visual><binding template="ToastText02"><text id="1"></text><text id="2"></text></binding></visual></toast>')
$nodes = $xml.GetElementsByTagName('text')
$nodes.Item(0).AppendChild($xml.CreateTextNode($env:DITTO_NOTIFY_TITLE)) | Out-Null
$nodes.Item(1).AppendChild($xml.CreateTextNode($env:DITTO_NOTIFY_BODY)) | Out-Null
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
$aumid = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($aumid).Show($toast)
"#;
        std::process::Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", script])
            .env("DITTO_NOTIFY_TITLE", clip(title))
            .env("DITTO_NOTIFY_BODY", clip(body))
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = (clip(title), clip(body));
        Ok(())
    }
}
/// The notice address, trimmed, if it looks like a single plain email address.
fn email_address(to: &str) -> Result<&str, String> {
    let to = to.trim();
    let valid = to.len() <= 254
        && !to
            .chars()
            .any(|c| c.is_whitespace() || c == '"' || c == '<' || c == '>')
        && to.split('@').count() == 2
        && to.split('@').all(|part| !part.is_empty())
        && to
            .rsplit('@')
            .next()
            .is_some_and(|d| d.contains('.') && !d.starts_with('.') && !d.ends_with('.'));
    if !valid {
        return Err("Enter a valid email address.".into());
    }
    Ok(to)
}
/// Arguments for sending a notice through the Mac's Mail app. The address,
/// subject and body go in as script arguments, never into the script text.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn email_args(to: &str, subject: &str, body: &str) -> Result<Vec<String>, String> {
    let to = email_address(to)?;
    let clip = |s: &str, n: usize| s.chars().take(n).collect::<String>();
    let mut args: Vec<String> = [
        "on run argv",
        "tell application \"Mail\"",
        "set m to make new outgoing message with properties {subject:(item 2 of argv), content:(item 3 of argv), visible:false}",
        "tell m to make new to recipient at end of to recipients with properties {address:(item 1 of argv)}",
        "send m",
        "end tell",
        "end run",
    ]
    .iter()
    .flat_map(|line| ["-e".to_string(), line.to_string()])
    .collect();
    args.extend([to.to_string(), clip(subject, 200), clip(body, 4000)]);
    Ok(args)
}
/// A mailto: link for a notice (RFC 6068). Everything but unreserved characters
/// is percent-encoded and lines end in CRLF. Mail apps cut long links, so the
/// body is kept to about 1,500 characters.
#[cfg(any(target_os = "windows", test))]
fn mailto_url(to: &str, subject: &str, body: &str) -> Result<String, String> {
    fn encode(s: &str) -> String {
        let mut out = String::with_capacity(s.len() * 3);
        for b in s.bytes() {
            if b.is_ascii_alphanumeric() || b"-._~".contains(&b) {
                out.push(b as char);
            } else {
                out.push_str(&format!("%{b:02X}"));
            }
        }
        out
    }
    let to = email_address(to)?;
    let crlf = |s: &str| s.replace("\r\n", "\n").replace('\n', "\r\n");
    let subject: String = subject
        .replace(['\r', '\n'], " ")
        .chars()
        .take(200)
        .collect();
    let mut clipped: String = body.chars().take(1500).collect();
    if clipped.len() < body.len() {
        clipped.push('…');
    }
    let body = clipped;
    Ok(format!(
        "mailto:{}?subject={}&body={}",
        encode(to).replace("%40", "@"),
        encode(&subject),
        encode(&crlf(&body))
    ))
}
/// Emails a session notice to the user's own address (Settings → General): sent
/// through Mail on macOS; on Windows your mail app opens a draft for you to
/// send, since Windows has no way to send one quietly. Returns what to tell you
/// when that differs from "sent".
#[tauri::command]
async fn send_email_notice(
    to: String,
    subject: String,
    body: String,
) -> Result<Option<String>, String> {
    #[cfg(target_os = "macos")]
    {
        let args = email_args(&to, &subject, &body)?;
        let out = tokio::process::Command::new("/usr/bin/osascript")
            .args(args)
            .output()
            .await
            .map_err(|e| e.to_string())?;
        if out.status.success() {
            Ok(None)
        } else {
            let why = String::from_utf8_lossy(&out.stderr);
            Err(if why.contains("-1743") || why.contains("Not authorized") {
                "Allow Ditto to control Mail in System Settings → Privacy & Security → Automation."
                    .into()
            } else {
                format!("Mail couldn't send the email: {}", why.trim())
            })
        }
    }
    #[cfg(target_os = "windows")]
    {
        let url = mailto_url(&to, &subject, &body)?;
        let to = email_address(&to)?.to_string();
        tauri::async_runtime::spawn_blocking(move || win::shell_open(&url))
            .await
            .map_err(|e| e.to_string())?
            .map_err(|_| {
                "No email app is set up to write emails. Choose one in Windows Settings → Apps → Default apps (MAILTO), then try again.".to_string()
            })?;
        Ok(Some(format!(
            "Opened an email to {to} in your mail app. Send it from there."
        )))
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        email_address(&to)?;
        let _ = (subject, body);
        Err("Email notifications are available on macOS and Windows.".into())
    }
}
#[cfg(test)]
mod email_tests {
    #[test]
    fn email_values_are_arguments_not_script() {
        let args = super::email_args(" me@example.com ", "Done \" & quit", "Body").unwrap();
        let script = args.iter().take(14).cloned().collect::<Vec<_>>().join("\n");
        assert!(!script.contains("me@example.com") && !script.contains("quit"));
        assert_eq!(&args[14..], ["me@example.com", "Done \" & quit", "Body"]);
        for bad in [
            "",
            "me",
            "me@",
            "@x.com",
            "a@b",
            "a b@c.com",
            "a@b@c.com",
            "\"x\"@c.com",
            "a@.com",
        ] {
            assert!(super::email_args(bad, "s", "b").is_err(), "{bad}");
            assert!(super::mailto_url(bad, "s", "b").is_err(), "{bad}");
        }
    }

    #[test]
    fn mailto_links_encode_every_value() {
        let url = super::mailto_url(
            " me@example.com ",
            "Ditto: done & dusted?\nbcc=x",
            "Line one\nLine two: 100% ✓",
        )
        .unwrap();
        assert_eq!(
            url,
            "mailto:me@example.com?subject=Ditto%3A%20done%20%26%20dusted%3F%20bcc%3Dx\
             &body=Line%20one%0D%0ALine%20two%3A%20100%25%20%E2%9C%93"
        );
        // Long bodies are cut so the link stays short enough for mail apps.
        let long = super::mailto_url("me@example.com", "s", &"a".repeat(10_000)).unwrap();
        assert!(long.len() < 1_700, "{}", long.len());
        assert!(long.ends_with(&format!("{}%E2%80%A6", "a".repeat(1500))));
    }
}
/// Show a project folder in Finder / Explorer or open Terminal there.
#[tauri::command]
fn reveal_path(path: String, app: String) -> Result<(), String> {
    let p = std::path::Path::new(&path);
    if !p.is_absolute() || !p.exists() {
        return Err(format!("{path} no longer exists."));
    }
    #[cfg(target_os = "macos")]
    {
        let mut cmd = std::process::Command::new("/usr/bin/open");
        match app.as_str() {
            "finder" if p.is_dir() => cmd.arg(p),
            "finder" => cmd.arg("-R").arg(p),
            "terminal" => cmd.args(["-a", "Terminal"]).arg(p),
            _ => return Err("Unsupported app.".into()),
        };
        cmd.spawn().map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(target_os = "windows")]
    {
        match app.as_str() {
            "finder" if p.is_dir() => {
                std::process::Command::new("explorer.exe")
                    .arg(p)
                    .spawn()
                    .map_err(|e| e.to_string())?;
            }
            "finder" => {
                use std::os::windows::process::CommandExt;
                std::process::Command::new("explorer.exe")
                    .raw_arg(format!("/select,\"{}\"", p.display()))
                    .spawn()
                    .map_err(|e| e.to_string())?;
            }
            "terminal" => {
                let dir = if p.is_dir() {
                    p
                } else {
                    p.parent().unwrap_or(p)
                };
                if std::process::Command::new("wt.exe")
                    .args(["-d"])
                    .arg(dir)
                    .spawn()
                    .is_err()
                {
                    std::process::Command::new("cmd.exe")
                        .args(["/C", "start", "powershell.exe", "-NoExit"])
                        .current_dir(dir)
                        .spawn()
                        .map_err(|e| e.to_string())?;
                }
            }
            _ => return Err("Unsupported app.".into()),
        }
        Ok(())
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = (p, app);
        Err("Unsupported platform.".into())
    }
}
/// Settings → Code → settings.json: open Claude Code's user settings in the
/// system text editor, starting an empty one if there isn't one yet. Ditto
/// never reads the file; it may hold environment variables.
#[tauri::command]
fn open_claude_settings() -> Result<(), String> {
    let home = harness::home_dir().ok_or("No home folder.")?;
    let dir = home.join(".claude");
    let file = dir.join("settings.json");
    if !file.exists() {
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        std::fs::write(&file, "{}\n").map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    std::process::Command::new("/usr/bin/open")
        .arg("-t")
        .arg(&file)
        .spawn()
        .map_err(|e| e.to_string())?;
    #[cfg(target_os = "windows")]
    std::process::Command::new("notepad.exe")
        .arg(&file)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}
#[tauri::command]
fn pet_request(app: tauri::AppHandle, prompt: String) -> Result<(), String> {
    let win = app
        .get_webview_window("main")
        .ok_or("Open the Ditto workspace to start a chat.")?;
    win.show().map_err(|e| e.to_string())?;
    win.set_focus().map_err(|e| e.to_string())?;
    win.emit("pet-request", prompt).map_err(|e| e.to_string())
}
fn known_pet(kind: &str) -> bool {
    serde_json::from_str::<Vec<&str>>(include_str!("../../src/petCatalog.json"))
        .is_ok_and(|pets| pets.contains(&kind))
        || kind
            .strip_prefix("custom-")
            .is_some_and(|v| v.len() == 36 && v.chars().all(|c| c.is_ascii_hexdigit() || c == '-'))
        // Pets made in Settings: "made-" and eight lowercase letters or digits.
        || kind
            .strip_prefix("made-")
            .is_some_and(|v| v.len() == 8 && v.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit()))
}
#[test]
fn desktop_pet_catalog_accepts_illustrated_and_personal_pets() {
    assert!(known_pet("bookmark"));
    assert!(known_pet("rivets"));
    assert!(known_pet("orbit"));
    assert!(known_pet("made-abcd1234"));
    assert!(known_pet("custom-a177dbe6-68fa-46f4-8048-36ed22b40391"));
    assert!(!known_pet("missing"));
    assert!(!known_pet("miso&session=other"));
}
#[tauri::command]
fn pet_choose(app: tauri::AppHandle, kind: String) -> Result<(), String> {
    if !known_pet(&kind) {
        return Err("Unknown pet.".into());
    }
    let main = app
        .get_webview_window("main")
        .ok_or("Open the Ditto workspace to choose a pet.")?;
    main.emit("pet-selection", kind).map_err(|e| e.to_string())
}
#[tauri::command]
fn pet_open_settings(app: tauri::AppHandle) -> Result<(), String> {
    let main = app
        .get_webview_window("main")
        .ok_or("Open the Ditto workspace to customize pets.")?;
    show_main(&app);
    main.emit("pet-settings", ()).map_err(|e| e.to_string())
}
#[tauri::command]
fn pet_hide(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "companion" {
        return Err("The desktop pet window is not open.".into());
    }
    let _ = pets::remember_position(&window);
    window.emit("pet-hidden", true).map_err(|e| e.to_string())?;
    window.close().map_err(|e| e.to_string())
}
#[tauri::command]
fn float_pet(app: tauri::AppHandle, kind: String) -> Result<(), String> {
    if kind != "none" && !known_pet(&kind) {
        return Err("Unknown pet.".into());
    }
    if let Some(w) = app.get_webview_window("companion") {
        if kind == "none" {
            let _ = pets::remember_position(&w);
            return w.close().map_err(|e| e.to_string());
        }
        w.emit("pet-kind", kind).map_err(|e| e.to_string())?;
        return w.show().map_err(|e| e.to_string());
    }
    if kind == "none" {
        return Ok(());
    }
    let window = tauri::WebviewWindowBuilder::new(
        &app,
        "companion",
        tauri::WebviewUrl::App(format!("index.html?pet={kind}").into()),
    )
    .title("Ditto Companion")
    .inner_size(pets::WINDOW_WIDTH, pets::WINDOW_HEIGHT)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .resizable(false)
    .always_on_top(true)
    .visible_on_all_workspaces(true)
    .skip_taskbar(true)
    .focused(false)
    .visible(false)
    .accept_first_mouse(true)
    .build()
    .map_err(|e| e.to_string())?;
    pets::restore_position(&app, &window);
    window.show().map_err(|e| e.to_string())
}
/// Claude's Quick entry: ⌥Space anywhere opens a small floating prompt.
fn toggle_quick_entry(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("quick") {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
        } else {
            let _ = w.center();
            let _ = w.show();
            let _ = w.set_focus();
            let _ = w.emit("quick-open", true);
        }
        return;
    }
    let built = tauri::WebviewWindowBuilder::new(
        app,
        "quick",
        tauri::WebviewUrl::App("index.html?quick=1".into()),
    )
    .title("Quick entry")
    .inner_size(640.0, 132.0)
    .decorations(false)
    .transparent(true)
    .shadow(true)
    .resizable(false)
    .always_on_top(true)
    .visible_on_all_workspaces(true)
    .skip_taskbar(true)
    .center()
    .focused(true)
    .build();
    if let Ok(w) = built {
        let _ = w.set_focus();
    }
}
/// Settings → General → Read aloud → Manage voices: the macOS page where
/// Premium voices are downloaded. A fixed address, nothing from the page.
#[tauri::command]
fn open_voice_settings() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("/usr/bin/open")
            .arg("x-apple.systempreferences:com.apple.Accessibility-Settings.extension?SpokenContent")
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer.exe")
            .arg("ms-settings:speech")
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}
/// Bounces the Dock icon once to ask for attention (Settings → General).
#[tauri::command]
fn request_attention(app: tauri::AppHandle) -> Result<(), String> {
    let main = app
        .get_webview_window("main")
        .ok_or("Ditto's window is closed.")?;
    main.request_user_attention(Some(tauri::UserAttentionType::Informational))
        .map_err(|e| e.to_string())
}
/// Claude's "Show in menu bar": an icon with Open, New Session, Quick Entry and Quit.
#[tauri::command]
fn set_menu_bar(app: tauri::AppHandle, on: bool) -> Result<bool, String> {
    const ID: &str = "ditto-menu-bar";
    if !on {
        app.remove_tray_by_id(ID);
        return Ok(false);
    }
    if app.tray_by_id(ID).is_some() {
        return Ok(true);
    }
    let item = |id: &str, label: &str| MenuItemBuilder::with_id(id, label).build(&app);
    let menu = Menu::with_items(
        &app,
        &[
            &item("tray-open", "Open Ditto").map_err(|e| e.to_string())?,
            &item("tray-new", "New Session").map_err(|e| e.to_string())?,
            &item("tray-quick", "Quick Entry").map_err(|e| e.to_string())?,
            &tauri::menu::PredefinedMenuItem::separator(&app).map_err(|e| e.to_string())?,
            &item("tray-quit", "Quit Ditto").map_err(|e| e.to_string())?,
        ],
    )
    .map_err(|e| e.to_string())?;
    tauri::tray::TrayIconBuilder::with_id(ID)
        .icon_templated(tauri::include_image!("icons/tray.png"))
        .tooltip("Ditto")
        .menu(&menu)
        .build(&app)
        .map_err(|e| e.to_string())?;
    Ok(true)
}
fn show_main(app: &tauri::AppHandle) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.unminimize();
        let _ = main.show();
        let _ = main.set_focus();
    }
}
/// Quick entry's Enter: hand the prompt to the main window as a new chat.
#[tauri::command]
fn quick_entry_send(app: tauri::AppHandle, text: String) -> Result<(), String> {
    if let Some(q) = app.get_webview_window("quick") {
        let _ = q.hide();
    }
    let text = text.trim().to_string();
    if text.is_empty() {
        return Ok(());
    }
    let main = app
        .get_webview_window("main")
        .ok_or("Ditto's window is closed.")?;
    let _ = main.unminimize();
    main.show().map_err(|e| e.to_string())?;
    let _ = main.set_focus();
    app.emit_to("main", "quick-entry", text)
        .map_err(|e| e.to_string())
}
/// Claude's "Open in → New window": one session in its own window.
#[tauri::command]
fn open_session_window(app: tauri::AppHandle, id: String, title: String) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 64
        || !id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err("Unknown session.".into());
    }
    let label = format!("session-{id}");
    if let Some(w) = app.get_webview_window(&label) {
        w.show().map_err(|e| e.to_string())?;
        return w.set_focus().map_err(|e| e.to_string());
    }
    let title: String = title.chars().take(80).collect();
    let builder = tauri::WebviewWindowBuilder::new(
        &app,
        label,
        tauri::WebviewUrl::App(format!("index.html?session={id}").into()),
    )
    .title(if title.is_empty() {
        "Ditto".to_string()
    } else {
        title
    })
    .inner_size(920.0, 720.0)
    .min_inner_size(620.0, 420.0)
    .disable_drag_drop_handler();
    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
        .traffic_light_position(tauri::LogicalPosition::new(18.0, 24.0));
    builder.build().map_err(|e| e.to_string())?;
    Ok(())
}
#[cfg(target_os = "macos")]
unsafe extern "C" {
    fn ditto_browser(
        host: *mut std::ffi::c_void,
        tab_id: *const std::ffi::c_char,
        operation: *const std::ffi::c_char,
        address: *const std::ffi::c_char,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
    ) -> *mut std::ffi::c_char;
}
#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn browser_control(
    window: tauri::WebviewWindow,
    tab_id: String,
    operation: String,
    address: Option<String>,
    x: Option<f64>,
    y: Option<f64>,
    width: Option<f64>,
    height: Option<f64>,
) -> Result<serde_json::Value, String> {
    #[cfg(target_os = "macos")]
    {
        use std::{
            ffi::{CStr, CString},
            sync::mpsc,
            time::Duration,
        };
        let id = CString::new(tab_id).map_err(|e| e.to_string())?;
        let op = CString::new(operation).map_err(|e| e.to_string())?;
        let url = CString::new(address.unwrap_or_default()).map_err(|e| e.to_string())?;
        let (tx, rx) = mpsc::sync_channel(1);
        window
            .with_webview(move |webview| {
                let result = unsafe {
                    let ptr = ditto_browser(
                        webview.inner(),
                        id.as_ptr(),
                        op.as_ptr(),
                        url.as_ptr(),
                        x.unwrap_or(0.0),
                        y.unwrap_or(0.0),
                        width.unwrap_or(0.0),
                        height.unwrap_or(0.0),
                    );
                    if ptr.is_null() {
                        Err("The browser panel did not respond.".into())
                    } else {
                        let value = CStr::from_ptr(ptr).to_string_lossy().into_owned();
                        libc::free(ptr.cast());
                        serde_json::from_str::<serde_json::Value>(&value).map_err(|e| e.to_string())
                    }
                };
                let _ = tx.send(result);
            })
            .map_err(|e| e.to_string())?;
        rx.recv_timeout(Duration::from_secs(5))
            .map_err(|e| format!("The browser panel timed out: {e}"))?
    }
    #[cfg(target_os = "windows")]
    {
        use std::{sync::mpsc, time::Duration};
        let parent = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
        let address = address.unwrap_or_default();
        let bounds = [x, y, width, height].map(|v| v.unwrap_or(0.0));
        let (tx, rx) = mpsc::sync_channel(1);
        window
            .with_webview(move |webview| {
                let _ = tx.send(embedded_browser::control(
                    parent,
                    webview.environment(),
                    &tab_id,
                    &operation,
                    &address,
                    bounds,
                ));
            })
            .map_err(|e| e.to_string())?;
        // The first page in a session starts WebView2's InPrivate profile.
        rx.recv_timeout(Duration::from_secs(15))
            .map_err(|e| format!("The browser panel timed out: {e}"))
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = (window, tab_id, operation, address, x, y, width, height);
        Err("The embedded browser is available on macOS and Windows.".into())
    }
}

/// The Workspace menu: id, label and shortcut. Settings → Keyboard shortcuts
/// can take a shortcut off its item with `set_shortcuts`.
const MENU_KEYS: [(&str, &str, &str); 7] = [
    ("new", "New Session", "CmdOrCtrl+N"),
    ("close-session", "Close Session", "CmdOrCtrl+W"),
    ("shortcuts", "Keyboard Shortcuts", "CmdOrCtrl+/"),
    ("search", "Search Chats", "CmdOrCtrl+K"),
    ("project", "Open Project…", "CmdOrCtrl+O"),
    ("sidebar", "Toggle Sidebar", "CmdOrCtrl+B"),
    ("settings", "Settings…", "CmdOrCtrl+,"),
];

/// Where each item sits in Claude's menu bar: File, View, Go, Help, or the app menu.
/// Items without a key (Chat, Code …) are listed here too.
const MENU_PLACES: [(&str, &str); 13] = [
    ("new", "File"),
    ("project", "File"),
    ("close-session", "File"),
    ("sidebar", "View"),
    ("changes", "View"),
    ("terminal", "View"),
    ("search", "Go"),
    ("go-chat", "Go"),
    ("go-code", "Go"),
    ("go-projects", "Go"),
    ("previous-session", "Go"),
    ("next-session", "Go"),
    ("shortcuts", "Help"),
];

fn menu_label(id: &str) -> &'static str {
    match id {
        "changes" => "Toggle Changes",
        "terminal" => "Toggle Terminal",
        "go-chat" => "Chat",
        "go-code" => "Code",
        "go-projects" => "Projects",
        "previous-session" => "Previous Session",
        "next-session" => "Next Session",
        _ => MENU_KEYS
            .iter()
            .find(|(i, _, _)| *i == id)
            .map(|(_, l, _)| *l)
            .unwrap_or(""),
    }
}

/// Builds Claude's menu bar from the platform default: Ditto's items go into
/// File, View, Go (added before Window) and Help, and Settings into the app menu.
fn claude_menu(app: &tauri::App) -> tauri::Result<Menu<tauri::Wry>> {
    use tauri::menu::{MenuItemKind, PredefinedMenuItem};
    let menu = Menu::default(app.handle())?;
    let subs: Vec<_> = menu
        .items()?
        .into_iter()
        .filter_map(|i| match i {
            MenuItemKind::Submenu(s) => Some(s),
            _ => None,
        })
        .collect();
    // Like Claude, Cmd+W closes the current session instead of the window.
    for sub in &subs {
        for it in sub.items()? {
            if let MenuItemKind::Predefined(p) = &it {
                if p.text().is_ok_and(|t| t.starts_with("Close")) {
                    sub.remove(&it)?;
                }
            }
        }
    }
    let find = |name: &str| {
        subs.iter()
            .find(|s| s.text().is_ok_and(|t| t == name))
            .cloned()
    };
    let item = |id: &str| {
        let mut b = MenuItemBuilder::with_id(id, menu_label(id));
        if let Some((_, _, key)) = MENU_KEYS.iter().find(|(i, _, _)| *i == id) {
            b = b.accelerator(*key);
        }
        b.build(app)
    };
    // Go is Claude's own menu; it sits before Window (or at the end).
    let go = SubmenuBuilder::new(app, "Go").build()?;
    let window_at = menu.items()?.iter().position(|i| match i {
        MenuItemKind::Submenu(s) => s.text().is_ok_and(|t| t == "Window"),
        _ => false,
    });
    match window_at {
        Some(i) => menu.insert(&go, i)?,
        None => menu.append(&go)?,
    }
    let mut made: Vec<(&str, tauri::menu::Submenu<tauri::Wry>)> = vec![("Go", go)];
    for name in ["File", "View", "Help"] {
        let sub = match find(name) {
            Some(s) => s,
            None => {
                let s = SubmenuBuilder::new(app, name).build()?;
                menu.append(&s)?;
                s
            }
        };
        made.push((name, sub));
    }
    for (place, sub) in &made {
        let ids: Vec<&str> = MENU_PLACES
            .iter()
            .filter(|(_, p)| p == place)
            .map(|(i, _)| *i)
            .collect();
        for (n, id) in ids.iter().enumerate() {
            // File and View items go first, above the platform's own; Go and Help in order.
            if matches!(*place, "File" | "View") {
                sub.insert(&item(id)?, n)?;
            } else {
                sub.append(&item(id)?)?;
            }
            if *place == "Go" && *id == "go-projects" {
                sub.append(&PredefinedMenuItem::separator(app)?)?;
            }
        }
        if matches!(*place, "File" | "View") && sub.items()?.len() > ids.len() {
            sub.insert(&PredefinedMenuItem::separator(app)?, ids.len())?;
        }
    }
    // Settings lives in the app menu on a Mac, and in File elsewhere.
    let settings = item("settings")?;
    match subs.first().filter(|_| cfg!(target_os = "macos")) {
        Some(app_menu) => {
            app_menu.insert(&PredefinedMenuItem::separator(app)?, 1)?;
            app_menu.insert(&settings, 2)?;
        }
        None => made[1].1.append(&settings)?,
    }
    Ok(menu)
}

/// Applies the shortcuts turned off in Settings: menu items lose their key,
/// and "quick-entry" releases ⌥Space for other apps.
#[tauri::command]
fn set_shortcuts(app: tauri::AppHandle, disabled: Vec<String>) -> Result<(), String> {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    let off = |id: &str| disabled.iter().any(|d| d == id);
    if let Some(menu) = app.menu() {
        for item in menu.items().map_err(|e| e.to_string())? {
            let tauri::menu::MenuItemKind::Submenu(sub) = item else {
                continue;
            };
            for (id, _, key) in MENU_KEYS {
                if let Some(tauri::menu::MenuItemKind::MenuItem(it)) = sub.get(id) {
                    it.set_accelerator(if off(id) { None } else { Some(key) })
                        .map_err(|e| e.to_string())?;
                }
            }
        }
    }
    let gs = app.global_shortcut();
    let on = gs.is_registered("alt+space");
    if off("quick-entry") && on {
        gs.unregister("alt+space").map_err(|e| e.to_string())?;
    } else if !off("quick-entry") && !on {
        gs.register("alt+space").map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--check-free-harness") {
        let args: Vec<String> = std::env::args().skip(2).collect();
        if args.len() < 2
            || args.len() > 3
            || args
                .get(2)
                .is_some_and(|v| v != "brief" || args[0] != "codex")
        {
            eprintln!("Supply an engine and a free model ID. Codex also accepts the optional brief workflow.");
            std::process::exit(2)
        }
        if let Err(e) = tauri::async_runtime::block_on(harness::check_free(
            args[0].clone(),
            args[1].clone(),
            args.len() == 3,
        )) {
            eprintln!("{e}");
            std::process::exit(1)
        }
        return;
    }
    if std::env::args().nth(1).as_deref() == Some("--codex-mcp") {
        if let Err(e) = harness::mcp_main() {
            eprintln!("{e}");
            std::process::exit(1)
        }
        return;
    }
    if std::env::args().nth(1).as_deref() == Some("--chrome-mcp") {
        chrome::run_mcp(&std::env::args().nth(2).unwrap_or_default());
        return;
    }
    if std::env::args().nth(1).as_deref() == Some("--connect-free") {
        if let Err(e) = tauri::async_runtime::block_on(provider::connect_free()) {
            eprintln!("{e}");
            std::process::exit(1)
        }
        return;
    }
    tauri::Builder::default()
        .register_uri_scheme_protocol("ditto-preview", |_ctx, request| preview::serve(request))
        // One Ditto at a time, like Claude Desktop: a second launch focuses the
        // running window. Two copies each saved their own chat list over the
        // same file, which deleted the other copy's chats.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    use std::str::FromStr;
                    use tauri_plugin_global_shortcut::{Shortcut, ShortcutState};
                    let pressed = event.state == ShortcutState::Pressed;
                    // Quick write is held down; quick entry toggles on a press.
                    if Shortcut::from_str(quick_write::SHORTCUT)
                        .is_ok_and(|q| q.id() == shortcut.id())
                    {
                        quick_write::on_key(app, pressed);
                    } else if pressed {
                        toggle_quick_entry(app);
                    }
                })
                .build(),
        )
        .manage(provider::Network::default())
        .manage(terminal::Terminals::default())
        .manage(voice::VoiceState::default())
        .manage(tts::TtsState::default())
        .manage(harness::Agents::default())
        .manage(KeepAwake::default())
        .manage(remote::RemoteState::default())
        .setup(|app| {
            app.manage(workspace::restore(app.handle()));
            app.manage(chrome::ChromeState(chrome::start(app.handle())));
            let menu = claude_menu(app)?;
            app.set_menu(menu)?;
            {
                use tauri_plugin_global_shortcut::GlobalShortcutExt;
                // Another app may already own ⌥Space; Ditto still opens without it.
                if let Err(e) = app.global_shortcut().register("alt+space") {
                    eprintln!("Quick entry shortcut unavailable: {e}");
                }
            }
            Ok(())
        })
        .on_menu_event(|app, event| {
            match event.id().as_ref() {
                "tray-open" => return show_main(app),
                "tray-new" => {
                    show_main(app);
                    let _ = app.emit(
                        "menu-action",
                        serde_json::json!({ "id": "new", "to": "main" }),
                    );
                    return;
                }
                "tray-quick" => return toggle_quick_entry(app),
                "tray-quit" => return app.exit(0),
                _ => {}
            }
            // Menu shortcuts act on the window in front, not every session window.
            let windows = app.webview_windows();
            let target = windows
                .values()
                .find(|w| w.label() != "companion" && w.is_focused().unwrap_or(false))
                .or_else(|| windows.get("main"));
            if let Some(w) = target {
                let _ = app.emit(
                    "menu-action",
                    serde_json::json!({ "id": event.id().as_ref(), "to": w.label() }),
                );
            }
        })
        .invoke_handler(tauri::generate_handler![
            simulator::sim_devices,
            simulator::sim_boot,
            simulator::sim_shutdown,
            simulator::sim_screenshot,
            simulator::sim_appearance,
            simulator::sim_open_url,
            simulator::sim_show,
            simulator::sim_install,
            simulator::sim_tap,
            simulator::sim_input,
            harness::agent_turn,
            harness::claude_context,
            harness::stop_agent,
            harness::agent_decision,
            harness::harness_status,
            terminal::start_terminal,
            terminal::close_terminal,
            terminal::terminal_input,
            terminal::terminal_resize,
            workspace::new_worktree,
            open_link,
            preview::preview_html,
            send_email_notice,
            browser_tab::browser_tab,
            chrome::chrome_status,
            git::git_info,
            git::git_checkpoint,
            git::git_restore,
            git::git_turn_changes,
            git::git_commit,
            git::git_push,
            git::git_create_pr,
            git::git_pr_feedback,
            web::web_search,
            market::plugin_market,
            market::market_plugin,
            market::refresh_market,
            market::market_skill,
            extension::pick_extension,
            extension::install_extension,
            provider::set_connector_token,
            oauth::connector_sign_in,
            web::fetch_page,
            provider::set_search_key,
            provider::has_search_key,
            tts::tts_model_ready,
            tts::download_tts_model,
            tts::tts_speak,
            tts::delete_tts_model,
            browsers,
            reveal_path,
            open_claude_settings,
            remote::remote_start,
            remote::remote_stop,
            remote::remote_publish,
            cloud::cloud_hosts,
            cloud::cloud_check,
            cloud::codespaces,
            cloud::cloud_start,
            cloud::cloud_poll,
            cloud::cloud_stop,
            cloud::cloud_forget,
            cloud::git_origin,
            cloud::cloud_terminal,
            notify_done,
            set_keep_awake,
            set_menu_bar,
            workspace::save_download,
            workspace::pick_download_folder,
            request_attention,
            open_voice_settings,
            login::launch_at_login,
            login::set_launch_at_login,
            open_session_window,
            quick_entry_send,
            workspace::take_screenshot,
            pet_request,
            pet_choose,
            pet_open_settings,
            pet_hide,
            float_pet,
            pets::pet_remember_position,
            pets::pet_reset_position,
            pets::pet_move,
            pets::codex_pets,
            claude::claude_catalog,
            claude::claude_auth,
            claude::codex_auth,
            claude::codex_catalog,
            claude::codex_models,
            opencode::opencode_models,
            claude::harness_setup,
            claude::install_harness,
            claude::sign_in_harness,
            claude::user_name,
            claude::set_claude_plugin,
            provider::list_models,
            provider::chat,
            provider::stop_run,
            provider::set_key,
            workspace::load_state,
            workspace::save_state,
            workspace::storage_usage,
            set_shortcuts,
            workspace::storage_clear,
            workspace::pick_project,
            workspace::new_project,
            workspace::folder_kinds,
            workspace::project_files,
            workspace::read_file,
            workspace::read_document,
            workspace::add_project_files,
            workspace::apply_edit,
            workspace::git_diff,
            workspace::attach_text,
            workspace::export_text,
            workspace::import_skills,
            workspace::import_plugin,
            mcp::mcp,
            voice::start_recording,
            quick_write::set_quick_write,
            quick_write::type_into_app,
            quick_write::hide_quick_write_pill,
            voice::stop_recording,
            voice::cancel_recording,
            browser_control,
        ])
        .build(tauri::generate_context!())
        .expect("Unable to launch Ditto")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app, event);
        });
}

#[cfg(all(test, target_os = "macos"))]
mod browser_tests {
    #[test]
    fn finds_safari_and_refuses_unknown_apps() {
        assert!(super::installed_browsers().contains(&"Safari".to_string()));
        let err =
            super::open_link("https://example.com".into(), Some("Terminal".into())).unwrap_err();
        assert_eq!(err, "Terminal isn't installed.");
        assert!(super::open_link("file:///etc/passwd".into(), None).is_err());
    }
}
