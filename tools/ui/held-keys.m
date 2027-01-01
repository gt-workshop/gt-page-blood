// What somebody does with input methods in a window that nobody sees, and the events that come of it, one on each line.
// `held-keys.test.mjs` builds and runs it with our `ui`.
#import <Cocoa/Cocoa.h>
#include <stdio.h>
#include "../ui_host_abi.h"
#include "ui_abi.h"

@interface NSView (Shell)
@property (nonatomic, assign) uint64_t shellHandle;
@end

static uint64_t host;
static NSView<NSTextInputClient> *view;

/// Says what has happened, and where the system thinks that the cursor is now.
static void tell(const char *step) {
    printf("%s:", step);
    HostEvent events[8];
    uint64_t count = blood_ui_poll(host, 0u, events, 8u);
    for (uint64_t i = 0u; i < count; i++) {
        bool is_commit = events[i].kind == UI_EV_COMMIT;
        if (!is_commit && events[i].kind != UI_EV_PREEDIT) continue;
        char text[64] = { 0 };
        if (is_commit) blood_ui_ime_commit(host, (uint8_t *)text, sizeof(text) - 1u);
        else if (events[i].mods) blood_ui_ime_preedit(host, (uint8_t *)text, sizeof(text) - 1u);
        uint32_t goes = is_commit ? events[i].mods >> 8 & 0xffu : events[i].mods >> 24;
        printf(" %s \"%s\" for %u,", is_commit ? "written" : "unfinished", text, goes);
    }
    printf(" cursor at %lu\n", (unsigned long)view.selectedRange.location);
}
static void place_cursor(uint32_t is_active) {
    UiImeCursor cursor = { .x = 10.0f, .y = 10.0f, .w = 1.0f, .h = 16.0f, .active = is_active };
    blood_ui_set_ime_cursor(host, &cursor, 1u);
}

int main(void) {
    @autoreleasepool {
        const NSRange none = NSMakeRange(NSNotFound, 0u), first = NSMakeRange(0u, 1u);
        host = blood_ui_open(240u, 120u, (const uint8_t *)"keys", 4u, UI_WINDOW_HEADLESS_DAEMON | UI_WINDOW_SCALE_1X);
        if (!host) return 1;
        view = [[NSClassFromString(@"UiMetalView") alloc] initWithFrame:NSMakeRect(0, 0, 240, 120)];
        view.shellHandle = host;
        place_cursor(1u);

        [view insertText:@"e" replacementRange:none];
        tell("a letter");
        NSRange found = none;
        NSString *before = [view attributedSubstringForProposedRange:first actualRange:&found].string;
        printf("before the cursor: \"%s\" at %lu\n", before.UTF8String, (unsigned long)found.location);
        [view insertText:@"é" replacementRange:first];
        tell("another one in its place");
        [view insertText:@"n" replacementRange:none];
        tell("the next letter");
        [view setMarkedText:@"ñ" selectedRange:NSMakeRange(1u, 0u) replacementRange:first];
        tell("one to look at in its place");
        [view insertText:@"ñ" replacementRange:none];
        tell("that one");

        [view insertText:@"a" replacementRange:none];
        [view doCommandBySelector:@selector(moveLeft:)];
        tell("a letter, and a key that writes nothing");
        [view insertText:@"b" replacementRange:none];
        place_cursor(0u);
        place_cursor(1u);
        tell("a letter, and the focus elsewhere");
        [view insertText:@"c" replacementRange:NSMakeRange(5u, 3u)];
        tell("a place that nobody knows");
        blood_ui_close(host);
    }
    return 0;
}
