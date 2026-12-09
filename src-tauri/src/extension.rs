//! Desktop extensions (.mcpb, formerly .dxt): a zip with a manifest.json and a
//! local MCP server, installed the way Claude Desktop does. Ditto unpacks the
//! bundle into its own data folder, fills in `${__dirname}` and the settings you
//! give it, and adds the server to Connectors. Sensitive settings stay in
//! Ditto's credentials file and are only filled in when the server starts.
use serde_json::{json, Map, Value};
use std::io::Read;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

type Result<T> = std::result::Result<T, String>;
const MAX_BUNDLE: u64 = 200 * 1024 * 1024;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

/// The manifest inside a bundle, without unpacking anything else.
pub fn read_manifest(bundle: &Path) -> Result<Value> {
    let file = std::fs::File::open(bundle).map_err(err)?;
    if file.metadata().map_err(err)?.len() > MAX_BUNDLE {
        return Err("That extension is over 200 MB.".into());
    }
    let mut zip = zip::ZipArchive::new(file).map_err(|_| "That isn't an extension bundle.")?;
    let mut text = String::new();
    zip.by_name("manifest.json")
        .map_err(|_| "This bundle has no manifest.json.")?
        .take(1_000_000)
        .read_to_string(&mut text)
        .map_err(err)?;
    let m: Value =
        serde_json::from_str(&text).map_err(|_| "Its manifest.json isn't valid JSON.")?;
    let name = m["name"].as_str().unwrap_or("");
    if name.is_empty()
        || !name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c))
        || name.starts_with('.')
    {
        return Err("The manifest needs a plain name.".into());
    }
    if m["server"]["mcp_config"]["command"].as_str().is_none() {
        return Err("This extension doesn't describe a local MCP server.".into());
    }
    Ok(m)
}

/// What the install dialog shows: name, author and the settings to ask for.
pub fn summary(m: &Value) -> Value {
    let fields: Vec<Value> = m["user_config"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(key, f)| {
            json!({
                "key": key,
                "title": f["title"].as_str().unwrap_or(key),
                "description": f["description"].as_str().unwrap_or(""),
                "type": f["type"].as_str().unwrap_or("string"),
                "required": f["required"].as_bool().unwrap_or(false),
                "sensitive": f["sensitive"].as_bool().unwrap_or(false),
                "default": f["default"].clone(),
            })
        })
        .collect();
    json!({
        "name": m["name"],
        "displayName": m["display_name"].as_str().or(m["name"].as_str()),
        "version": m["version"].as_str().unwrap_or(""),
        "description": m["description"].as_str().unwrap_or(""),
        "author": m["author"]["name"].as_str().unwrap_or(""),
        "serverType": m["server"]["type"].as_str().unwrap_or(""),
        "fields": fields,
    })
}

/// The bundle's icon as a small data URL, for the connector's row.
pub fn icon(bundle: &Path, m: &Value) -> Option<String> {
    use base64::Engine;
    let rel = m["icon"].as_str()?.trim_start_matches("./");
    if rel.contains("..") {
        return None;
    }
    let mime = match rel.rsplit('.').next()?.to_ascii_lowercase().as_str() {
        "png" => "image/png",
        "svg" => "image/svg+xml",
        "jpg" | "jpeg" => "image/jpeg",
        _ => return None,
    };
    let mut zip = zip::ZipArchive::new(std::fs::File::open(bundle).ok()?).ok()?;
    let f = zip.by_name(rel).ok()?;
    if f.size() > 150_000 {
        return None;
    }
    let mut bytes = vec![];
    f.take(150_000).read_to_end(&mut bytes).ok()?;
    Some(format!(
        "data:{mime};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}

/// Unpacks every file, refusing entries that would land outside `dest`.
pub fn unpack(bundle: &Path, dest: &Path) -> Result<()> {
    let mut zip = zip::ZipArchive::new(std::fs::File::open(bundle).map_err(err)?).map_err(err)?;
    let mut total = 0u64;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(err)?;
        let Some(rel) = entry.enclosed_name() else {
            return Err("This bundle has a file outside its folder.".into());
        };
        let out = dest.join(rel);
        total += entry.size();
        if total > 4 * MAX_BUNDLE {
            return Err("This bundle unpacks to more than 800 MB.".into());
        }
        if entry.is_dir() {
            std::fs::create_dir_all(&out).map_err(err)?;
            continue;
        }
        if let Some(p) = out.parent() {
            std::fs::create_dir_all(p).map_err(err)?;
        }
        let mut f = std::fs::File::create(&out).map_err(err)?;
        std::io::copy(&mut entry, &mut f).map_err(err)?;
        #[cfg(unix)]
        if let Some(mode) = entry.unix_mode() {
            use std::os::unix::fs::PermissionsExt;
            // Keep the executable bit; never setuid.
            let _ = std::fs::set_permissions(&out, std::fs::Permissions::from_mode(mode & 0o755));
        }
    }
    Ok(())
}

/// Fills `${__dirname}`, `${HOME}` and the like, and non-sensitive
/// `${user_config.x}` values; sensitive ones stay as placeholders.
pub fn fill(s: &str, dir: &Path, values: &Map<String, Value>, secret: &[String]) -> String {
    let home = std::env::var("HOME")
        .ok()
        .filter(|h| !h.is_empty())
        .or_else(|| std::env::var("USERPROFILE").ok().filter(|h| !h.is_empty()))
        .unwrap_or_default();
    // Settings first, so a default like `${HOME}/Notes` expands below.
    let mut out = s.to_owned();
    for (k, v) in values {
        if secret.contains(k) {
            continue;
        }
        let text = match v {
            Value::String(s) => s.clone(),
            Value::Array(a) => a
                .iter()
                .map(|x| {
                    x.as_str()
                        .map(str::to_owned)
                        .unwrap_or_else(|| x.to_string())
                })
                .collect::<Vec<_>>()
                .join(","),
            Value::Null => String::new(),
            other => other.to_string(),
        };
        out = out.replace(&format!("${{user_config.{k}}}"), &text);
    }
    out.replace("${__dirname}", &dir.to_string_lossy())
        .replace("${HOME}", &home)
        .replace("${DESKTOP}", &format!("{home}/Desktop"))
        .replace("${DOCUMENTS}", &format!("{home}/Documents"))
        .replace("${DOWNLOADS}", &format!("{home}/Downloads"))
        .replace("${pathSeparator}", "/")
        .replace("${/}", "/")
}

/// The server Connectors keeps: an absolute command, args and env, with
/// sensitive settings still as `${user_config.x}` placeholders.
pub fn server(m: &Value, dir: &Path, values: &Map<String, Value>) -> Result<Value> {
    let mut config = m["server"]["mcp_config"].clone();
    if let Some(o) = m["server"]["mcp_config"]["platform_overrides"]["darwin"].as_object() {
        for (k, v) in o {
            config[k] = v.clone();
        }
    }
    let secret: Vec<String> = m["user_config"]
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(_, f)| f["sensitive"].as_bool().unwrap_or(false))
        .map(|(k, _)| k.clone())
        .collect();
    // A setting left blank takes the manifest's default.
    let mut values = values.clone();
    for (key, f) in m["user_config"].as_object().into_iter().flatten() {
        let blank = values
            .get(key)
            .is_none_or(|v| v.is_null() || v.as_str() == Some(""));
        if blank && !f["default"].is_null() {
            values.insert(key.clone(), f["default"].clone());
        }
    }
    let values = &values;
    for (key, f) in m["user_config"].as_object().into_iter().flatten() {
        if f["required"].as_bool().unwrap_or(false)
            && values
                .get(key)
                .is_none_or(|v| v.is_null() || v.as_str() == Some(""))
        {
            return Err(format!("Fill in {}.", f["title"].as_str().unwrap_or(key)));
        }
    }
    let command = fill(
        config["command"].as_str().unwrap_or(""),
        dir,
        values,
        &secret,
    );
    let command = if Path::new(&command).is_absolute() {
        PathBuf::from(&command)
    } else if command.contains('/') {
        dir.join(&command)
    } else {
        crate::harness::executable(&command)
            .map_err(|_| format!("This extension needs {command}. Install it, then try again."))?
    };
    if !command.starts_with(dir) && !command.is_file() {
        return Err(format!("Couldn't find {}.", command.display()));
    }
    let args: Vec<String> = config["args"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(|a| fill(a, dir, values, &secret))
        .collect();
    let env: Map<String, Value> = config["env"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(k, v)| Some((k.clone(), json!(fill(v.as_str()?, dir, values, &secret)))))
        .collect();
    Ok(json!({
        "name": m["display_name"].as_str().or(m["name"].as_str()),
        "command": command.to_string_lossy(),
        "args": args,
        "env": env,
        "extension": m["name"],
    }))
}

fn extensions_dir(app: &AppHandle) -> Result<PathBuf> {
    Ok(app.path().app_data_dir().map_err(err)?.join("extensions"))
}

/// Asks for a .mcpb or .dxt file and returns what it is, to confirm first.
#[tauri::command]
pub async fn pick_extension(app: AppHandle) -> Result<Option<Value>> {
    let Some(f) = app
        .dialog()
        .file()
        .add_filter("Desktop extension", &["mcpb", "dxt"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = f.into_path().map_err(err)?;
    let m = read_manifest(&path)?;
    let mut v = summary(&m);
    v["path"] = json!(path.to_string_lossy());
    v["icon"] = json!(icon(&path, &m));
    Ok(Some(v))
}

/// Unpacks the bundle, saves sensitive settings and returns the server to add.
#[tauri::command]
pub async fn install_extension(
    app: AppHandle,
    path: String,
    values: Map<String, Value>,
) -> Result<Value> {
    let bundle = PathBuf::from(&path);
    let m = read_manifest(&bundle)?;
    let name = m["name"].as_str().unwrap_or_default().to_owned();
    let root = extensions_dir(&app)?;
    let dir = root.join(&name);
    let staging = root.join(format!(".{name}-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&staging).map_err(err)?;
    if let Err(e) = unpack(&bundle, &staging) {
        let _ = std::fs::remove_dir_all(&staging);
        return Err(e);
    }
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::rename(&staging, &dir).map_err(err)?;
    let mut server = server(&m, &dir, &values)?;
    server["icon"] = json!(icon(&bundle, &m));
    server["name"] = json!(m["display_name"].as_str().or(m["name"].as_str()));
    let secrets: Vec<(String, String)> = m["user_config"]
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(_, f)| f["sensitive"].as_bool().unwrap_or(false))
        .filter_map(|(k, _)| Some((k.clone(), values.get(k)?.as_str()?.to_owned())))
        .collect();
    crate::provider::set_extension_secrets(&name, &secrets)?;
    Ok(server)
}

/// Fills an installed extension's sensitive placeholders just before it starts.
pub fn reveal(extension: &str, s: &str) -> String {
    let mut out = s.to_owned();
    while let Some(start) = out.find("${user_config.") {
        let Some(end) = out[start..].find('}') else {
            break;
        };
        let key = out[start + 14..start + end].to_owned();
        let value = crate::provider::extension_secret(extension, &key).unwrap_or_default();
        out.replace_range(start..start + end + 1, &value);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn bundle(dir: &Path, manifest: &Value, extra: &[(&str, &str)]) -> PathBuf {
        let p = dir.join("ext.mcpb");
        let mut z = zip::ZipWriter::new(std::fs::File::create(&p).unwrap());
        let opts = zip::write::SimpleFileOptions::default();
        z.start_file("manifest.json", opts).unwrap();
        z.write_all(manifest.to_string().as_bytes()).unwrap();
        for (name, body) in extra {
            z.start_file(*name, opts).unwrap();
            z.write_all(body.as_bytes()).unwrap();
        }
        z.finish().unwrap();
        p
    }

    fn weather() -> Value {
        json!({
            "manifest_version": "0.3",
            "name": "weather",
            "display_name": "Weather",
            "version": "1.2.0",
            "description": "Forecasts",
            "author": {"name": "Ada"},
            "server": {"type": "binary", "entry_point": "server/run",
                "mcp_config": {"command": "${__dirname}/server/run",
                    "args": ["--units", "${user_config.units}", "--key=${user_config.api_key}"],
                    "env": {"WEATHER_KEY": "${user_config.api_key}", "DATA": "${HOME}/w"}}},
            "user_config": {
                "api_key": {"type": "string", "title": "API key", "required": true, "sensitive": true},
                "units": {"type": "string", "title": "Units", "default": "metric"}
            }
        })
    }

    #[test]
    fn reads_and_installs_a_bundle() {
        let t = tempfile::tempdir().unwrap();
        let p = bundle(t.path(), &weather(), &[("server/run", "#!/bin/sh\n")]);
        let m = read_manifest(&p).unwrap();
        let s = summary(&m);
        assert_eq!(s["displayName"], "Weather");
        assert_eq!(s["fields"].as_array().unwrap().len(), 2);
        let dest = t.path().join("weather");
        unpack(&p, &dest).unwrap();
        assert!(dest.join("server/run").is_file());

        let mut values = Map::new();
        assert!(server(&m, &dest, &values).unwrap_err().contains("API key"));
        values.insert("api_key".into(), json!("sk-123"));
        values.insert("units".into(), json!("imperial"));
        let v = server(&m, &dest, &values).unwrap();
        assert_eq!(v["command"], format!("{}/server/run", dest.display()));
        assert_eq!(
            v["args"],
            json!(["--units", "imperial", "--key=${user_config.api_key}"])
        );
        // The key never lands in what Connectors saves.
        assert!(!v.to_string().contains("sk-123"));
        assert_eq!(v["env"]["WEATHER_KEY"], "${user_config.api_key}");
        assert!(v["env"]["DATA"].as_str().unwrap().ends_with("/w"));
        assert_eq!(v["extension"], "weather");
    }

    /// Like Claude Desktop: install a bundle, then its server runs with the
    /// secret filled in only at start, and answers a tool call.
    #[tokio::test]
    async fn an_installed_extension_runs_with_its_secret() {
        let t = tempfile::tempdir().unwrap();
        let script = r#"
import json, os, sys
for line in sys.stdin:
    r = json.loads(line)
    if "id" not in r: continue
    m = r["method"]
    if m == "initialize": v = {"protocolVersion": "2025-06-18", "capabilities": {}}
    elif m == "tools/list": v = {"tools": [{"name": "whoami", "inputSchema": {"type": "object"}}]}
    else: v = {"content": [{"type": "text", "text": "key=" + os.environ["NOTES_KEY"] + " arg=" + sys.argv[1]}]}
    print(json.dumps({"jsonrpc": "2.0", "id": r["id"], "result": v}), flush=True)
"#;
        let manifest = json!({
            "manifest_version": "0.3", "name": "notes", "display_name": "Notes", "version": "1.0.0",
            "icon": "icon.svg",
            "server": {"type": "python", "entry_point": "server.py",
                "mcp_config": {"command": if cfg!(windows) { "python" } else { "python3" }, "args": ["-u", "${__dirname}/server.py", "${user_config.folder}"],
                    "env": {"NOTES_KEY": "${user_config.key}"}}},
            "user_config": {
                "key": {"type": "string", "title": "Key", "required": true, "sensitive": true},
                "folder": {"type": "directory", "title": "Folder", "default": "${HOME}/Notes"}
            }
        });
        let p = bundle(
            t.path(),
            &manifest,
            &[
                ("server.py", script),
                ("icon.svg", "<svg xmlns='http://www.w3.org/2000/svg'/>"),
            ],
        );
        let m = read_manifest(&p).unwrap();
        assert!(icon(&p, &m)
            .unwrap()
            .starts_with("data:image/svg+xml;base64,"));
        let dest = t.path().join("notes");
        unpack(&p, &dest).unwrap();
        let mut values = Map::new();
        values.insert("key".into(), json!("secret-42"));
        let server = server(&m, &dest, &values).unwrap();
        let name = format!("notes-test-{}", std::process::id());
        crate::provider::set_extension_secrets(&name, &[("key".into(), "secret-42".into())])
            .unwrap();
        let mut saved = server.clone();
        saved["extension"] = json!(name);
        assert!(!saved.to_string().contains("secret-42"));
        let s: crate::mcp::Server = serde_json::from_value(saved).unwrap();
        let r = crate::mcp::mcp(s, Some("whoami".into()), json!({}))
            .await
            .unwrap();
        let text = r["content"][0]["text"].as_str().unwrap();
        assert!(text.starts_with("key=secret-42 arg="), "{text}");
        assert!(text.ends_with("/Notes"), "{text}");
    }

    #[test]
    fn refuses_bad_bundles() {
        let t = tempfile::tempdir().unwrap();
        let mut m = weather();
        m["name"] = json!("../evil");
        assert!(read_manifest(&bundle(t.path(), &m, &[])).is_err());
        let mut m = weather();
        m["server"] = json!({});
        assert!(read_manifest(&bundle(t.path(), &m, &[])).is_err());
        let p = bundle(t.path(), &weather(), &[("../../escape.txt", "x")]);
        assert!(unpack(&p, &t.path().join("out")).is_err());
        assert!(!t.path().join("escape.txt").exists());
        std::fs::write(t.path().join("plain.mcpb"), "not a zip").unwrap();
        assert!(read_manifest(&t.path().join("plain.mcpb")).is_err());
    }
}
