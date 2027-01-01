// What the parts of the app's own code on a Mac share.
#import <AppKit/AppKit.h>

NSString *gt_app_text(const uint8_t *bytes, size_t size);
// The window that `ui` knows by a number.
NSWindow *gt_app_window(uint64_t number);
// Lets the main thread look around.
void gt_app_wake(void);
// Takes the bubble of a word away, see bubble.m.
bool gt_app_withdraw(uint64_t number);
