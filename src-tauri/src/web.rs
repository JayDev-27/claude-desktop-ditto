//! Web search and page reading that Ditto runs itself, so chats can search the
//! web with any model that uses tools (and Research can search many times).
//! Searches go to DuckDuckGo's HTML page; pages are fetched as text.
use std::time::Duration;

type Result<T> = std::result::Result<T, String>;

const AGENT: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const MAX_PAGE: usize = 24_000;

#[derive(serde::Serialize, Debug, PartialEq)]
pub struct Hit {
    title: String,
    url: String,
    snippet: String,
}

fn decode(s: &str) -> String {
    crate::browser_tab::html_text(s).replace('\n', " ")
}

/// The real address behind a DuckDuckGo result link, or None for ads.
fn target(href: &str) -> Option<String> {
    let href = href.replace("&amp;", "&");
    if href.contains("duckduckgo.com/y.js") || href.contains("ad_domain=") {
        return None;
    }
    if href.contains("duckduckgo.com/l/") {
        let full = if href.starts_with("//") {
            format!("https:{href}")
        } else {
            href
        };
        let u = url::Url::parse(&full).ok()?;
        return u
            .query_pairs()
            .find(|(k, _)| k == "uddg")
            .map(|(_, v)| v.into_owned());
    }
    href.starts_with("http").then_some(href)
}

/// Results from DuckDuckGo's HTML page.
pub fn parse_results(html: &str, max: usize) -> Vec<Hit> {
    let mut hits = Vec::new();
    for block in html.split("class=\"result__a\"").skip(1) {
        let Some(href) = block
            .split_once("href=\"")
            .and_then(|(_, r)| r.split_once('"'))
            .map(|(h, _)| h)
        else {
            continue;
        };
        let Some(url) = target(href) else { continue };
        let title = block
            .split_once('>')
            .and_then(|(_, r)| r.split_once("</a>"))
            .map(|(t, _)| decode(t))
            .unwrap_or_default();
        let snippet = block
            .split_once("class=\"result__snippet\"")
            .and_then(|(_, r)| r.split_once('>'))
            .and_then(|(_, r)| r.split_once("</a>"))
            .map(|(t, _)| decode(t))
            .unwrap_or_default();
        if title.is_empty() || hits.iter().any(|h: &Hit| h.url == url) {
            continue;
        }
        hits.push(Hit {
            title,
            url,
            snippet,
        });
        if hits.len() >= max {
            break;
        }
    }
    hits
}

fn client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .user_agent(AGENT)
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())
}

/// Results from the Brave Search API's JSON.
pub fn parse_brave(v: &serde_json::Value, max: usize) -> Vec<Hit> {
    v["web"]["results"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|r| {
            Some(Hit {
                title: decode(r["title"].as_str()?),
                url: r["url"].as_str()?.to_string(),
                snippet: decode(r["description"].as_str().unwrap_or("")),
            })
        })
        .take(max)
        .collect()
}

/// Searches with Brave when you've added a Brave Search API key, otherwise DuckDuckGo.
#[tauri::command]
pub async fn web_search(query: String) -> Result<Vec<Hit>> {
    search(&query, crate::provider::search_key()).await
}

pub async fn search(query: &str, brave_key: Option<String>) -> Result<Vec<Hit>> {
    let q = query.trim();
    if q.is_empty() {
        return Err("Search for something.".into());
    }
    if let Some(key) = brave_key.filter(|k| !k.trim().is_empty()) {
        let v: serde_json::Value = client()?
            .get(
                url::Url::parse_with_params(
                    "https://api.search.brave.com/res/v1/web/search",
                    [("q", q), ("count", "8")],
                )
                .map_err(|e| e.to_string())?,
            )
            .header("X-Subscription-Token", key.trim())
            .header("Accept", "application/json")
            .send()
            .await
            .and_then(|r| r.error_for_status())
            .map_err(|e| format!("Brave Search failed: {e}"))?
            .json()
            .await
            .map_err(|e| e.to_string())?;
        return Ok(parse_brave(&v, 8));
    }
    let html = client()?
        .get(
            url::Url::parse_with_params("https://html.duckduckgo.com/html/", [("q", q)])
                .map_err(|e| e.to_string())?,
        )
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| format!("Search failed: {e}"))?
        .text()
        .await
        .map_err(|e| e.to_string())?;
    let hits = parse_results(&html, 8);
    if hits.is_empty() && html.contains("anomaly") {
        // DuckDuckGo is limiting this Mac: Wikipedia's search API keeps Research going.
        if let Ok(wiki) = wikipedia(q).await {
            if !wiki.is_empty() {
                return Ok(wiki);
            }
        }
        return Err("DuckDuckGo is limiting searches from this Mac for now. Try again in a few minutes, or add a Brave Search API key in Settings → General → Web search.".into());
    }
    Ok(hits)
}

/// Results from Wikipedia's public search API, marked as such.
pub fn parse_wikipedia(v: &serde_json::Value) -> Vec<Hit> {
    v["query"]["search"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|r| {
            let title = r["title"].as_str()?;
            Some(Hit {
                title: format!("{title} (Wikipedia)"),
                url: format!("https://en.wikipedia.org/wiki/{}", title.replace(' ', "_")),
                snippet: decode(r["snippet"].as_str().unwrap_or("")),
            })
        })
        .collect()
}

async fn wikipedia(q: &str) -> Result<Vec<Hit>> {
    let v: serde_json::Value = reqwest::Client::builder()
        .user_agent("Ditto/1.0 (desktop assistant)")
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?
        .get(
            url::Url::parse_with_params(
                "https://en.wikipedia.org/w/api.php",
                [
                    ("action", "query"),
                    ("list", "search"),
                    ("format", "json"),
                    ("srlimit", "8"),
                    ("srsearch", q),
                ],
            )
            .map_err(|e| e.to_string())?,
        )
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    Ok(parse_wikipedia(&v))
}

#[derive(serde::Serialize)]
pub struct Page {
    url: String,
    title: String,
    text: String,
}

#[tauri::command]
pub async fn fetch_page(url: String) -> Result<Page> {
    let parsed =
        url::Url::parse(url.trim()).map_err(|_| "That isn't a web address.".to_string())?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Only http and https pages can be read.".into());
    }
    let response = client()?
        .get(parsed)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| format!("Couldn't load the page: {e}"))?;
    let final_url = response.url().to_string();
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;
    let html = String::from_utf8_lossy(&bytes[..bytes.len().min(3_000_000)]);
    let lower = html.to_ascii_lowercase();
    let title = lower
        .find("<title")
        .and_then(|s| lower[s..].find('>').map(|e| s + e + 1))
        .and_then(|s| lower[s..].find("</title").map(|e| decode(&html[s..s + e])))
        .unwrap_or_default();
    let text: String = crate::browser_tab::html_text(&html)
        .chars()
        .take(MAX_PAGE)
        .collect();
    Ok(Page {
        url: final_url,
        title,
        text,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_results_and_skips_ads() {
        let html = r#"
          <a rel="nofollow" class="result__a" href="https://duckduckgo.com/y.js?ad_domain=x.com&amp;u3=1">Buy now</a>
          <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fa%3Fb%3D1&amp;rut=z">Example &amp; <b>Co</b></a>
          <a class="result__snippet" href="x">The <b>best</b> page.</a>
          <a rel="nofollow" class="result__a" href="https://docs.rs/ort">ort - Rust</a>
          <a class="result__snippet" href="y">ONNX Runtime bindings</a>
        "#;
        assert_eq!(
            parse_results(html, 8),
            vec![
                Hit {
                    title: "Example & Co".into(),
                    url: "https://example.com/a?b=1".into(),
                    snippet: "The best page.".into()
                },
                Hit {
                    title: "ort - Rust".into(),
                    url: "https://docs.rs/ort".into(),
                    snippet: "ONNX Runtime bindings".into()
                },
            ]
        );
        assert_eq!(parse_results(html, 1).len(), 1);
    }

    #[test]
    fn reads_brave_results() {
        let v = serde_json::json!({"web":{"results":[
            {"title":"Kokoro &amp; voices","url":"https://a.example","description":"The <strong>54</strong> voices"},
            {"title":"No url"}
        ]}});
        assert_eq!(
            parse_brave(&v, 8),
            vec![Hit {
                title: "Kokoro & voices".into(),
                url: "https://a.example".into(),
                snippet: "The 54 voices".into()
            }]
        );
    }

    #[test]
    fn reads_wikipedia_results() {
        let v = serde_json::json!({"query":{"search":[{"title":"Text to speech","snippet":"<span class=\"searchmatch\">Speech</span> synthesis"}]}});
        assert_eq!(
            parse_wikipedia(&v),
            vec![Hit {
                title: "Text to speech (Wikipedia)".into(),
                url: "https://en.wikipedia.org/wiki/Text_to_speech".into(),
                snippet: "Speech synthesis".into()
            }]
        );
    }

    #[tokio::test]
    #[ignore]
    async fn live_wikipedia() {
        let hits = wikipedia("neural text to speech").await.unwrap();
        eprintln!("{hits:#?}");
        assert!(!hits.is_empty());
    }

    /// `cargo test live_search -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn live_search() {
        let hits = search("kokoro tts voices", std::env::var("BRAVE_KEY").ok())
            .await
            .unwrap();
        eprintln!("{hits:#?}");
        assert!(hits.len() >= 3);
        let page = fetch_page(hits[0].url.clone()).await.unwrap();
        eprintln!("{} — {} chars", page.title, page.text.len());
        assert!(!page.text.is_empty());
    }
}
