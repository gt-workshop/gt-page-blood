// Asks the system what it has for the quotes and dashes in a few texts, one line for each. `signs.test.mjs` builds it, and says
// with the arguments which of them are turned on, so that no setting is changed.
#import "../mac/spelling.h"
#include <stdio.h>

uint64_t gt_spelling_look_for_swaps(const uint8_t *text, size_t size, bool with_signs);
void gt_spelling_swap(uint64_t number, uint64_t *out, size_t room);
void gt_spelling_swap_text(uint64_t number, uint8_t *out, size_t room);

// The quotes of the person's language have names here.
static const char *name_of(NSString *sign) {
  static const char *const names[] = { "<<", ">>", "<", ">" };
  NSArray<NSString *> *own = [NSSpellChecker.sharedSpellChecker userQuotesArrayForLanguage:NSLocale.preferredLanguages.firstObject];
  NSUInteger i = [own indexOfObject:sign];
  return i < 4 ? names[i] : sign.UTF8String;
}
static void ask(const char *text, bool with_signs) {
  printf("%s%s:", text, with_signs ? "" : " (only words)");
  uint64_t count = gt_spelling_look_for_swaps((const uint8_t *)text, strlen(text), with_signs);
  for (uint64_t i = 0; i < count; i++) {
    uint64_t found[4];
    char with[64] = { 0 };
    gt_spelling_swap(i, found, 4);
    gt_spelling_swap_text(i, (uint8_t *)with, sizeof with - 1);
    printf(" %llu-%llu %s%s", found[0], found[1], name_of([NSString stringWithUTF8String:with]), found[2] == 1 ? "" : " (a word)");
  }
  printf("\n");
}

int main(void) {
  @autoreleasepool {
    for (int i = 0; i < 2; i++) ask("say \"yes\"", i == 0);
    ask("né \"", true);
    ask("a--b", true);
    ask("plain", true);
  }
  return 0;
}
