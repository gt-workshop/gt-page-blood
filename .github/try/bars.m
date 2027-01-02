// When AppKit knows which scroll bars this Mac has. Nobody sees anything of it.
#import <AppKit/AppKit.h>
#include <stdio.h>
#include <time.h>
static double began;
static double at(void) { return (double)clock_gettime_nsec_np(CLOCK_MONOTONIC) / 1e6 - began; }
static void say(const char *when) {
    bool keeps = NSScroller.preferredScrollerStyle == NSScrollerStyleLegacy;
    printf("%6.1f ms  %-40s %s\n", at(), when, keeps ? "stay" : "pass");
}
int main(void) {
    setbuf(stdout, NULL); began = 0; began = at();
    @autoreleasepool {
        say("at the start");
        [NSNotificationCenter.defaultCenter addObserverForName:NSPreferredScrollerStyleDidChangeNotification object:nil queue:nil usingBlock:^(NSNotification *n) { (void)n; say("THE SYSTEM SAYS IT HAS CHANGED"); }];
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
        say("after sharedApplication");
        [NSApp finishLaunching];
        say("after finishLaunching");
        NSWindow *w = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 200, 200) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
        say("after a window");
        w.releasedWhenClosed = NO;
        NSLog(@"AppleShowScrollBars: %@", [NSUserDefaults.standardUserDefaults objectForKey:@"AppleShowScrollBars"]);
        CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0, true);
        say("after one turn without waiting");
        for (int i = 0; i < 6; i++) {
            NSEvent *e = [NSApp nextEventMatchingMask:NSEventMaskAny untilDate:[NSDate dateWithTimeIntervalSinceNow:i ? 0.05 : 0] inMode:NSDefaultRunLoopMode dequeue:YES];
            if (e) [NSApp sendEvent:e];
            say(i ? "after 50 ms more with events" : "after the first look for events");
        }
        [w close];
    }
    return 0;
}
