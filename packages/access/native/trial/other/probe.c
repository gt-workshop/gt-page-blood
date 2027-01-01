// Linux can't be asked so far.
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

void gt_probe_take(uint8_t *out, size_t size) { (void)out, (void)size; }
void gt_probe_stay_out(void) {}
size_t gt_probe_other(const uint8_t *title, size_t size, bool wants_texts, uint64_t seed) {
  return (void)title, (void)size, (void)wants_texts, (void)seed, 0;
}
void gt_probe_listen_here(void) {}
size_t gt_probe_heard_here(void) { return 0; }
size_t gt_probe_tree(uint64_t host) { (void)host; return 0; }
size_t gt_probe_ask(uint64_t host, const uint8_t *questions, size_t size) { (void)host, (void)questions, (void)size; return 0; }
size_t gt_probe_asked_texts(uint64_t host, uint64_t every) { (void)host, (void)every; return 0; }
