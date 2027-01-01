// Only a Mac has the fonts of a Mac. Elsewhere no font can be opened.
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

uint64_t lines_file(const uint8_t *path, size_t size) { (void)path; (void)size; return 0; }
uint64_t lines_face(
  uint64_t file, uint32_t weight, bool is_italic, double size, double points, bool is_tabular, bool has_ligatures, bool has_kerning,
  uint32_t forms
) {
  (void)file; (void)weight; (void)is_italic; (void)size; (void)points; (void)is_tabular; (void)has_ligatures; (void)has_kerning;
  (void)forms;
  return 0;
}
uint32_t lines_features(uint64_t file, uint32_t script) { (void)file; (void)script; return 0; }
void lines_sizes(uint64_t face, double *out, size_t count) { (void)face; (void)out; (void)count; }
uint64_t lines_name(uint64_t face, uint8_t *out, size_t room) { (void)face; (void)out; (void)room; return 0; }
bool lines_widths(uint64_t face, bool is_leftward, const uint8_t *text, size_t size, int32_t *steps, size_t room) {
  (void)face; (void)is_leftward; (void)text; (void)size; (void)steps; (void)room;
  return false;
}
uint64_t lines_other(uint64_t face, uint32_t c, uint32_t kind) { (void)face; (void)c; (void)kind; return 0; }
bool lines_has(uint64_t face, const uint8_t *text, size_t size) { (void)face; (void)text; (void)size; return false; }
uint64_t lines_crossings(
  uint64_t face, bool is_leftward, const uint8_t *text, size_t size, double over, double under, double spacing, double *out, size_t room
) {
  (void)face; (void)is_leftward; (void)text; (void)size; (void)over; (void)under; (void)spacing; (void)out; (void)room;
  return 0;
}
uint64_t lines_words(const uint8_t *text, size_t size, uint32_t *ends, size_t room) {
  (void)text; (void)size; (void)ends; (void)room;
  return 0;
}
