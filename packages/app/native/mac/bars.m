// Which bars this Mac has for what is scrolled, what a press beside the piece of one does, and whether a page is scrolled in one
// movement. All of them are settings that somebody can change at any time. The first also changes by itself when a mouse comes
// or goes.
#import <AppKit/AppKit.h>
#include <stdbool.h>

void gt_app_wake(void);

static bool keeps_bars, bars_jump, glides;
static void look(void) {
    keeps_bars = NSScroller.preferredScrollerStyle == NSScrollerStyleLegacy;
    bars_jump = [NSUserDefaults.standardUserDefaults boolForKey:@"AppleScrollerPagingBehavior"];
    // AppKit says yes here unless somebody has said something else.
    glides = [NSUserDefaults.standardUserDefaults boolForKey:@"NSScrollAnimationEnabled"];
}
// The first time, it begins to hear of changes.
static void hear_of_changes(void) {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        look();
        void (^hear)(NSNotification *) = ^(NSNotification *note) {
            (void)note;
            look();
            gt_app_wake();
        };
        NSOperationQueue *main = NSOperationQueue.mainQueue;
        [NSNotificationCenter.defaultCenter addObserverForName:NSPreferredScrollerStyleDidChangeNotification object:nil queue:main usingBlock:hear];
        // The settings tell every app of a press this way.
        [NSDistributedNotificationCenter.defaultCenter addObserverForName:@"AppleNoRedisplayAppearancePreferenceChanged" object:nil queue:main usingBlock:hear];
    });
}
bool gt_app_keeps_bars(void) {
    hear_of_changes();
    return keeps_bars;
}
bool gt_app_bars_jump(void) {
    hear_of_changes();
    return bars_jump;
}
bool gt_app_glides(void) {
    hear_of_changes();
    return glides;
}
