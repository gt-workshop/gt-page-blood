// Only a Mac lets things be dropped so far.
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

void gt_probe_stay_out(void) {}
void gt_probe_put(const uint8_t *board, size_t board_size, const uint8_t *type, size_t type_size, const uint8_t *text, size_t size) {
  (void)board, (void)board_size, (void)type, (void)type_size, (void)text, (void)size;
}
uint64_t gt_probe_drag(uint64_t host, uint32_t step, double x, double y, uint64_t can, const uint8_t *board, size_t size, bool is_own) {
  (void)host, (void)step, (void)x, (void)y, (void)can, (void)board, (void)size, (void)is_own;
  return 0;
}
