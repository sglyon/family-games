#import "FGWebEngine.h"
#import <dlfcn.h>

// The few WebKit methods we use, declared here because the tvOS SDK leaves them out.
@protocol FGUserScript
- (instancetype)initWithSource:(NSString *)source injectionTime:(NSInteger)time forMainFrameOnly:(BOOL)main;
@end
@protocol FGUserContent
- (void)addUserScript:(id)script;
@end
@protocol FGDataStore
+ (id)nonPersistentDataStore;
@end
@protocol FGConfiguration
- (id<FGUserContent>)userContentController;
- (void)setWebsiteDataStore:(id)store;
- (void)setAllowsInlineMediaPlayback:(BOOL)on;
- (void)setMediaTypesRequiringUserActionForPlayback:(NSUInteger)types;
@end
@protocol FGWebView
- (instancetype)initWithFrame:(CGRect)frame configuration:(id)configuration;
- (void)setNavigationDelegate:(id)delegate;
- (id)loadRequest:(NSURLRequest *)request;
- (id)reload;
- (UIScrollView *)scrollView;
- (void)evaluateJavaScript:(NSString *)js completionHandler:(void (^)(id, NSError *))done;
@end

@implementation FGWebEngine {
  UIView *_view;
}

+ (instancetype)engineWithFrame:(CGRect)frame startScript:(NSString *)source why:(NSString **)why {
  if (!NSClassFromString(@"WKWebView")) {
    for (NSString *dir in @[ @"Frameworks", @"PrivateFrameworks" ])
      if (dlopen([NSString stringWithFormat:@"/System/Library/%@/WebKit.framework/WebKit", dir].UTF8String, RTLD_NOW)) break;
  }
  Class web = NSClassFromString(@"WKWebView"), conf = NSClassFromString(@"WKWebViewConfiguration");
  Class script = NSClassFromString(@"WKUserScript"), store = NSClassFromString(@"WKWebsiteDataStore");
  if (!web || !conf || !script || !store || ![web instancesRespondToSelector:@selector(initWithFrame:configuration:)]) {
    *why = @"This version of tvOS has no web view the app can use.";
    return nil;
  }
  id<FGConfiguration> c = [[conf alloc] init];
  // tvOS only lets apps write to caches, so WebKit's own storage can't be relied on: keep it in
  // memory, and let HostViewController save what the page stores.
  if ([(id)c respondsToSelector:@selector(setWebsiteDataStore:)]) [c setWebsiteDataStore:[(id)store nonPersistentDataStore]];
  // music and the narrator start without a tap
  if ([(id)c respondsToSelector:@selector(setAllowsInlineMediaPlayback:)]) [c setAllowsInlineMediaPlayback:YES];
  if ([(id)c respondsToSelector:@selector(setMediaTypesRequiringUserActionForPlayback:)]) [c setMediaTypesRequiringUserActionForPlayback:0];
  [[c userContentController] addUserScript:[(id<FGUserScript>)[script alloc] initWithSource:source injectionTime:0 forMainFrameOnly:YES]];

  UIView *view = (UIView *)[(id<FGWebView>)[web alloc] initWithFrame:frame configuration:c];
  if (!view) {
    *why = @"The web view didn't start.";
    return nil;
  }
  FGWebEngine *e = [[self alloc] init];
  e->_view = view;
  view.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
  view.userInteractionEnabled = NO; // the remote goes to HostViewController, which tells the page
  [e.web setNavigationDelegate:e];
  if ([view respondsToSelector:@selector(scrollView)]) {
    e.web.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
  }
  return e;
}

- (UIView *)view { return _view; }
- (id<FGWebView>)web { return (id<FGWebView>)_view; }

- (void)load:(NSURL *)url { [self.web loadRequest:[NSURLRequest requestWithURL:url]]; }

- (void)run:(NSString *)js then:(void (^)(id))then {
  [self.web evaluateJavaScript:js completionHandler:^(id result, NSError *error) {
    if (error) NSLog(@"[page] %@", error);
    if (then) then(error ? nil : result);
  }];
}

// WKNavigationDelegate, matched by selector
- (void)webView:(id)web didFinishNavigation:(id)navigation { [self.delegate webEngineDidLoad:self]; }
- (void)webView:(id)web didFailProvisionalNavigation:(id)navigation withError:(NSError *)error { [self failed:error]; }
- (void)webView:(id)web didFailNavigation:(id)navigation withError:(NSError *)error { [self failed:error]; }
- (void)webViewWebContentProcessDidTerminate:(id)web {
  NSLog(@"[page] the web process stopped; loading the page again");
  [self.web reload];
}
- (void)failed:(NSError *)error {
  if (error.code == NSURLErrorCancelled) return; // one page load replaced another
  [self.delegate webEngine:self didFail:error.localizedDescription];
}
@end
