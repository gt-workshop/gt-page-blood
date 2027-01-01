// What somebody drags over a window or out of it. The system asks at every move whether it could be dropped there, and waits
// for the answer. So this gives the last one that the program has thought of, and the program hears of the move a moment
// later. All of it belongs to the main thread.
#import <AppKit/AppKit.h>

// The window of one of `ui`, which knows it by a number.
extern void *blood_mac_nswindow(uint64_t host);
// In packages/host/native/mac/clipboard.m.
extern NSPasteboardItem *gt_clip_item(const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size);
extern uint64_t gt_clip_take_dropped(NSPasteboard *board);
extern void gt_clip_free(uint64_t clip);

// What has happened, as link.blood reads it.
typedef NS_ENUM(uint32_t, Kind) { Nothing, Over, Away, Drop, End };
@interface GTNews : NSObject
@property Kind kind;
// In the view, and with these keys held.
@property NSPoint at;
@property NSEventModifierFlags keys;
// What another program gives, as gt_clip_take_dropped keeps it, or 0 for what comes from the window itself.
@property uint64_t clip;
@end
@implementation GTNews
@end

// Who hears of it for the view of a window, see tools/ui/drops.patch, and stands for what comes out of that.
@interface GTDrops : NSObject <NSDraggingDestination, NSDraggingSource>
@property (weak) NSView *view;
// What the program hasn't heard of yet.
@property NSMutableArray<GTNews *> *news;
// What it was told last, as long as something is over the view.
@property GTNews *now;
// Where something can be dropped.
@property NSRect area;
@end

// Without this the system could forget who stands for something before that is dropped.
static GTDrops *source;

// What becomes of something that is dropped, as browsers decide it when a page doesn't.
static NSDragOperation operation_of(NSDragOperation can) {
    if ((uint32_t)can == UINT32_MAX) return NSDragOperationCopy;
    for (NSNumber *one in @[ @(NSDragOperationMove), @(NSDragOperationCopy), @(NSDragOperationLink) ])
        if (can & one.unsignedIntegerValue) return one.unsignedIntegerValue;
    return NSDragOperationNone;
}

@implementation GTDrops

- (GTNews *)tell:(Kind)kind {
    // Of many places in a row only the last one counts.
    GTNews *last = self.news.lastObject;
    if (kind == Over && last.kind == Over) return last;
    GTNews *one = [GTNews new];
    one.kind = kind;
    [self.news addObject:one];
    // The program is waiting for an event.
    [NSApp postEvent:[NSEvent otherEventWithType:NSEventTypeApplicationDefined location:NSZeroPoint modifierFlags:0 timestamp:0
                                    windowNumber:0 context:nil subtype:0 data1:0 data2:0] atStart:NO];
    return one;
}
- (GTNews *)tell:(Kind)kind of:(id<NSDraggingInfo>)info {
    NSPoint at = [self.view convertPoint:info.draggingLocation fromView:nil];
    NSEventModifierFlags keys = NSEvent.modifierFlags;
    // The system asks again and again, also when nothing moves.
    if (kind == Over && self.now && NSEqualPoints(at, self.now.at) && keys == self.now.keys) return self.now;
    GTNews *one = [self tell:kind];
    one.at = at;
    one.keys = keys;
    return one;
}

- (NSDragOperation)draggingEntered:(id<NSDraggingInfo>)info { return [self draggingUpdated:info]; }
- (NSDragOperation)draggingUpdated:(id<NSDraggingInfo>)info {
    self.now = [self tell:Over of:info];
    return NSPointInRect(self.now.at, self.area) ? operation_of(info.draggingSourceOperationMask) : NSDragOperationNone;
}
- (void)draggingExited:(id<NSDraggingInfo>)info {
    (void)info;
    self.now = nil;
    [self tell:Away];
}
- (BOOL)performDragOperation:(id<NSDraggingInfo>)info {
    BOOL is_own = info.draggingSource == self;
    // The other program takes it back as soon as this has answered.
    uint64_t clip = is_own ? 0 : gt_clip_take_dropped(info.draggingPasteboard);
    if (!is_own && !clip) {
        [self draggingExited:info];
        return NO;
    }
    [self tell:Drop of:info].clip = clip;
    self.now = nil;
    return YES;
}

- (NSDragOperation)draggingSession:(NSDraggingSession *)session sourceOperationMaskForDraggingContext:(NSDraggingContext)context {
    (void)session, (void)context;
    return NSDragOperationCopy | NSDragOperationMove;
}
- (void)draggingSession:(NSDraggingSession *)session endedAtPoint:(NSPoint)at operation:(NSDragOperation)operation {
    (void)session, (void)at, (void)operation;
    [self tell:End];
    source = nil;
}
@end

// The view of a window, which tools/ui/drops.patch lets somebody else hear for.
@protocol GTDroppedOn
@property (strong) id<NSDraggingDestination> dropTarget;
@end
static NSView<GTDroppedOn> *dropped_on(NSView *in) {
    if ([in respondsToSelector:@selector(setDropTarget:)]) return (NSView<GTDroppedOn> *)in;
    for (NSView *one in in.subviews) {
        NSView<GTDroppedOn> *found = dropped_on(one);
        if (found) return found;
    }
    return nil;
}
static GTDrops *drops_of(uint64_t number) { return (__bridge GTDrops *)(void *)number; }

// Hears for a window from now on. 0 where nothing can be dropped, such as for a window that is never on a screen.
uint64_t gt_drops_open(uint64_t host) {
    @autoreleasepool {
        NSView<GTDroppedOn> *view = dropped_on([(__bridge NSWindow *)blood_mac_nswindow(host) contentView]);
        if (!view) return 0;
        GTDrops *drops = [GTDrops new];
        drops.view = view;
        drops.news = [NSMutableArray array];
        view.dropTarget = drops;
        [view registerForDraggedTypes:@[
            NSPasteboardTypeString, NSPasteboardTypeHTML, NSPasteboardTypeRTF, NSPasteboardTypeURL, NSPasteboardTypeFileURL
        ]];
        return (uint64_t)CFBridgingRetain(drops);
    }
}
void gt_drops_close(uint64_t number) {
    @autoreleasepool {
        GTDrops *drops = CFBridgingRelease((void *)number);
        for (GTNews *one in drops.news) if (one.clip) gt_clip_free(one.clip);
        drops.news = nil;
        [drops.view unregisterDraggedTypes];
        ((NSView<GTDroppedOn> *)drops.view).dropTarget = nil;
    }
}

// Gives the next thing that has happened, and forgets it: its kind, the place in the view, and the keys and the clip.
uint32_t gt_drops_next(uint64_t number, double *at, size_t count, uint64_t *more, size_t more_count) {
    @autoreleasepool {
        NSMutableArray<GTNews *> *news = drops_of(number).news;
        GTNews *one = news.firstObject;
        if (!one || count < 2 || more_count < 2) return Nothing;
        [news removeObjectAtIndex:0];
        at[0] = one.at.x;
        at[1] = one.at.y;
        more[0] = one.keys;
        more[1] = one.clip;
        return one.kind;
    }
}
// Something can be dropped in this part of the view from now on, and nowhere if that has no size.
void gt_drops_allow(uint64_t number, double x, double y, double width, double height) {
    drops_of(number).area = NSMakeRect(x, y, width, height);
}

// A picture as the program paints it, with colors that are as dark as they are thin.
static NSImage *image_of(const uint8_t *rgba, size_t size, size_t across, NSSize points) {
    if (!size) return nil;
    CGDataProviderRef data = CGDataProviderCreateWithCFData((__bridge CFDataRef)[NSData dataWithBytes:rgba length:size]);
    CGColorSpaceRef colors = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGImageRef image = CGImageCreate(across, size / 4 / across, 8, 32, across * 4, colors, (CGBitmapInfo)kCGImageAlphaPremultipliedLast,
                                     data, NULL, true, kCGRenderingIntentDefault);
    NSImage *own = [[NSImage alloc] initWithCGImage:image size:points];
    CGImageRelease(image);
    CGColorSpaceRelease(colors);
    CGDataProviderRelease(data);
    return own;
}
// Lets the system move something from now on. False when it doesn't, because nobody holds the button any more or nobody can
// see the window. `across` is how many pixels the picture is wide, which stands at this place of the view. It begins there, so
// it doesn't matter where it is held.
bool gt_drops_start(uint64_t number, const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size, const uint8_t *picture,
                    size_t picture_size, uint32_t across, double x, double y, double width, double height, double held_x, double held_y) {
    (void)held_x, (void)held_y;
    @autoreleasepool {
        GTDrops *drops = drops_of(number);
        NSWindow *window = drops.view.window;
        if (!window.visible || !(NSEvent.pressedMouseButtons & 1)) return false;
        // The mouse has moved on since the event that this began with.
        NSPoint at = window.mouseLocationOutsideOfEventStream;
        NSEvent *event = [NSEvent mouseEventWithType:NSEventTypeLeftMouseDragged location:at modifierFlags:NSEvent.modifierFlags
                                           timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:window.windowNumber context:nil
                                         eventNumber:0 clickCount:1 pressure:1];
        NSRect place = NSMakeRect(x, y, width, height);
        // Something has to be there, even if there is nothing to see.
        if (!picture_size) place = (NSRect){ [drops.view convertPoint:at fromView:nil], { 1, 1 } };
        NSDraggingItem *item = [[NSDraggingItem alloc] initWithPasteboardWriter:gt_clip_item(html, html_size, text, text_size)];
        [item setDraggingFrame:place contents:image_of(picture, picture_size, across, place.size)];
        source = drops;
        return [drops.view beginDraggingSessionWithItems:@[ item ] event:event source:drops] != nil;
    }
}
