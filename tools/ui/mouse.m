// What somebody does with the mouse and the keyboard in a window that nobody sees, and the events that come of it, one step on
// each line. `mouse.test.mjs` builds and runs it with our `ui`. AppKit has no part in it, because it would bring the window to
// the front for a click.
#import <Cocoa/Cocoa.h>
#import <objc/runtime.h>
#include <stdio.h>
#include "ui_host_abi.h"

static uint64_t host;
static NSView *page;
static bool is_in_front;
// Whether another program's window lies over it.
static bool is_covered;

// Something that happens to the window, as far as `ui` asks for it.
@interface Happening : NSObject
@property (nonatomic) NSEventType type;
@property (nonatomic) NSWindow *window;
@property (nonatomic) NSPoint locationInWindow;
@property (nonatomic) NSEventModifierFlags modifierFlags;
@property (nonatomic) NSInteger clickCount, buttonNumber;
@property (nonatomic) NSTimeInterval timestamp;
@property (nonatomic) CGFloat scrollingDeltaX, scrollingDeltaY;
@property (nonatomic) NSEventPhase phase, momentumPhase;
@property (nonatomic) BOOL hasPreciseScrollingDeltas;
@end
@implementation Happening
@end

// Lets these happen one after the other, and does what AppKit does with them for a view.
@interface Trial : NSApplication
@property (nonatomic) NSMutableArray *coming;
@end
@implementation Trial
- (NSWindow *)keyWindow { return is_in_front ? page.window : nil; }
- (NSEvent *)nextEventMatchingMask:(NSEventMask)mask untilDate:(NSDate *)until inMode:(NSRunLoopMode)mode dequeue:(BOOL)takes {
    (void)mask, (void)until, (void)mode, (void)takes;
    NSEvent *next = self.coming.firstObject;
    if (next) [self.coming removeObjectAtIndex:0];
    return next;
}
- (void)sendEvent:(NSEvent *)event {
    bool is_heard = is_in_front || [page acceptsFirstMouse:event];
    if (event.type == NSEventTypeLeftMouseDown && is_heard) [page mouseDown:event];
    if (event.type == NSEventTypeRightMouseDown) [page rightMouseDown:event];
}
@end

static void play(const char *step, NSArray *all) {
    ((Trial *)NSApp).coming = [all mutableCopy];
    printf("%s:", step);
    HostEvent events[16];
    uint64_t count = blood_ui_poll(host, 0u, events, 16u);
    for (uint64_t i = 0u; i < count; i++) {
        HostEvent e = events[i];
        const char *button = (e.mods & UI_BUTTON_MASK) ? " for menus" : "";
        if (e.kind == 3u && e.a == -16 && e.b == -16) printf(" gone");
        else if (e.kind == 3u) printf(" at %d,%d", e.a / 16, e.b / 16);
        else if (e.kind == 4u) printf(" down%s %u times", button, e.mods >> 24);
        else if (e.kind == 5u) printf(" up%s", button);
        else if (e.kind == 6u) printf(" turned %d", e.b / 16);
    }
    printf("\n");
}
static Happening *at(NSEventType type, double x, double y) {
    Happening *one = [Happening new];
    one.type = type;
    one.window = page.window;
    one.locationInWindow = [page convertPoint:NSMakePoint(x, page.isFlipped ? y : NSHeight(page.bounds) - y) toView:nil];
    one.clickCount = 1;
    return one;
}
// A move of which the system doesn't say in which window it is. Then its place counts from the corner of the screen.
static NSArray *nameless_move(double x, double y) {
    Happening *one = at(NSEventTypeMouseMoved, x, y);
    one.locationInWindow = [page.window convertPointToScreen:one.locationInWindow];
    one.window = nil;
    return @[ one ];
}
static NSArray *clicks(NSEventType down, NSEventType drag, NSEventType up, NSInteger count) {
    Happening *press = at(down, 30, 20);
    press.clickCount = count;
    return @[ press, at(drag, 50, 20), at(up, 50, 20) ];
}
static NSArray *click(NSInteger count) { return clicks(NSEventTypeLeftMouseDown, NSEventTypeLeftMouseDragged, NSEventTypeLeftMouseUp, count); }
static NSArray *turn(double down) {
    Happening *one = at(NSEventTypeScrollWheel, 40, 30);
    one.hasPreciseScrollingDeltas = YES;
    one.scrollingDeltaY = down;
    return @[ one ];
}
static NSArray *key(NSEventModifierFlags held) {
    return @[ [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:held timestamp:0
                           windowNumber:page.window.windowNumber context:nil characters:@"j" charactersIgnoringModifiers:@"j"
                              isARepeat:NO keyCode:38] ];
}
static void write_at(uint32_t is_active) {
    UiImeCursor cursor = { .x = 10.0f, .y = 10.0f, .w = 1.0f, .h = 16.0f, .active = is_active };
    blood_ui_set_ime_cursor(host, &cursor, 1u);
}

int main(void) {
    @autoreleasepool {
        [Trial sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
        host = blood_ui_open(240u, 120u, (const uint8_t *)"mouse", 5u, UI_WINDOW_STANDARD | UI_WINDOW_START_HIDDEN | UI_WINDOW_SCALE_1X);
        for (NSWindow *one in NSApp.windows)
            for (NSView *view in one.contentView.subviews)
                if ([view respondsToSelector:@selector(shellHandle)]) page = view;
        if (!page) return 1;
        IMP in_front = imp_implementationWithBlock(^BOOL(NSWindow *window) { return is_in_front && window == page.window; });
        class_replaceMethod(page.window.class, @selector(isKeyWindow), in_front, "c@:");
        class_replaceMethod(page.window.class, @selector(isMainWindow), in_front, "c@:");
        method_setImplementation(class_getClassMethod(NSWindow.class, @selector(windowNumberAtPoint:belowWindowWithWindowNumber:)),
                                 imp_implementationWithBlock(^NSInteger(Class class, NSPoint point, NSInteger below) {
                                     (void)class, (void)point, (void)below;
                                     return is_covered ? 1 : page.window.windowNumber;
                                 }));
        // What the page passes on would move the window along with the mouse.
        class_replaceMethod(page.window.class, @selector(mouseDown:), imp_implementationWithBlock(^(id window, id event) { (void)window, (void)event; }), "v@:@");
        method_setImplementation(class_getClassMethod(NSCursor.class, @selector(setHiddenUntilMouseMoves:)),
                                 imp_implementationWithBlock(^(Class class, BOOL hides) {
                                     (void)class;
                                     printf(" %s", hides ? "hidden" : "shown");
                                 }));

        Happening *moved = at(NSEventTypeMouseMoved, 10, 10);
        is_in_front = true;
        play("over the window", @[ moved ]);
        play("there without its name", nameless_move(20, 15));
        is_covered = true;
        play("over what lies on it", nameless_move(30, 15));
        is_covered = false;
        play("beside it", nameless_move(-30, 15));
        play("a click", click(1));
        play("the second of two", click(2));
        play("the wheel", turn(-8));
        is_in_front = false;
        play("over a window in the background", @[ moved, moved ]);
        play("the wheel there", turn(-8));
        play("the first click", click(1));
        play("one for menus", clicks(NSEventTypeRightMouseDown, NSEventTypeRightMouseDragged, NSEventTypeRightMouseUp, 1));
        is_in_front = true;
        play("the next click", click(2));

        write_at(1u);
        play("a letter", key(0));
        play("with Option", key(NSEventModifierFlagOption));
        play("with Command", key(NSEventModifierFlagCommand));
        write_at(0u);
        play("where nobody can write", key(0));
        blood_ui_close(host);
    }
    return 0;
}
