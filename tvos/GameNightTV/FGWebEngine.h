#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

@class FGWebEngine;

@protocol FGWebEngineDelegate <NSObject>
- (void)webEngineDidLoad:(FGWebEngine *)engine;
- (void)webEngine:(FGWebEngine *)engine didFail:(NSString *)why;
@end

/// The system's own WKWebView. tvOS has it but gives apps no headers for it, so it is looked up by
/// name while the app runs. That is private API: fine on your own Apple TV, not on the App Store.
@interface FGWebEngine : NSObject
@property (nonatomic, weak, nullable) id<FGWebEngineDelegate> delegate;
@property (nonatomic, readonly) UIView *view;
/// nil when this tvOS has no usable web view; `why` then says what was missing.
+ (nullable instancetype)engineWithFrame:(CGRect)frame startScript:(NSString *)script why:(NSString *_Nullable *_Nonnull)why;
- (void)load:(NSURL *)url;
- (void)run:(NSString *)js then:(nullable void (^)(id _Nullable result))then;
@end

NS_ASSUME_NONNULL_END
