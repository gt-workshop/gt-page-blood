// Which bars the app has in four starts, one on each line: what it begins with, and what it has after a second. In the first two
// there is a mouse, which AppKit only knows of once it has looked for events. `bars.test.mjs` builds and runs it. Nobody sees a
// window, and each start gets what the one before has kept as an argument, so nothing of that stays in the person's settings.
#import <Cocoa/Cocoa.h>
#import <objc/runtime.h>
#include <stdio.h>
#include <unistd.h>

bool gt_app_keeps_bars(void);

static NSScrollerStyle style = NSScrollerStyleOverlay;
static NSScrollerStyle style_now(id self, SEL name) { return (void)self, (void)name, style; }
static const char *kept = "NO";
static void keep(id self, SEL name, BOOL value, NSString *key) {
    (void)self, (void)name;
    if ([key isEqual:@"KeepsBars"]) kept = value ? "YES" : "NO";
}
void gt_app_wake(void) {}

static const char *now(void) { return gt_app_keeps_bars() ? "stay" : "pass"; }
static void wait_for(double seconds) { [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:seconds]]; }

int main(int count, char **words) {
    @autoreleasepool {
        method_setImplementation(class_getClassMethod(NSScroller.class, @selector(preferredScrollerStyle)), (IMP)style_now);
        method_setImplementation(class_getInstanceMethod(NSUserDefaults.class, @selector(setBool:forKey:)), (IMP)keep);
        int start = count > 1 ? atoi(words[1]) : 1;
        kept = count > 3 ? words[3] : kept;
        printf("%d: %s", start, now());
        if (start <= 2) {
            style = NSScrollerStyleLegacy;
            [NSNotificationCenter.defaultCenter postNotificationName:NSPreferredScrollerStyleDidChangeNotification object:nil];
            wait_for(0.01);
            printf(", with the mouse: %s", now());
        }
        wait_for(1.2);
        printf(", later: %s\n", now());
        fflush(stdout);
        if (start < 4) execl(words[0], words[0], (char[]){ (char)('1' + start), 0 }, "-KeepsBars", kept, NULL);
    }
    return 0;
}
