// Which bars this Mac has for what is scrolled, what a press beside the piece of one does, and whether a page is scrolled in one
// movement. All of them are settings that somebody can change at any time. The first also changes by itself when a mouse comes
// or goes.
//
// Until the app has looked for events once, AppKit says no to the first, also when there is a mouse. The window shows its first
// picture before that, and the page would move a little right after every start. So it begins with what the last start has found.
#import <AppKit/AppKit.h>
#include <stdbool.h>

void gt_app_wake(void);

static NSString *const KEPT = @"KeepsBars";
static bool keeps_bars, bars_jump, glides, is_sure;
static void look(void) {
    bool kept = [NSUserDefaults.standardUserDefaults boolForKey:KEPT];
    keeps_bars = NSScroller.preferredScrollerStyle == NSScrollerStyleLegacy || (kept && !is_sure);
    if (is_sure && keeps_bars != kept) [NSUserDefaults.standardUserDefaults setBool:keeps_bars forKey:KEPT];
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
            is_sure = true;
            look();
            gt_app_wake();
        };
        NSOperationQueue *main = NSOperationQueue.mainQueue;
        [NSNotificationCenter.defaultCenter addObserverForName:NSPreferredScrollerStyleDidChangeNotification object:nil queue:main usingBlock:hear];
        // The settings tell every app of a press this way.
        [NSDistributedNotificationCenter.defaultCenter addObserverForName:@"AppleNoRedisplayAppearancePreferenceChanged" object:nil queue:main usingBlock:hear];
        // It says nothing when it was right from the start.
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC), dispatch_get_main_queue(), ^{ hear(nil); });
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
