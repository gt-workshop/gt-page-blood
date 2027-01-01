// What other programs, the trackpad and a voice do with a window that nobody sees, and what comes of it, one on each line.
// `services.test.mjs` builds and runs it with our `ui`. It has a pasteboard and a dictionary of its own, and only says what would
// be read aloud or looked up.
#import <Cocoa/Cocoa.h>
#import <objc/runtime.h>
#include <stdio.h>
#include "ui_host_abi.h"

void gt_app_begin(const uint8_t *id, size_t size, bool is_hidden);
void gt_app_frame(uint64_t window, double width, double height, double least_width, double least_height);
NSView *gt_app_page(uint64_t window);
void gt_app_serve(uint64_t window, bool has_text, bool takes_text);
void gt_app_give(uint64_t window, const uint8_t *text, size_t size);
void gt_app_surround(uint64_t window, const uint8_t *text, size_t size, uint64_t from, uint64_t to);
int64_t gt_app_returned(uint64_t window);
void gt_app_take(uint64_t window, uint8_t *out, size_t room);
bool gt_app_looked_up(uint64_t window, double *out, size_t room);
void gt_app_define(uint64_t window, const uint8_t *text, size_t size, double points, double x, double y);
void gt_app_speak(const uint8_t *text, size_t size);

#define TEXT(words) (const uint8_t *)words, strlen(words)
static const char *const yes_or_no[] = { "no", "yes" };
static void ask_for_text(const char *who);

// Plays a scene while the system handles an event, as it does for somebody who presses the key of a service.
@interface Trial : NSApplication
@property (nonatomic, copy) void (^scene)(void);
@end
@implementation Trial
- (void)sendEvent:(NSEvent *)event {
    void (^scene)(void) = self.scene;
    self.scene = nil;
    if (scene) scene(); else [super sendEvent:event];
}
- (void)speakString:(NSString *)text { printf("reads aloud: \"%s\"\n", text.UTF8String); }
- (void)stopSpeaking:(id)sender { (void)sender, printf("stops\n"); }
// The real dictionary asks for the word at the cursor from here.
- (void)quickLookPreviewItems:(id)sender { (void)sender, ask_for_text("  the dictionary"); }
@end

// A press on the trackpad, which nobody can make otherwise.
@interface Press : NSObject
@property (nonatomic) NSInteger stage;
@property (nonatomic) NSPoint locationInWindow;
@end
@implementation Press
- (NSEventType)type { return NSEventTypePressure; }
@end

static uint64_t host;
static NSView *page;
static int asked;
static bool is_secret;

// What the program does when the system wants to know something at once.
static uint64_t answer(uint64_t window, const HostEvent *event, uint64_t around) {
    (void)around;
    if (event->kind != 1001u && event->kind != 1003u) return 1u;
    asked++;
    if (event->kind == 1001u) gt_app_give(window, TEXT("selected wörds"));
    // "örl" is selected.
    else if (!is_secret) gt_app_surround(window, TEXT("Thé wörld turns"), 6u, 10u);
    return 1u;
}
static void during_an_event(void (^scene)(void)) {
    Trial *app = (Trial *)NSApp;
    app.scene = scene;
    [app postEvent:[NSEvent otherEventWithType:NSEventTypeSystemDefined location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:0
                                       context:nil subtype:0 data1:0 data2:0] atStart:NO];
    HostEvent events[8];
    for (int i = 0; app.scene && i < 100; i++) blood_ui_poll_live(host, 10u, events, 8u, answer, 0u);
}

// The same while the system looks for the next event. That is how long a menu of the menu bar is open.
static void before_an_event(void (^scene)(void)) {
    __block bool is_over = false;
    CFRunLoopPerformBlock(CFRunLoopGetMain(), kCFRunLoopCommonModes, ^{
        scene();
        is_over = true;
    });
    HostEvent events[8];
    for (int i = 0; !is_over && i < 100; i++) blood_ui_poll_live(host, 10u, events, 8u, answer, 0u);
}

static bool is_served(NSString *wanted, NSString *given) { return [page validRequestorForSendType:wanted returnType:given] != nil; }
// Which programs could do something: those that want a text, give one or change one. HTML and nothing at all are for nobody.
static void serve(const char *state, bool has_text, bool takes_text) {
    NSString *text = NSPasteboardTypeString, *other = NSPasteboardTypeHTML;
    gt_app_serve(host, has_text, takes_text);
    printf("%s: wants %s, gives %s, changes %s\n", state, yes_or_no[is_served(text, nil)], yes_or_no[is_served(nil, text)],
           yes_or_no[is_served(text, text)]);
    if (is_served(@"NSStringPboardType", nil) != has_text) printf("An old name for a text isn't the same\n");
    if (is_served(other, nil) || is_served(other, text) || is_served(text, other) || is_served(nil, nil)) printf("Too much\n");
}

static NSPasteboard *board;
static void write_down(const char *state, NSString *type) {
    asked = 0;
    [board clearContents];
    bool is_written = [[page validRequestorForSendType:NSPasteboardTypeString returnType:nil] writeSelectionToPasteboard:board types:@[ type ]];
    NSString *text = [board stringForType:NSPasteboardTypeString];
    printf("%s: %s, asked %d times, \"%s\"\n", state, yes_or_no[is_written], asked, text ? text.UTF8String : "");
}
static void bring_back(const char *state, NSArray<NSString *> *texts) {
    [board clearContents];
    if (texts.count) [board writeObjects:texts];
    bool is_taken = [[page validRequestorForSendType:nil returnType:NSPasteboardTypeString] readSelectionFromPasteboard:board];
    int64_t size = gt_app_returned(host);
    char text[64] = { 0 };
    if (size >= 0) gt_app_take(host, (uint8_t *)text, sizeof text - 1);
    printf("%s: %s, \"%s\", %lld left\n", state, yes_or_no[is_taken], text, (long long)gt_app_returned(host));
}
// What the page says to somebody who asks for the text at the cursor: an input method, or the dictionary.
static void ask_for_text(const char *who) {
    id<NSTextInputClient> view = (id<NSTextInputClient>)page;
    NSRange chosen = view.selectedRange, got;
    NSString *all = [view attributedSubstringForProposedRange:NSMakeRange(0, 2000) actualRange:&got].string;
    NSString *part = [view attributedSubstringForProposedRange:chosen actualRange:NULL].string;
    printf("%s: \"%s\", \"%s\" at %ld of %ld\n", who, all ? all.UTF8String : "", part ? part.UTF8String : "",
           chosen.location == NSNotFound ? -1L : (long)chosen.location, got.location == NSNotFound ? -1L : (long)got.length);
}
// Presses Control+Command+D while the pointer is hidden, which the system makes this of.
static void look_up(const char *state) {
    Class usual = object_getClass(page);
    asked = 0;
    ask_for_text(state);
    during_an_event(^{ [page tryToPerform:@selector(quickLookPreviewItems:) with:page.window]; });
    printf("  asked %d times\n", asked);
    ask_for_text("  afterwards");
    if (object_getClass(page) != usual) printf("The page isn't what it was\n");
}
// A point of the page, counted from its top left corner.
static NSPoint in_window(double x, double y) { return [page convertPoint:NSMakePoint(x, page.isFlipped ? y : NSHeight(page.bounds) - y) toView:nil]; }
static void look(const char *state) {
    double at[2];
    printf("%s:", state);
    while (gt_app_looked_up(host, at, 2)) printf(" %g,%g", at[0], at[1]);
    printf("\n");
}
// Presses deep two times, without letting go in between and then again. The setting is only there for this program.
static void press(const char *state, int is_wanted) {
    [NSUserDefaults.standardUserDefaults setVolatileDomain:@{ @"com.apple.trackpad.forceClick" : @(is_wanted) } forName:NSArgumentDomain];
    Press *one = [Press new];
    const NSInteger stages[] = { 1, 2, 2, 1, 0 };
    for (int i = 0; i < 5; i++) {
        one.stage = stages[i];
        one.locationInWindow = in_window(40 + i, 30);
        [page pressureChangeWithEvent:(NSEvent *)one];
    }
    look(state);
}

int main(void) {
    @autoreleasepool {
        [Trial sharedApplication];
        gt_app_begin(NULL, 0, true);
        host = blood_ui_open(240u, 120u, TEXT("services"), UI_WINDOW_STANDARD | UI_WINDOW_START_HIDDEN | UI_WINDOW_SCALE_1X);
        gt_app_frame(host, 240, 120, 100, 100);
        page = gt_app_page(host);
        if (!page) return 1;
        printf("seen: %s, hears first: %s\n", yes_or_no[page.window.visible], yes_or_no[page.window.firstResponder == page]);
        board = [NSPasteboard pasteboardWithUniqueName];

        serve("nothing", false, false);
        serve("a cursor", false, true);
        serve("a text to read", true, false);
        serve("a text to change", true, true);
        during_an_event(^{ write_down("gets it", NSPasteboardTypeString); });
        before_an_event(^{ write_down("gets it from a menu", NSPasteboardTypeString); });
        during_an_event(^{ write_down("wants it as HTML", NSPasteboardTypeHTML); });
        write_down("comes at a bad time", NSPasteboardTypeString);
        bring_back("one text", @[ @"wörds" ]);
        bring_back("two texts", @[ @"one", @"two" ]);
        bring_back("an empty one", @[ @"" ]);
        bring_back("none", @[]);

        [page quickLookWithEvent:[NSEvent mouseEventWithType:NSEventTypeMouseMoved location:in_window(30, 20) modifierFlags:0 timestamp:0
                                                windowNumber:page.window.windowNumber context:nil eventNumber:0 clickCount:0 pressure:0]];
        look("three fingers");
        press("a deep press", 1);
        press("a deep press that means nothing", 0);
        class_addMethod(page.class, @selector(showDefinitionForAttributedString:atPoint:),
                        imp_implementationWithBlock(^(NSView *at, NSAttributedString *word, NSPoint where) {
                            NSFont *font = [word attribute:NSFontAttributeName atIndex:0 effectiveRange:NULL];
                            bool is_usual = [font isEqual:[NSFont systemFontOfSize:font.pointSize]];
                            double y = at.isFlipped ? where.y : NSHeight(at.bounds) - where.y;
                            printf("looks up: \"%s\" of %g points at %g,%g, %s\n", word.string.UTF8String, font.pointSize, where.x, y,
                                   is_usual ? "as the system writes" : "in its own look");
                        }), "v@:@{CGPoint=dd}");
        gt_app_define(host, TEXT("wörd"), 17, 30, 20);

        const UiImeCursor cursor = { .x = 20, .y = 20, .w = 1, .h = 16, .active = 1u };
        const NSRange nowhere = NSMakeRange(NSNotFound, 0);
        id<NSTextInputClient> written = (id<NSTextInputClient>)page;
        blood_ui_set_ime_cursor(host, &cursor, 1u);
        look_up("a cursor");
        [written insertText:@"n" replacementRange:nowhere];
        look_up("behind a letter");
        is_secret = true;
        look_up("in a password");
        is_secret = false;
        [written setMarkedText:@"かな" selectedRange:NSMakeRange(1, 1) replacementRange:nowhere];
        look_up("in an unfinished text");
        gt_app_speak(TEXT("Aloud"));
        [page tryToPerform:@selector(stopSpeaking:) with:nil];

        blood_ui_close(host);
        printf("closed: %lld\n", (long long)gt_app_returned(host));
        [board releaseGlobally];
    }
    return 0;
}
