//! Discovery of the user's Claude Code setup: skills, custom commands, agents and
//! plugins, so Ditto can offer them in the composer the way Claude Desktop does.
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};
use tokio::process::Command;

type Result<T> = std::result::Result<T, String>;

pub fn claude_home() -> Option<PathBuf> {
    std::env::var_os("CLAUDE_CONFIG_DIR")
        .map(PathBuf::from)
        .or_else(|| crate::harness::home_dir().map(|h| h.join(".claude")))
}

/// Remove variables a parent Claude Code session sets for its own children, so
/// the harness uses the user's normal login and settings instead.
pub fn clean_env(c: &mut Command) {
    let inside_host = std::env::var_os("CLAUDE_CODE_ENTRYPOINT").is_some();
    for (k, _) in std::env::vars_os() {
        let k = k.to_string_lossy();
        if k == "CLAUDECODE"
            || k.starts_with("CLAUDE_CODE_")
            || k.starts_with("CLAUDE_AGENT_SDK")
            || matches!(
                k.as_ref(),
                "CLAUDE_PID" | "CLAUDE_EFFORT" | "CLAUDE_PREVIEW_CLASSIFIER_FLOOR"
            )
            || inside_host && k.starts_with("ANTHROPIC_")
        {
            c.env_remove(k.as_ref());
        }
    }
}

/// Minimal YAML front matter reader for `name` and `description`.
pub(crate) fn front_matter(text: &str) -> Map<String, Value> {
    let mut out = Map::new();
    let mut lines = text.lines();
    if lines.next().map(str::trim) != Some("---") {
        if let Some(first) = text.lines().find(|l| !l.trim().is_empty()) {
            out.insert(
                "description".into(),
                json!(first.trim_start_matches('#').trim()),
            );
        }
        return out;
    }
    let mut key = String::new();
    for line in lines {
        if line.trim() == "---" {
            break;
        }
        if let Some((k, v)) = line
            .split_once(':')
            .filter(|(k, _)| !k.starts_with(' ') && !k.is_empty())
        {
            key = k.trim().to_owned();
            let v = v.trim().trim_matches('"').trim_matches('\'');
            if !matches!(v, "" | ">" | "|" | ">-" | "|-") {
                out.insert(key.clone(), json!(v));
            }
        } else if !key.is_empty() && line.starts_with(' ') {
            let prev = out
                .get(&key)
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_owned();
            out.insert(key.clone(), json!(format!("{prev} {}", line.trim()).trim()));
        }
    }
    out
}

fn item(name: String, kind: &str, source: &str, meta: &Map<String, Value>) -> Value {
    let mut d = meta
        .get("description")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    if d.len() > 240 {
        let mut cut = 237;
        while !d.is_char_boundary(cut) {
            cut -= 1;
        }
        d.truncate(cut);
        d.push('…');
    }
    json!({"name": name, "kind": kind, "source": source, "description": d,
           "argumentHint": meta.get("argument-hint").cloned().unwrap_or(Value::Null)})
}

fn skills(dir: &Path, prefix: &str, source: &str, out: &mut Vec<Value>) {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return;
    };
    for e in rd.flatten() {
        let file = e.path().join("SKILL.md");
        let Ok(text) = std::fs::read_to_string(&file) else {
            continue;
        };
        let meta = front_matter(&text);
        let base = meta
            .get("name")
            .and_then(Value::as_str)
            .map(str::to_owned)
            .unwrap_or_else(|| e.file_name().to_string_lossy().into_owned());
        out.push(item(format!("{prefix}{base}"), "skill", source, &meta));
    }
}

fn markdown(
    dir: &Path,
    prefix: &str,
    kind: &str,
    source: &str,
    out: &mut Vec<Value>,
    depth: usize,
) {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return;
    };
    for e in rd.flatten() {
        let p = e.path();
        let stem = p
            .file_stem()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        if p.is_dir() && depth < 3 {
            markdown(
                &p,
                &format!("{prefix}{stem}:"),
                kind,
                source,
                out,
                depth + 1,
            );
        } else if p.extension().and_then(|x| x.to_str()) == Some("md") {
            let Ok(text) = std::fs::read_to_string(&p) else {
                continue;
            };
            let meta = front_matter(&text);
            let name = if kind == "agent" {
                meta.get("name")
                    .and_then(Value::as_str)
                    .map(str::to_owned)
                    .unwrap_or(stem)
            } else {
                stem
            };
            out.push(item(format!("{prefix}{name}"), kind, source, &meta));
        }
    }
}

/// Built-in commands that work in Claude Code's headless stream mode.
const BUILTIN: &[(&str, &str)] = &[
    ("compact", "Summarize the conversation to free up context"),
    ("context", "Show how the context window is being used"),
    ("cost", "Show token usage and cost for this session"),
    ("init", "Create a CLAUDE.md with project instructions"),
    ("review", "Review a pull request"),
    ("security-review", "Security review of pending changes"),
    ("pr-comments", "Fetch comments from a GitHub pull request"),
    ("release-notes", "Show Claude Code release notes"),
];

/// A plugin's own logo file as a data URL, so the real brand mark shows.
pub(crate) fn logo(dir: &Path, rel: Option<&str>) -> Option<String> {
    use base64::Engine;
    let rel = rel?.trim_start_matches("./");
    let p = dir.join(rel);
    if !p.starts_with(dir) || rel.contains("..") {
        return None;
    }
    let ext = p.extension()?.to_str()?.to_ascii_lowercase();
    let mut bytes = std::fs::read(&p).ok()?;
    if bytes.len() >= 100_000 {
        // Some plugins ship a full-size app icon (Computer Use's is ~1 MB).
        // Shrink a copy to icon size rather than showing a letter.
        if ext == "svg" {
            return None;
        }
        bytes = shrink(&p)?;
        return Some(format!(
            "data:image/png;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(bytes)
        ));
    }
    let mime = match ext.as_str() {
        "png" => "image/png",
        "svg" => "image/svg+xml",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        _ => return None,
    };
    Some(format!(
        "data:{mime};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}

/// A plugin's logo: the one its manifest names, or else an icon file it ships
/// in a usual place (ECC keeps `assets/ecc-icon.svg` without naming it).
pub(crate) fn plugin_logo(dir: &Path, named: Option<&str>, name: &str) -> Option<String> {
    logo(dir, named).or_else(|| {
        let name = name.to_ascii_lowercase();
        [
            format!("assets/{name}-icon.svg"),
            format!("assets/{name}-icon.png"),
            format!("assets/{name}-logo.svg"),
            format!("assets/{name}-logo.png"),
            "assets/icon.svg".into(),
            "assets/icon.png".into(),
            "assets/logo.svg".into(),
            "assets/logo.png".into(),
            "icon.svg".into(),
            "icon.png".into(),
            "logo.svg".into(),
            "logo.png".into(),
        ]
        .iter()
        .find_map(|rel| logo(dir, Some(rel)))
    })
}

/// An author link that only points at a social profile (X, LinkedIn…) says
/// nothing about the plugin's look; the homepage or repository is better.
pub(crate) fn author_link(manifest: &Value) -> Option<&str> {
    let social = |u: &str| {
        let host = u
            .split("//")
            .nth(1)
            .unwrap_or(u)
            .split('/')
            .next()
            .unwrap_or("")
            .trim_start_matches("www.");
        [
            "x.com",
            "twitter.com",
            "linkedin.com",
            "instagram.com",
            "facebook.com",
            "youtube.com",
            "threads.net",
            "bsky.app",
        ]
        .contains(&host)
    };
    let author = manifest["author"]["url"].as_str().filter(|u| !social(u));
    author
        .or(manifest["homepage"].as_str())
        .or(manifest["repository"].as_str())
}

/// A 128-pixel PNG copy of a large image, made with macOS's own `sips`.
fn shrink(p: &Path) -> Option<Vec<u8>> {
    use std::hash::{Hash, Hasher};
    let meta = std::fs::metadata(p).ok()?;
    let mut h = std::collections::hash_map::DefaultHasher::new();
    (p, meta.len(), meta.modified().ok()).hash(&mut h);
    let dir = std::env::temp_dir().join("ditto-logos");
    let out = dir.join(format!("{:x}.png", h.finish()));
    if let Ok(b) = std::fs::read(&out) {
        if b.len() < 400_000 {
            return Some(b);
        }
    }
    std::fs::create_dir_all(&dir).ok()?;
    #[cfg(target_os = "macos")]
    let ok = std::process::Command::new("/usr/bin/sips")
        .args(["-s", "format", "png", "-Z", "128"])
        .arg(p)
        .arg("--out")
        .arg(&out)
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .ok()?
        .success();
    #[cfg(not(target_os = "macos"))]
    let ok = {
        let is_png = std::fs::File::open(p).ok().is_some_and(|mut f| {
            use std::io::Read;
            let mut magic = [0u8; 8];
            f.read_exact(&mut magic).is_ok() && magic == *b"\x89PNG\r\n\x1a\n"
        });
        is_png
            && std::fs::metadata(p).is_ok_and(|m| m.len() < 400_000)
            && std::fs::copy(p, &out).is_ok()
    };
    let b = std::fs::read(&out)
        .ok()
        .filter(|b| ok && b.len() < 400_000)?;
    Some(b)
}

/// The newest installed version folder of a cached plugin.
fn newest(dir: &Path) -> Option<PathBuf> {
    let mut v: Vec<PathBuf> = std::fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect();
    v.sort_by_key(|p| std::fs::metadata(p).and_then(|m| m.modified()).ok());
    v.pop()
}

/// Codex's personal skills and the plugins enabled in ~/.codex/config.toml.
#[tauri::command]
pub fn codex_catalog() -> Result<Value> {
    let home = std::env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .or_else(|| crate::harness::home_dir().map(|h| h.join(".codex")))
        .ok_or("Could not find your home folder.")?;
    let mut skill_list = vec![];
    skills(&home.join("skills"), "", "Codex", &mut skill_list);
    let config = std::fs::read_to_string(home.join("config.toml")).unwrap_or_default();
    // [plugins."name@marketplace"] followed by enabled = true|false.
    let mut plugins = vec![];
    let mut current: Option<String> = None;
    let mut entries: Vec<(String, bool)> = vec![];
    for line in config.lines().map(str::trim) {
        if line.starts_with('[') {
            current = line
                .strip_prefix("[plugins.\"")
                .and_then(|r| r.strip_suffix("\"]"))
                .map(str::to_owned);
            if let Some(id) = &current {
                entries.push((id.clone(), true));
            }
        } else if let (Some(_), Some(v)) = (&current, line.strip_prefix("enabled")) {
            if let Some(last) = entries.last_mut() {
                last.1 = v.trim_start_matches([' ', '=']).trim() == "true";
            }
        }
    }
    for (id, enabled) in entries {
        let (name, market) = id.split_once('@').unwrap_or((&id, ""));
        let Some(dir) = newest(&home.join("plugins/cache").join(market).join(name)) else {
            continue;
        };
        let mut manifest = read_json(&dir.join(".codex-plugin/plugin.json"));
        if manifest.is_null() {
            manifest = read_json(&dir.join(".claude-plugin/plugin.json"));
        }
        let ui = &manifest["interface"];
        let mut own = vec![];
        skills(&dir.join("skills"), &format!("{name}:"), name, &mut own);
        plugins.push(json!({
            "id": id,
            "name": ui["displayName"].as_str().or(manifest["name"].as_str()).unwrap_or(name),
            "marketplace": market,
            "version": manifest["version"].as_str().unwrap_or(""),
            "description": ui["shortDescription"].as_str().or(manifest["description"].as_str()).unwrap_or(""),
            "developer": ui["developerName"].as_str().or(manifest["author"]["name"].as_str()).unwrap_or(""),
            "authorUrl": author_link(&manifest),
            "brandColor": ui["brandColor"],
            "logo": plugin_logo(&dir, ui["logo"].as_str().or(ui["composerIcon"].as_str()), name),
            "enabled": enabled,
            "skills": own.len(),
            "mcpServers": read_json(&dir.join(".mcp.json"))["mcpServers"].as_object().map(|m| m.len()).unwrap_or(0),
        }));
    }
    plugins.sort_by_key(|p| p["name"].as_str().unwrap_or("").to_lowercase());
    Ok(json!({"skills": skill_list, "plugins": plugins}))
}

pub(crate) fn read_json(p: &Path) -> Value {
    std::fs::read_to_string(p)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn catalog(home: &Path, root: Option<&Path>) -> Value {
    let mut commands: Vec<Value> = BUILTIN
        .iter()
        .map(|(n, d)| json!({"name": n, "kind": "builtin", "source": "Claude Code", "description": d}))
        .collect();
    let mut agents = vec![];
    skills(&home.join("skills"), "", "Personal", &mut commands);
    markdown(
        &home.join("commands"),
        "",
        "command",
        "Personal",
        &mut commands,
        0,
    );
    markdown(
        &home.join("agents"),
        "",
        "agent",
        "Personal",
        &mut agents,
        0,
    );
    if let Some(r) = root {
        skills(&r.join(".claude/skills"), "", "Project", &mut commands);
        markdown(
            &r.join(".claude/commands"),
            "",
            "command",
            "Project",
            &mut commands,
            0,
        );
        markdown(
            &r.join(".claude/agents"),
            "",
            "agent",
            "Project",
            &mut agents,
            0,
        );
    }
    let settings = read_json(&home.join("settings.json"));
    let installed = read_json(&home.join("plugins/installed_plugins.json"));
    let mut plugins = vec![];
    if let Some(map) = installed["plugins"].as_object() {
        for (id, installs) in map {
            let Some(install) = installs.as_array().and_then(|a| a.first()) else {
                continue;
            };
            let path = PathBuf::from(install["installPath"].as_str().unwrap_or(""));
            let manifest = read_json(&path.join(".claude-plugin/plugin.json"));
            let (name, marketplace) = id.split_once('@').unwrap_or((id, ""));
            let enabled = settings["enabledPlugins"][id].as_bool().unwrap_or(false);
            let mut own = vec![];
            let mut own_agents = vec![];
            skills(&path.join("skills"), &format!("{name}:"), name, &mut own);
            markdown(
                &path.join("commands"),
                &format!("{name}:"),
                "command",
                name,
                &mut own,
                0,
            );
            markdown(
                &path.join("agents"),
                &format!("{name}:"),
                "agent",
                name,
                &mut own_agents,
                0,
            );
            let mcp = read_json(&path.join(".mcp.json"));
            plugins.push(json!({
                "id": id,
                "name": manifest["name"].as_str().unwrap_or(name),
                "marketplace": marketplace,
                "version": install["version"].as_str().or(manifest["version"].as_str()).unwrap_or(""),
                "description": manifest["description"].as_str().unwrap_or(""),
                "enabled": enabled,
                "skills": own.iter().filter(|v| v["kind"] == "skill").count(),
                "commands": own.iter().filter(|v| v["kind"] == "command").count(),
                "agents": own_agents.len(),
                "mcpServers": mcp["mcpServers"].as_object().map(|m| m.keys().cloned().collect::<Vec<_>>()).unwrap_or_default(),
                "hooks": path.join("hooks/hooks.json").is_file(),
                "developer": manifest["author"]["name"].as_str().unwrap_or(""),
                "authorUrl": author_link(&manifest),
                "logo": plugin_logo(
                    &path,
                    manifest["icon"].as_str().or(manifest["logo"].as_str()),
                    manifest["name"].as_str().unwrap_or(""),
                ),
            }));
            if enabled {
                for mut v in own {
                    v["kind"] = json!(if v["kind"] == "skill" {
                        "plugin-skill"
                    } else {
                        "plugin-command"
                    });
                    commands.push(v);
                }
                agents.extend(own_agents);
            }
        }
    }
    plugins.sort_by_key(|p| p["name"].as_str().unwrap_or("").to_lowercase());
    let mut mcp: Vec<String> = read_json(&home.with_file_name(".claude.json"))["mcpServers"]
        .as_object()
        .map(|m| m.keys().cloned().collect())
        .unwrap_or_default();
    if let Some(r) = root {
        if let Some(m) = read_json(&r.join(".mcp.json"))["mcpServers"].as_object() {
            mcp.extend(m.keys().cloned());
        }
    }
    let mut seen = std::collections::HashSet::new();
    commands.retain(|c| seen.insert(c["name"].as_str().unwrap_or("").to_owned()));
    json!({
        "commands": commands,
        "agents": agents,
        "plugins": plugins,
        "mcpServers": mcp,
        "model": settings["model"],
    })
}

#[tauri::command]
pub fn claude_catalog(root: Option<String>) -> Result<Value> {
    let home = claude_home().ok_or("Could not find your home folder.")?;
    let root = root
        .filter(|r| !r.is_empty())
        .map(PathBuf::from)
        .filter(|r| r.is_dir());
    Ok(catalog(&home, root.as_deref()))
}

/// Report whether the installed Claude Code CLI has a usable login.
#[tauri::command]
pub async fn claude_auth() -> Result<Value> {
    let bin = crate::harness::executable("claude")?;
    let mut c = Command::new(bin);
    c.args(["auth", "status"]);
    clean_env(&mut c);
    let out = tokio::time::timeout(std::time::Duration::from_secs(15), c.output())
        .await
        .map_err(|_| "Claude Code did not report its login status.".to_string())?
        .map_err(|e| e.to_string())?;
    let mut v: Value = serde_json::from_slice(&out.stdout)
        .unwrap_or_else(|_| json!({"loggedIn": out.status.success()}));
    let key = std::env::var_os("ANTHROPIC_API_KEY").is_some_and(|k| !k.is_empty());
    if key && v["loggedIn"] != true {
        v["loggedIn"] = json!(true);
        v["authMethod"] = json!("api_key");
    }
    Ok(v)
}

/// Whether the Codex CLI is signed in (ChatGPT or an API key), so Codex
/// turns can use its own login like they do in the terminal.
#[tauri::command]
pub async fn codex_auth() -> Result<Value> {
    let bin = crate::harness::executable("codex")?;
    let mut c = Command::new(bin);
    c.args(["login", "status"]);
    clean_env(&mut c);
    let out = tokio::time::timeout(std::time::Duration::from_secs(15), c.output())
        .await
        .map_err(|_| "Codex did not report its login status.".to_string())?
        .map_err(|e| e.to_string())?;
    let text =
        String::from_utf8_lossy(&out.stdout).to_string() + &String::from_utf8_lossy(&out.stderr);
    let logged = out.status.success() && text.contains("Logged in");
    let method = if text.contains("ChatGPT") {
        "chatgpt"
    } else if text.contains("API key") {
        "api_key"
    } else {
        ""
    };
    Ok(json!({"loggedIn": logged, "authMethod": method}))
}

/// Installed version and login state of Claude Code and Codex.
#[tauri::command]
pub async fn harness_setup() -> Value {
    async fn version(name: &str) -> Option<String> {
        let bin = crate::harness::executable(name).ok()?;
        let mut c = Command::new(bin);
        c.arg("--version");
        clean_env(&mut c);
        let out = tokio::time::timeout(std::time::Duration::from_secs(10), c.output())
            .await
            .ok()?
            .ok()?;
        Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
    }
    let (cv, xv, ov, dv, pv) = tokio::join!(
        version("claude"),
        version("codex"),
        version("opencode"),
        version("dsh"),
        version("pi")
    );
    let (ca, xa) = tokio::join!(
        async {
            if cv.is_some() {
                claude_auth().await.ok()
            } else {
                None
            }
        },
        async {
            if xv.is_some() {
                codex_auth().await.ok()
            } else {
                None
            }
        }
    );
    json!({
        "claude": {"version": cv, "loggedIn": ca.as_ref().map(|v| v["loggedIn"] == true).unwrap_or(false)},
        "codex": {"version": xv, "loggedIn": xa.as_ref().map(|v| v["loggedIn"] == true).unwrap_or(false)},
        // OpenCode's free models need no account.
        "opencode": {"version": ov, "loggedIn": ov.is_some()},
        // DeepSeek Harness and Ditto Code run on Ditto's selected provider.
        "deepseek": {"version": dv, "loggedIn": dv.is_some()},
        "ditto": {"loggedIn": pv.is_some(), "version": pv.map(|v| format!("Pi {v}"))},
    })
}

/// Install a harness with its vendor's official installer. Ditto never ships
/// Claude Code itself (it is proprietary); Codex is downloaded the same way
/// so both stay up to date on their own.
#[tauri::command]
pub async fn install_harness(name: String) -> Result<String> {
    #[cfg(not(target_os = "windows"))]
    let mut c = {
        let script = match name.as_str() {
            "claude" => "curl -fsSL https://claude.ai/install.sh | bash",
            "codex" => "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
            "opencode" => "curl -fsSL https://opencode.ai/install | bash",
            // DeepSeek Harness is published on npm by DeepSeek AI (MIT, Node 24.9+).
            "deepseek" => "npm install -g --ignore-scripts @deepseek-ai/dsh",
            // Ditto Code runs on Pi; its official installer pins dependencies.
            "ditto" => "curl -fsSL https://pi.dev/install.sh | sh",
            _ => return Err("Unknown harness.".into()),
        };
        let mut c = Command::new("/bin/bash");
        c.args(["-lc", script]);
        c
    };
    #[cfg(target_os = "windows")]
    let mut c = {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let mut c = match name.as_str() {
            "claude" => {
                let mut cmd = Command::new("powershell");
                cmd.args([
                    "-NoProfile",
                    "-Command",
                    "irm https://claude.ai/install.ps1 | iex",
                ]);
                cmd
            }
            "codex" => {
                let mut cmd = Command::new("cmd");
                cmd.args([
                    "/C",
                    "npm",
                    "install",
                    "-g",
                    "--ignore-scripts",
                    "@openai/codex",
                ]);
                cmd
            }
            "opencode" => {
                // No --ignore-scripts here: opencode-ai's postinstall copies the
                // platform binary over a placeholder bin/opencode.exe that only
                // prints an error, so skipping it leaves OpenCode unusable.
                let mut cmd = Command::new("cmd");
                cmd.args(["/C", "npm", "install", "-g", "opencode-ai"]);
                cmd
            }
            "deepseek" => {
                let mut cmd = Command::new("cmd");
                cmd.args([
                    "/C",
                    "npm",
                    "install",
                    "-g",
                    "--ignore-scripts",
                    "@deepseek-ai/dsh",
                ]);
                cmd
            }
            "ditto" => {
                let mut cmd = Command::new("cmd");
                cmd.args([
                    "/C",
                    "npm",
                    "install",
                    "-g",
                    "--ignore-scripts",
                    "@mariozechner/pi-coding-agent",
                ]);
                cmd
            }
            _ => return Err("Unknown harness.".into()),
        };
        c.creation_flags(CREATE_NO_WINDOW);
        c
    };
    clean_env(&mut c);
    let out = tokio::time::timeout(std::time::Duration::from_secs(600), c.output())
        .await
        .map_err(|_| "The installer took longer than 10 minutes.".to_string())?
        .map_err(|e| e.to_string())?;
    let text =
        String::from_utf8_lossy(&out.stdout).to_string() + &String::from_utf8_lossy(&out.stderr);
    if !out.status.success() {
        return Err(text
            .lines()
            .rev()
            .take(6)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect::<Vec<_>>()
            .join("\n"));
    }
    Ok(text.lines().last().unwrap_or("Installed.").to_string())
}

/// Start the harness's own browser sign-in (Claude account or ChatGPT).
#[tauri::command]
pub async fn sign_in_harness(name: String) -> Result<()> {
    let bin = crate::harness::executable(&name)?;
    let mut c = Command::new(bin);
    match name.as_str() {
        "claude" => c.args(["auth", "login"]),
        "codex" => c.arg("login"),
        _ => return Err("Unknown harness.".into()),
    };
    clean_env(&mut c);
    c.stdin(std::process::Stdio::null());
    let out = tokio::time::timeout(std::time::Duration::from_secs(600), c.output())
        .await
        .map_err(|_| "Sign-in timed out. Try again.".to_string())?
        .map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr)
            .trim()
            .lines()
            .last()
            .unwrap_or("Sign-in failed.")
            .to_string())
    }
}

/// The models the signed-in Codex CLI offers, from its own model cache.
#[tauri::command]
pub fn codex_models() -> Value {
    let home = std::env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .or_else(|| crate::harness::home_dir().map(|h| h.join(".codex")));
    let Some(home) = home else { return json!([]) };
    let cache = read_json(&home.join("models_cache.json"));
    let mut list: Vec<Value> = cache["models"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter(|m| m["visibility"] == "list")
                .map(|m| json!({"id": m["slug"], "name": m["display_name"], "description": m["description"], "priority": m["priority"]}))
                .collect()
        })
        .unwrap_or_default();
    list.sort_by_key(|m| m["priority"].as_i64().unwrap_or(999));
    json!(list)
}

/// The first name of the local user account, for home-screen greetings.
#[tauri::command]
pub fn user_name() -> String {
    #[cfg(not(target_os = "windows"))]
    {
        std::process::Command::new("id")
            .arg("-F")
            .output()
            .ok()
            .and_then(|o| String::from_utf8(o.stdout).ok())
            .and_then(|s| s.split_whitespace().next().map(str::to_owned))
            .unwrap_or_default()
    }
    #[cfg(target_os = "windows")]
    {
        std::env::var("USERNAME").unwrap_or_default()
    }
}

/// Enable or disable an installed Claude Code plugin in `~/.claude/settings.json`.
#[tauri::command]
pub fn set_claude_plugin(id: String, enabled: bool) -> Result<()> {
    let home = claude_home().ok_or("Could not find your home folder.")?;
    let installed = read_json(&home.join("plugins/installed_plugins.json"));
    if installed["plugins"].get(&id).is_none() {
        return Err("That plugin is not installed.".into());
    }
    let path = home.join("settings.json");
    let mut settings = if path.exists() {
        serde_json::from_str::<Value>(&std::fs::read_to_string(&path).map_err(|e| e.to_string())?)
            .map_err(|_| {
            "Claude Code settings.json is not valid JSON; fix it before changing plugins."
                .to_string()
        })?
    } else {
        json!({})
    };
    if !settings["enabledPlugins"].is_object() {
        settings["enabledPlugins"] = json!({});
    }
    settings["enabledPlugins"][&id] = json!(enabled);
    let tmp = path.with_extension("json.ditto-tmp");
    std::fs::write(
        &tmp,
        serde_json::to_vec_pretty(&settings).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    #[test]
    fn finds_a_shipped_logo_and_skips_social_author_links() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join("assets")).unwrap();
        std::fs::write(
            dir.path().join("assets/ecc-icon.svg"),
            "<svg xmlns='http://www.w3.org/2000/svg'/>",
        )
        .unwrap();
        let logo = super::plugin_logo(dir.path(), None, "ecc").unwrap();
        assert!(logo.starts_with("data:image/svg+xml;base64,"));
        assert_eq!(super::plugin_logo(dir.path(), None, "other"), None);
        let m = serde_json::json!({
            "author": { "url": "https://x.com/someone" },
            "homepage": "https://ecc.tools",
        });
        assert_eq!(super::author_link(&m), Some("https://ecc.tools"));
        let m = serde_json::json!({ "author": { "url": "https://github.com/acme" } });
        assert_eq!(super::author_link(&m), Some("https://github.com/acme"));
    }
    use super::*;
    #[test]
    fn discovers_skills_commands_and_enabled_plugins() {
        let d = tempfile::tempdir().unwrap();
        let home = d.path().join(".claude");
        std::fs::create_dir_all(home.join("skills/tidy")).unwrap();
        std::fs::write(
            home.join("skills/tidy/SKILL.md"),
            "---\nname: tidy\ndescription: >\n  Clean up\n  code\n---\nbody",
        )
        .unwrap();
        std::fs::create_dir_all(home.join("commands/git")).unwrap();
        std::fs::write(
            home.join("commands/git/ship.md"),
            "---\ndescription: Ship it\nargument-hint: <branch>\n---\n",
        )
        .unwrap();
        let plugin = d.path().join("cache/kit");
        std::fs::create_dir_all(plugin.join("skills/lint")).unwrap();
        std::fs::create_dir_all(plugin.join(".claude-plugin")).unwrap();
        std::fs::write(
            plugin.join(".claude-plugin/plugin.json"),
            r#"{"name":"kit","description":"Kit"}"#,
        )
        .unwrap();
        std::fs::write(
            plugin.join("skills/lint/SKILL.md"),
            "---\nname: lint\ndescription: Lint\n---",
        )
        .unwrap();
        std::fs::create_dir_all(home.join("plugins")).unwrap();
        std::fs::write(home.join("plugins/installed_plugins.json"), json!({"version":2,"plugins":{"kit@m":[{"installPath":plugin,"version":"1.0.0"}],"off@m":[{"installPath":"/missing"}]}}).to_string()).unwrap();
        std::fs::write(
            home.join("settings.json"),
            r#"{"enabledPlugins":{"kit@m":true}}"#,
        )
        .unwrap();
        let c = catalog(&home, None);
        let names: Vec<&str> = c["commands"]
            .as_array()
            .unwrap()
            .iter()
            .map(|v| v["name"].as_str().unwrap())
            .collect();
        assert!(
            names.contains(&"tidy")
                && names.contains(&"git:ship")
                && names.contains(&"kit:lint")
                && names.contains(&"compact")
        );
        let tidy = c["commands"]
            .as_array()
            .unwrap()
            .iter()
            .find(|v| v["name"] == "tidy")
            .unwrap();
        assert_eq!(tidy["description"], "Clean up code");
        let ship = c["commands"]
            .as_array()
            .unwrap()
            .iter()
            .find(|v| v["name"] == "git:ship")
            .unwrap();
        assert_eq!(ship["argumentHint"], "<branch>");
        assert_eq!(c["plugins"].as_array().unwrap().len(), 2);
        assert_eq!(c["plugins"][0]["enabled"], true);
        assert_eq!(c["plugins"][0]["skills"], 1);
    }
}
