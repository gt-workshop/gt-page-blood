// Systems on which nobody is asked which words are wrong, and nothing takes the place of what somebody types.
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

void gt_spelling_ask(uint64_t window, uint32_t number, const uint8_t *text, size_t size) {
  (void)window, (void)number, (void)text, (void)size;
}
uint64_t gt_spelling_size(uint64_t window) {
  (void)window;
  return 0;
}
void gt_spelling_take(uint64_t window, uint64_t *out, size_t room) { (void)window, (void)out, (void)room; }
uint64_t gt_spelling_correct(const uint8_t *word, size_t size, uint8_t *out, size_t room) {
  (void)word, (void)size, (void)out, (void)room;
  return 0;
}

uint64_t gt_spelling_look_for_swaps(const uint8_t *text, size_t size, bool with_signs) {
  (void)text, (void)size, (void)with_signs;
  return 0;
}
void gt_spelling_swap(uint64_t number, uint64_t *found, size_t room) { (void)number, (void)found, (void)room; }
void gt_spelling_swap_text(uint64_t number, uint8_t *out, size_t room) { (void)number, (void)out, (void)room; }
bool gt_spelling_goes_on(const uint8_t *text, size_t size, uint64_t at) {
  (void)text, (void)size, (void)at;
  return false;
}
void gt_spelling_flip(uint32_t habit) { (void)habit; }
void gt_spelling_show_substitutions(void) {}
