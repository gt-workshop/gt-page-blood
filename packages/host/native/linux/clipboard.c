// On Linux the clipboard belongs to the program's window, so `ui` takes care of it.
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

uint64_t gt_clip_take(const uint8_t *name, size_t size) { (void)name; (void)size; return 0; }
uint64_t gt_clip_take_picture(const uint8_t *name, size_t size) { (void)name; (void)size; return 0; }
bool gt_clip_has_files(const uint8_t *name, size_t size) { (void)name; (void)size; return false; }
uint64_t gt_clip_size(uint64_t clip, int32_t format) { (void)clip; (void)format; return 0; }
void gt_clip_copy(uint64_t clip, int32_t format, uint8_t *out, size_t room) { (void)clip; (void)format; (void)out; (void)room; }
void gt_clip_free(uint64_t clip) { (void)clip; }
bool gt_clip_put(const uint8_t *name, size_t size, const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size) {
  (void)name; (void)size; (void)html; (void)html_size; (void)text; (void)text_size;
  return false;
}
void gt_clip_drop(const uint8_t *name, size_t size) { (void)name; (void)size; }
