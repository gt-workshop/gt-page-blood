// Opens the system's panel for substitutions as the menu does, and prints what it offers, one line for each. Nobody sees it: it only
// thinks that it is in front. `signs.test.mjs` says with the arguments what is turned on, so that no setting is changed.
#import <objc/runtime.h>
#import "../mac/spelling.h"
#include <stdio.h>

void gt_spelling_show_substitutions(void);

static NSWindow *window;
@interface App : NSApplication
@end
@implementation App
- (NSWindow *)mainWindow { return window; }
@end

// A view that knows nothing of all this, like that of `ui`.
@interface Page : NSView
@end
@implementation Page
- (BOOL)acceptsFirstResponder { return YES; }
@end

@interface Unseen : NSPanel
@end
@implementation Unseen
- (void)orderFront:(id)sender { (void)sender, puts("opens"); }
- (BOOL)isVisible { return YES; }
@end

static void list(NSView *view) {
  NSButton *button = (NSButton *)view;
  // Those with a menu are the kinds of quotes, and the others do something at once.
  if ([view isKindOfClass:NSButton.class] && ![view isKindOfClass:NSPopUpButton.class] && button.bezelStyle != NSBezelStylePush)
    printf("%s: %s\n", button.title.UTF8String, !button.enabled ? "grey" : button.state == NSControlStateValueOn ? "on" : "off");
  for (NSView *one in view.subviews) list(one);
}

int main(void) {
  @autoreleasepool {
    [App sharedApplication];
    window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 300, 200) styleMask:0 backing:NSBackingStoreBuffered defer:YES];
    Page *page = [[Page alloc] initWithFrame:NSMakeRect(0, 0, 300, 200)];
    [window.contentView addSubview:page];
    [window makeFirstResponder:page];
    NSSpellChecker *checker = NSSpellChecker.sharedSpellChecker;
    object_setClass(checker.substitutionsPanel, Unseen.class);
    gt_spelling_show_substitutions();
    [checker updatePanels];
    list(checker.substitutionsPanel.contentView);
  }
  return 0;
}
