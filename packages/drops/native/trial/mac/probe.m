// Drags something over the view of a window by the methods that the system calls. What is dragged lies on a pasteboard that
// nobody else has.
#import <AppKit/AppKit.h>

extern void *blood_mac_nswindow(uint64_t host);

// What the system tells about it, as far as anybody asks here.
@interface Dragged : NSObject
@property NSPasteboard *draggingPasteboard;
@property NSPoint draggingLocation;
@property NSDragOperation draggingSourceOperationMask;
@property id draggingSource;
@end
@implementation Dragged
@end

@interface NSView (GTDroppedOn)
@property (strong) id<NSDraggingDestination, NSDraggingSource> dropTarget;
@end
static NSView *dropped_on(NSView *in) {
    if (in.registeredDraggedTypes.count) return in;
    for (NSView *one in in.subviews) {
        NSView *found = dropped_on(one);
        if (found) return found;
    }
    return nil;
}

// No window of this program comes to the front, and it isn't in the Dock.
void gt_probe_stay_out(void) {
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
}
static NSString *text_of(const uint8_t *bytes, size_t size) {
    return [[NSString alloc] initWithBytes:bytes length:size encoding:NSUTF8StringEncoding];
}
// Puts something on a board by the system's name for its kind, each time as a thing of its own. Without a kind, the board is
// empty after this.
void gt_probe_put(const uint8_t *board, size_t board_size, const uint8_t *kind, size_t kind_size, const uint8_t *text, size_t size) {
    @autoreleasepool {
        NSPasteboard *on = [NSPasteboard pasteboardWithName:text_of(board, board_size)];
        if (!kind_size) return (void)[on clearContents];
        NSPasteboardItem *item = [NSPasteboardItem new];
        [item setString:text_of(text, size) forType:text_of(kind, kind_size)];
        [on writeObjects:@[ item ]];
    }
}

// What happens to it, as `Step` in probe.blood has it.
typedef NS_ENUM(uint32_t, Step) { Enter, Move, Leave, Drop, End };
// Gives what the view says about it: which operation there would be, or whether it takes it. The place is in points from the
// top left corner of the window.
uint64_t gt_probe_drag(uint64_t host, Step step, double x, double y, uint64_t can, const uint8_t *board, size_t size, bool is_own) {
    @autoreleasepool {
        NSView *view = dropped_on([(__bridge NSWindow *)blood_mac_nswindow(host) contentView]);
        if (!view) return 0;
        Dragged *own = [Dragged new];
        own.draggingPasteboard = [NSPasteboard pasteboardWithName:text_of(board, size)];
        own.draggingLocation = [view convertPoint:NSMakePoint(x, y) toView:nil];
        own.draggingSourceOperationMask = (NSDragOperation)can;
        own.draggingSource = is_own ? view.dropTarget : nil;
        id<NSDraggingInfo> info = (id)own;
        switch (step) {
            case Enter: return [view draggingEntered:info];
            case Move: return [view draggingUpdated:info];
            case Leave: [view draggingExited:info]; return 0;
            case Drop: return [view performDragOperation:info];
            case End: {
                id none = nil;
                [view.dropTarget draggingSession:none endedAtPoint:NSZeroPoint operation:NSDragOperationNone];
                return 0;
            }
        }
        return 0;
    }
}
