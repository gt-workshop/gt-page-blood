// Where letters cross a line that runs below them: see band.h.
#include "text.h"

typedef struct {
  const Face *face;
  // The line, and the space behind every letter.
  double over, under, spacing;
  double *out;
  uint64_t count, room;
  // How far the pen has come, and behind how many letters with a width.
  double at;
  unsigned letters;
} Row;

static bool add_crossings(void *own, const Glyph *glyphs, size_t count) {
  Row *row = own;
  double scale = size_of(row->face) / BAND_SIZE;
  for (size_t i = 0; i < count && row->count + 3 <= row->room; i++) {
    const Glyph *g = &glyphs[i];
    double x = row->at + g->right / 65536.0 + row->spacing * row->letters, y = -g->up / 65536.0;
    row->at += g->step / 65536.0;
    if (width_of(row->face, g->glyph)) row->letters++;
    Band band = band_of((row->over - y) / scale, (row->under - y) / scale);
    draw(row->face, g->glyph, &band);
    if (band.left >= band.right) continue;
    row->out[row->count++] = g->at;
    row->out[row->count++] = x + band.left * scale;
    row->out[row->count++] = x + band.right * scale;
  }
  return true;
}

// Writes three numbers for every letter of a text that crosses a line: its first byte, and how far the left and the right
// edge of the crossing are from the left edge of the text. The line goes from `over` to `under` below the baseline, and
// `spacing` is added behind every letter, all in pixels of the screen. Gives how many numbers there are.
uint64_t lines_crossings(
  uint64_t handle, bool is_leftward, const uint8_t *text, size_t size, double over, double under, double spacing, double *out, size_t room
) {
  const Face *face = (const Face *)(uintptr_t)handle;
  if (!face || !size || size > INT32_MAX) return 0;
  Row row = { .face = face, .over = over, .under = under, .spacing = spacing, .out = out, .room = room };
  shape(face, text, size, is_leftward, add_crossings, &row);
  return row.count;
}
