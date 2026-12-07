//! Open at login (Settings → General): a per-user LaunchAgent, the same
//! approach as Tauri's autostart plugin, so no extra permission is needed.
//! The file on disk is the source of truth for whether it's on.

use std::path::{Path, PathBuf};

const LABEL: &str = "dev.ditto.workspace.login";

fn agent_path(home: &Path) -> PathBuf {
    home.join("Library/LaunchAgents")
        .join(format!("{LABEL}.plist"))
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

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

pub fn enabled(home: &Path) -> bool {
    agent_path(home).is_file()
}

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

fn home() -> Result<PathBuf, String> {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .ok_or_else(|| "HOME is not set".into())
}

#[tauri::command]
pub fn launch_at_login() -> Result<bool, String> {
    Ok(enabled(&home()?))
}

#[tauri::command]
pub fn set_launch_at_login(on: bool) -> Result<bool, String> {
    let program = std::env::current_exe().map_err(|e| e.to_string())?;
    set(&home()?, &program, on).map_err(|e| e.to_string())
}

#[cfg(test)]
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
