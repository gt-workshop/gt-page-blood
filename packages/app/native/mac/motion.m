// Whether somebody has asked this Mac for less motion.
#import <AppKit/AppKit.h>
#include <stdbool.h>

void gt_app_wake(void);

// The first time, it begins to listen for a change.
bool gt_app_keeps_still(void) {
    static bool is_still;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        NSWorkspace *system = NSWorkspace.sharedWorkspace;
        is_still = system.accessibilityDisplayShouldReduceMotion;
        [system.notificationCenter addObserverForName:NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification object:nil queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
            (void)note;
            is_still = system.accessibilityDisplayShouldReduceMotion;
            gt_app_wake();
        }];
    });
    return is_still;
}
