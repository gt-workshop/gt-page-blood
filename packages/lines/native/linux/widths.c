// How far it is from one letter of a text to the next.
#include "text.h"

typedef struct { const Face *face; const uint8_t *text; size_t size; int32_t *steps; } Row;

// Adds the steps of a part at the first byte of each letter. Gives false for a character that the font doesn't have.
static bool add_steps(void *own, const hb_glyph_info_t *glyphs, const hb_glyph_position_t *steps, unsigned count) {
  Row *row = own;
  for (unsigned i = 0; i < count; i++) {
    size_t at = glyphs[i].cluster, next;
    if (!glyphs[i].codepoint && !is_control(character_at(row->text, row->size, at, &next))) return false;
    row->steps[at] += steps[i].x_advance;
  }
  return true;
}

// HarfBuzz makes the wide space of Chinese text from the narrow one, and Chrome takes it from another font then. But it only
// does so if the font's narrow space isn't another one in numbers of equal width.
static bool lacks_wide_space(const Face *face, const uint8_t *text, size_t size) {
  if (face->makes_wide_space || glyph_of(face, WIDE_SPACE)) return false;
  for (size_t i = 0, next; i < size; i = next) if (character_at(text, size, i, &next) == WIDE_SPACE) return true;
  return false;
}

// Writes for every byte of `text` how far the letter that starts there is from the next one, and 0 elsewhere. Gives whether
// the font has all characters. Otherwise nothing of that counts.
bool lines_widths(uint64_t handle, bool is_leftward, const uint8_t *text, size_t size, int32_t *steps, size_t room) {
  const Face *face = (const Face *)(uintptr_t)handle;
  if (!face || room < size || size > INT32_MAX || lacks_wide_space(face, text, size)) return false;
  for (size_t i = 0; i < size; i++) steps[i] = 0;
  Row row = { .face = face, .text = text, .size = size, .steps = steps };
  return shape(face, text, size, is_leftward, add_steps, &row);
}

// Whether a font has a sign for every one of these characters.
bool lines_has(uint64_t handle, const uint8_t *text, size_t size) {
  const Face *face = (const Face *)(uintptr_t)handle;
  if (!face) return false;
  for (size_t i = 0, next; i < size; i = next) {
    uint32_t c = character_at(text, size, i, &next);
    if (!glyph_of(face, c) && !(c == WIDE_SPACE && face->makes_wide_space)) return false;
  }
  return true;
}
