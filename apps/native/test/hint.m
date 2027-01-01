// Says one title after another as the app does when the pointer moves over its buttons, and prints after each how many places
// the system keeps for them. The window is never shown.
#import "app.h"

// The view that `ui` draws in.
@interface Page : NSView
@end
@implementation Page
- (long)shellHandle { return 1; }
@end

static NSWindow *window;
NSWindow *gt_app_window(uint64_t number) { return (void)number, window; }
NSString *gt_app_text(const uint8_t *bytes, size_t size) {
    return [[NSString alloc] initWithBytes:bytes length:size encoding:NSUTF8StringEncoding];
}
void gt_app_hint(uint64_t number, const uint8_t *text, size_t size);

int main(void) {
    @autoreleasepool {
        NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskResizable;
        window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 600, 400) styleMask:style backing:NSBackingStoreBuffered defer:YES];
        Page *page = [[Page alloc] initWithFrame:window.contentView.bounds];
        [window.contentView addSubview:page];
        for (NSString *text in @[@"Bold", @"Italic", @"", @"Link", @"Image", @""]) {
            gt_app_hint(1, (const uint8_t *)text.UTF8String, text.length);
            NSUInteger places = 0;
            for (NSView *one in page.subviews) places += one.trackingAreas.count;
            printf("%s: %lu\n", text.length ? text.UTF8String : "nothing", (unsigned long)places);
        }
    }
}
