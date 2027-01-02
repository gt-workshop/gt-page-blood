// Prints what the system makes of a menu bar that comes before or after the first window is in front.
#import <Cocoa/Cocoa.h>
#include <stdio.h>
#include <time.h>
static double at(void) { return (double)clock_gettime_nsec_np(CLOCK_REALTIME) / 1e6; }
static void turn(double seconds) {
    NSDate *until = [NSDate dateWithTimeIntervalSinceNow:seconds];
    NSEvent *event;
    while ((event = [NSApp nextEventMatchingMask:NSEventMaskAny untilDate:until inMode:NSDefaultRunLoopMode dequeue:YES])) [NSApp sendEvent:event];
}
static void line(NSMenu *to, NSString *label, SEL action, NSString *key) { [to addItemWithTitle:label action:action keyEquivalent:key]; }
static NSMenu *part(NSMenu *bar, NSString *label) {
    NSMenuItem *item = [bar addItemWithTitle:label action:nil keyEquivalent:@""];
    item.submenu = [[NSMenu alloc] initWithTitle:label];
    return item.submenu;
}
static void set_bar(void) {
    NSMenu *bar = [[NSMenu alloc] initWithTitle:@""];
    NSMenu *own = part(bar, @"Own");
    line(own, @"About", @selector(orderFrontStandardAboutPanel:), @"");
    NSMenu *services = [[NSMenu alloc] initWithTitle:@"Services"];
    [own addItemWithTitle:@"Services" action:nil keyEquivalent:@""].submenu = services;
    NSApp.servicesMenu = services;
    line(own, @"Quit", @selector(terminate:), @"q");
    NSMenu *edit = part(bar, @"Edit");
    edit.autoenablesItems = NO;
    line(edit, @"Undo", @selector(undo:), @"z");
    line(edit, @"Copy", @selector(copy:), @"c");
    line(edit, @"Paste", @selector(paste:), @"v");
    NSMenu *look = part(bar, @"View");
    look.autoenablesItems = NO;
    line(look, @"Toggle Full Screen", @selector(toggleFullScreen:), @"f");
    NSMenu *window = part(bar, @"Window");
    window.autoenablesItems = NO;
    line(window, @"Minimize", @selector(performMiniaturize:), @"m");
    line(window, @"Zoom", @selector(performZoom:), @"");
    NSApp.windowsMenu = window;
    NSApp.mainMenu = [NSMenu new];
    NSApp.mainMenu = bar;
}
static void tell(NSMenu *menu, int depth) {
    for (NSMenuItem *i in menu.itemArray) {
        printf("%*s%s|%s|%lu|%s|%s%s\n", depth * 2, "", i.isSeparatorItem ? "-" : i.title.UTF8String, i.keyEquivalent.UTF8String,
               (unsigned long)i.keyEquivalentModifierMask, i.action ? sel_getName(i.action) : "", i.hidden ? "hidden " : "", i.state ? "on" : "");
        if (i.submenu) tell(i.submenu, depth + 1);
    }
}
int main(int argc, char **argv) {
    bool is_late = argc > 1 && !strcmp(argv[1], "late");
    @autoreleasepool {
        double t0 = at();
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
        NSApp.mainMenu = [NSMenu new];
        double t1 = at();
        [NSApp finishLaunching];
        double t2 = at();
        NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(100, 100, 800, 500) styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable backing:NSBackingStoreBuffered defer:NO];
        window.releasedWhenClosed = NO;
        window.title = @"GT Page";
        double t3 = at();
        if (!is_late) set_bar();
        double t4 = at();
        [window makeKeyAndOrderFront:nil];
        [NSApp activateIgnoringOtherApps:YES];
        double t5 = at();
        if (!is_late) turn(0.5);
        window.title = @"A document – GT Page";
        turn(is_late ? 0.02 : 0.5);
        double t6 = at();
        if (is_late) set_bar();
        if (is_late && argc > 2) {
            for (NSWindow *one in NSApp.windows) {
                if (!one.visible || one.excludedFromWindowsMenu) continue;
                if (!strcmp(argv[2], "add")) [NSApp addWindowsItem:one title:one.title filename:NO];
                else [NSApp changeWindowsItem:one title:one.title filename:NO];
            }
        }
        double t7 = at();
        turn(0.5);
        fprintf(stderr, "application %.1f, finish %.1f, window %.1f, bar before %.1f, front %.1f, bar after %.1f; active %d, key %d\n",
                t1 - t0, t2 - t1, t3 - t2, t4 - t3, t5 - t4, t7 - t6, NSApp.active, window.keyWindow);
        tell(NSApp.mainMenu, 0);
        // A new title reaches the list too.
        window.title = @"Another – GT Page";
        turn(0.2);
        printf("after a new title:\n");
        tell(NSApp.windowsMenu, 0);
    }
    return 0;
}
