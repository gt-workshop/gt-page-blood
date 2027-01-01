// Who gets the keys when one of the system's windows goes away, one on each line. `keys.test.mjs` builds and runs it. Nobody sees
// any of the windows, and they only say what the app does with them.
#import <Cocoa/Cocoa.h>
#include <stdio.h>

void gt_app_begin(const uint8_t *id, size_t size, bool is_hidden);
void gt_app_menus(uint64_t window, const uint8_t *rows, size_t size, int64_t show, int64_t quit);

static bool is_in_front = true;
static NSWindow *with_keys, *used;

@interface Trial : NSApplication
@end
@implementation Trial
- (BOOL)isActive { return is_in_front; }
- (NSWindow *)keyWindow { return with_keys; }
- (NSWindow *)mainWindow { return used; }
@end

@interface Unseen : NSWindow
@property (nonatomic, copy) NSString *name;
@property (nonatomic) bool isGone;
@property (nonatomic) Unseen *lower;
@end
@implementation Unseen
- (BOOL)isVisible { return !self.isGone; }
- (NSWindow *)attachedSheet { return self.lower; }
- (void)makeKeyWindow {
    printf(" %s", self.name.UTF8String);
    with_keys = self;
}
@end
static Unseen *window_of(NSString *name) {
    Unseen *one = [[Unseen alloc] initWithContentRect:NSMakeRect(0, 0, 200, 100) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:YES];
    one.releasedWhenClosed = NO;
    one.name = name;
    return one;
}

// What the system tells, or nothing, and who has the keys after that. Nobody has them at first, unless it says so.
static void play(const char *what, NSNotificationName news, NSWindow *of, NSWindow *first) {
    printf("%s:", what);
    with_keys = first;
    if (news) [NSNotificationCenter.defaultCenter postNotificationName:news object:of];
    // The app answers once the system is done. This comes after that.
    __block bool isOver = false;
    dispatch_async(dispatch_get_main_queue(), ^{ isOver = true; });
    while (!isOver) [NSRunLoop.mainRunLoop runMode:NSDefaultRunLoopMode beforeDate:NSDate.distantFuture];
    printf("\n");
}

int main(void) {
    @autoreleasepool {
        [Trial sharedApplication];
        gt_app_begin(NULL, 0, true);
        gt_app_menus(0, (const uint8_t *)"", 0, 0, 0);
        Unseen *page = window_of(@"the page"), *panel = window_of(@"the panel"), *about = window_of(@"about");
        used = page;
        const NSNotificationName sheet = NSWindowDidEndSheetNotification, closes = NSWindowWillCloseNotification;

        page.lower = panel;
        play("a question of a panel goes", sheet, panel, nil);
        page.lower = nil;
        panel.isGone = true;
        play("it goes with its panel", sheet, panel, nil);
        play("a panel goes", sheet, page, nil);
        play("about goes", closes, about, nil);
        page.lower = panel;
        panel.isGone = false;
        play("about goes while a panel is open", closes, about, nil);
        page.lower = nil;
        play("about goes, and another window has the keys", closes, about, panel);
        is_in_front = false;
        play("about goes behind another program", closes, about, nil);
        is_in_front = true;
        play("another program’s field has the keys", nil, nil, nil);
        used = nil;
        play("the last window goes", closes, page, nil);
    }
    return 0;
}
