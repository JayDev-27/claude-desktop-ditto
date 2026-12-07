use base64::Engine;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

fn codex_home() -> Option<PathBuf> {
    std::env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".codex")))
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
