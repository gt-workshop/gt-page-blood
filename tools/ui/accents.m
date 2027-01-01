// The list of accents that a Mac opens for a held key, played in a window that nobody sees, and what the program hears of the keys
// that are for it. `accents.test.mjs` builds and runs it with our `ui`.
#import <Cocoa/Cocoa.h>
#import <objc/runtime.h>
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

// What the system does with a key. Nothing comes back of one that the list takes, and it opens when a letter is held.
static bool is_open;
static void interpret(NSView<NSTextInputClient> *view, SEL name, NSArray<NSEvent *> *events) {
    (void)name;
    const NSRange none = NSMakeRange(NSNotFound, 0u), first = NSMakeRange(0u, 1u);
    NSEvent *key = events.firstObject;
    unichar types = [key.characters characterAtIndex:0];
    bool is_arrow = types == NSRightArrowFunctionKey, was_open = is_open;
    is_open = key.isARepeat || (was_open && is_arrow);
    if (key.isARepeat) return;
    if (was_open && is_arrow) return [view setMarkedText:@"é" selectedRange:first replacementRange:first];
    if (was_open && types == '\r' && view.hasMarkedText) return [view insertText:@"é" replacementRange:none];
    if (was_open && (types == '\r' || types == 0x1b)) return;
    if (is_arrow) return [view doCommandBySelector:@selector(moveRight:)];
    if (types == '\r') return [view doCommandBySelector:@selector(insertNewline:)];
    [view insertText:key.characters replacementRange:none];
}

// Presses a key, and says what the program hears of it.
static void press(const char *step, unichar types, unsigned short code, bool is_repeat) {
    NSString *text = [NSString stringWithCharacters:&types length:1];
    ((Trial *)NSApp).coming = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0
                                           windowNumber:NSApp.windows.firstObject.windowNumber context:nil characters:text
                            charactersIgnoringModifiers:text isARepeat:is_repeat keyCode:code];
    printf("%s:", step);
    HostEvent events[8];
    uint64_t count = blood_ui_poll(host, 0u, events, 8u);
    for (uint64_t i = 0u; i < count; i++) {
        HostEvent e = events[i];
        char said[128] = { 0 };
        if ((e.kind == UI_EV_COMMIT || e.kind == 1002u) && e.a > 0) blood_ui_ime_commit(host, (uint8_t *)said, sizeof said - 1u);
        if (e.kind == UI_EV_PREEDIT && e.mods) blood_ui_ime_preedit(host, (uint8_t *)said, sizeof said - 1u);
        if (e.kind == UI_EV_COMMIT) printf(" writes \"%s\",", said);
        else if (e.kind == UI_EV_PREEDIT) printf(" unfinished \"%s\",", said);
        else if (e.kind == 1002u) printf(" %s", said);
        else if (e.kind == 7u) printf(" the key 0x%x,", (unsigned)e.a);
    }
    printf("\n");
}
static void hold(void) {
    press("a letter", 'e', 14, false);
    press("the same one, held", 'e', 14, true);
}

int main(void) {
    @autoreleasepool {
        [Trial sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
        const uint32_t flags = UI_WINDOW_STANDARD | UI_WINDOW_START_HIDDEN | UI_WINDOW_SCALE_1X;
        host = blood_ui_open(240u, 120u, (const uint8_t *)"keys", 4u, flags);
        if (!host || !NSApp.windows.count) return 1;
        class_replaceMethod(NSClassFromString(@"UiMetalView"), @selector(interpretKeyEvents:), (IMP)interpret, "v@:@");
        UiImeCursor cursor = { .x = 10.0f, .y = 10.0f, .w = 1.0f, .h = 16.0f, .active = 1u };
        blood_ui_set_ime_cursor(host, &cursor, 1u);
        hold();
        press("an arrow in the list", NSRightArrowFunctionKey, 124, false);
        press("Enter, which takes it", '\r', 36, false);
        press("an arrow without a list", NSRightArrowFunctionKey, 124, false);
        hold();
        press("Enter, which only closes the list", '\r', 36, false);
        press("Enter once more", '\r', 36, false);
        hold();
        press("Escape, which closes the list", 0x1b, 53, false);
        press("an arrow after it", NSRightArrowFunctionKey, 124, false);
        blood_ui_close(host);
    }
    return 0;
}
