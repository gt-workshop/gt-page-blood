// Whose menus the app has before and after the first window, one on each line. `menus.test.mjs` builds and runs it with our `ui`.
// Nobody sees a window.
#import <Cocoa/Cocoa.h>
#include <stdio.h>
#include "ui_host_abi.h"

void gt_app_begin(const uint8_t *id, size_t size, bool is_hidden);
void gt_app_menus(const uint8_t *rows, size_t size, int64_t show, int64_t quit);

#define TEXT(words) (const uint8_t *)words, strlen(words)

// A window that the system takes for one that somebody sees.
@interface Seen : NSWindow
@end
@implementation Seen
- (BOOL)isVisible { return YES; }
@end

static void tell(const char *when) {
    printf("%s:", when);
    for (NSMenuItem *item in NSApp.mainMenu.itemArray) printf(" %s", item.title.UTF8String);
    printf("\n");
}

int main(void) {
    @autoreleasepool {
        gt_app_begin(NULL, 0, true);
        uint64_t host = blood_ui_open(240u, 120u, TEXT("menus"), UI_WINDOW_STANDARD | UI_WINDOW_START_HIDDEN | UI_WINDOW_SCALE_1X);
        if (!host) return 1;
        Seen *seen = [[Seen alloc] initWithContentRect:NSMakeRect(0, 0, 200, 100) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:YES];
        seen.releasedWhenClosed = NO;
        seen.title = @"A document";
        tell("with a window");
        gt_app_menus(TEXT("0\t0000\t0\t\tGT Page\n1\t1000\t113\tterminate:\tQuit\n0\t0000\t0\twindow\tWindow\n1\t1000\t109\tperformMiniaturize:\tMinimize"), -1, 1);
        tell("with the menus");
        NSMenu *windows = NSApp.windowsMenu;
        printf("the Window menu has what is seen: %s, and the other: %s\n", [windows indexOfItemWithTitle:@"A document"] < 0 ? "no" : "yes",
               [windows indexOfItemWithTitle:@"menus"] < 0 ? "no" : "yes");
        blood_ui_close(host);
    }
    return 0;
}
