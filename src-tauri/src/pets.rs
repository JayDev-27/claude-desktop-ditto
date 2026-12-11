use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use tauri::{
    AppHandle, Manager, Monitor, PhysicalPosition, PhysicalRect, PhysicalSize, WebviewWindow,
};

pub const WINDOW_WIDTH: f64 = 220.0;
pub const WINDOW_HEIGHT: f64 = 210.0;

#[derive(Debug, Deserialize, Serialize)]
struct Placement {
    display: Option<String>,
    origin: PhysicalPosition<i32>,
    offset: [f64; 2],
}

fn usable_space(area: &PhysicalRect<i32, u32>, window: PhysicalSize<u32>) -> [f64; 2] {
    [
        f64::from(area.size.width.saturating_sub(window.width)),
        f64::from(area.size.height.saturating_sub(window.height)),
    ]
}

fn position_in(
    area: &PhysicalRect<i32, u32>,
    window: PhysicalSize<u32>,
    offset: [f64; 2],
) -> PhysicalPosition<i32> {
    let [width, height] = usable_space(area, window);
    PhysicalPosition::new(
        area.position
            .x
            .saturating_add((width * offset[0].clamp(0.0, 1.0)).round() as i32),
        area.position
            .y
            .saturating_add((height * offset[1].clamp(0.0, 1.0)).round() as i32),
    )
}

fn offset_in(
    area: &PhysicalRect<i32, u32>,
    window: PhysicalSize<u32>,
    position: PhysicalPosition<i32>,
) -> [f64; 2] {
    let [width, height] = usable_space(area, window);
    [
        ((f64::from(position.x) - f64::from(area.position.x)) / width.max(1.0)).clamp(0.0, 1.0),
        ((f64::from(position.y) - f64::from(area.position.y)) / height.max(1.0)).clamp(0.0, 1.0),
    ]
}

fn placement_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(crate::workspace::dir(app)?.join("desktop-pet-position.json"))
}

fn window_size(monitor: &Monitor) -> PhysicalSize<u32> {
    tauri::LogicalSize::new(WINDOW_WIDTH, WINDOW_HEIGHT).to_physical(monitor.scale_factor())
}

fn placement_position(
    monitor: &Monitor,
    size: PhysicalSize<u32>,
    offset: [f64; 2],
) -> tauri::Position {
    let point = position_in(monitor.work_area(), size, offset);
    #[cfg(target_os = "macos")]
    return tauri::Position::Logical(point.to_logical::<f64>(monitor.scale_factor()));
    #[cfg(not(target_os = "macos"))]
    return tauri::Position::Physical(point);
}

fn default_monitor(app: &AppHandle) -> Option<Monitor> {
    app.get_webview_window("main")
        .and_then(|window| window.current_monitor().ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten())
}

fn save_placement(app: &AppHandle, monitor: &Monitor, offset: [f64; 2]) -> Result<(), String> {
    let placement = Placement {
        display: monitor.name().cloned(),
        origin: *monitor.position(),
        offset,
    };
    let data = serde_json::to_vec(&placement).map_err(|e| e.to_string())?;
    crate::workspace::atomic(&placement_file(app)?, &data)
}

fn default_offset(monitor: &Monitor) -> [f64; 2] {
    let [width, height] = usable_space(monitor.work_area(), window_size(monitor));
    let inset = 18.0 * monitor.scale_factor();
    [
        ((width - inset) / width.max(1.0)).max(0.0),
        ((height - inset) / height.max(1.0)).max(0.0),
    ]
}

pub fn restore_position(app: &AppHandle, window: &WebviewWindow) {
    let saved: Option<Placement> = placement_file(app)
        .ok()
        .and_then(|path| std::fs::read(path).ok())
        .and_then(|data| serde_json::from_slice(&data).ok());
    if let Some(saved) = saved {
        let displays = app.available_monitors().unwrap_or_default();
        let target = displays
            .iter()
            .filter(|monitor| monitor.name() == saved.display.as_ref())
            .min_by_key(|monitor| {
                i64::from(monitor.position().x).abs_diff(i64::from(saved.origin.x))
                    + i64::from(monitor.position().y).abs_diff(i64::from(saved.origin.y))
            });
        if let Some(monitor) = target {
            let _ = window.set_position(placement_position(
                monitor,
                window_size(monitor),
                saved.offset,
            ));
            return;
        }
    }
    if let Some(monitor) = default_monitor(app) {
        let _ = window.set_position(placement_position(
            &monitor,
            window_size(&monitor),
            default_offset(&monitor),
        ));
    }
}

pub fn remember_position(window: &WebviewWindow) -> Result<(), String> {
    let Some(monitor) = window.current_monitor().map_err(|e| e.to_string())? else {
        return Ok(());
    };
    let window_size = window.outer_size().map_err(|e| e.to_string())?;
    let position = window.outer_position().map_err(|e| e.to_string())?;
    save_placement(
        window.app_handle(),
        &monitor,
        offset_in(monitor.work_area(), window_size, position),
    )
}

#[tauri::command]
pub fn pet_remember_position(window: WebviewWindow) -> Result<(), String> {
    if window.label() != "companion" {
        return Err("The desktop pet window is not open.".into());
    }
    remember_position(&window)
}

#[tauri::command]
pub fn pet_reset_position(app: AppHandle) -> Result<(), String> {
    let monitor = default_monitor(&app).ok_or("No active display is available.")?;
    let offset = default_offset(&monitor);
    if let Some(window) = app.get_webview_window("companion") {
        window
            .set_position(placement_position(&monitor, window_size(&monitor), offset))
            .map_err(|e| e.to_string())?;
    }
    save_placement(&app, &monitor, offset)
}

#[tauri::command]
pub fn pet_move(window: WebviewWindow, direction: String) -> Result<(), String> {
    if window.label() != "companion" {
        return Err("The desktop pet window is not open.".into());
    }
    let (x, y) = match direction.as_str() {
        "left" => (-1, 0),
        "right" => (1, 0),
        "up" => (0, -1),
        "down" => (0, 1),
        _ => return Err("Unknown direction.".into()),
    };
    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or("No active display is available.")?;
    let size = window.outer_size().map_err(|e| e.to_string())?;
    let current = window.outer_position().map_err(|e| e.to_string())?;
    let amount = (16.0 * monitor.scale_factor()).round() as i32;
    let moved = PhysicalPosition::new(
        current.x.saturating_add(x * amount),
        current.y.saturating_add(y * amount),
    );
    let offset = offset_in(monitor.work_area(), size, moved);
    window
        .set_position(placement_position(&monitor, size, offset))
        .map_err(|e| e.to_string())?;
    save_placement(window.app_handle(), &monitor, offset)
}

fn codex_home() -> Option<PathBuf> {
    std::env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .or_else(|| crate::harness::home_dir().map(|h| h.join(".codex")))
}

/// Find the sprite sheet a Codex pet folder points at. `pet.json` may name it;
/// otherwise the first PNG or WebP in the folder is used.
fn sheet(dir: &Path, meta: &Value) -> Option<PathBuf> {
    let named = [
        "spritesheetPath",
        "spritesheet",
        "spriteSheet",
        "sprite",
        "image",
    ]
    .iter()
    .find_map(|k| meta[k].as_str())
    .and_then(|p| dir.join(p).canonicalize().ok())
    .filter(|p| p.is_file() && dir.canonicalize().is_ok_and(|d| p.starts_with(d)));
    named.or_else(|| {
        let mut files: Vec<_> = std::fs::read_dir(dir)
            .ok()?
            .flatten()
            .map(|e| e.path())
            .filter(|p| matches!(p.extension().and_then(|e| e.to_str()), Some("png" | "webp")))
            .collect();
        files.sort();
        files.into_iter().next()
    })
}

pub fn scan(root: &Path) -> Vec<Value> {
    let Ok(entries) = std::fs::read_dir(root) else {
        return vec![];
    };
    let mut out = vec![];
    for dir in entries.flatten().map(|e| e.path()).filter(|p| p.is_dir()) {
        let meta: Value = std::fs::read_to_string(dir.join("pet.json"))
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        let Some(file) = sheet(&dir, &meta) else {
            continue;
        };
        let Ok(bytes) = std::fs::read(&file) else {
            continue;
        };
        if bytes.is_empty() || bytes.len() > 20 * 1024 * 1024 {
            continue;
        }
        let mime = if file.extension().and_then(|e| e.to_str()) == Some("webp") {
            "image/webp"
        } else {
            "image/png"
        };
        let name = ["displayName", "name"]
            .iter()
            .find_map(|k| meta[k].as_str())
            .map(str::to_owned)
            .unwrap_or_else(|| dir.file_name().unwrap().to_string_lossy().into_owned());
        out.push(json!({
            "name": name,
            "description": meta["description"].as_str().unwrap_or(""),
            "mime": mime,
            "data": base64::engine::general_purpose::STANDARD.encode(bytes),
        }));
    }
    out
}

/// Pets hatched with Codex live in `$CODEX_HOME/pets/<pet>/`.
#[tauri::command]
pub fn codex_pets() -> Vec<Value> {
    codex_home()
        .map(|h| scan(&h.join("pets")))
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn placement_restores_inside_the_display_work_area() {
        let original = PhysicalRect {
            position: PhysicalPosition::new(-1600, 25),
            size: PhysicalSize::new(1600, 875),
        };
        let window = PhysicalSize::new(220, 210);
        let point = PhysicalPosition::new(-650, 480);
        let offset = offset_in(&original, window, point);
        assert_eq!(position_in(&original, window, offset), point);
        let smaller = PhysicalRect {
            position: PhysicalPosition::new(100, 22),
            size: PhysicalSize::new(1024, 600),
        };
        assert_eq!(
            position_in(&smaller, window, offset),
            PhysicalPosition::new(653, 289)
        );
        assert_eq!(
            position_in(&smaller, window, [2.0, -1.0]),
            PhysicalPosition::new(904, 22)
        );
        assert_eq!(
            position_in(&smaller, PhysicalSize::new(1800, 900), offset),
            smaller.position
        );
    }

    #[test]
    fn reads_named_and_fallback_sheets() {
        let d = tempfile::tempdir().unwrap();
        let a = d.path().join("pip");
        std::fs::create_dir(&a).unwrap();
        std::fs::write(
            a.join("pet.json"),
            r#"{"displayName":"Pip","spritesheetPath":"sheet.webp"}"#,
        )
        .unwrap();
        std::fs::write(a.join("sheet.webp"), b"RIFF").unwrap();
        let b = d.path().join("bolt");
        std::fs::create_dir(&b).unwrap();
        std::fs::write(b.join("x.png"), b"PNG").unwrap();
        let c = d.path().join("escape");
        std::fs::create_dir(&c).unwrap();
        std::fs::write(
            c.join("pet.json"),
            r#"{"spritesheetPath":"../pip/sheet.webp"}"#,
        )
        .unwrap();
        let mut found = super::scan(d.path());
        found.sort_by_key(|v| v["name"].as_str().unwrap().to_owned());
        let names: Vec<_> = found.iter().map(|v| v["name"].as_str().unwrap()).collect();
        assert_eq!(names, ["Pip", "bolt"]);
        assert_eq!(found[0]["mime"], "image/webp");
    }
}
