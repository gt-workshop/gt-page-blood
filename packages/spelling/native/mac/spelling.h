// What both parts of this share.
#import <AppKit/AppKit.h>

// The system's checker, or nil when something is wrong with the services of other programs.
NSSpellChecker *gt_spelling_checker(void);
// How far somebody has gone through a text, in UTF-8 and in UTF-16.
typedef struct {
  const uint8_t *text;
  size_t size, byte;
  NSUInteger unit;
} Walk;
// Where a place in UTF-16 is in UTF-8. The places come in their order, so each walk goes on where the last one has ended.
uint64_t gt_spelling_byte(Walk *walk, NSUInteger unit);
