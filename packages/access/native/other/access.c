// Windows and Linux don't know what is in the window yet. tools/ui/README.md says what that needs.
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

uint64_t gt_access_open(uint64_t host, uint64_t box) { (void)host, (void)box; return 0; }
void gt_access_close(uint64_t window) { (void)window; }
bool gt_access_is_asked(uint64_t window) { (void)window; return false; }
void gt_access_drop(uint64_t window, const uint64_t *items, size_t count) { (void)window, (void)items, (void)count; }
void gt_access_post(uint64_t window, uint64_t item, const uint8_t *name, size_t size, const uint8_t *with, size_t with_size,
                    bool is_late) {
  (void)window, (void)item, (void)name, (void)size, (void)with, (void)with_size, (void)is_late;
}
void gt_access_guide_zoom(uint64_t window, double x, double y, double w, double h, bool is_cursor) {
  (void)window, (void)x, (void)y, (void)w, (void)h, (void)is_cursor;
}
void gt_access_say(const uint8_t *json, size_t size) { (void)json, (void)size; }
