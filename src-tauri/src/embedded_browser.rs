//! The side panel's browser on Windows. Each tab is a WebView2 child window of
//! Ditto's main window, kept over the panel's viewport like the WKWebView in
//! native/browser.m on macOS, and answering the same `browser_control`
//! operations: open, navigate, layout, hide, back, forward, reload, stop,
//! status and close.
//!
//! Pages are plain wry webviews, not Tauri webviews, so they get none of
//! Ditto's IPC, custom protocols or capabilities. They run InPrivate: nothing
//! they store outlives the app, and they share nothing with Ditto's own page.

/// Most tabs the panel keeps at once, as on macOS.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
const MAX_TABS: usize = 16;

/// An HTTP or HTTPS address with a host and no credentials in it, which is
/// all the panel opens (`webAddress` in native/browser.m).
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(crate) fn web_address(text: &str) -> Option<url::Url> {
    let url = url::Url::parse(text).ok()?;
    (matches!(url.scheme(), "http" | "https")
        && url.host_str().is_some_and(|h| !h.is_empty())
        && url.username().is_empty()
        && url.password().is_none())
    .then_some(url)
}

#[cfg(target_os = "windows")]
pub(crate) use win::control;

#[cfg(target_os = "windows")]
mod win {
    use super::{web_address, MAX_TABS};
    use serde_json::{json, Value};
    use std::{
        cell::RefCell,
        collections::{HashMap, HashSet},
        num::NonZeroIsize,
        rc::Rc,
    };
    use webview2_com::{
        Microsoft::Web::WebView2::Win32::*, NavigationCompletedEventHandler,
        ProcessFailedEventHandler,
    };
    use windows_core::{BOOL, HSTRING};
    use wry::{
        dpi::{LogicalPosition, LogicalSize},
        raw_window_handle::{
            HandleError, HasWindowHandle, RawWindowHandle, Win32WindowHandle, WindowHandle,
        },
        NewWindowResponse, Rect, WebView, WebViewBuilder, WebViewBuilderExtWindows,
        WebViewExtWindows,
    };

    #[derive(Default)]
    struct PageState {
        title: String,
        loading: bool,
        failure: String,
    }

    struct Page {
        view: WebView,
        state: Rc<RefCell<PageState>>,
    }

    // WebView2 lives on the UI thread, and `control` only runs there.
    thread_local! {
        static PAGES: RefCell<HashMap<String, Rc<Page>>> = RefCell::new(HashMap::new());
        /// Tabs whose page is being created; closing one drops it when ready.
        static OPENING: RefCell<HashSet<String>> = RefCell::new(HashSet::new());
    }

    /// Ditto's main window, as the parent of each page's child window.
    struct Parent(NonZeroIsize);
    impl HasWindowHandle for Parent {
        fn window_handle(&self) -> Result<WindowHandle<'_>, HandleError> {
            let raw = RawWindowHandle::Win32(Win32WindowHandle::new(self.0));
            // The main window outlives every page in it.
            Ok(unsafe { WindowHandle::borrow_raw(raw) })
        }
    }

    fn failure_text(status: COREWEBVIEW2_WEB_ERROR_STATUS) -> Option<&'static str> {
        Some(match status {
            // A stopped load, a page replaced by another, or an HTTP error
            // page, which shows its own content.
            COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED
            | COREWEBVIEW2_WEB_ERROR_STATUS_UNKNOWN => return None,
            COREWEBVIEW2_WEB_ERROR_STATUS_HOST_NAME_NOT_RESOLVED => {
                "A server with the specified hostname could not be found."
            }
            COREWEBVIEW2_WEB_ERROR_STATUS_DISCONNECTED => {
                "The internet connection appears to be offline."
            }
            COREWEBVIEW2_WEB_ERROR_STATUS_TIMEOUT => "The request timed out.",
            COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_EXPIRED
            | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_IS_INVALID
            | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_REVOKED
            | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_COMMON_NAME_IS_INCORRECT => {
                "The certificate for this server is invalid."
            }
            COREWEBVIEW2_WEB_ERROR_STATUS_REDIRECT_FAILED => "The page could not be redirected.",
            COREWEBVIEW2_WEB_ERROR_STATUS_CANNOT_CONNECT
            | COREWEBVIEW2_WEB_ERROR_STATUS_SERVER_UNREACHABLE
            | COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED
            | COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_RESET => "Could not connect to the server.",
            _ => "The page could not be loaded.",
        })
    }

    fn create(parent: isize, environment: ICoreWebView2Environment) -> Result<Page, String> {
        let parent = Parent(NonZeroIsize::new(parent).ok_or("Ditto's window has no handle.")?);
        let state = Rc::new(RefCell::new(PageState::default()));
        let (starting, titled) = (state.clone(), state.clone());
        let view = WebViewBuilder::new()
            // Ditto's own WebView2 environment, so the page shares its runtime
            // and data folder; InPrivate keeps its cookies and storage apart.
            .with_environment(environment)
            .with_incognito(true)
            .with_visible(false)
            .with_bounds(Rect {
                position: LogicalPosition::new(0.0, 0.0).into(),
                size: LogicalSize::new(0.0, 0.0).into(),
            })
            .with_navigation_handler(move |uri| {
                let allowed = uri == "about:blank" || web_address(&uri).is_some();
                let mut state = starting.borrow_mut();
                if allowed {
                    state.failure.clear();
                    state.loading = true;
                } else {
                    state.failure = "Only HTTP and HTTPS pages can be opened here.".into();
                }
                allowed
            })
            // Links that open a new window load in this tab instead.
            .with_new_window_req_handler(|uri, features| {
                if web_address(&uri).is_some() {
                    let _ = unsafe { features.opener.webview.Navigate(&HSTRING::from(uri)) };
                }
                NewWindowResponse::Deny
            })
            .with_document_title_changed_handler(move |title| titled.borrow_mut().title = title)
            .build_as_child(&parent)
            .map_err(|e| e.to_string())?;
        let core = view.webview();
        let (completed, failed) = (state.clone(), state.clone());
        let mut token = 0i64;
        unsafe {
            core.add_NavigationCompleted(
                &NavigationCompletedEventHandler::create(Box::new(move |_, args| {
                    let mut failure = None;
                    if let Some(args) = args {
                        let mut ok = BOOL::default();
                        args.IsSuccess(&mut ok)?;
                        if !ok.as_bool() {
                            let mut status = COREWEBVIEW2_WEB_ERROR_STATUS::default();
                            args.WebErrorStatus(&mut status)?;
                            failure = failure_text(status);
                        }
                    }
                    let mut state = completed.borrow_mut();
                    state.loading = false;
                    if let Some(text) = failure {
                        state.failure = text.into();
                    }
                    Ok(())
                })),
                &mut token,
            )
            .map_err(|e| e.to_string())?;
            core.add_ProcessFailed(
                &ProcessFailedEventHandler::create(Box::new(move |_, args| {
                    let Some(args) = args else { return Ok(()) };
                    let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
                    args.ProcessFailedKind(&mut kind)?;
                    if matches!(
                        kind,
                        COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED
                            | COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED
                            | COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_UNRESPONSIVE
                    ) {
                        let mut state = failed.borrow_mut();
                        state.loading = false;
                        state.failure = "Page stopped responding. Reload to try again.".into();
                    }
                    Ok(())
                })),
                &mut token,
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(Page { view, state })
    }

    fn status(page: &Page) -> Value {
        let url = page.view.url().unwrap_or_default();
        // A tab that hasn't gone anywhere yet has no address, as on macOS.
        let url = if url == "about:blank" {
            String::new()
        } else {
            url
        };
        let back = page.view.can_go_back().unwrap_or(false);
        let forward = page.view.can_go_forward().unwrap_or(false);
        let state = page.state.borrow();
        json!({
            "title": if url.is_empty() { "" } else { state.title.as_str() },
            "url": url,
            "back": back,
            "forward": forward,
            "loading": state.loading,
            "failure": state.failure,
        })
    }

    /// Runs one `browser_control` operation. Call on the UI thread; `parent`
    /// is the main window's HWND and `environment` its WebView2 environment.
    pub(crate) fn control(
        parent: isize,
        environment: ICoreWebView2Environment,
        tab: &str,
        op: &str,
        address: &str,
        [x, y, width, height]: [f64; 4],
    ) -> Value {
        if op == "close" {
            OPENING.with(|o| o.borrow_mut().remove(tab));
            // Dropping the page closes its WebView2 and child window.
            let page = PAGES.with(|p| p.borrow_mut().remove(tab));
            drop(page);
            return json!({});
        }
        let exists = PAGES.with(|p| p.borrow().contains_key(tab));
        if !exists && op == "open" {
            if OPENING.with(|o| o.borrow().contains(tab)) {
                return json!({});
            }
            if PAGES.with(|p| p.borrow().len()) >= MAX_TABS {
                return json!({ "error": "Close a browser tab before opening another." });
            }
            OPENING.with(|o| o.borrow_mut().insert(tab.to_string()));
            // Creating the page runs the message loop, so other operations
            // can arrive meanwhile; no borrow is held across it.
            let page = create(parent, environment);
            let wanted = OPENING.with(|o| o.borrow_mut().remove(tab));
            match page {
                Err(e) => return json!({ "error": format!("The browser could not start: {e}") }),
                Ok(page) if wanted => {
                    PAGES.with(|p| p.borrow_mut().insert(tab.to_string(), Rc::new(page)));
                }
                Ok(_) => return json!({}),
            }
        }
        let Some(page) = PAGES.with(|p| p.borrow().get(tab).cloned()) else {
            return json!({});
        };
        let view = &page.view;
        match op {
            "open" | "navigate" => {
                let url = if address.is_empty() {
                    None
                } else {
                    web_address(address)
                };
                if (!address.is_empty() || op == "navigate") && url.is_none() {
                    return json!({ "error": "Enter an HTTP or HTTPS address." });
                }
                if let Some(url) = url {
                    if view.url().unwrap_or_default() != url.as_str() {
                        page.state.borrow_mut().failure.clear();
                        if let Err(e) = view.load_url(url.as_str()) {
                            page.state.borrow_mut().failure = e.to_string();
                        }
                    }
                }
            }
            "layout" => {
                if width > 0.0 && height > 0.0 {
                    let _ = view.set_bounds(Rect {
                        position: LogicalPosition::new(x, y).into(),
                        size: LogicalSize::new(width, height).into(),
                    });
                    let _ = view.set_visible(true);
                } else {
                    let _ = view.set_visible(false);
                }
            }
            "hide" => {
                let _ = view.set_visible(false);
            }
            "back" if view.can_go_back().unwrap_or(false) => {
                let _ = view.go_back();
            }
            "forward" if view.can_go_forward().unwrap_or(false) => {
                let _ = view.go_forward();
            }
            "reload" => {
                page.state.borrow_mut().failure.clear();
                let _ = view.reload();
            }
            "stop" => {
                let _ = unsafe { view.webview().Stop() };
            }
            _ => {}
        }
        status(&page)
    }
}

#[cfg(test)]
mod tests {
    use super::web_address;

    #[test]
    fn opens_only_web_addresses() {
        assert_eq!(
            web_address("https://example.com/a?b=c").unwrap().as_str(),
            "https://example.com/a?b=c"
        );
        assert!(web_address("http://localhost:1420").is_some());
        for refused in [
            "",
            "example.com",
            "file:///C:/Windows/win.ini",
            "javascript:alert(1)",
            "about:blank",
            "ftp://example.com",
            "https://user:pass@example.com",
            "https://user@example.com",
            "http://",
        ] {
            assert!(
                web_address(refused).is_none(),
                "{refused} should be refused"
            );
        }
    }
}
