// The small window in which a Mac says more about what is below the pointer, such as the keys for a button.
#import "app.h"

// The system keeps places that have something to say, and shows it once the pointer rests on one. This view has a single one
// that is everywhere, and tells the system that the pointer has just come there whenever there is something else to say. So
// the small window comes, moves and goes as in all other programs. Chrome does the same.
@interface GTHint : NSView
@property (nonatomic, copy) NSString *text;
// Who in the system waits for the pointer, and what it wants to have back then.
@property (nonatomic, weak) NSResponder *waiting;
@property (nonatomic) void *data;
@end

// The number of the place that an older system asks for. macOS 26 brings an `NSTrackingArea` of its own, which has another.
static const NSTrackingRectTag PLACE = 1;

@implementation GTHint
// Nobody can press on it.
- (NSView *)hitTest:(NSPoint)at { return (void)at, nil; }

// The system asks with one of these to hear of the pointer. The last two have no header.
- (NSTrackingRectTag)addTrackingRect:(NSRect)at owner:(id)owner userData:(void *)data assumeInside:(BOOL)is_inside {
    (void)at, (void)is_inside;
    self.waiting = owner;
    self.data = data;
    return PLACE;
}
- (NSTrackingRectTag)_addTrackingRect:(NSRect)at owner:(id)owner userData:(void *)data assumeInside:(BOOL)is_inside useTrackingNum:(int)tag {
    (void)tag;
    return [self addTrackingRect:at owner:owner userData:data assumeInside:is_inside];
}
- (void)_addTrackingRects:(NSRect *)at owner:(id)owner userDataList:(void **)data assumeInsideList:(BOOL *)is_inside
             trackingNums:(NSTrackingRectTag *)tags count:(int)count {
    for (int i = 0; i < count; i++) tags[i] = [self addTrackingRect:at[i] owner:owner userData:data[i] assumeInside:is_inside[i]];
}
// An area of the system has no hold on the text that it is for. One that stayed here would end the program as soon as the
// window changes its size, because the system asks a text that is gone then.
- (void)removeTrackingRect:(NSTrackingRectTag)tag {
    if (tag && tag != PLACE) [super removeTrackingRect:tag];
    self.waiting = nil;
    self.data = NULL;
}
- (void)_removeTrackingRects:(NSTrackingRectTag *)tags count:(int)count {
    for (int i = 0; i < count; i++) [self removeTrackingRect:tags[i]];
}

- (NSEvent *)pointer:(NSEventType)kind {
    return [NSEvent enterExitEventWithType:kind location:self.window.mouseLocationOutsideOfEventStream modifierFlags:0
                                 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:self.window.windowNumber context:nil
                               eventNumber:0 trackingNumber:PLACE userData:self.data];
}
// Nobody else has an area in this view.
- (NSResponder *)listener { return self.waiting ?: self.trackingAreas.firstObject.owner; }
- (void)say:(NSString *)text {
    // What is shown fades then, instead of being gone at once.
    if (self.text) [self.listener mouseExited:[self pointer:NSEventTypeMouseExited]];
    self.text = text;
    [self removeAllToolTips];
    if (!text) return;
    [self addToolTipRect:NSMakeRect(-1e5, -1e5, 2e5, 2e5) owner:self userData:NULL];
    // The pointer may be over another window that lies on this one.
    if ([NSWindow windowNumberAtPoint:NSEvent.mouseLocation belowWindowWithWindowNumber:0] != self.window.windowNumber) return;
    [self.listener mouseEntered:[self pointer:NSEventTypeMouseEntered]];
}
- (NSString *)view:(NSView *)view stringForToolTip:(NSToolTipTag)tag point:(NSPoint)at userData:(void *)data {
    return (void)view, (void)tag, (void)at, (void)data, self.text;
}
@end

// It is in the view that `ui` draws in, because one beside that would take the mouse from it.
static GTHint *hint_in(NSWindow *window) {
    NSView *page = nil;
    for (NSView *one in window.contentView.subviews) if (!page && [one respondsToSelector:@selector(shellHandle)]) page = one;
    for (NSView *one in page.subviews) if ([one isKindOfClass:GTHint.class]) return (GTHint *)one;
    GTHint *hint = [[GTHint alloc] initWithFrame:page.bounds];
    hint.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [page addSubview:hint];
    return hint;
}
void gt_app_hint(uint64_t number, const uint8_t *text, size_t size) {
    @autoreleasepool { [hint_in(gt_app_window(number)) say:size ? gt_app_text(text, size) : nil]; }
}
