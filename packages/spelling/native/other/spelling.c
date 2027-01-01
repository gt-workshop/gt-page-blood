// Systems on which nobody is asked which words are wrong.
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
