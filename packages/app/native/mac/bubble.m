// The bubble with what a Mac would put in the place of a word, such as the text for a shortcut of the person's.
#import "app.h"

// The view that it belongs to, as long as it is open, and what somebody has said to it: 1 for yes, -1 for no.
static __weak NSView *about;
static int32_t said;
// Whether it goes away because the program wants that, and not because of a click.
static BOOL is_leaving;

static void hear(NSString *wanted) {
    said = wanted ? 1 : -1;
    about = nil;
    if (!is_leaving) gt_app_wake();
}
void gt_app_suggest(uint64_t number, const uint8_t *text, size_t size, double x, double y, double width, double height) {
    NSWindow *window = gt_app_window(number);
    NSView *view = window.contentView;
    said = 0;
    // Nobody has a use for a bubble at a window that they can't see.
    if (!window.isVisible) return;
    about = view;
    NSRect at = NSMakeRect(x, view.isFlipped ? y : NSHeight(view.bounds) - y - height, width, height);
    [NSSpellChecker.sharedSpellChecker showCorrectionIndicatorOfType:NSCorrectionIndicatorTypeDefault primaryString:gt_app_text(text, size)
                                                  alternativeStrings:@[] forStringInRect:at view:view
                                                   completionHandler:^(NSString *wanted) { hear(wanted); }];
}
int32_t gt_app_said(uint64_t number) {
    (void)number;
    int32_t now = said;
    said = 0;
    return now;
}
// The system answers before this is over.
bool gt_app_withdraw(uint64_t number) {
    (void)number;
    NSView *view = about;
    if (!view) return gt_app_said(number) >= 0;
    is_leaving = YES;
    [NSSpellChecker.sharedSpellChecker dismissCorrectionIndicatorForView:view];
    is_leaving = NO;
    about = nil;
    return gt_app_said(number) >= 0;
}
