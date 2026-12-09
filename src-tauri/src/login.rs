//! Open at login (Settings → General): a per-user LaunchAgent, the same
//! approach as Tauri's autostart plugin, so no extra permission is needed.
//! The file on disk is the source of truth for whether it's on.

#[cfg(target_os = "macos")]
use std::path::{Path, PathBuf};

#[cfg(target_os = "macos")]
const LABEL: &str = "dev.ditto.workspace.login";

#[cfg(target_os = "macos")]
fn agent_path(home: &Path) -> PathBuf {
    home.join("Library/LaunchAgents")
        .join(format!("{LABEL}.plist"))
}

#[cfg(target_os = "macos")]
fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

#[cfg(target_os = "macos")]
fn plist(program: &Path) -> String {
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>{LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>{}</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
</dict>
</plist>
"#,
        xml_escape(&program.to_string_lossy())
    )
}

#[cfg(target_os = "macos")]
pub fn enabled(home: &Path) -> bool {
    agent_path(home).is_file()
}

#[cfg(target_os = "macos")]
pub fn set(home: &Path, program: &Path, on: bool) -> std::io::Result<bool> {
    let path = agent_path(home);
    if on {
        std::fs::create_dir_all(path.parent().unwrap())?;
        std::fs::write(&path, plist(program))?;
    } else if path.exists() {
        std::fs::remove_file(&path)?;
    }
    Ok(enabled(home))
}

#[cfg(target_os = "macos")]
fn home() -> Result<PathBuf, String> {
    crate::harness::home_dir().ok_or_else(|| "HOME is not set".into())
}

#[cfg(target_os = "windows")]
const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
#[cfg(target_os = "windows")]
const VALUE_NAME: &str = "Ditto";

#[cfg(target_os = "windows")]
fn reg_cmd(args: &[&str]) -> std::io::Result<std::process::Output> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    std::process::Command::new("reg.exe")
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
}

#[tauri::command]
pub fn launch_at_login() -> Result<bool, String> {
    #[cfg(target_os = "macos")]
    {
        Ok(enabled(&home()?))
    }
    #[cfg(target_os = "windows")]
    {
        let out = reg_cmd(&["query", RUN_KEY, "/v", VALUE_NAME]).map_err(|e| e.to_string())?;
        Ok(out.status.success())
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Ok(false)
    }
}

#[tauri::command]
pub fn set_launch_at_login(on: bool) -> Result<bool, String> {
    #[cfg(target_os = "macos")]
    {
        let program = std::env::current_exe().map_err(|e| e.to_string())?;
        set(&home()?, &program, on).map_err(|e| e.to_string())
    }
    #[cfg(target_os = "windows")]
    {
        if on {
            let program = std::env::current_exe().map_err(|e| e.to_string())?;
            let quoted = format!("\"{}\"", program.display());
            let out = reg_cmd(&[
                "add", RUN_KEY, "/v", VALUE_NAME, "/t", "REG_SZ", "/d", &quoted, "/f",
            ])
            .map_err(|e| e.to_string())?;
            if !out.status.success() {
                return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
            }
        } else if launch_at_login()? {
            let out =
                reg_cmd(&["delete", RUN_KEY, "/v", VALUE_NAME, "/f"]).map_err(|e| e.to_string())?;
            if !out.status.success() {
                return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
            }
        }
        launch_at_login()
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = on;
        Err("Open at login is not supported on this platform.".into())
    }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    #[test]
    fn writes_and_removes_the_launch_agent() {
        let home = tempfile::tempdir().unwrap();
        let app = Path::new("/Applications/Ditto & Co.app/Contents/MacOS/Ditto");
        assert!(!enabled(home.path()));
        assert!(set(home.path(), app, true).unwrap());
        let text = std::fs::read_to_string(agent_path(home.path())).unwrap();
        assert!(text.contains("<string>dev.ditto.workspace.login</string>"));
        assert!(text.contains("/Applications/Ditto &amp; Co.app/Contents/MacOS/Ditto"));
        assert!(text.contains("<key>RunAtLoad</key>\n  <true/>"));
        assert!(!set(home.path(), app, false).unwrap());
        assert!(!agent_path(home.path()).exists());
        // Turning it off twice is fine.
        assert!(!set(home.path(), app, false).unwrap());
    }
}
