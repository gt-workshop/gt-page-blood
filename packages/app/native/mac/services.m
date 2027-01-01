// What the system does with the text of the window for other programs, which get what is selected and may give something back, and
// for the dictionary, which wants to know what somebody has looked up. As in Chromium's render_widget_host_view_cocoa.mm.
// All of it belongs to the main thread.
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import <objc/runtime.h>
#import "app.h"

// In `ui`: has the program answer an event of this kind before it returns, and says whether that was possible.
bool blood_mac_ask(uint64_t window, uint32_t kind);
// What packages/page/native/resizing.blood calls them too.
enum { WANTS_SELECTED = 1001, WANTS_AROUND = 1003 };

// The view that `ui` draws in, which hears what somebody types.
@interface UiMetalView : NSView <NSTextInputClient>
@end

// It is behind the view that `ui` draws in, and hears what that has no use for.
@interface GTServices : NSResponder <NSServicesMenuRequestor>
@property (nonatomic) uint64_t number;
// Whether something is selected, and whether somebody can write where the focus is.
@property (nonatomic) BOOL hasText, takesText;
// The answer to WANTS_SELECTED.
@property (nonatomic, copy) NSString *selected;
// The answer to WANTS_AROUND: a text, and the part of it that is selected.
@property (nonatomic, copy) NSString *around;
@property (nonatomic) NSRange chosen;
// What another program has given back, and where somebody has looked something up, until the program takes it.
@property (nonatomic, copy) NSData *returned;
@property (nonatomic, copy) NSValue *place;
// How deep somebody presses.
@property (nonatomic) NSInteger stage;
@end

// What a program means with a name for its content, which is one of today or one from long ago.
static UTType *type_for(NSString *name) {
    if (!name) return nil;
    UTType *type = [UTType typeWithIdentifier:name];
    return type ? type : [UTType typeWithTag:name tagClass:@"com.apple.nspboard-type" conformingToType:nil];
}
static BOOL is_text(NSString *name) { return [type_for(name) isEqual:UTTypeUTF8PlainText]; }

// The view while the dictionary looks for the word at the cursor. It asks what input methods ask too. `ui` has nothing for them but
// what they haven't finished, which is all that they need, and Chromium has the text around the cursor for both.
@interface GTAskedView : UiMetalView
@end
@implementation GTAskedView
- (GTServices *)services { return (GTServices *)self.nextResponder; }
- (NSRange)selectedRange { return self.services.around ? self.services.chosen : NSMakeRange(NSNotFound, 0); }
- (NSAttributedString *)attributedSubstringForProposedRange:(NSRange)range actualRange:(NSRangePointer)actual {
    NSString *all = self.services.around;
    NSRange part = NSIntersectionRange(range, NSMakeRange(0, all.length));
    if (actual) *actual = part.length ? part : NSMakeRange(NSNotFound, 0);
    return part.length ? [[NSAttributedString alloc] initWithString:[all substringWithRange:part]] : nil;
}
@end

@implementation GTServices
// Each of them wants something, gives something, or both. Nothing stands for what it doesn't do.
- (id)validRequestorForSendType:(NSString *)wanted returnType:(NSString *)given {
    BOOL can_send = self.hasText && is_text(wanted), can_take = self.takesText && is_text(given);
    BOOL fits = (can_send || !type_for(wanted)) && (can_take || !type_for(given));
    if (fits && (can_send || can_take)) return self;
    return [super validRequestorForSendType:wanted returnType:given];
}
- (BOOL)writeSelectionToPasteboard:(NSPasteboard *)board types:(NSArray<NSPasteboardType> *)types {
    BOOL is_wanted = NO;
    for (NSString *name in types) is_wanted = is_wanted || is_text(name);
    self.selected = nil;
    if (!is_wanted || !self.hasText || !blood_mac_ask(self.number, WANTS_SELECTED)) return NO;
    NSString *text = self.selected;
    self.selected = nil;
    return text && [board writeObjects:@[ text ]];
}
- (BOOL)readSelectionFromPasteboard:(NSPasteboard *)board {
    NSArray<NSString *> *all = [board readObjectsForClasses:@[ NSString.class ] options:nil];
    if (!all.count) return NO;
    self.returned = [[all componentsJoinedByString:@"\n"] dataUsingEncoding:NSUTF8StringEncoding allowLossyConversion:YES];
    gt_app_wake();
    return YES;
}

// A tap with three fingers.
- (void)quickLookWithEvent:(NSEvent *)event {
    NSView *page = gt_app_page(self.number);
    NSPoint at = [page convertPoint:event.locationInWindow fromView:nil];
    self.place = [NSValue valueWithPoint:NSMakePoint(at.x, page.isFlipped ? at.y : NSHeight(page.bounds) - at.y)];
    gt_app_wake();
}
// A deep press does the same where the person has that in the settings of the system.
- (void)pressureChangeWithEvent:(NSEvent *)event {
    if (event.stage == self.stage) return;
    self.stage = event.stage;
    BOOL is_wanted = [NSUserDefaults.standardUserDefaults integerForKey:@"com.apple.trackpad.forceClick"] == 1;
    if (event.stage == 2 && is_wanted) [self quickLookWithEvent:event];
}
// Control+Command+D while the pointer is hidden, as it is after typing. With the pointer there it is a tap with three fingers. All
// questions of the dictionary come before this returns. `ui` answers them for a text that an input method hasn't finished.
- (void)quickLookPreviewItems:(id)sender {
    UiMetalView *page = (UiMetalView *)gt_app_page(self.number);
    Class usual = object_getClass(page);
    self.around = nil;
    if (!page.hasMarkedText) {
        blood_mac_ask(self.number, WANTS_AROUND);
        object_setClass(page, GTAskedView.class);
    }
    @try {
        [self.nextResponder tryToPerform:_cmd with:sender];
    } @finally {
        object_setClass(page, usual);
        self.around = nil;
    }
}
- (void)stopSpeaking:(id)sender { gt_app_stop_speaking(sender); }
@end

static GTServices *services_of(uint64_t number) {
    NSView *page = gt_app_page(number);
    NSResponder *next = page.nextResponder;
    if (!page || [next isKindOfClass:GTServices.class]) return (GTServices *)next;
    GTServices *own = [GTServices new];
    own.number = number;
    own.nextResponder = next;
    page.nextResponder = own;
    // The view only points to it.
    objc_setAssociatedObject(page, @selector(nextResponder), own, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    return own;
}
void gt_app_serve(uint64_t number, bool has_text, bool takes_text) {
    GTServices *own = services_of(number);
    own.hasText = has_text;
    own.takesText = takes_text;
}
void gt_app_give(uint64_t number, const uint8_t *text, size_t size) { services_of(number).selected = gt_app_text(text, size); }
void gt_app_surround(uint64_t number, const uint8_t *text, size_t size, uint64_t from, uint64_t to) {
    GTServices *own = services_of(number);
    own.around = gt_app_text(text, size);
    own.chosen = NSMakeRange(gt_app_text(text, from).length, gt_app_text(text + from, to - from).length);
}

int64_t gt_app_returned(uint64_t number) {
    NSData *text = services_of(number).returned;
    return text ? (int64_t)text.length : -1;
}
void gt_app_take(uint64_t number, uint8_t *out, size_t room) {
    GTServices *own = services_of(number);
    [own.returned getBytes:out length:room];
    own.returned = nil;
}
bool gt_app_looked_up(uint64_t number, double *out, size_t room) {
    GTServices *own = services_of(number);
    NSValue *place = own.place;
    own.place = nil;
    if (!place || room < 2) return false;
    out[0] = place.pointValue.x;
    out[1] = place.pointValue.y;
    return true;
}
// Shows what the dictionary has for a word that starts here, on its baseline. It has the look of the system then, as in Chrome.
void gt_app_define(uint64_t number, const uint8_t *text, size_t size, double points, double x, double y) {
    @autoreleasepool {
        NSView *page = gt_app_page(number);
        NSDictionary *look = @{ NSFontAttributeName : [NSFont systemFontOfSize:points] };
        NSAttributedString *word = [[NSAttributedString alloc] initWithString:gt_app_text(text, size) attributes:look];
        [page showDefinitionForAttributedString:word atPoint:NSMakePoint(x, page.isFlipped ? y : NSHeight(page.bounds) - y)];
    }
}
