// Whether somebody has asked this Mac for less motion, and for more contrast.
#import <AppKit/AppKit.h>
#include <stdbool.h>

void gt_app_wake(void);

static bool is_still, is_strong;

static void look(void) {
    is_still = NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion;
    is_strong = NSWorkspace.sharedWorkspace.accessibilityDisplayShouldIncreaseContrast;
}
// The first time, it begins to listen for a change.
static void begin(void) {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        look();
        [NSWorkspace.sharedWorkspace.notificationCenter addObserverForName:NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification object:nil queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
            (void)note;
            look();
            gt_app_wake();
        }];
    });
}
bool gt_app_keeps_still(void) {
    begin();
    return is_still;
}
bool gt_app_wants_contrast(void) {
    begin();
    return is_strong;
}
