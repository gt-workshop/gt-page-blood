// What a Mac puts in the place of something that somebody types, as Chromium asks for it in render_widget_host_view_cocoa.mm:
// the person's shortcuts, and quotes and dashes. Everything here belongs to the main thread.
#import <objc/runtime.h>
#import "spelling.h"

// The settings that every app with a web view has for this, in the order of gt_spelling_flip.
static NSString *const HABITS[] = { @"WebAutomaticQuoteSubstitutionEnabled", @"WebAutomaticDashSubstitutionEnabled",
                                    @"WebAutomaticTextReplacementEnabled" };
enum { QUOTES, DASHES, SHORTCUTS, HABIT_COUNT };
static BOOL has_habit(unsigned habit) {
  NSUserDefaults *all = NSUserDefaults.standardUserDefaults;
  // The system decides about the shortcuts until somebody has chosen something in this app. The others are off until then.
  if (habit == SHORTCUTS && ![all objectForKey:HABITS[habit]]) return NSSpellChecker.automaticTextReplacementEnabled;
  return [all boolForKey:HABITS[habit]];
}
void gt_spelling_flip(uint32_t habit) {
  if (habit < HABIT_COUNT) [NSUserDefaults.standardUserDefaults setBool:!has_habit(habit) forKey:HABITS[habit]];
}

// The panel asks the view that has the focus what is on, and has it turn that on or off. It asks nobody behind the view, which is
// the one that `ui` draws in and knows nothing of this.
static void have_answers(Class view) {
  SEL is_on[] = { @selector(isAutomaticQuoteSubstitutionEnabled), @selector(isAutomaticDashSubstitutionEnabled),
                  @selector(isAutomaticTextReplacementEnabled) };
  SEL flips[] = { @selector(toggleAutomaticQuoteSubstitution:), @selector(toggleAutomaticDashSubstitution:),
                  @selector(toggleAutomaticTextReplacement:) };
  for (unsigned habit = 0; habit < HABIT_COUNT; habit++) {
    if ([view instancesRespondToSelector:is_on[habit]]) continue;
    class_addMethod(view, is_on[habit], imp_implementationWithBlock(^BOOL(id me) { return (void)me, has_habit(habit); }), "c@:");
    class_addMethod(view, flips[habit], imp_implementationWithBlock(^(id me, id sender) { (void)me, (void)sender, gt_spelling_flip(habit); }), "v@:@");
  }
}
void gt_spelling_show_substitutions(void) {
  NSResponder *focused = NSApp.mainWindow.firstResponder;
  if ([focused isKindOfClass:NSView.class]) have_answers(focused.class);
  [gt_spelling_checker().substitutionsPanel orderFront:nil];
}

static NSString *text_of(const uint8_t *bytes, size_t size) {
  return [[NSString alloc] initWithBytes:bytes length:size encoding:NSUTF8StringEncoding];
}

// What was found last, and in which text.
static NSMutableArray<NSTextCheckingResult *> *found;
static NSData *searched;

uint64_t gt_spelling_look_for_swaps(const uint8_t *bytes, size_t size, bool with_signs) {
  found = [NSMutableArray array];
  NSTextCheckingTypes types = has_habit(SHORTCUTS) ? NSTextCheckingTypeReplacement : 0;
  if (with_signs && has_habit(QUOTES)) types |= NSTextCheckingTypeQuote;
  if (with_signs && has_habit(DASHES)) types |= NSTextCheckingTypeDash;
  if (!types) return 0;
  @autoreleasepool {
    @try {
      NSString *text = text_of(bytes, size);
      searched = [NSData dataWithBytes:bytes length:size];
      for (NSTextCheckingResult *one in [gt_spelling_checker() checkString:text range:NSMakeRange(0, text.length) types:types options:nil
                                                    inSpellDocumentWithTag:0 orthography:NULL wordCount:NULL])
        if ((one.resultType & types) && one.replacementString) [found addObject:one];
    } @catch (NSException *problem) {
      // Then everything stays as somebody types it.
    }
  }
  return found.count;
}
static NSData *instead_of(uint64_t number) { return [found[number].replacementString dataUsingEncoding:NSUTF8StringEncoding]; }
void gt_spelling_swap(uint64_t number, uint64_t *out, size_t room) {
  if (number >= found.count || room < 4) return;
  Walk walk = { .text = searched.bytes, .size = searched.length };
  NSTextCheckingResult *one = found[number];
  out[0] = gt_spelling_byte(&walk, one.range.location);
  out[1] = gt_spelling_byte(&walk, NSMaxRange(one.range));
  out[2] = one.resultType != NSTextCheckingTypeReplacement;
  out[3] = instead_of(number).length;
}
void gt_spelling_swap_text(uint64_t number, uint8_t *out, size_t room) {
  if (number < found.count) [instead_of(number) getBytes:out length:room];
}

bool gt_spelling_goes_on(const uint8_t *bytes, size_t size, uint64_t at) {
  if (at >= size) return false;
  @autoreleasepool {
    @try {
      NSString *text = text_of(bytes, size), *behind = text_of(bytes + at, size - at);
      if ([gt_spelling_checker() preventsAutocorrectionBeforeString:behind language:nil]) return true;
      NSUInteger start = text.length - behind.length;
      return [[[NSAttributedString alloc] initWithString:text] doubleClickAtIndex:start].location < start;
    } @catch (NSException *problem) {
      return true;
    }
  }
}
