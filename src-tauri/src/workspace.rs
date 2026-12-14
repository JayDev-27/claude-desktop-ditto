use serde::Serialize;
use serde_json::Value;
#[cfg(target_os = "macos")]
use std::process::Command;
use std::{
    collections::HashSet,
    fs,
    io::Write,
    path::{Component, Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

pub type Result<T> = std::result::Result<T, String>;
pub struct Workspaces(pub Mutex<HashSet<PathBuf>>);
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
pub(crate) fn dir<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<PathBuf> {
    #[cfg(all(test, target_os = "windows"))]
    let dir = {
        let _ = app;
        home_dir()
            .join("AppData")
            .join("Roaming")
            .join("dev.ditto.workspace")
    };
    #[cfg(not(all(test, target_os = "windows")))]
    let dir = app.path().app_data_dir().map_err(err)?;
    fs::create_dir_all(&dir).map_err(err)?;
    Ok(dir)
}
pub(crate) fn atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let mut tmp =
        tempfile::NamedTempFile::new_in(path.parent().ok_or("Missing parent directory.")?)
            .map_err(err)?;
    tmp.write_all(bytes).map_err(err)?;
    if let Ok(meta) = fs::metadata(path) {
        tmp.as_file()
            .set_permissions(meta.permissions())
            .map_err(err)?
    }
    tmp.as_file().sync_all().map_err(err)?;
    tmp.persist(path).map_err(err)?;
    Ok(())
}
pub fn restore(app: &AppHandle) -> Workspaces {
    let roots = dir(app)
        .ok()
        .and_then(|p| fs::read(p.join("folders.json")).ok())
        .and_then(|v| serde_json::from_slice(&v).ok())
        .unwrap_or_default();
    Workspaces(Mutex::new(roots))
}
impl Workspaces {
    pub fn root(&self, s: &str) -> Result<PathBuf> {
        let p = PathBuf::from(s);
        if self.0.lock().unwrap().contains(&p) && p.canonicalize().ok().as_ref() == Some(&p) {
            Ok(p)
        } else {
            Err("Reopen this project using the folder picker.".into())
        }
    }
}
#[tauri::command]
pub fn load_state(app: AppHandle) -> Result<Value> {
    match fs::read(dir(&app)?.join("workspace.json")) {
        Ok(v) => serde_json::from_slice(&v).map_err(err),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Value::Null),
        Err(e) => Err(err(e)),
    }
}
#[tauri::command]
pub fn save_state(app: AppHandle, state: Value) -> Result<()> {
    let path = dir(&app)?.join("workspace.json");
    // Safety net: when a save would drop sessions, keep the previous file in
    // backups/ (the newest 10), so chats can always be recovered.
    if let Ok(old) = fs::read(&path) {
        let count = |v: &Value| v["threads"].as_array().map_or(0, |a| a.len());
        let before = serde_json::from_slice::<Value>(&old)
            .map(|v| count(&v))
            .unwrap_or(0);
        if count(&state) < before {
            let backups = dir(&app)?.join("backups");
            fs::create_dir_all(&backups).map_err(err)?;
            let stamp = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_or(0, |d| d.as_millis());
            atomic(&backups.join(format!("workspace-{stamp}.json")), &old)?;
            let mut files: Vec<_> = fs::read_dir(&backups)
                .map_err(err)?
                .filter_map(|e| e.ok().map(|e| e.path()))
                .filter(|p| p.extension().is_some_and(|x| x == "json"))
                .collect();
            files.sort();
            for f in files.iter().rev().skip(10) {
                let _ = fs::remove_file(f);
            }
        }
    }
    atomic(&path, &serde_json::to_vec(&state).map_err(err)?)
}
#[tauri::command]
pub async fn pick_project(app: AppHandle, ws: State<'_, Workspaces>) -> Result<Option<String>> {
    let Some(f) = app.dialog().file().blocking_pick_folder() else {
        return Ok(None);
    };
    let p = f.into_path().map_err(err)?.canonicalize().map_err(err)?;
    let mut roots = ws.0.lock().unwrap();
    roots.insert(p.clone());
    atomic(
        &dir(&app)?.join("folders.json"),
        &serde_json::to_vec(&*roots).map_err(err)?,
    )?;
    Ok(Some(p.to_string_lossy().into()))
}
/// Make a new, empty project folder in ~/Documents/Ditto and open it.
#[tauri::command]
pub fn new_project(name: String, app: AppHandle, ws: State<'_, Workspaces>) -> Result<String> {
    let clean: String = name
        .trim()
        .chars()
        .filter(|c| !matches!(c, '/' | '\\' | ':' | '\0'))
        .collect();
    let clean = clean.trim_start_matches('.').trim().to_string();
    if clean.is_empty() {
        return Err("Give the project a name.".into());
    }
    let base = app.path().document_dir().map_err(err)?.join("Ditto");
    fs::create_dir_all(&base).map_err(err)?;
    let mut p = base.join(&clean);
    let mut n = 2;
    while p.exists() {
        p = base.join(format!("{clean} {n}"));
        n += 1;
    }
    fs::create_dir(&p).map_err(err)?;
    let p = p.canonicalize().map_err(err)?;
    let mut roots = ws.0.lock().unwrap();
    roots.insert(p.clone());
    atomic(
        &dir(&app)?.join("folders.json"),
        &serde_json::to_vec(&*roots).map_err(err)?,
    )?;
    Ok(p.to_string_lossy().into())
}
/// What each saved folder is now, for the folder menu: "missing" (moved or
/// deleted, shown as "Not found"), "git" (a repository) or "folder".
#[tauri::command]
pub fn folder_kinds(paths: Vec<String>) -> Vec<&'static str> {
    paths.iter().map(|p| folder_kind(Path::new(p))).collect()
}
fn folder_kind(p: &Path) -> &'static str {
    if !p.is_dir() {
        "missing"
    } else if p.join(".git").exists() {
        "git"
    } else {
        "folder"
    }
}
fn relative(path: &str) -> Result<&Path> {
    let p = Path::new(path);
    if path.is_empty()
        || !p
            .components()
            .all(|v| matches!(v,Component::Normal(x) if !x.to_string_lossy().starts_with('.')))
    {
        Err("Choose a visible file inside the project.".into())
    } else {
        Ok(p)
    }
}
fn resolve(root: &Path, path: &str) -> Result<PathBuf> {
    let mut p = root.to_owned();
    for c in relative(path)?.components() {
        p.push(c);
        if fs::symlink_metadata(&p).is_ok_and(|m| m.file_type().is_symlink()) {
            return Err("Linked paths are excluded.".into());
        }
    }
    let parent = p
        .parent()
        .ok_or("Missing parent.")?
        .canonicalize()
        .map_err(err)?;
    if !parent.starts_with(root) {
        return Err("File is outside the project.".into());
    }
    Ok(p)
}
fn read_text(p: &Path) -> Result<String> {
    let meta = fs::metadata(p).map_err(err)?;
    if !meta.is_file() || meta.len() > 512 * 1024 {
        return Err("Select a text file under 512 KiB.".into());
    }
    let text = fs::read_to_string(p).map_err(|_| "Choose a UTF-8 text file.")?;
    if text.contains('\0') {
        return Err("This file contains binary data.".into());
    }
    Ok(text)
}
fn files(dir: &Path, root: &Path, out: &mut Vec<String>, depth: usize) -> Result<()> {
    if depth > 15 || out.len() >= 2000 {
        return Ok(());
    }
    let mut entries = fs::read_dir(dir)
        .map_err(err)?
        .filter_map(std::result::Result::ok)
        .collect::<Vec<_>>();
    entries.sort_by_key(|a| a.file_name());
    for item in entries {
        if out.len() >= 2000 {
            break;
        }
        let name = item.file_name();
        let s = name.to_string_lossy();
        if s.starts_with('.')
            || [
                "node_modules",
                "target",
                "dist",
                "build",
                "vendor",
                "__pycache__",
            ]
            .contains(&s.as_ref())
        {
            continue;
        }
        let ty = item.file_type().map_err(err)?;
        let p = item.path();
        if ty.is_dir() {
            let _ = files(&p, root, out, depth + 1);
        } else if ty.is_file() {
            out.push(p.strip_prefix(root).map_err(err)?.to_string_lossy().into());
        }
    }
    Ok(())
}
#[tauri::command]
pub async fn project_files(root: String, ws: State<'_, Workspaces>) -> Result<Vec<String>> {
    let p = ws.root(&root)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut out = Vec::new();
        files(&p, &p, &mut out, 0)?;
        Ok(out)
    })
    .await
    .map_err(err)?
}
#[tauri::command]
pub fn read_file(root: String, path: String, ws: State<Workspaces>) -> Result<Option<String>> {
    let p = resolve(&ws.root(&root)?, &path)?;
    if !p.try_exists().map_err(err)? {
        return Ok(None);
    }
    read_text(&p).map(Some)
}
/// Claude's "Add files" on a project page: copy the files you pick into the
/// project folder (never over an existing file) so chats use them as knowledge.
#[tauri::command]
pub async fn add_project_files(
    app: AppHandle,
    root: String,
    ws: State<'_, Workspaces>,
) -> Result<Vec<String>> {
    let root = ws.root(&root)?;
    let picked = app
        .dialog()
        .file()
        .blocking_pick_files()
        .unwrap_or_default();
    let sources = picked
        .into_iter()
        .map(|f| f.into_path().map_err(err))
        .collect::<Result<Vec<_>>>()?;
    copy_into(&root, &sources)
}

pub(crate) fn copy_into(root: &Path, sources: &[PathBuf]) -> Result<Vec<String>> {
    let mut added = Vec::new();
    for src in sources {
        if !src.is_file() || src.metadata().map_err(err)?.len() > 50 * 1024 * 1024 {
            continue;
        }
        let name = src
            .file_name()
            .and_then(|n| n.to_str())
            .ok_or("A file has no usable name.")?;
        let (stem, ext) = match name.rsplit_once('.') {
            Some((a, b)) if !a.is_empty() => (a.to_owned(), format!(".{b}")),
            _ => (name.to_owned(), String::new()),
        };
        // "notes.pdf", then "notes 2.pdf", "notes 3.pdf"…
        let mut n = 1;
        let dest = loop {
            let candidate = if n == 1 {
                name.to_owned()
            } else {
                format!("{stem} {n}{ext}")
            };
            let p = root.join(&candidate);
            if fs::symlink_metadata(&p).is_err() {
                break (p, candidate);
            }
            n += 1;
        };
        fs::copy(src, &dest.0).map_err(err)?;
        added.push(dest.1);
    }
    Ok(added)
}

/// The text of a PDF or Office document in the project, for project knowledge
/// like Claude's: Office files through macOS `textutil`, PDFs through PDFKit.
#[tauri::command]
pub async fn read_document(
    root: String,
    path: String,
    ws: State<'_, Workspaces>,
) -> Result<Option<String>> {
    let p = resolve(&ws.root(&root)?, &path)?;
    if !p.is_file() {
        return Ok(None);
    }
    tauri::async_runtime::spawn_blocking(move || document_text(&p))
        .await
        .map_err(err)?
}

pub(crate) fn document_text(p: &Path) -> Result<Option<String>> {
    if p.metadata().map_err(err)?.len() > 50 * 1024 * 1024 {
        return Ok(None);
    }
    #[cfg(target_os = "macos")]
    {
        let ext = p
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        let out = match ext.as_str() {
            "docx" | "doc" | "rtf" | "odt" => Command::new("/usr/bin/textutil")
                .args(["-convert", "txt", "-stdout"])
                .arg(p)
                .output(),
            "pdf" => Command::new("/usr/bin/osascript")
                .args([
                    "-l",
                    "JavaScript",
                    "-e",
                    "ObjC.import('PDFKit'); function run(a) { const d = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(a[0])); return d.isNil() || d.string.isNil() ? '' : d.string.js }",
                ])
                .arg(p)
                .output(),
            _ => return Ok(None),
        }
        .map_err(err)?;
        let text = String::from_utf8_lossy(&out.stdout).trim().to_owned();
        Ok((out.status.success() && !text.is_empty())
            .then(|| text.chars().take(2_000_000).collect()))
    }
    #[cfg(not(target_os = "macos"))]
    {
        let ext = p
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        let text = match ext.as_str() {
            "docx" => extract_zip_xml(p, "word/document.xml")?,
            "odt" => extract_zip_xml(p, "content.xml")?,
            "rtf" => extract_rtf(p)?,
            "pdf" => extract_pdf(p)?,
            _ => return Ok(None),
        };
        let trimmed = text.trim();
        Ok((!trimmed.is_empty()).then(|| trimmed.chars().take(2_000_000).collect()))
    }
}

#[cfg(not(target_os = "macos"))]
fn extract_zip_xml(p: &Path, entry_name: &str) -> Result<String> {
    use std::io::Read;
    let file = fs::File::open(p).map_err(err)?;
    let mut archive = zip::ZipArchive::new(file).map_err(err)?;
    let Ok(mut entry) = archive.by_name(entry_name) else {
        return Ok(String::new());
    };
    let mut xml = String::new();
    entry
        .by_ref()
        .take(10 * 1024 * 1024)
        .read_to_string(&mut xml)
        .map_err(err)?;
    Ok(strip_xml_tags(&xml))
}

#[cfg(not(target_os = "macos"))]
fn strip_xml_tags(xml: &str) -> String {
    let mut out = String::with_capacity(xml.len() / 2);
    let mut in_tag = false;
    let mut tag = String::new();
    for ch in xml.chars() {
        match ch {
            '<' => {
                in_tag = true;
                tag.clear();
            }
            '>' => {
                in_tag = false;
                let name = tag
                    .split_whitespace()
                    .next()
                    .unwrap_or("")
                    .trim_end_matches('/');
                if matches!(name, "/w:p" | "/text:p" | "w:br" | "text:line-break") {
                    out.push('\n');
                } else if matches!(name, "w:tab" | "text:tab") {
                    out.push('\t');
                }
            }
            _ if in_tag => tag.push(ch),
            _ => out.push(ch),
        }
    }
    decode_xml_entities(&out)
}

#[cfg(not(target_os = "macos"))]
fn decode_xml_entities(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(amp) = rest.find('&') {
        out.push_str(&rest[..amp]);
        let after = &rest[amp + 1..];
        if let Some(semi) = after.find(';').filter(|&i| i <= 12) {
            let entity = &after[..semi];
            let decoded = match entity {
                "lt" => Some('<'),
                "gt" => Some('>'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                "amp" => Some('&'),
                _ if entity.starts_with("#x") || entity.starts_with("#X") => {
                    u32::from_str_radix(&entity[2..], 16)
                        .ok()
                        .and_then(char::from_u32)
                }
                _ if entity.starts_with('#') => {
                    entity[1..].parse::<u32>().ok().and_then(char::from_u32)
                }
                _ => None,
            };
            if let Some(ch) = decoded {
                out.push(ch);
                rest = &after[semi + 1..];
                continue;
            }
        }
        out.push('&');
        rest = after;
    }
    out.push_str(rest);
    out
}

#[cfg(not(target_os = "macos"))]
fn extract_rtf(p: &Path) -> Result<String> {
    let raw = fs::read_to_string(p).unwrap_or_default();
    let mut out = String::with_capacity(raw.len() / 2);
    let mut chars = raw.chars().peekable();
    let mut uc_stack: Vec<usize> = vec![1];
    let mut skip_depth: Option<usize> = None;
    let mut skip_chars: usize = 0;
    while let Some(c) = chars.next() {
        match c {
            '{' => {
                let cur_uc = *uc_stack.last().unwrap_or(&1);
                uc_stack.push(cur_uc);
            }
            '}' => {
                if skip_depth.is_some_and(|d| uc_stack.len() <= d) {
                    skip_depth = None;
                }
                if uc_stack.len() > 1 {
                    uc_stack.pop();
                }
            }
            '\\' => {
                if let Some(&next) = chars.peek() {
                    if matches!(next, '\\' | '{' | '}') {
                        chars.next();
                        if skip_depth.is_none() {
                            if skip_chars > 0 {
                                skip_chars -= 1;
                            } else {
                                out.push(next);
                            }
                        }
                        continue;
                    }
                    if next == '\'' {
                        chars.next();
                        let h1 = chars.next();
                        let h2 = chars.next();
                        if let (Some(a), Some(b)) = (h1, h2) {
                            if let Ok(byte) = u8::from_str_radix(&format!("{a}{b}"), 16) {
                                if skip_depth.is_none() {
                                    if skip_chars > 0 {
                                        skip_chars -= 1;
                                    } else {
                                        out.push(byte as char);
                                    }
                                }
                            }
                        }
                        continue;
                    }
                    if next == '*' {
                        chars.next();
                        if skip_depth.is_none() {
                            skip_depth = Some(uc_stack.len());
                        }
                        continue;
                    }
                    if !next.is_ascii_alphabetic() {
                        chars.next();
                        if next == '~' && skip_depth.is_none() {
                            if skip_chars > 0 {
                                skip_chars -= 1;
                            } else {
                                out.push(' ');
                            }
                        }
                        continue;
                    }
                    let mut word = String::new();
                    while let Some(&ch) = chars.peek() {
                        if ch.is_ascii_alphabetic() {
                            word.push(ch);
                            chars.next();
                        } else {
                            break;
                        }
                    }
                    let mut param = String::new();
                    while let Some(&ch) = chars.peek() {
                        if ch.is_ascii_digit() || (param.is_empty() && ch == '-') {
                            param.push(ch);
                            chars.next();
                        } else {
                            break;
                        }
                    }
                    if chars.peek() == Some(&' ') {
                        chars.next();
                    }
                    if word == "uc" {
                        if let Ok(n) = param.parse::<usize>() {
                            if let Some(top) = uc_stack.last_mut() {
                                *top = n;
                            }
                        }
                    } else if word == "u" && skip_depth.is_none() {
                        if let Ok(n) = param.parse::<i32>() {
                            let cp = if n < 0 { (n + 65536) as u32 } else { n as u32 };
                            if let Some(ch) = char::from_u32(cp) {
                                out.push(ch);
                            }
                            skip_chars = *uc_stack.last().unwrap_or(&1);
                        }
                    } else if matches!(
                        word.as_str(),
                        "fonttbl" | "colortbl" | "stylesheet" | "info" | "pict" | "object"
                    ) && skip_depth.is_none()
                    {
                        skip_depth = Some(uc_stack.len());
                    } else if matches!(word.as_str(), "par" | "line") && skip_depth.is_none() {
                        out.push('\n');
                    } else if word == "tab" && skip_depth.is_none() {
                        out.push('\t');
                    }
                }
            }
            '\r' | '\n' => {}
            _ if skip_depth.is_none() => {
                if skip_chars > 0 {
                    skip_chars -= 1;
                } else {
                    out.push(c);
                }
            }
            _ => {}
        }
    }
    Ok(out)
}

#[cfg(not(target_os = "macos"))]
fn extract_pdf(p: &Path) -> Result<String> {
    const MAX_PDF_CHARS: usize = 2_000_000;
    const MAX_TOTAL_DECODED: usize = 32 * 1024 * 1024;
    let data = fs::read(p).map_err(err)?;
    let mut out = String::new();
    let mut pos = 0usize;
    let mut total_decoded = 0usize;
    let mut char_count = 0usize;
    while let Some(rel) = find_bytes(&data[pos..], b"stream") {
        if char_count >= MAX_PDF_CHARS || total_decoded >= MAX_TOTAL_DECODED {
            break;
        }
        let kw_pos = pos + rel;
        let after_kw = kw_pos + b"stream".len();
        let data_start = if data.get(after_kw..after_kw + 2) == Some(b"\r\n") {
            after_kw + 2
        } else if data.get(after_kw) == Some(&b'\n') || data.get(after_kw) == Some(&b'\r') {
            after_kw + 1
        } else {
            pos = after_kw;
            continue;
        };
        let Some(end_rel) = find_bytes(&data[data_start..], b"endstream") else {
            break;
        };
        let mut data_end = data_start + end_rel;
        while data_end > data_start && matches!(data[data_end - 1], b'\n' | b'\r') {
            data_end -= 1;
        }
        let is_flate = stream_dictionary(&data, kw_pos)
            .is_some_and(|dict| find_bytes(dict, b"/FlateDecode").is_some());
        let raw_stream = &data[data_start..data_end];
        let decoded: Vec<u8> = if is_flate {
            inflate_zlib(raw_stream).unwrap_or_default()
        } else {
            raw_stream.to_vec()
        };
        total_decoded += decoded.len();
        if total_decoded > MAX_TOTAL_DECODED {
            break;
        }
        if !decoded.is_empty() {
            extract_pdf_text_ops(&decoded, &mut out, &mut char_count, MAX_PDF_CHARS);
        }
        pos = data_start + end_rel + b"endstream".len();
    }
    Ok(out)
}

#[cfg(not(target_os = "macos"))]
fn stream_dictionary(data: &[u8], kw_pos: usize) -> Option<&[u8]> {
    let mut end = kw_pos;
    while end > 0 && data[end - 1].is_ascii_whitespace() {
        end -= 1;
    }
    if end < 2 || &data[end - 2..end] != b">>" {
        return None;
    }
    let mut depth = 1usize;
    let mut i = end - 2;
    let floor = kw_pos.saturating_sub(4096);
    while i >= floor + 2 {
        if &data[i - 2..i] == b">>" {
            depth += 1;
            i -= 2;
        } else if &data[i - 2..i] == b"<<" {
            depth -= 1;
            if depth == 0 {
                return Some(&data[i - 2..end]);
            }
            i -= 2;
        } else {
            i -= 1;
        }
    }
    if i >= 2 && &data[..2] == b"<<" && depth == 1 {
        return Some(&data[..end]);
    }
    None
}

#[cfg(not(target_os = "macos"))]
fn find_bytes(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    haystack.windows(needle.len()).position(|w| w == needle)
}

#[cfg(not(target_os = "macos"))]
fn push_bounded(out: &mut String, text: &str, char_count: &mut usize, max_chars: usize) {
    for ch in text.chars() {
        if *char_count >= max_chars {
            break;
        }
        out.push(ch);
        *char_count += 1;
    }
}

#[cfg(not(target_os = "macos"))]
fn extract_pdf_text_ops(stream: &[u8], out: &mut String, char_count: &mut usize, max_chars: usize) {
    let mut i = 0usize;
    let mut in_text = false;
    while i < stream.len() && *char_count < max_chars {
        let b = stream[i];
        if b == b'B' && stream.get(i..i + 2) == Some(b"BT") && is_pdf_sep(stream, i + 2) {
            in_text = true;
            i += 2;
            continue;
        }
        if b == b'E' && stream.get(i..i + 2) == Some(b"ET") && is_pdf_sep(stream, i + 2) {
            if in_text && !out.ends_with('\n') && !out.is_empty() {
                push_bounded(out, "\n", char_count, max_chars);
            }
            in_text = false;
            i += 2;
            continue;
        }
        if !in_text {
            i += 1;
            continue;
        }
        if b == b'(' {
            let (s, next) = parse_pdf_literal(stream, i);
            i = next;
            if next_pdf_op_is_show(stream, i) {
                push_bounded(out, &s, char_count, max_chars);
            }
            continue;
        }
        if b == b'<' && stream.get(i + 1) != Some(&b'<') {
            let (s, next) = parse_pdf_hex(stream, i);
            i = next;
            if next_pdf_op_is_show(stream, i) {
                push_bounded(out, &s, char_count, max_chars);
            }
            continue;
        }
        if b == b'[' {
            i += 1;
            let mut chunk = String::new();
            while i < stream.len() && stream[i] != b']' {
                if stream[i] == b'(' {
                    let (s, next) = parse_pdf_literal(stream, i);
                    chunk.push_str(&s);
                    i = next;
                } else if stream[i] == b'<' && stream.get(i + 1) != Some(&b'<') {
                    let (s, next) = parse_pdf_hex(stream, i);
                    chunk.push_str(&s);
                    i = next;
                } else if stream[i] == b'-' || stream[i].is_ascii_digit() {
                    let start = i;
                    if stream[i] == b'-' {
                        i += 1;
                    }
                    while i < stream.len() && (stream[i].is_ascii_digit() || stream[i] == b'.') {
                        i += 1;
                    }
                    if let Ok(num) = std::str::from_utf8(&stream[start..i])
                        .unwrap_or("")
                        .parse::<f32>()
                    {
                        if num < -120.0 && !chunk.ends_with(' ') {
                            chunk.push(' ');
                        }
                    }
                } else {
                    i += 1;
                }
            }
            if i < stream.len() && stream[i] == b']' {
                i += 1;
            }
            if next_pdf_op_is_show(stream, i) {
                push_bounded(out, &chunk, char_count, max_chars);
            }
            continue;
        }
        if b == b'T'
            && matches!(stream.get(i + 1), Some(b'd' | b'D' | b'*'))
            && !out.ends_with('\n')
            && !out.is_empty()
        {
            push_bounded(out, "\n", char_count, max_chars);
            i += 2;
            continue;
        }
        i += 1;
    }
}

#[cfg(not(target_os = "macos"))]
fn parse_pdf_hex(buf: &[u8], mut i: usize) -> (String, usize) {
    i += 1; // skip '<'
    let mut nibbles = Vec::new();
    while i < buf.len() && buf[i] != b'>' {
        let c = buf[i];
        if let Some(v) = match c {
            b'0'..=b'9' => Some(c - b'0'),
            b'a'..=b'f' => Some(c - b'a' + 10),
            b'A'..=b'F' => Some(c - b'A' + 10),
            _ => None,
        } {
            nibbles.push(v);
        }
        i += 1;
    }
    if i < buf.len() && buf[i] == b'>' {
        i += 1;
    }
    if nibbles.len() % 2 == 1 {
        nibbles.push(0);
    }
    let bytes: Vec<u8> = nibbles
        .as_chunks::<2>()
        .0
        .iter()
        .map(|p| (p[0] << 4) | p[1])
        .collect();
    let text = if bytes.starts_with(&[0xFE, 0xFF]) {
        let units: Vec<u16> = bytes[2..]
            .as_chunks::<2>()
            .0
            .iter()
            .map(|c| u16::from_be_bytes(*c))
            .collect();
        String::from_utf16_lossy(&units)
    } else {
        String::from_utf8_lossy(&bytes).into_owned()
    };
    (text, i)
}

#[cfg(not(target_os = "macos"))]
fn is_pdf_sep(buf: &[u8], idx: usize) -> bool {
    buf.get(idx)
        .is_none_or(|c| c.is_ascii_whitespace() || matches!(c, b'(' | b'[' | b'/' | b'<'))
}

#[cfg(not(target_os = "macos"))]
fn next_pdf_op_is_show(buf: &[u8], mut i: usize) -> bool {
    while i < buf.len() && buf[i].is_ascii_whitespace() {
        i += 1;
    }
    matches!(buf.get(i..i + 2), Some(b"Tj" | b"TJ")) || matches!(buf.get(i), Some(b'\'' | b'"'))
}

#[cfg(not(target_os = "macos"))]
fn parse_pdf_literal(buf: &[u8], mut i: usize) -> (String, usize) {
    i += 1; // skip '('
    let mut bytes = Vec::new();
    let mut depth = 1usize;
    while i < buf.len() && depth > 0 {
        match buf[i] {
            b'\\' => {
                i += 1;
                if i >= buf.len() {
                    break;
                }
                match buf[i] {
                    b'n' => bytes.push(b'\n'),
                    b'r' => bytes.push(b'\r'),
                    b't' => bytes.push(b'\t'),
                    b'b' => bytes.push(0x08),
                    b'f' => bytes.push(0x0c),
                    b'(' | b')' | b'\\' => bytes.push(buf[i]),
                    b'\r' => {
                        if buf.get(i + 1) == Some(&b'\n') {
                            i += 1;
                        }
                    }
                    b'\n' => {}
                    c if (b'0'..=b'7').contains(&c) => {
                        let mut val = (c - b'0') as u16;
                        for _ in 0..2 {
                            if let Some(&d) = buf.get(i + 1) {
                                if (b'0'..=b'7').contains(&d) {
                                    val = val * 8 + (d - b'0') as u16;
                                    i += 1;
                                    continue;
                                }
                            }
                            break;
                        }
                        bytes.push((val & 0xFF) as u8);
                    }
                    other => bytes.push(other),
                }
                i += 1;
            }
            b'(' => {
                depth += 1;
                bytes.push(b'(');
                i += 1;
            }
            b')' => {
                depth -= 1;
                if depth > 0 {
                    bytes.push(b')');
                }
                i += 1;
            }
            other => {
                bytes.push(other);
                i += 1;
            }
        }
    }
    let text = if bytes.starts_with(&[0xFE, 0xFF]) {
        let units: Vec<u16> = bytes[2..]
            .as_chunks::<2>()
            .0
            .iter()
            .map(|c| u16::from_be_bytes(*c))
            .collect();
        String::from_utf16_lossy(&units)
    } else {
        String::from_utf8_lossy(&bytes).into_owned()
    };
    (text, i)
}

/// Minimal pure-Rust zlib + RFC 1951 deflate decompressor for PDF `/FlateDecode` streams.
#[cfg(not(target_os = "macos"))]
fn inflate_zlib(input: &[u8]) -> Option<Vec<u8>> {
    if input.len() < 2 {
        return None;
    }
    let cmf = input[0];
    let flg = input[1];
    if (cmf & 0x0F) != 8 || !((cmf as u16) * 256 + (flg as u16)).is_multiple_of(31) {
        return None;
    }
    let mut start = 2usize;
    if (flg & 0x20) != 0 {
        start += 4;
    }
    if start >= input.len() {
        return None;
    }
    inflate_raw(&input[start..])
}

#[cfg(not(target_os = "macos"))]
struct BitReader<'a> {
    data: &'a [u8],
    pos: usize,
    bit_buf: u32,
    bit_count: u8,
}

#[cfg(not(target_os = "macos"))]
impl<'a> BitReader<'a> {
    fn new(data: &'a [u8]) -> Self {
        Self {
            data,
            pos: 0,
            bit_buf: 0,
            bit_count: 0,
        }
    }
    fn ensure(&mut self, n: u8) -> Option<()> {
        while self.bit_count < n {
            let b = *self.data.get(self.pos)?;
            self.pos += 1;
            self.bit_buf |= (b as u32) << self.bit_count;
            self.bit_count += 8;
        }
        Some(())
    }
    fn read_bits(&mut self, n: u8) -> Option<u32> {
        if n == 0 {
            return Some(0);
        }
        self.ensure(n)?;
        let val = self.bit_buf & ((1u32 << n) - 1);
        self.bit_buf >>= n;
        self.bit_count -= n;
        Some(val)
    }
    fn align_byte(&mut self) {
        let drop = self.bit_count % 8;
        self.bit_buf >>= drop;
        self.bit_count -= drop;
    }
    fn read_u16_le(&mut self) -> Option<u16> {
        self.align_byte();
        let lo = self.read_bits(8)? as u16;
        let hi = self.read_bits(8)? as u16;
        Some(lo | (hi << 8))
    }
}

#[cfg(not(target_os = "macos"))]
struct HuffTree {
    counts: [u16; 16],
    symbols: Vec<u16>,
}

#[cfg(not(target_os = "macos"))]
impl HuffTree {
    fn build(lengths: &[u8]) -> Option<Self> {
        let mut counts = [0u16; 16];
        for &l in lengths {
            if l as usize >= 16 {
                return None;
            }
            if l > 0 {
                counts[l as usize] += 1;
            }
        }
        let mut offs = [0u16; 16];
        let mut sum = 0u16;
        for bits in 1..16 {
            offs[bits] = sum;
            sum = sum.checked_add(counts[bits])?;
        }
        let mut symbols = vec![0u16; sum as usize];
        for (sym, &l) in lengths.iter().enumerate() {
            if l > 0 {
                let idx = offs[l as usize] as usize;
                offs[l as usize] += 1;
                symbols[idx] = sym as u16;
            }
        }
        Some(Self { counts, symbols })
    }
    fn decode(&self, r: &mut BitReader<'_>) -> Option<u16> {
        let mut code = 0i32;
        let mut first = 0i32;
        let mut index = 0i32;
        for len in 1..=15 {
            code |= r.read_bits(1)? as i32;
            let count = self.counts[len] as i32;
            if code - count < first {
                return self.symbols.get((index + (code - first)) as usize).copied();
            }
            index += count;
            first += count;
            first <<= 1;
            code <<= 1;
        }
        None
    }
}

#[cfg(not(target_os = "macos"))]
fn inflate_raw(data: &[u8]) -> Option<Vec<u8>> {
    const MAX_OUT: usize = 8 * 1024 * 1024;
    const LEN_BASE: [u16; 29] = [
        3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115,
        131, 163, 195, 227, 258,
    ];
    const LEN_EXT: [u8; 29] = [
        0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
    ];
    const DIST_BASE: [u16; 30] = [
        1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537,
        2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
    ];
    const DIST_EXT: [u8; 30] = [
        0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12,
        13, 13,
    ];
    const CL_ORDER: [usize; 19] = [
        16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15,
    ];

    let mut r = BitReader::new(data);
    let mut out = Vec::new();
    loop {
        let bfinal = r.read_bits(1)?;
        let btype = r.read_bits(2)?;
        match btype {
            0 => {
                let len = r.read_u16_le()? as usize;
                let nlen = r.read_u16_le()? as usize;
                if len ^ nlen != 0xFFFF || out.len() + len > MAX_OUT {
                    return None;
                }
                for _ in 0..len {
                    out.push(r.read_bits(8)? as u8);
                }
            }
            1 | 2 => {
                let (lit_tree, dist_tree) = if btype == 1 {
                    let mut lit_len = [0u8; 288];
                    lit_len[..=143].fill(8);
                    lit_len[144..=255].fill(9);
                    lit_len[256..=279].fill(7);
                    lit_len[280..=287].fill(8);
                    let dist_len = [5u8; 32];
                    (HuffTree::build(&lit_len)?, HuffTree::build(&dist_len)?)
                } else {
                    let hlit = r.read_bits(5)? as usize + 257;
                    let hdist = r.read_bits(5)? as usize + 1;
                    let hclen = r.read_bits(4)? as usize + 4;
                    let mut cl_len = [0u8; 19];
                    for i in 0..hclen {
                        cl_len[CL_ORDER[i]] = r.read_bits(3)? as u8;
                    }
                    let cl_tree = HuffTree::build(&cl_len)?;
                    let total = hlit + hdist;
                    let mut lengths = Vec::with_capacity(total);
                    while lengths.len() < total {
                        let sym = cl_tree.decode(&mut r)?;
                        match sym {
                            0..=15 => lengths.push(sym as u8),
                            16 => {
                                let rep = r.read_bits(2)? as usize + 3;
                                let prev = *lengths.last()?;
                                lengths.resize((lengths.len() + rep).min(total), prev);
                            }
                            17 => {
                                let rep = r.read_bits(3)? as usize + 3;
                                lengths.resize((lengths.len() + rep).min(total), 0);
                            }
                            18 => {
                                let rep = r.read_bits(7)? as usize + 11;
                                lengths.resize((lengths.len() + rep).min(total), 0);
                            }
                            _ => return None,
                        }
                    }
                    (
                        HuffTree::build(&lengths[..hlit])?,
                        HuffTree::build(&lengths[hlit..])?,
                    )
                };
                loop {
                    let sym = lit_tree.decode(&mut r)?;
                    match sym {
                        0..=255 => {
                            if out.len() >= MAX_OUT {
                                return None;
                            }
                            out.push(sym as u8);
                        }
                        256 => break,
                        257..=285 => {
                            let idx = (sym - 257) as usize;
                            let len = LEN_BASE[idx] as usize + r.read_bits(LEN_EXT[idx])? as usize;
                            let d_sym = dist_tree.decode(&mut r)? as usize;
                            if d_sym >= 30 {
                                return None;
                            }
                            let dist =
                                DIST_BASE[d_sym] as usize + r.read_bits(DIST_EXT[d_sym])? as usize;
                            if dist == 0 || dist > out.len() || out.len() + len > MAX_OUT {
                                return None;
                            }
                            for _ in 0..len {
                                let b = out[out.len() - dist];
                                out.push(b);
                            }
                        }
                        _ => return None,
                    }
                }
            }
            _ => return None,
        }
        if bfinal == 1 {
            break;
        }
    }
    Some(out)
}
#[tauri::command]
pub fn apply_edit(
    root: String,
    path: String,
    before: Option<String>,
    after: String,
    ws: State<Workspaces>,
) -> Result<()> {
    let p = resolve(&ws.root(&root)?, &path)?;
    if after.len() > 512 * 1024 {
        return Err("Proposed edit exceeds 512 KiB.".into());
    }
    if before.is_none() {
        let mut tmp = tempfile::NamedTempFile::new_in(p.parent().unwrap()).map_err(err)?;
        tmp.write_all(after.as_bytes()).map_err(err)?;
        tmp.persist_noclobber(&p)
            .map_err(|_| "A file already exists at this path. Reopen the proposal.")?;
        return Ok(());
    }
    if Some(read_text(&p)?) != before {
        return Err("This file changed since review. Reopen the proposal.".into());
    }
    atomic(&p, after.as_bytes())
}
#[derive(Serialize)]
pub struct Attachment {
    #[serde(skip_serializing_if = "Option::is_none")]
    mime: Option<String>,
    name: String,
    content: String,
}
/// Claude's "Take a screenshot": macOS's own area picker, or the Snipping Tool's
/// on Windows (the whole screen if it isn't installed); Esc cancels.
#[tauri::command]
pub async fn take_screenshot(app: AppHandle) -> Result<Option<Attachment>> {
    use base64::Engine;
    let main = app.get_webview_window("main");
    if let Some(w) = &main {
        let _ = w.hide();
    }
    let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
    let file = dir.path().join("screenshot.png");
    #[cfg(target_os = "macos")]
    let status = tokio::process::Command::new("/usr/sbin/screencapture")
        .args(["-i", "-x", "-t", "png"])
        .arg(&file)
        .status()
        .await;
    #[cfg(target_os = "windows")]
    let snipped = {
        // Showing Ditto again (from the tray) stops the wait.
        let shown = main.clone();
        tauri::async_runtime::spawn_blocking(move || {
            crate::snip::region(|| {
                shown
                    .as_ref()
                    .is_some_and(|w| w.is_visible().unwrap_or(false))
            })
        })
        .await
        .unwrap_or_else(|e| Err(e.to_string()))
    };
    #[cfg(target_os = "windows")]
    let status = match snipped {
        Ok(crate::snip::Outcome::Png(png)) => {
            std::fs::write(&file, png).map(|_| std::process::ExitStatus::default())
        }
        Ok(crate::snip::Outcome::Cancelled) => Ok(std::process::ExitStatus::default()),
        Err(e) => Err(std::io::Error::other(e)),
        // No Snipping Tool: capture the whole screen as before.
        Ok(crate::snip::Outcome::Unavailable) => {
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            let script = r#"
Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public class Dpi { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
[void][Dpi]::SetProcessDPIAware()
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$bounds = [System.Windows.Forms.SystemInformation]::VirtualScreen
$bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$path = $env:DITTO_SCREENSHOT_PATH
$bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
if ((Get-Item $path).Length -gt 3145728 -and ($bmp.Width -gt 2000 -or $bmp.Height -gt 2000)) {
    $scale = [Math]::Min(2000.0 / $bmp.Width, 2000.0 / $bmp.Height)
    $w = [int][Math]::Round($bmp.Width * $scale)
    $h = [int][Math]::Round($bmp.Height * $scale)
    $scaled = New-Object System.Drawing.Bitmap($w, $h)
    $sg = [System.Drawing.Graphics]::FromImage($scaled)
    $sg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $sg.DrawImage($bmp, 0, 0, $w, $h)
    $scaled.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $sg.Dispose()
    $scaled.Dispose()
}
$bmp.Dispose()
"#;
            tokio::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", script])
                .env("DITTO_SCREENSHOT_PATH", &file)
                .creation_flags(CREATE_NO_WINDOW)
                .status()
                .await
        }
    };
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let status: std::io::Result<std::process::ExitStatus> = Err(std::io::Error::new(
        std::io::ErrorKind::Unsupported,
        "Screenshots are not supported on this platform.",
    ));
    if let Some(w) = &main {
        let _ = w.show();
        let _ = w.set_focus();
    }
    status.map_err(|e| format!("Could not take a screenshot: {e}"))?;
    if !file.exists() {
        return Ok(None);
    }
    // Large Retina captures are scaled down to stay under the 4 MiB image limit.
    #[cfg(target_os = "macos")]
    if std::fs::metadata(&file).map(|m| m.len()).unwrap_or(0) > 3 * 1024 * 1024 {
        let _ = tokio::process::Command::new("/usr/bin/sips")
            .args(["-Z", "2000"])
            .arg(&file)
            .output()
            .await;
    }
    let bytes = std::fs::read(&file).map_err(|e| e.to_string())?;
    Ok(Some(Attachment {
        mime: Some("image/png".into()),
        name: "Screenshot.png".into(),
        content: base64::engine::general_purpose::STANDARD.encode(bytes),
    }))
}
#[tauri::command]
pub async fn attach_text(app: AppHandle) -> Result<Vec<Attachment>> {
    let mut out = Vec::new();
    for f in app
        .dialog()
        .file()
        .blocking_pick_files()
        .unwrap_or_default()
    {
        let p = f.into_path().map_err(err)?;
        let mime = match p
            .extension()
            .and_then(|x| x.to_str())
            .unwrap_or("")
            .to_ascii_lowercase()
            .as_str()
        {
            "png" => Some("image/png"),
            "jpg" | "jpeg" => Some("image/jpeg"),
            "webp" => Some("image/webp"),
            _ => None,
        };
        let content = if mime.is_some() {
            use base64::Engine;
            if fs::metadata(&p).map_err(err)?.len() > 4 * 1024 * 1024 {
                return Err("Choose an image under 4 MiB.".into());
            }
            base64::engine::general_purpose::STANDARD.encode(fs::read(&p).map_err(err)?)
        } else {
            read_text(&p)?
        };
        out.push(Attachment {
            mime: mime.map(str::to_owned),
            name: p.file_name().unwrap_or_default().to_string_lossy().into(),
            content,
        });
    }
    Ok(out)
}
#[tauri::command]
pub async fn export_text(app: AppHandle, name: String, content: String) -> Result<bool> {
    let Some(f) = app
        .dialog()
        .file()
        .set_file_name(&name)
        .blocking_save_file()
    else {
        return Ok(false);
    };
    atomic(&f.into_path().map_err(err)?, content.as_bytes())?;
    Ok(true)
}
/// Settings → General → Downloads: a free name in the folder, like a
/// browser's "notes (2).md", using only the file-name part of `name`.
fn download_path(folder: &Path, name: &str) -> PathBuf {
    let name = Path::new(name)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .filter(|n| !n.starts_with('.') && !n.is_empty())
        .unwrap_or_else(|| "download.txt".into());
    let first = folder.join(&name);
    if !first.exists() {
        return first;
    }
    let p = Path::new(&name);
    let stem = p.file_stem().unwrap_or_default().to_string_lossy();
    let ext = p
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();
    (2..10_000)
        .map(|i| folder.join(format!("{stem} ({i}){ext}")))
        .find(|c| !c.exists())
        .unwrap_or(first)
}
#[tauri::command]
pub async fn save_download(name: String, content: String, folder: String) -> Result<String> {
    let dir = if folder.is_empty() {
        home_dir().join("Downloads")
    } else {
        PathBuf::from(&folder)
    };
    if !dir.is_absolute() || !dir.is_dir() {
        return Err(format!(
            "{} isn't a folder Ditto can save to.",
            dir.display()
        ));
    }
    let path = download_path(&dir, &name);
    atomic(&path, content.as_bytes())?;
    Ok(path.to_string_lossy().into_owned())
}
#[tauri::command]
pub async fn pick_download_folder(app: AppHandle) -> Result<Option<String>> {
    let Some(f) = app.dialog().file().blocking_pick_folder() else {
        return Ok(None);
    };
    Ok(Some(
        f.into_path().map_err(err)?.to_string_lossy().into_owned(),
    ))
}
#[tauri::command]
pub async fn git_diff(root: String, ws: State<'_, Workspaces>) -> Result<String> {
    use tokio::process::Command;
    let p = ws.root(&root)?;
    let run = |args: &'static [&'static str]| {
        let git_bin = if cfg!(windows) { "git" } else { "/usr/bin/git" };
        let mut cmd = Command::new(git_bin);
        cmd.current_dir(&p)
            .args(["-c", "core.fsmonitor=false", "-c", "core.pager=cat"])
            .args(args)
            .env("GIT_OPTIONAL_LOCKS", "0")
            .kill_on_drop(true);
        async move {
            let o = tokio::time::timeout(std::time::Duration::from_secs(12), cmd.output())
                .await
                .map_err(|_| "Git timed out.")?
                .map_err(err)?;
            if !o.status.success() {
                return Err(String::from_utf8_lossy(&o.stderr).trim().to_string());
            }
            Ok(String::from_utf8_lossy(&o.stdout[..o.stdout.len().min(300_000)]).into_owned())
        }
    };
    let status = run(&["status", "--short", "--untracked-files=normal"]).await?;
    let staged = run(&["diff", "--cached", "--no-ext-diff", "--no-textconv", "--"]).await?;
    let diff = run(&["diff", "--no-ext-diff", "--no-textconv", "--"]).await?;
    Ok([status, staged, diff]
        .into_iter()
        .filter(|v| !v.is_empty())
        .collect::<Vec<_>>()
        .join("\n"))
}
#[derive(Serialize)]
pub struct Skill {
    name: String,
    content: String,
}
#[tauri::command]
pub async fn import_skills(app: AppHandle) -> Result<Vec<Skill>> {
    let Some(f) = app.dialog().file().blocking_pick_folder() else {
        return Ok(vec![]);
    };
    let root = f.into_path().map_err(err)?.canonicalize().map_err(err)?;
    let mut entries = Vec::new();
    files(&root, &root, &mut entries, 0)?;
    let mut result = Vec::new();
    for path in entries
        .into_iter()
        .filter(|v| v == "SKILL.md" || v.ends_with("/SKILL.md"))
        .take(100)
    {
        let p = resolve(&root, &path)?;
        let content = read_text(&p)?;
        let name = p
            .parent()
            .and_then(Path::file_name)
            .unwrap_or_default()
            .to_string_lossy()
            .into();
        result.push(Skill { name, content });
    }
    if result.is_empty() {
        return Err("This folder contains no SKILL.md files.".into());
    }
    Ok(result)
}
#[cfg(test)]
mod tests {
    #[test]
    fn folder_kinds_tell_missing_git_and_plain_folders_apart() {
        let base = std::env::temp_dir().join(format!("ditto-kinds-{}", std::process::id()));
        let repo = base.join("repo");
        let plain = base.join("plain");
        fs::create_dir_all(repo.join(".git")).unwrap();
        fs::create_dir_all(&plain).unwrap();
        let kinds = super::folder_kinds(vec![
            repo.to_string_lossy().into(),
            plain.to_string_lossy().into(),
            base.join("gone").to_string_lossy().into(),
        ]);
        assert_eq!(kinds, vec!["git", "folder", "missing"]);
        fs::remove_dir_all(&base).unwrap();
    }
    #[test]
    fn adds_files_to_a_project_without_overwriting() {
        let root = tempfile::tempdir().unwrap();
        let src = tempfile::tempdir().unwrap();
        let a = src.path().join("notes.pdf");
        std::fs::write(&a, "new").unwrap();
        std::fs::write(root.path().join("notes.pdf"), "old").unwrap();
        let added = super::copy_into(
            root.path(),
            &[a.clone(), a.clone(), src.path().join("missing.txt")],
        )
        .unwrap();
        assert_eq!(added, ["notes 2.pdf", "notes 3.pdf"]);
        assert_eq!(
            std::fs::read_to_string(root.path().join("notes.pdf")).unwrap(),
            "old"
        );
        assert_eq!(
            std::fs::read_to_string(root.path().join("notes 2.pdf")).unwrap(),
            "new"
        );
    }
    #[cfg(not(target_os = "macos"))]
    #[test]
    fn reads_docx_and_rtf_documents() {
        use std::io::Write;
        let dir = tempfile::tempdir().unwrap();
        let docx = dir.path().join("plan.docx");
        {
            let file = std::fs::File::create(&docx).unwrap();
            let mut zw = zip::ZipWriter::new(file);
            zw.start_file(
                "word/document.xml",
                zip::write::SimpleFileOptions::default(),
            )
            .unwrap();
            zw.write_all(
                br#"<w:document><w:body><w:p><w:pPr><w:jc/></w:pPr><w:r><w:t>Quarterly&#8217;s<w:tab/>plan</w:t></w:r></w:p><w:p><w:r><w:t>Ship connectors &amp; docs &amp;amp;lt;tag&amp;amp;gt;.</w:t></w:r></w:p></w:body></w:document>"#,
            )
            .unwrap();
            zw.finish().unwrap();
        }
        let doc_text = super::document_text(&docx).unwrap().unwrap();
        assert_eq!(
            doc_text,
            "Quarterly\u{2019}s\tplan\nShip connectors & docs &amp;lt;tag&amp;gt;."
        );

        let rtf = dir.path().join("note.rtf");
        std::fs::write(
            &rtf,
            r#"{\rtf1\ansi\uc1{\fonttbl\f0 Arial;}{\*\generator Riched20}Hello\~World\par \u20013?\u25991?\-}"#,
        )
        .unwrap();
        let rtf_text = super::document_text(&rtf).unwrap().unwrap();
        assert_eq!(rtf_text, "Hello World\n中文");

        let pdf = dir.path().join("sample.pdf");
        std::fs::write(
            &pdf,
            b"%PDF-1.4\n1 0 obj << /Filter /FlateDecode /Length 2 >> stream\n\x78\x9c\x03\x00\x00\x00\x00\x01\nendstream\nendobj\n2 0 obj << /Length 80 >> stream\nBT /F1 12 Tf (Hello PDF) Tj <20> Tj [<576F726C64>] TJ ET\nendstream\nendobj\n%%EOF\n",
        )
        .unwrap();
        let pdf_text = super::document_text(&pdf).unwrap().unwrap();
        assert_eq!(pdf_text, "Hello PDF World");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn reads_office_and_pdf_documents() {
        let dir = tempfile::tempdir().unwrap();
        let txt = dir.path().join("plan.txt");
        std::fs::write(&txt, "Quarterly plan\nShip connectors by Friday.\n").unwrap();
        let docx = dir.path().join("plan.docx");
        let ok = std::process::Command::new("/usr/bin/textutil")
            .args(["-convert", "docx"])
            .arg(&txt)
            .arg("-output")
            .arg(&docx)
            .status()
            .unwrap();
        assert!(ok.success());
        let text = super::document_text(&docx).unwrap().unwrap();
        assert!(text.contains("Ship connectors by Friday."), "{text}");
        let pdf = std::process::Command::new("/usr/sbin/cupsfilter")
            .arg(&txt)
            .output()
            .unwrap();
        let pdf_path = dir.path().join("plan.pdf");
        std::fs::write(&pdf_path, pdf.stdout).unwrap();
        let text = super::document_text(&pdf_path).unwrap().unwrap();
        assert!(text.contains("Ship connectors by Friday."), "{text}");
        // Plain text and unknown files are not documents.
        assert_eq!(super::document_text(&txt).unwrap(), None);
    }
    use super::*;
    #[test]
    fn rejects_escaping_and_hidden_paths() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        for path in ["../file", ".git/config", "/tmp/test", "foo/../../bar"] {
            assert!(resolve(&root, path).is_err())
        }
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink("/tmp", root.join("link")).unwrap();
            assert!(resolve(&root, "link/file").is_err());
        }
        assert!(resolve(&root, "readme.md").is_ok())
    }
    #[test]
    fn branch_names() {
        assert!(super::valid_branch("ditto/app-x1Y2"));
        assert!(!super::valid_branch("-x"));
        assert!(!super::valid_branch("a..b"));
        assert!(!super::valid_branch("a b"));
        assert!(!super::valid_branch("a/"));
    }
}

/// Branch names Ditto creates: letters, digits and `._/-`, no `..` or leading `-`.
fn valid_branch(b: &str) -> bool {
    !b.is_empty()
        && !b.starts_with(['-', '/', '.'])
        && !b.ends_with(['/', '.'])
        && !b.contains("..")
        && !b.contains("//")
        && !b.ends_with(".lock")
        && b.chars()
            .all(|c| c.is_ascii_alphanumeric() || "._/-".contains(c))
}

#[tauri::command]
pub async fn new_worktree(
    app: AppHandle,
    root: String,
    prefix: Option<String>,
    ws: State<'_, Workspaces>,
) -> Result<String> {
    let project = ws.root(&root)?;
    let base = dir(&app)?.join("worktrees");
    fs::create_dir_all(&base).map_err(err)?;
    let name = project.file_name().unwrap_or_default().to_string_lossy();
    let tmp = tempfile::Builder::new()
        .prefix(&format!("{name}-"))
        .tempdir_in(base)
        .map_err(err)?;
    let path = tmp.path().canonicalize().map_err(err)?;
    // Settings → Code → Branch prefix names the worktree's branch, like Claude.
    let branch = prefix.filter(|p| !p.is_empty()).map(|p| {
        format!(
            "{p}{}",
            path.file_name().unwrap_or_default().to_string_lossy()
        )
    });
    if let Some(b) = &branch {
        if !valid_branch(b) {
            return Err(format!("{b} is not a valid branch name."));
        }
    }
    let git_bin = if cfg!(windows) { "git" } else { "/usr/bin/git" };
    let mut cmd = tokio::process::Command::new(git_bin);
    cmd.current_dir(project)
        .args(["-c", "core.hooksPath=/dev/null", "worktree", "add"]);
    match &branch {
        Some(b) => cmd.arg("-b").arg(b),
        None => cmd.arg("--detach"),
    };
    let output = cmd.arg(&path).arg("HEAD").output().await.map_err(err)?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).into());
    }
    let _retained = tmp.keep();
    let mut roots = ws.0.lock().unwrap();
    roots.insert(path.clone());
    atomic(
        &dir(&app)?.join("folders.json"),
        &serde_json::to_vec(&*roots).map_err(err)?,
    )?;
    Ok(path.to_string_lossy().into())
}

#[derive(Serialize)]
pub struct PluginBundle {
    name: String,
    skills: Vec<Skill>,
    servers: Vec<Value>,
    skipped: Vec<String>,
}
fn package_file(root: &Path, path: &Path) -> Result<PathBuf> {
    let p = root.join(path).canonicalize().map_err(err)?;
    if !p.starts_with(root) {
        return Err("Plugin resource points outside its folder.".into());
    }
    Ok(p)
}
fn parse_bundle(root: &Path) -> Result<PluginBundle> {
    let manifest = [
        "plugin.json",
        ".codex-plugin/plugin.json",
        ".claude-plugin/plugin.json",
    ]
    .iter()
    .find_map(|p| package_file(root, Path::new(p)).ok())
    .ok_or("Choose a folder containing a plugin manifest.")?;
    let metadata: Value = serde_json::from_str(&read_text(&manifest)?).map_err(err)?;
    let name = metadata["name"]
        .as_str()
        .ok_or("Plugin manifest needs a name.")?
        .to_owned();
    let mut bundle = PluginBundle {
        name,
        skills: vec![],
        servers: vec![],
        skipped: vec![],
    };
    let mut paths = Vec::new();
    files(root, root, &mut paths, 0)?;
    for p in paths
        .iter()
        .filter(|v| v.as_str() == "SKILL.md" || v.ends_with("/SKILL.md"))
        .take(100)
    {
        let file = package_file(root, Path::new(p))?;
        bundle.skills.push(Skill {
            name: file
                .parent()
                .and_then(Path::file_name)
                .unwrap_or_default()
                .to_string_lossy()
                .into(),
            content: read_text(&file)?,
        });
    }
    let inline = metadata.get("mcpServers");
    let config = if let Some(v) = inline.filter(|v| v.is_object()) {
        Some(v.clone())
    } else {
        let hinted = inline.and_then(Value::as_str);
        [hinted, Some("mcp.json"), Some(".mcp.json")]
            .into_iter()
            .flatten()
            .find_map(|v| package_file(root, Path::new(v)).ok())
            .map(|p| read_text(&p))
            .transpose()?
            .map(|s| serde_json::from_str::<Value>(&s))
            .transpose()
            .map_err(err)?
    };
    if let Some(config) = config {
        if let Some(servers) = config.get("mcpServers").unwrap_or(&config).as_object() {
            for (key, entry) in servers {
                let Some(cmd) = entry["command"].as_str() else {
                    bundle
                        .skipped
                        .push(format!("{key} requires a different transport"));
                    continue;
                };
                let expand = |s: &str| {
                    s.replace("${CLAUDE_PLUGIN_ROOT}", &root.to_string_lossy())
                        .replace("${PLUGIN_ROOT}", &root.to_string_lossy())
                };
                let cmd = expand(cmd);
                if entry
                    .get("env")
                    .is_some_and(|v| v.as_object().is_none_or(|m| !m.is_empty()))
                    || !Path::new(&cmd).is_absolute()
                {
                    bundle.skipped.push(format!(
                        "{key} requires manual executable or environment configuration"
                    ));
                    continue;
                }
                let args = entry["args"]
                    .as_array()
                    .map(|a| {
                        a.iter()
                            .filter_map(Value::as_str)
                            .map(expand)
                            .collect::<Vec<_>>()
                    })
                    .unwrap_or_default();
                bundle
                    .servers
                    .push(serde_json::json!({"name":key,"command":cmd,"args":args}))
            }
        }
    }
    Ok(bundle)
}
#[tauri::command]
pub async fn import_plugin(app: AppHandle) -> Result<Option<PluginBundle>> {
    let Some(f) = app.dialog().file().blocking_pick_folder() else {
        return Ok(None);
    };
    parse_bundle(&f.into_path().map_err(err)?.canonicalize().map_err(err)?).map(Some)
}

// ---- Settings → Device storage: what Ditto keeps on disk, and freeing it ----

fn home_dir() -> PathBuf {
    crate::harness::home_dir().unwrap_or_default()
}
/// Total bytes and file count under `path` (a file or a folder).
fn disk_use(path: &Path) -> (u64, u64) {
    let Ok(meta) = fs::symlink_metadata(path) else {
        return (0, 0);
    };
    if meta.is_file() {
        return (meta.len(), 1);
    }
    if !meta.is_dir() {
        return (0, 0);
    }
    let mut total = (0, 0);
    if let Ok(entries) = fs::read_dir(path) {
        for e in entries.flatten() {
            let (b, n) = disk_use(&e.path());
            total.0 += b;
            total.1 += n;
        }
    }
    total
}
fn storage_places<R: tauri::Runtime>(
    app: &AppHandle<R>,
) -> Result<Vec<(&'static str, &'static str, PathBuf, bool)>> {
    let data = dir(app)?;
    let ditto = home_dir().join(".ditto");
    // (id, label, path, can be cleared)
    Ok(vec![
        (
            "conversations",
            "Conversations and settings",
            data.join("workspace.json"),
            false,
        ),
        (
            "backups",
            "Conversation backups",
            data.join("backups"),
            true,
        ),
        (
            "ditto-code",
            "Ditto Code session history",
            ditto.join("ditto-code").join("sessions"),
            true,
        ),
        ("deepseek", "DeepSeek Harness data", ditto.join("dsh"), true),
    ])
}
#[derive(Serialize)]
pub struct StoragePlace {
    id: &'static str,
    label: &'static str,
    path: String,
    bytes: u64,
    files: u64,
    clearable: bool,
}
#[tauri::command]
pub async fn storage_usage<R: tauri::Runtime>(app: AppHandle<R>) -> Result<Vec<StoragePlace>> {
    let places = storage_places(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        places
            .into_iter()
            .map(|(id, label, path, clearable)| {
                let (bytes, files) = disk_use(&path);
                StoragePlace {
                    id,
                    label,
                    path: path.display().to_string(),
                    bytes,
                    files,
                    clearable,
                }
            })
            .collect()
    })
    .await
    .map_err(err)
}
/// Frees one clearable place. Conversations themselves are never removed here.
#[tauri::command]
pub async fn storage_clear<R: tauri::Runtime>(app: AppHandle<R>, id: String) -> Result<u64> {
    let (_, _, path, clearable) = storage_places(&app)?
        .into_iter()
        .find(|p| p.0 == id)
        .ok_or("Unknown storage item.")?;
    if !clearable {
        return Err("This item can't be cleared.".into());
    }
    let (bytes, _) = disk_use(&path);
    if path.is_dir() {
        for e in fs::read_dir(&path).map_err(err)?.flatten() {
            let p = e.path();
            let r = if p.is_dir() {
                fs::remove_dir_all(&p)
            } else {
                fs::remove_file(&p)
            };
            r.map_err(err)?;
        }
    }
    Ok(bytes)
}

#[cfg(test)]
mod storage_tests {
    use super::disk_use;
    #[test]
    fn counts_nested_files() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir(d.path().join("a")).unwrap();
        std::fs::write(d.path().join("a/x"), b"12345").unwrap();
        std::fs::write(d.path().join("y"), b"123").unwrap();
        assert_eq!(disk_use(d.path()), (8, 2));
        assert_eq!(disk_use(&d.path().join("missing")), (0, 0));
    }
}

#[cfg(test)]
mod storage_app_tests {
    use super::{storage_clear, storage_usage};
    // Runs the real commands in a mock app. HOME points at a temporary
    // folder first, so nothing outside it is read or cleared.
    #[test]
    fn measures_and_clears_inside_a_temporary_home() {
        let home = tempfile::tempdir().unwrap();
        std::env::set_var("HOME", home.path());
        #[cfg(target_os = "windows")]
        std::env::set_var("APPDATA", home.path());
        let app = tauri::test::mock_app();
        let h = app.handle().clone();
        let data = super::dir(&h).unwrap();
        assert!(
            data.starts_with(home.path()),
            "data dir {data:?} must be inside the temporary home"
        );
        std::fs::create_dir_all(data.join("backups")).unwrap();
        std::fs::write(data.join("workspace.json"), b"{\"threads\":[]}").unwrap();
        std::fs::write(data.join("backups/workspace-1.json"), vec![b'x'; 1000]).unwrap();
        std::fs::write(data.join("backups/workspace-2.json"), vec![b'x'; 500]).unwrap();
        let sessions = home.path().join(".ditto/ditto-code/sessions/a");
        std::fs::create_dir_all(&sessions).unwrap();
        std::fs::write(sessions.join("s.jsonl"), b"12345").unwrap();

        let places = tauri::async_runtime::block_on(storage_usage(h.clone())).unwrap();
        let get = |id: &str| places.iter().find(|p| p.id == id).unwrap();
        assert_eq!((get("backups").bytes, get("backups").files), (1500, 2));
        assert_eq!(get("ditto-code").bytes, 5);
        assert_eq!(get("conversations").bytes, 14);
        assert!(!get("conversations").clearable);

        assert_eq!(
            tauri::async_runtime::block_on(storage_clear(h.clone(), "backups".into())).unwrap(),
            1500
        );
        assert_eq!(std::fs::read_dir(data.join("backups")).unwrap().count(), 0);
        assert!(data.join("backups").is_dir(), "the folder itself stays");
        assert_eq!(
            tauri::async_runtime::block_on(storage_clear(h.clone(), "ditto-code".into())).unwrap(),
            5
        );
        assert!(!sessions.exists());
        // Conversations are never cleared, and unknown ids are refused.
        assert!(
            tauri::async_runtime::block_on(storage_clear(h.clone(), "conversations".into()))
                .is_err()
        );
        assert!(tauri::async_runtime::block_on(storage_clear(h.clone(), "../..".into())).is_err());
        assert!(data.join("workspace.json").exists());
    }

    #[test]
    fn download_names_never_overwrite_or_escape_the_folder() {
        let dir = tempfile::tempdir().unwrap();
        let d = dir.path();
        assert_eq!(super::download_path(d, "notes.md"), d.join("notes.md"));
        std::fs::write(d.join("notes.md"), "a").unwrap();
        assert_eq!(super::download_path(d, "notes.md"), d.join("notes (2).md"));
        std::fs::write(d.join("notes (2).md"), "b").unwrap();
        assert_eq!(super::download_path(d, "notes.md"), d.join("notes (3).md"));
        assert_eq!(
            super::download_path(d, "../../etc/passwd"),
            d.join("passwd")
        );
        assert_eq!(super::download_path(d, ".zshrc"), d.join("download.txt"));
        assert_eq!(super::download_path(d, ""), d.join("download.txt"));
    }
}
