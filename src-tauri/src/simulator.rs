//! The iOS Simulator side panel, like Claude Code's. It lists, boots and shows
//! simulators through `xcrun simctl`, which comes with Xcode. Taps and typing in
//! the panel go through `idb` when it is installed; without it the panel still
//! shows the screen and opens the device in Simulator for you to use.
use base64::Engine;
use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;
use tokio::process::Command;

pub const NEEDS_XCODE: &str = "The iOS Simulator needs Xcode. Install Xcode from the App Store, open it once, then run: sudo xcode-select -s /Applications/Xcode.app";
const NEEDS_IDB: &str = "Tapping and typing here need idb: brew install facebook/fb/idb-companion and pipx install fb-idb. You can also use the device in Simulator.";

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Device {
    pub udid: String,
    pub name: String,
    pub state: String,
    pub runtime: String,
}

/// `com.apple.CoreSimulator.SimRuntime.iOS-18-2` → `iOS 18.2`.
fn runtime_name(id: &str) -> String {
    let last = id.rsplit('.').next().unwrap_or(id);
    match last.split_once('-') {
        Some((os, version)) => format!("{os} {}", version.replace('-', ".")),
        None => last.to_string(),
    }
}

/// Devices from `simctl list devices --json`: booted ones first, then iPhones.
pub fn parse_devices(json: &str) -> Result<Vec<Device>, String> {
    let v: serde_json::Value = serde_json::from_str(json).map_err(|e| e.to_string())?;
    let mut list = Vec::new();
    for (runtime, devices) in v["devices"].as_object().into_iter().flatten() {
        for d in devices.as_array().into_iter().flatten() {
            if d["isAvailable"].as_bool() == Some(false) {
                continue;
            }
            let field = |k: &str| d[k].as_str().unwrap_or_default().to_string();
            list.push(Device {
                udid: field("udid"),
                name: field("name"),
                state: field("state"),
                runtime: runtime_name(runtime),
            });
        }
    }
    list.retain(|d| valid_udid(&d.udid));
    list.sort_by(|a, b| {
        (
            a.state != "Booted",
            !a.runtime.starts_with("iOS"),
            !a.name.starts_with("iPhone"),
        )
            .cmp(&(
                b.state != "Booted",
                !b.runtime.starts_with("iOS"),
                !b.name.starts_with("iPhone"),
            ))
            .then_with(|| b.runtime.cmp(&a.runtime))
            .then_with(|| a.name.cmp(&b.name))
    });
    Ok(list)
}

/// Simulator ids are UUIDs; anything else never reaches a command line.
pub fn valid_udid(udid: &str) -> bool {
    !udid.is_empty()
        && udid.len() <= 64
        && udid.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
        && !udid.starts_with('-')
}

fn check(udid: &str) -> Result<(), String> {
    if valid_udid(udid) {
        Ok(())
    } else {
        Err("That isn't a simulator.".into())
    }
}

async fn simctl(args: &[&str]) -> Result<Vec<u8>, String> {
    if !cfg!(target_os = "macos") {
        return Err("The iOS Simulator runs only on a Mac.".into());
    }
    let out = Command::new("/usr/bin/xcrun")
        .arg("simctl")
        .args(args)
        .output()
        .await
        .map_err(|_| NEEDS_XCODE.to_string())?;
    if out.status.success() {
        return Ok(out.stdout);
    }
    let err = String::from_utf8_lossy(&out.stderr);
    if err.contains("unable to find utility") || err.contains("xcode-select") {
        return Err(NEEDS_XCODE.into());
    }
    Err(err
        .trim()
        .lines()
        .last()
        .unwrap_or("simctl failed")
        .to_string())
}

async fn idb(args: &[&str]) -> Result<Vec<u8>, String> {
    let out = Command::new("idb")
        .args(args)
        .output()
        .await
        .map_err(|_| NEEDS_IDB.to_string())?;
    if out.status.success() {
        Ok(out.stdout)
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

#[tauri::command]
pub async fn sim_devices() -> Result<Vec<Device>, String> {
    let out = simctl(&["list", "devices", "available", "--json"]).await?;
    parse_devices(&String::from_utf8_lossy(&out))
}

#[tauri::command]
pub async fn sim_boot(udid: String) -> Result<(), String> {
    check(&udid)?;
    match simctl(&["boot", &udid]).await {
        Err(e) if !e.contains("Booted") => Err(e),
        _ => Ok(()),
    }
}

#[tauri::command]
pub async fn sim_shutdown(udid: String) -> Result<(), String> {
    check(&udid)?;
    match simctl(&["shutdown", &udid]).await {
        Err(e) if !e.contains("Shutdown") => Err(e),
        _ => Ok(()),
    }
}

/// The screen as a PNG data URL, for the panel's live view.
#[tauri::command]
pub async fn sim_screenshot(udid: String) -> Result<String, String> {
    check(&udid)?;
    let file =
        std::env::temp_dir().join(format!("ditto-sim-{}.png", uuid::Uuid::new_v4().simple()));
    let path = file.to_string_lossy().to_string();
    simctl(&["io", &udid, "screenshot", "--type=png", &path]).await?;
    let bytes = tokio::fs::read(&file).await.map_err(|e| e.to_string());
    let _ = tokio::fs::remove_file(&file).await;
    Ok(format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes?)
    ))
}

#[tauri::command]
pub async fn sim_appearance(udid: String, dark: bool) -> Result<(), String> {
    check(&udid)?;
    simctl(&[
        "ui",
        &udid,
        "appearance",
        if dark { "dark" } else { "light" },
    ])
    .await
    .map(|_| ())
}

#[tauri::command]
pub async fn sim_open_url(udid: String, url: String) -> Result<(), String> {
    check(&udid)?;
    let url = url.trim();
    if url.is_empty() || url.starts_with('-') || !url.contains(':') {
        return Err("Enter a URL or deep link, like https://example.com or myapp://home.".into());
    }
    simctl(&["openurl", &udid, url]).await.map(|_| ())
}

/// Opens the device in Simulator, where you can use it with the mouse and keyboard.
#[tauri::command]
pub async fn sim_show(udid: String) -> Result<(), String> {
    check(&udid)?;
    if !cfg!(target_os = "macos") {
        return Err("The iOS Simulator runs only on a Mac.".into());
    }
    Command::new("/usr/bin/open")
        .args(["-a", "Simulator", "--args", "-CurrentDeviceUDID", &udid])
        .status()
        .await
        .map_err(|e| e.to_string())
        .map(|_| ())
}

/// Installs a built .app (chosen in a dialog when no path is given) and starts it.
#[tauri::command]
pub async fn sim_install(
    app: AppHandle,
    udid: String,
    path: Option<String>,
) -> Result<Option<String>, String> {
    check(&udid)?;
    let path = match path {
        Some(p) => p,
        None => match app
            .dialog()
            .file()
            .add_filter("App", &["app"])
            .blocking_pick_file()
        {
            Some(f) => f
                .into_path()
                .map_err(|e| e.to_string())?
                .to_string_lossy()
                .into_owned(),
            None => return Ok(None),
        },
    };
    if !path.ends_with(".app") {
        return Err("Choose a built .app for the simulator, from Xcode's build folder.".into());
    }
    simctl(&["install", &udid, &path]).await?;
    let plist = std::path::Path::new(&path).join("Info.plist");
    let out = Command::new("/usr/libexec/PlistBuddy")
        .args(["-c", "Print :CFBundleIdentifier"])
        .arg(&plist)
        .output()
        .await
        .map_err(|e| e.to_string())?;
    let bundle = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if bundle.is_empty() || bundle.starts_with('-') {
        return Err("Installed, but its bundle id couldn't be read to start it.".into());
    }
    simctl(&["launch", &udid, &bundle]).await?;
    Ok(Some(bundle))
}

/// Taps the screen at a point given as a fraction of its width and height.
#[tauri::command]
pub async fn sim_tap(udid: String, x: f64, y: f64) -> Result<(), String> {
    check(&udid)?;
    if !(0.0..=1.0).contains(&x) || !(0.0..=1.0).contains(&y) {
        return Err("That point is off the screen.".into());
    }
    let info = idb(&["describe", "--udid", &udid, "--json"]).await?;
    let v: serde_json::Value = serde_json::from_slice(&info).map_err(|e| e.to_string())?;
    let screen = &v["screen_dimensions"];
    let (w, h) = (
        screen["width_points"].as_f64().unwrap_or(0.0),
        screen["height_points"].as_f64().unwrap_or(0.0),
    );
    if w == 0.0 || h == 0.0 {
        return Err("idb didn't report the screen size.".into());
    }
    let (px, py) = ((x * w).round().to_string(), (y * h).round().to_string());
    idb(&["ui", "tap", "--udid", &udid, &px, &py])
        .await
        .map(|_| ())
}

/// Types text, or presses Home, through idb.
#[tauri::command]
pub async fn sim_input(
    udid: String,
    text: Option<String>,
    button: Option<String>,
) -> Result<(), String> {
    check(&udid)?;
    if let Some(b) = button {
        let b = match b.as_str() {
            "home" => "HOME",
            "lock" => "LOCK",
            "siri" => "SIRI",
            _ => return Err("Unknown button.".into()),
        };
        return idb(&["ui", "button", "--udid", &udid, b]).await.map(|_| ());
    }
    let text = text.unwrap_or_default();
    if text.is_empty() {
        return Ok(());
    }
    idb(&["ui", "text", "--udid", &udid, "--", &text])
        .await
        .map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_booted_iphones_first_and_skips_unavailable() {
        let json = r#"{"devices":{
          "com.apple.CoreSimulator.SimRuntime.iOS-17-5":[
            {"udid":"AAAA-1","name":"iPhone 15","state":"Shutdown","isAvailable":true}],
          "com.apple.CoreSimulator.SimRuntime.iOS-18-2":[
            {"udid":"BBBB-2","name":"iPad Air","state":"Shutdown","isAvailable":true},
            {"udid":"CCCC-3","name":"iPhone 16 Pro","state":"Booted","isAvailable":true},
            {"udid":"DDDD-4","name":"iPhone 16","state":"Shutdown","isAvailable":false}],
          "com.apple.CoreSimulator.SimRuntime.watchOS-11-0":[
            {"udid":"EEEE-5","name":"Apple Watch","state":"Shutdown","isAvailable":true}]}}"#;
        let list = parse_devices(json).unwrap();
        let names: Vec<_> = list.iter().map(|d| d.name.as_str()).collect();
        assert_eq!(
            names,
            ["iPhone 16 Pro", "iPhone 15", "iPad Air", "Apple Watch"]
        );
        assert_eq!(list[0].runtime, "iOS 18.2");
        assert_eq!(list[3].runtime, "watchOS 11.0");
    }

    #[test]
    fn only_uuids_reach_the_command_line() {
        assert!(valid_udid("6B1E2A9C-1D2E-4F00-9A8B-0C1D2E3F4A5B"));
        assert!(!valid_udid("--help"));
        assert!(!valid_udid("booted; rm -rf"));
        assert!(!valid_udid(""));
    }
}
