//! Discovery of the user's Claude Code setup: skills, custom commands, agents and
//! plugins, so Ditto can offer them in the composer the way Claude Desktop does.
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};
use tokio::process::Command;

type Result<T> = std::result::Result<T, String>;

pub fn claude_home() -> Option<PathBuf> {
    std::env::var_os("CLAUDE_CONFIG_DIR")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".claude")))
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
            || matches!(k.as_ref(), "CLAUDE_PID" | "CLAUDE_EFFORT" | "CLAUDE_PREVIEW_CLASSIFIER_FLOOR")
            || inside_host && k.starts_with("ANTHROPIC_")
        {
            c.env_remove(k.as_ref());
        }
    }
}

/// Minimal YAML front matter reader for `name` and `description`.
fn front_matter(text: &str) -> Map<String, Value> {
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
        if let Some((k, v)) = line.split_once(':').filter(|(k, _)| !k.starts_with(' ') && !k.is_empty()) {
            key = k.trim().to_owned();
            let v = v.trim().trim_matches('"').trim_matches('\'');
            if !matches!(v, "" | ">" | "|" | ">-" | "|-") {
                out.insert(key.clone(), json!(v));
            }
        } else if !key.is_empty() && line.starts_with(' ') {
            let prev = out.get(&key).and_then(Value::as_str).unwrap_or("").to_owned();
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
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let file = e.path().join("SKILL.md");
        let Ok(text) = std::fs::read_to_string(&file) else { continue };
        let meta = front_matter(&text);
        let base = meta
            .get("name")
            .and_then(Value::as_str)
            .map(str::to_owned)
            .unwrap_or_else(|| e.file_name().to_string_lossy().into_owned());
        out.push(item(format!("{prefix}{base}"), "skill", source, &meta));
    }
}

fn markdown(dir: &Path, prefix: &str, kind: &str, source: &str, out: &mut Vec<Value>, depth: usize) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        let stem = p.file_stem().unwrap_or_default().to_string_lossy().into_owned();
        if p.is_dir() && depth < 3 {
            markdown(&p, &format!("{prefix}{stem}:"), kind, source, out, depth + 1);
        } else if p.extension().and_then(|x| x.to_str()) == Some("md") {
            let Ok(text) = std::fs::read_to_string(&p) else { continue };
            let meta = front_matter(&text);
            let name = if kind == "agent" {
                meta.get("name").and_then(Value::as_str).map(str::to_owned).unwrap_or(stem)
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

fn read_json(p: &Path) -> Value {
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
    markdown(&home.join("commands"), "", "command", "Personal", &mut commands, 0);
    markdown(&home.join("agents"), "", "agent", "Personal", &mut agents, 0);
    if let Some(r) = root {
        skills(&r.join(".claude/skills"), "", "Project", &mut commands);
        markdown(&r.join(".claude/commands"), "", "command", "Project", &mut commands, 0);
        markdown(&r.join(".claude/agents"), "", "agent", "Project", &mut agents, 0);
    }
    let settings = read_json(&home.join("settings.json"));
    let installed = read_json(&home.join("plugins/installed_plugins.json"));
    let mut plugins = vec![];
    if let Some(map) = installed["plugins"].as_object() {
        for (id, installs) in map {
            let Some(install) = installs.as_array().and_then(|a| a.first()) else { continue };
            let path = PathBuf::from(install["installPath"].as_str().unwrap_or(""));
            let manifest = read_json(&path.join(".claude-plugin/plugin.json"));
            let (name, marketplace) = id.split_once('@').unwrap_or((id, ""));
            let enabled = settings["enabledPlugins"][id].as_bool().unwrap_or(false);
            let mut own = vec![];
            let mut own_agents = vec![];
            skills(&path.join("skills"), &format!("{name}:"), name, &mut own);
            markdown(&path.join("commands"), &format!("{name}:"), "command", name, &mut own, 0);
            markdown(&path.join("agents"), &format!("{name}:"), "agent", name, &mut own_agents, 0);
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
            }));
            if enabled {
                for mut v in own {
                    v["kind"] = json!(if v["kind"] == "skill" { "plugin-skill" } else { "plugin-command" });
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
    let root = root.filter(|r| !r.is_empty()).map(PathBuf::from).filter(|r| r.is_dir());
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
    let mut v: Value = serde_json::from_slice(&out.stdout).unwrap_or_else(|_| json!({"loggedIn": out.status.success()}));
    let key = std::env::var_os("ANTHROPIC_API_KEY").is_some_and(|k| !k.is_empty());
    if key && v["loggedIn"] != true {
        v["loggedIn"] = json!(true);
        v["authMethod"] = json!("api_key");
    }
    Ok(v)
}

/// The first name of the macOS account, for home-screen greetings.
#[tauri::command]
pub fn user_name() -> String {
    std::process::Command::new("id")
        .arg("-F")
        .output()
        .ok()
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .and_then(|s| s.split_whitespace().next().map(str::to_owned))
        .unwrap_or_default()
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
            .map_err(|_| "Claude Code settings.json is not valid JSON; fix it before changing plugins.".to_string())?
    } else {
        json!({})
    };
    if !settings["enabledPlugins"].is_object() {
        settings["enabledPlugins"] = json!({});
    }
    settings["enabledPlugins"][&id] = json!(enabled);
    let tmp = path.with_extension("json.ditto-tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(&settings).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn discovers_skills_commands_and_enabled_plugins() {
        let d = tempfile::tempdir().unwrap();
        let home = d.path().join(".claude");
        std::fs::create_dir_all(home.join("skills/tidy")).unwrap();
        std::fs::write(home.join("skills/tidy/SKILL.md"), "---\nname: tidy\ndescription: >\n  Clean up\n  code\n---\nbody").unwrap();
        std::fs::create_dir_all(home.join("commands/git")).unwrap();
        std::fs::write(home.join("commands/git/ship.md"), "---\ndescription: Ship it\nargument-hint: <branch>\n---\n").unwrap();
        let plugin = d.path().join("cache/kit");
        std::fs::create_dir_all(plugin.join("skills/lint")).unwrap();
        std::fs::create_dir_all(plugin.join(".claude-plugin")).unwrap();
        std::fs::write(plugin.join(".claude-plugin/plugin.json"), r#"{"name":"kit","description":"Kit"}"#).unwrap();
        std::fs::write(plugin.join("skills/lint/SKILL.md"), "---\nname: lint\ndescription: Lint\n---").unwrap();
        std::fs::create_dir_all(home.join("plugins")).unwrap();
        std::fs::write(home.join("plugins/installed_plugins.json"), json!({"version":2,"plugins":{"kit@m":[{"installPath":plugin,"version":"1.0.0"}],"off@m":[{"installPath":"/missing"}]}}).to_string()).unwrap();
        std::fs::write(home.join("settings.json"), r#"{"enabledPlugins":{"kit@m":true}}"#).unwrap();
        let c = catalog(&home, None);
        let names: Vec<&str> = c["commands"].as_array().unwrap().iter().map(|v| v["name"].as_str().unwrap()).collect();
        assert!(names.contains(&"tidy") && names.contains(&"git:ship") && names.contains(&"kit:lint") && names.contains(&"compact"));
        let tidy = c["commands"].as_array().unwrap().iter().find(|v| v["name"] == "tidy").unwrap();
        assert_eq!(tidy["description"], "Clean up code");
        let ship = c["commands"].as_array().unwrap().iter().find(|v| v["name"] == "git:ship").unwrap();
        assert_eq!(ship["argumentHint"], "<branch>");
        assert_eq!(c["plugins"].as_array().unwrap().len(), 2);
        assert_eq!(c["plugins"][0]["enabled"], true);
        assert_eq!(c["plugins"][0]["skills"], 1);
    }
}
