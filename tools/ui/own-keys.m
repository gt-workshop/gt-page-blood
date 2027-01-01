// The keys of somebody who has given some of them commands of their own, in a window that nobody sees, and the events that come
// of each. `own-keys.test.mjs` builds and runs it with our `ui`, and has the file with these commands.
#import <Cocoa/Cocoa.h>
#include <stdio.h>
#include "ui_host_abi.h"

static uint64_t host;

@interface Trial : NSApplication
@property (nonatomic) NSEvent *coming;
@end
@implementation Trial
- (NSEvent *)nextEventMatchingMask:(NSEventMask)mask untilDate:(NSDate *)until inMode:(NSRunLoopMode)mode dequeue:(BOOL)takes {
    (void)mask, (void)until, (void)mode, (void)takes;
    NSEvent *next = self.coming;
    self.coming = nil;
    return next;
}
@end

// Presses a key, and says what the program hears of it.
static void press(const char *step, unichar types, unichar plain, unsigned short code, NSEventModifierFlags held) {
    NSEvent *event = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:held timestamp:0
                                  windowNumber:NSApp.windows.firstObject.windowNumber context:nil
                                    characters:[NSString stringWithCharacters:&types length:1]
                   charactersIgnoringModifiers:[NSString stringWithCharacters:&plain length:1] isARepeat:NO keyCode:code];
    ((Trial *)NSApp).coming = event;
    printf("%s:", step);
    HostEvent events[8];
    uint64_t count = blood_ui_poll(host, 0u, events, 8u);
    for (uint64_t i = 0u; i < count; i++) {
        HostEvent e = events[i];
        char text[128] = { 0 };
        if ((e.kind == UI_EV_COMMIT || e.kind == 1002u) && e.a > 0) blood_ui_ime_commit(host, (uint8_t *)text, sizeof text - 1u);
        if (e.kind == UI_EV_COMMIT) printf(" writes \"%s\"", text);
        else if (e.kind == 1002u) printf(" %s", e.a > 0 ? text : "nothing");
        else if (e.kind == 7u) printf(", the key 0x%x with %u", (unsigned)e.a, e.mods);
        else if (e.kind == 8u) printf(", the letter %s", [NSString stringWithFormat:@"%C", (unichar)e.b].UTF8String);
    }
    printf("\n");
}
static void write_at(uint32_t is_active) {
    UiImeCursor cursor = { .x = 10.0f, .y = 10.0f, .w = 1.0f, .h = 16.0f, .active = is_active };
    blood_ui_set_ime_cursor(host, &cursor, 1u);
}

int main(void) {
    @autoreleasepool {
        const NSEventModifierFlags shift = NSEventModifierFlagShift, option = NSEventModifierFlagOption, control = NSEventModifierFlagControl;
        [Trial sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
        host = blood_ui_open(240u, 120u, (const uint8_t *)"keys", 4u, UI_WINDOW_STANDARD | UI_WINDOW_START_HIDDEN | UI_WINDOW_SCALE_1X);
        if (!host || !NSApp.windows.count) return 1;
        write_at(1u);
        press("a letter", 'j', 'j', 38, 0);
        press("Home", NSHomeFunctionKey, NSHomeFunctionKey, 115, NSEventModifierFlagFunction);
        press("Shift with Home", NSHomeFunctionKey, NSHomeFunctionKey, 115, NSEventModifierFlagFunction | shift);
        press("End", NSEndFunctionKey, NSEndFunctionKey, 119, NSEventModifierFlagFunction);
        press("Option with f", 0x192, 'f', 3, option);
        press("Option with l", 0xac, 'l', 37, option);
        press("Option with k", 0x2da, 'k', 40, option);
        press("Option with c", 0xe7, 'c', 8, option);
        press("Option with g", 0xa9, 'g', 5, option);
        press("Option with b", 0x222b, 'b', 11, option);
        press("Option with o", 0xf8, 'o', 31, option);
        press("Control with k", 0xb, 'k', 40, control);
        press("Control with d", 0x4, 'd', 2, control);
        press("Control with Option and a", 0x1, 'a', 0, control | option);
        press("Control with x", 0x18, 'x', 7, control);
        press("then k", 'k', 'k', 40, 0);
        press("Enter", '\r', '\r', 36, 0);
        write_at(0u);
        press("Home where nobody can write", NSHomeFunctionKey, NSHomeFunctionKey, 115, NSEventModifierFlagFunction);
        blood_ui_close(host);
    }
    return 0;
}
