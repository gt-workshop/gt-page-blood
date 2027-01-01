// What the parts of the app's own code on a Mac share.
#import <AppKit/AppKit.h>

NSString *gt_app_text(const uint8_t *bytes, size_t size);
// The window that `ui` knows by a number.
NSWindow *gt_app_window(uint64_t number);
// The view in it that `ui` draws in.
NSView *gt_app_page(uint64_t number);
// Lets the main thread look around.
void gt_app_wake(void);
// Takes the bubble of a word away, see bubble.m.
bool gt_app_withdraw(uint64_t number);
// Ends what the app reads aloud, see speech.m.
void gt_app_stop_speaking(id sender);
