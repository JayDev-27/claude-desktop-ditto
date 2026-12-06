#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

// Remote pages live in an independent WKWebView, without the application's script
// handlers, URL scheme, filesystem permissions, or authentication data.
@interface DittoPage : NSObject <WKNavigationDelegate, WKUIDelegate>
@property(nonatomic,strong) WKWebView *view;
@property(nonatomic,copy) NSString *failure;
@end

static BOOL webAddress(NSURL *url) {
    return url.host.length && ( [url.scheme.lowercaseString isEqual:@"https"] || [url.scheme.lowercaseString isEqual:@"http"] ) && !url.user && !url.password;
}
@implementation DittoPage
- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(WKNavigationActionPolicy))decision {
    BOOL allowed = webAddress(action.request.URL) || [action.request.URL.absoluteString isEqual:@"about:blank"];
    if (!allowed && action.targetFrame.mainFrame) self.failure = @"Only HTTP and HTTPS pages can be opened here.";
    decision(allowed ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (WKWebView *)webView:(WKWebView *)view createWebViewWithConfiguration:(WKWebViewConfiguration *)config forNavigationAction:(WKNavigationAction *)action windowFeatures:(WKWindowFeatures *)features {
    if (!action.targetFrame && webAddress(action.request.URL)) [view loadRequest:action.request];
    return nil;
}
- (void)webView:(WKWebView *)view didStartProvisionalNavigation:(WKNavigation *)navigation { self.failure = nil; }
- (void)webView:(WKWebView *)view didFinishNavigation:(WKNavigation *)navigation {
    [view setNeedsLayout:YES];
    [view layoutSubtreeIfNeeded];
    [view setNeedsDisplay:YES];
    [view.layer setNeedsDisplay];
    [view.window displayIfNeeded];
}
- (void)webView:(WKWebView *)view didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    if (error.code != NSURLErrorCancelled) self.failure = error.localizedDescription;
}
- (void)webView:(WKWebView *)view didFailNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    if (error.code != NSURLErrorCancelled) self.failure = error.localizedDescription;
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)view { self.failure = @"Page stopped responding. Reload to try again."; }
@end

static char *reply(NSDictionary *value) {
    NSData *data = [NSJSONSerialization dataWithJSONObject:value options:0 error:nil];
    return strdup([[[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] UTF8String]);
}

// Called on the host WebView's UI thread.
char *ditto_browser(void *hostPtr, const char *tabId, const char *operation, const char *address,
                    double x, double y, double width, double height) {
    static NSMutableDictionary<NSString *, DittoPage *> *pages;
    static WKWebsiteDataStore *store;
    if (!pages) { pages = [NSMutableDictionary new]; store = [WKWebsiteDataStore nonPersistentDataStore]; }
    NSString *key = [NSString stringWithUTF8String:tabId], *op = [NSString stringWithUTF8String:operation];
    WKWebView *host = (__bridge WKWebView *)hostPtr;
    DittoPage *page = pages[key];
    if ([op isEqual:@"close"]) {
        [page.view stopLoading]; [page.view removeFromSuperview]; [pages removeObjectForKey:key];
        return reply(@{});
    }
    if (!page && [op isEqual:@"open"]) {
        if (pages.count >= 16) return reply(@{@"error":@"Close a browser tab before opening another."});
        WKWebViewConfiguration *config = [WKWebViewConfiguration new];
        config.websiteDataStore = store;
        page = [DittoPage new]; page.view = [[WKWebView alloc] initWithFrame:NSZeroRect configuration:config];
        page.view.navigationDelegate = page; page.view.UIDelegate = page;
        page.view.allowsBackForwardNavigationGestures = YES;
        page.view.wantsLayer = YES;
        page.view.hidden = YES;
        [host addSubview:page.view positioned:NSWindowAbove relativeTo:nil];
        pages[key] = page;
    }
    if (!page) return reply(@{});
    WKWebView *view = page.view;
    if ([op isEqual:@"open"] || [op isEqual:@"navigate"]) {
        NSString *text = [NSString stringWithUTF8String:address];
        NSURL *url = text.length ? [NSURL URLWithString:text] : nil;
        if ((text.length || [op isEqual:@"navigate"]) && !webAddress(url)) {
            return reply(@{@"error":@"Enter an HTTP or HTTPS address."});
        }
        if (url && (!view.URL.absoluteString || ![view.URL.absoluteString isEqual:url.absoluteString])) {
            page.failure = nil;
            [view loadRequest:[NSURLRequest requestWithURL:url]];
        }
    } else if ([op isEqual:@"layout"]) {
        NSRect bounds = NSMakeRect(x, host.isFlipped ? y : NSHeight(host.bounds)-(y+height), width, height);
        view.frame = NSIntersectionRect(bounds,host.bounds);
        view.hidden = NSIsEmptyRect(view.frame);
        if (!view.hidden) {
            [view setNeedsLayout:YES];
            [view layoutSubtreeIfNeeded];
            [view setNeedsDisplay:YES];
            [view.layer setNeedsDisplay];
        }
    } else if ([op isEqual:@"hide"]) view.hidden = YES;
    else if ([op isEqual:@"back"] && view.canGoBack) [view goBack];
    else if ([op isEqual:@"forward"] && view.canGoForward) [view goForward];
    else if ([op isEqual:@"reload"]) {page.failure = nil; [view reload];}
    else if ([op isEqual:@"stop"]) [view stopLoading];
    return reply(@{@"url": view.URL.absoluteString ?: @"", @"title":view.title ?: @"",
                  @"back":@(view.canGoBack), @"forward":@(view.canGoForward),
                  @"loading":@(view.loading), @"failure":page.failure ?: @""});
}
