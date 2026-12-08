//! The plugin and skill marketplace: the catalogs Claude Code and Codex keep on
//! this Mac (Anthropic's official marketplace, OpenAI's curated one, and any
//! you've added), browsed in Ditto and installed with each tool's own CLI.
use crate::claude::{front_matter, logo, read_json};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::time::Duration;

type Result<T> = std::result::Result<T, String>;

fn home() -> Option<PathBuf> {
    std::env::var_os("HOME").map(PathBuf::from)
}

fn codex_home() -> Option<PathBuf> {
    std::env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .or_else(|| home().map(|h| h.join(".codex")))
}

/// A marketplace on disk: whose it is, its name and its folder.
#[derive(Clone, Debug, PartialEq)]
pub struct Market {
    pub tool: &'static str,
    pub name: String,
    pub root: PathBuf,
}

/// Claude Code's marketplaces, from ~/.claude/plugins/known_marketplaces.json.
pub fn claude_markets(claude_home: &Path) -> Vec<Market> {
    let known = read_json(&claude_home.join("plugins/known_marketplaces.json"));
    let mut out: Vec<Market> = known
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(name, v)| {
            Some(Market {
                tool: "claude",
                name: name.clone(),
                root: PathBuf::from(v["installLocation"].as_str()?),
            })
        })
        .collect();
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out
}

/// Codex's marketplaces: the `[marketplaces.x] source = "…"` entries in
/// config.toml plus OpenAI's curated catalog, which Codex keeps in .tmp/plugins.
pub fn codex_markets(codex: &Path) -> Vec<Market> {
    let config = std::fs::read_to_string(codex.join("config.toml")).unwrap_or_default();
    let mut out = vec![];
    let mut current: Option<String> = None;
    for line in config.lines().map(str::trim) {
        if line.starts_with('[') {
            current = line
                .strip_prefix("[marketplaces.")
                .and_then(|r| r.strip_suffix(']'))
                .map(|r| r.trim_matches('"').to_owned());
        } else if let (Some(name), Some(v)) = (&current, line.strip_prefix("source")) {
            let path = v.trim_start_matches([' ', '=']).trim().trim_matches('"');
            if path.starts_with('/') {
                out.push(Market {
                    tool: "codex",
                    name: name.clone(),
                    root: PathBuf::from(path),
                });
            }
        }
    }
    // Remote marketplaces Codex has cloned live under .tmp/marketplaces.
    if let Ok(rd) = std::fs::read_dir(codex.join(".tmp/marketplaces")) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            if !name.starts_with('.') && e.path().is_dir() && !out.iter().any(|m| m.name == name) {
                out.push(Market {
                    tool: "codex",
                    name,
                    root: e.path(),
                });
            }
        }
    }
    let curated = codex.join(".tmp/plugins");
    if curated.join(".agents/plugins/marketplace.json").is_file() {
        out.push(Market {
            tool: "codex",
            name: "openai-curated".into(),
            root: curated,
        });
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out
}

fn manifest(root: &Path) -> Value {
    for rel in [
        ".agents/plugins/marketplace.json",
        ".claude-plugin/marketplace.json",
    ] {
        let v = read_json(&root.join(rel));
        if !v.is_null() {
            return v;
        }
    }
    Value::Null
}

/// A plugin's folder when its source is inside the marketplace.
fn local_dir(root: &Path, source: &Value) -> Option<PathBuf> {
    let rel = source
        .as_str()
        .or_else(|| (source["source"] == "local").then(|| source["path"].as_str())?)?;
    let rel = rel.trim_start_matches("./");
    if rel.contains("..") {
        return None;
    }
    let dir = root.join(rel);
    dir.is_dir().then_some(dir)
}

/// The smallest of the plugin's icons, if it's small enough to send inline.
fn small_logo(dir: &Path, ui: &Value, manifest: &Value) -> Option<String> {
    let mut best: Option<(u64, &str)> = None;
    for rel in [
        ui["composerIcon"].as_str(),
        ui["logo"].as_str(),
        manifest["icon"].as_str(),
        manifest["logo"].as_str(),
    ]
    .into_iter()
    .flatten()
    {
        let clean = rel.trim_start_matches("./");
        if clean.contains("..") {
            continue;
        }
        if let Ok(m) = std::fs::metadata(dir.join(clean)) {
            // The smallest; a big one is shrunk to icon size by `logo`.
            if best.is_none_or(|(s, _)| m.len() < s) {
                best = Some((m.len(), rel));
            }
        }
    }
    logo(dir, best.map(|(_, r)| r))
}

/// Ids installed in each tool: Claude's installed_plugins.json and Codex's
/// `[plugins."name@market"]` tables.
fn installed(claude_home: &Path, codex: &Path) -> (Vec<String>, Vec<String>) {
    let claude = read_json(&claude_home.join("plugins/installed_plugins.json"))["plugins"]
        .as_object()
        .map(|m| m.keys().cloned().collect())
        .unwrap_or_default();
    let config = std::fs::read_to_string(codex.join("config.toml")).unwrap_or_default();
    let codex = config
        .lines()
        .filter_map(|l| {
            l.trim()
                .strip_prefix("[plugins.\"")
                .and_then(|r| r.strip_suffix("\"]"))
                .map(str::to_owned)
        })
        .collect();
    (claude, codex)
}

fn skill_files(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
    if depth > 6 {
        return;
    }
    let Ok(rd) = std::fs::read_dir(dir) else {
        return;
    };
    for e in rd.flatten() {
        let p = e.path();
        let name = e.file_name();
        let name = name.to_string_lossy();
        if name.starts_with('.') || name == "node_modules" {
            continue;
        }
        if p.is_dir() {
            skill_files(&p, depth + 1, out);
        } else if name == "SKILL.md" {
            out.push(p);
        }
    }
}

/// Everything the marketplace shows, read from the given homes.
pub fn read_market(claude_home: &Path, codex: &Path) -> Value {
    let (claude_installed, codex_installed) = installed(claude_home, codex);
    let mut plugins = vec![];
    let mut skills = vec![];
    let mut seen_skills = std::collections::HashSet::new();
    let markets: Vec<Market> = claude_markets(claude_home)
        .into_iter()
        .chain(codex_markets(codex))
        .collect();
    for m in &markets {
        let list = manifest(&m.root);
        for p in list["plugins"].as_array().into_iter().flatten() {
            let Some(name) = p["name"].as_str() else {
                continue;
            };
            let id = format!("{name}@{}", m.name);
            let dir = local_dir(&m.root, &p["source"]);
            let own = dir
                .as_ref()
                .map(|d| {
                    let v = read_json(&d.join(".codex-plugin/plugin.json"));
                    if v.is_null() {
                        read_json(&d.join(".claude-plugin/plugin.json"))
                    } else {
                        v
                    }
                })
                .unwrap_or_default();
            let ui = &own["interface"];
            let source_url = p["source"]["url"].as_str().map(str::to_owned).or_else(|| {
                p["source"]["repo"]
                    .as_str()
                    .map(|r| format!("https://github.com/{r}"))
            });
            let installed = if m.tool == "claude" {
                &claude_installed
            } else {
                &codex_installed
            };
            if !installed.contains(&id) && p["policy"]["installation"] == "NOT_AVAILABLE" {
                continue;
            }
            plugins.push(json!({
                "id": id,
                "tool": m.tool,
                "marketplace": m.name,
                "name": ui["displayName"].as_str().or(own["name"].as_str()).unwrap_or(name),
                "description": ui["shortDescription"].as_str()
                    .or(p["description"].as_str())
                    .or(own["description"].as_str())
                    .unwrap_or(""),
                "category": p["category"].as_str().or(ui["category"].as_str()).unwrap_or(""),
                "developer": ui["developerName"].as_str()
                    .or(p["author"]["name"].as_str())
                    .or(own["author"]["name"].as_str())
                    .unwrap_or(""),
                "homepage": p["homepage"].as_str()
                    .or(ui["websiteURL"].as_str())
                    .or(own["homepage"].as_str())
                    .map(str::to_owned)
                    .or(source_url),
                "brandColor": ui["brandColor"],
                "logo": dir.as_ref().and_then(|d| small_logo(d, ui, &own)),
                "installed": installed.contains(&id),
            }));
            if let Some(d) = &dir {
                let mut files = vec![];
                skill_files(&d.join("skills"), 0, &mut files);
                for f in files {
                    let Ok(text) = std::fs::read_to_string(&f) else {
                        continue;
                    };
                    let meta = front_matter(&text);
                    let skill = meta
                        .get("name")
                        .and_then(Value::as_str)
                        .map(str::to_owned)
                        .or_else(|| {
                            f.parent()?
                                .file_name()
                                .map(|n| n.to_string_lossy().into_owned())
                        })
                        .unwrap_or_default();
                    let description = meta
                        .get("description")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_owned();
                    if skill.is_empty() || !seen_skills.insert((skill.clone(), description.clone()))
                    {
                        continue;
                    }
                    skills.push(json!({
                        "id": f.to_string_lossy(),
                        "name": skill,
                        "description": description,
                        "plugin": ui["displayName"].as_str().or(own["name"].as_str()).unwrap_or(name),
                        "tool": m.tool,
                        "marketplace": m.name,
                    }));
                }
            }
        }
    }
    plugins.sort_by_key(|p| p["name"].as_str().unwrap_or("").to_lowercase());
    skills.sort_by_key(|s| s["name"].as_str().unwrap_or("").to_lowercase());
    let markets: Vec<Value> = markets
        .iter()
        .map(|m| json!({"tool": m.tool, "name": m.name}))
        .collect();
    json!({"plugins": plugins, "skills": skills, "marketplaces": markets})
}

fn claude_home() -> Option<PathBuf> {
    std::env::var_os("CLAUDE_CONFIG_DIR")
        .map(PathBuf::from)
        .or_else(|| home().map(|h| h.join(".claude")))
}

#[tauri::command]
pub async fn plugin_market() -> Result<Value> {
    let (Some(c), Some(x)) = (claude_home(), codex_home()) else {
        return Err("Could not find your home folder.".into());
    };
    tokio::task::spawn_blocking(move || read_market(&c, &x))
        .await
        .map_err(|e| e.to_string())
}

/// Plugin ids are `name@marketplace` with plain characters only.
fn valid_id(id: &str) -> bool {
    let ok = |s: &str| {
        !s.is_empty()
            && !s.starts_with('-')
            && s.chars()
                .all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c))
    };
    matches!(id.split_once('@'), Some((n, m)) if ok(n) && ok(m))
}

async fn run(program: &str, args: &[&str]) -> Result<String> {
    let exe = crate::harness::executable(program)?;
    let out = tokio::time::timeout(
        Duration::from_secs(180),
        tokio::process::Command::new(exe)
            .args(args)
            .stdin(std::process::Stdio::null())
            .output(),
    )
    .await
    .map_err(|_| format!("{program} took too long; try again."))?
    .map_err(|e| e.to_string())?;
    let text =
        String::from_utf8_lossy(&out.stdout).into_owned() + &String::from_utf8_lossy(&out.stderr);
    if out.status.success() {
        Ok(text)
    } else {
        Err(text
            .lines()
            .rev()
            .find(|l| !l.trim().is_empty())
            .unwrap_or("The install failed.")
            .trim()
            .to_owned())
    }
}

/// Installs (or removes) a plugin with Claude Code's or Codex's own CLI, so
/// each tool's settings stay the source of truth.
#[tauri::command]
pub async fn market_plugin(tool: String, id: String, install: bool) -> Result<()> {
    if !valid_id(&id) {
        return Err("That isn't a plugin id.".into());
    }
    match (tool.as_str(), install) {
        ("claude", true) => run("claude", &["plugin", "install", &id]).await,
        ("claude", false) => run("claude", &["plugin", "uninstall", &id]).await,
        ("codex", true) => run("codex", &["plugin", "add", &id]).await,
        ("codex", false) => run("codex", &["plugin", "remove", &id]).await,
        _ => Err("Unknown tool.".into()),
    }
    .map(|_| ())
}

/// Updates every marketplace from its source.
#[tauri::command]
pub async fn refresh_market() -> Result<()> {
    let claude = run("claude", &["plugin", "marketplace", "update"]).await;
    let codex = run("codex", &["plugin", "marketplace", "upgrade"]).await;
    match (claude, codex) {
        (Err(a), Err(_)) => Err(a),
        _ => Ok(()),
    }
}

/// A marketplace skill's SKILL.md, for adding it to Ditto. Only files inside a
/// known marketplace are read.
#[tauri::command]
pub fn market_skill(path: String) -> Result<String> {
    let (Some(c), Some(x)) = (claude_home(), codex_home()) else {
        return Err("Could not find your home folder.".into());
    };
    read_skill(&c, &x, Path::new(&path))
}

pub fn read_skill(claude_home: &Path, codex: &Path, path: &Path) -> Result<String> {
    let real = path.canonicalize().map_err(|_| "That skill is gone.")?;
    let inside = claude_markets(claude_home)
        .into_iter()
        .chain(codex_markets(codex))
        .filter_map(|m| m.root.canonicalize().ok())
        .any(|root| real.starts_with(root));
    if !inside || real.file_name().is_none_or(|n| n != "SKILL.md") {
        return Err("Ditto only reads skills from your marketplaces.".into());
    }
    std::fs::read_to_string(real).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write(p: &Path, s: &str) {
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, s).unwrap();
    }

    #[test]
    fn reads_both_tools_marketplaces() {
        let t = tempfile::tempdir().unwrap();
        let claude = t.path().join(".claude");
        let codex = t.path().join(".codex");
        let official = t.path().join("official");
        write(
            &claude.join("plugins/known_marketplaces.json"),
            &json!({"official": {"installLocation": official}}).to_string(),
        );
        write(
            &official.join(".claude-plugin/marketplace.json"),
            &json!({"plugins": [
                {"name": "review", "description": "Reviews code", "category": "development",
                 "author": {"name": "Anthropic"}, "source": "./plugins/review"},
                {"name": "remote", "description": "Elsewhere", "source": {"source": "url", "url": "https://github.com/x/y.git"}}
            ]})
            .to_string(),
        );
        write(
            &official.join("plugins/review/skills/check/SKILL.md"),
            "---\nname: check\ndescription: Check a diff\n---\nLook closely.",
        );
        write(
            &claude.join("plugins/installed_plugins.json"),
            &json!({"plugins": {"review@official": []}}).to_string(),
        );
        let curated = codex.join(".tmp/plugins");
        write(
            &curated.join(".agents/plugins/marketplace.json"),
            &json!({"plugins": [{"name": "linear", "category": "Productivity",
                "source": {"source": "local", "path": "./plugins/linear"}}]})
            .to_string(),
        );
        write(
            &curated.join("plugins/linear/.codex-plugin/plugin.json"),
            &json!({"name": "linear", "interface": {"displayName": "Linear",
                "shortDescription": "Find issues", "developerName": "OpenAI",
                "brandColor": "#5E6AD2", "logo": "./icon.svg"}})
            .to_string(),
        );
        write(&curated.join("plugins/linear/icon.svg"), "<svg/>");
        write(
            &codex.join("config.toml"),
            "[plugins.\"linear@openai-curated\"]\nenabled = true\n",
        );

        let v = read_market(&claude, &codex);
        let plugins = v["plugins"].as_array().unwrap();
        assert_eq!(plugins.len(), 3);
        let linear = plugins
            .iter()
            .find(|p| p["id"] == "linear@openai-curated")
            .unwrap();
        assert_eq!(linear["name"], "Linear");
        assert_eq!(linear["tool"], "codex");
        assert_eq!(linear["installed"], true);
        assert!(linear["logo"]
            .as_str()
            .unwrap()
            .starts_with("data:image/svg+xml"));
        let review = plugins
            .iter()
            .find(|p| p["id"] == "review@official")
            .unwrap();
        assert_eq!(review["installed"], true);
        assert_eq!(review["developer"], "Anthropic");
        let remote = plugins
            .iter()
            .find(|p| p["id"] == "remote@official")
            .unwrap();
        assert_eq!(remote["installed"], false);
        assert_eq!(remote["homepage"], "https://github.com/x/y.git");
        let skills = v["skills"].as_array().unwrap();
        assert_eq!(skills.len(), 1);
        assert_eq!(skills[0]["name"], "check");
        assert_eq!(skills[0]["description"], "Check a diff");

        let path = PathBuf::from(skills[0]["id"].as_str().unwrap());
        assert!(read_skill(&claude, &codex, &path)
            .unwrap()
            .contains("Look closely."));
        let outside = t.path().join("SKILL.md");
        write(&outside, "secret");
        assert!(read_skill(&claude, &codex, &outside).is_err());
    }

    #[test]
    fn plugin_ids_are_checked() {
        assert!(valid_id("linear@openai-curated"));
        assert!(!valid_id("linear"));
        assert!(!valid_id("--force@x"));
        assert!(!valid_id("a b@x"));
        assert!(!valid_id("a@x;rm"));
    }
}

#[cfg(test)]
mod live {
    /// `cargo test live_market -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_market() {
        let v = super::read_market(
            &super::claude_home().unwrap(),
            &super::codex_home().unwrap(),
        );
        let n = |k: &str| v[k].as_array().map(|a| a.len()).unwrap_or(0);
        eprintln!(
            "{} plugins, {} skills, {} marketplaces, {} KB",
            n("plugins"),
            n("skills"),
            n("marketplaces"),
            v.to_string().len() / 1024
        );
        if let Ok(out) = std::env::var("DITTO_MARKET_JSON") {
            std::fs::write(out, v.to_string()).unwrap();
        }
        assert!(n("plugins") > 0);
    }
}

#[cfg(test)]
mod live_install {
    /// Runs the real CLIs against throwaway homes:
    /// `CLAUDE_CONFIG_DIR=… DITTO_MARKET_ID=name@market cargo test live_install -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn live_install() {
        let id = std::env::var("DITTO_MARKET_ID").unwrap();
        let tool = std::env::var("DITTO_MARKET_TOOL").unwrap_or("claude".into());
        let state = || {
            let v = super::read_market(
                &super::claude_home().unwrap(),
                &super::codex_home().unwrap(),
            );
            v["plugins"]
                .as_array()
                .unwrap()
                .iter()
                .find(|p| p["id"] == id.as_str())
                .map(|p| p["installed"].as_bool().unwrap())
        };
        eprintln!("before: {:?}", state());
        super::market_plugin(tool.clone(), id.clone(), false)
            .await
            .unwrap();
        eprintln!("after remove: {:?}", state());
        assert_eq!(state(), Some(false));
        super::market_plugin(tool, id.clone(), true).await.unwrap();
        eprintln!("after install: {:?}", state());
        assert_eq!(state(), Some(true));
    }
}
