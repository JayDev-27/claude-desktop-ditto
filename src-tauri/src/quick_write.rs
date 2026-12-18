//! Quick write, like Claude's: hold ⌃⌥Space in any app and speak. Ditto
//! transcribes on this computer, and the main window decides what to type
//! (your words, or a draft when you start with "Ditto,"), then pastes it into
//! the app in front.
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter};

pub const SHORTCUT: &str = "ctrl+alt+space";
/// The recording's owner, so it never takes over a chat's microphone.
const OWNER: &str = "quick-write";
static ENABLED: AtomicBool = AtomicBool::new(false);
static HELD: AtomicBool = AtomicBool::new(false);

/// Turns quick write on or off (Settings → Desktop app).
#[tauri::command]
pub fn set_quick_write(app: AppHandle, on: bool) -> Result<(), String> {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    let gs = app.global_shortcut();
    let registered = gs.is_registered(SHORTCUT);
    if on && !registered {
        gs.register(SHORTCUT).map_err(|e| {
            format!("Another app is using ⌃⌥Space, so quick write can't use it: {e}")
        })?;
    } else if !on && registered {
        gs.unregister(SHORTCUT).map_err(|e| e.to_string())?;
    }
    ENABLED.store(on, Ordering::SeqCst);
    Ok(())
}

/// Sent once to every window: the main window acts on it, the pill shows it.
/// (Sending a copy to each window doubled it, since the main window hears both.)
fn send(app: &AppHandle, value: serde_json::Value) {
    let _ = app.emit("quick-write", value);
}

const PILL: &str = "quick-write-pill";
const PILL_WIDTH: f64 = 300.0;
const PILL_HEIGHT: f64 = 52.0;

/// Claude's listening pill: a small bar near the bottom of the screen that never
/// takes focus, so the words still go to the app you were typing in.
fn show_pill(app: &AppHandle) {
    use tauri::Manager;
    let window = match app.get_webview_window(PILL) {
        Some(w) => w,
        None => match tauri::WebviewWindowBuilder::new(
            app,
            PILL,
            tauri::WebviewUrl::App("index.html?pill=1".into()),
        )
        .title("Quick write")
        .inner_size(PILL_WIDTH, PILL_HEIGHT)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .focused(false)
        .focusable(false)
        .visible(false)
        .build()
        {
            Ok(w) => w,
            Err(e) => return eprintln!("Quick write pill unavailable: {e}"),
        },
    };
    if let Ok(Some(monitor)) = window.primary_monitor() {
        let scale = monitor.scale_factor();
        let size = monitor.size().to_logical::<f64>(scale);
        let origin = monitor.position().to_logical::<f64>(scale);
        let _ = window.set_position(tauri::LogicalPosition::new(
            origin.x + (size.width - PILL_WIDTH) / 2.0,
            origin.y + size.height - PILL_HEIGHT - 96.0,
        ));
    }
    let _ = window.show();
}

/// Hides the pill once the words are typed (or nothing came of it).
#[tauri::command]
pub fn hide_quick_write_pill(app: AppHandle) {
    use tauri::Manager;
    if let Some(w) = app.get_webview_window(PILL) {
        let _ = w.hide();
    }
}

/// Hold to listen; let go to transcribe.
pub fn on_key(app: &AppHandle, pressed: bool) {
    if !ENABLED.load(Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    if pressed {
        // Key repeat sends more presses while the key is held.
        if HELD.swap(true, Ordering::SeqCst) {
            return;
        }
        tauri::async_runtime::spawn_blocking(move || {
            match crate::voice::start_input(app.clone(), Some(OWNER.into())) {
                Ok(_) => {
                    cue();
                    show_pill(&app);
                    send(&app, serde_json::json!({ "phase": "listening" }));
                }
                Err(e) => {
                    HELD.store(false, Ordering::SeqCst);
                    hide_quick_write_pill(app.clone());
                    send(&app, serde_json::json!({ "phase": "error", "message": e }));
                }
            }
        });
    } else {
        if !HELD.swap(false, Ordering::SeqCst) {
            return;
        }
        tauri::async_runtime::spawn_blocking(move || {
            match crate::voice::transcribe(app.clone(), Some(OWNER.into())) {
                Ok(text) => send(&app, serde_json::json!({ "phase": "text", "text": text })),
                Err(e) => send(&app, serde_json::json!({ "phase": "error", "message": e })),
            }
        });
    }
}

/// A soft sound when listening starts, since Ditto's window may be hidden.
fn cue() {
    #[cfg(target_os = "macos")]
    let _ = std::process::Command::new("afplay")
        .args(["-v", "0.4", "/System/Library/Sounds/Tink.aiff"])
        .spawn();
}

/// Types text into the app in front by pasting it, then puts the clipboard back.
#[tauri::command]
pub async fn type_into_app(text: String) -> Result<(), String> {
    if text.trim().is_empty() {
        return Ok(());
    }
    tokio::task::spawn_blocking(move || paste(&text))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(target_os = "macos")]
fn paste(text: &str) -> Result<(), String> {
    use std::io::Write;
    use std::process::{Command, Stdio};
    let copy = |value: &[u8]| -> Result<(), String> {
        let mut child = Command::new("pbcopy")
            .stdin(Stdio::piped())
            .spawn()
            .map_err(|e| e.to_string())?;
        child
            .stdin
            .take()
            .ok_or("No clipboard input")?
            .write_all(value)
            .map_err(|e| e.to_string())?;
        child.wait().map_err(|e| e.to_string())?;
        Ok(())
    };
    let saved = Command::new("pbpaste").output().ok().map(|o| o.stdout);
    copy(text.as_bytes())?;
    let out = Command::new("osascript")
        .args([
            "-e",
            "tell application \"System Events\" to keystroke \"v\" using command down",
        ])
        .output()
        .map_err(|e| e.to_string())?;
    std::thread::sleep(std::time::Duration::from_millis(400));
    if let Some(saved) = saved {
        let _ = copy(&saved);
    }
    if !out.status.success() {
        return Err(
            "Allow Ditto to control your computer in System Settings → Privacy & Security → Accessibility, so quick write can type for you.".into(),
        );
    }
    Ok(())
}

#[cfg(target_os = "windows")]
fn paste(text: &str) -> Result<(), String> {
    use std::io::Write;
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let script = "$old = Get-Clipboard -Raw; \
        Set-Clipboard -Value ([Console]::In.ReadToEnd()); \
        Add-Type -AssemblyName System.Windows.Forms; \
        [System.Windows.Forms.SendKeys]::SendWait('^v'); \
        Start-Sleep -Milliseconds 400; \
        if ($old) { Set-Clipboard -Value $old }";
    let mut child = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .stdin(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| e.to_string())?;
    child
        .stdin
        .take()
        .ok_or("No clipboard input")?
        .write_all(text.as_bytes())
        .map_err(|e| e.to_string())?;
    let status = child.wait().map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err("Quick write couldn't type into that app.".into())
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn paste(_text: &str) -> Result<(), String> {
    Err("Quick write isn't available on this platform yet.".into())
}

#[cfg(test)]
mod tests {
    #[test]
    fn shortcut_parses() {
        use std::str::FromStr;
        assert!(tauri_plugin_global_shortcut::Shortcut::from_str(super::SHORTCUT).is_ok());
    }
}
