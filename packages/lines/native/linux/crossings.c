// Where letters cross a line that runs below them: see shared/band.h.
#include "../shared/band.h"
#include "text.h"
#include FT_OUTLINE_H

typedef struct {
  const Face *face;
  // The line, and the space behind every letter.
  double over, under, spacing;
  double *out;
  uint64_t count, room;
  // How far the pen has come, and behind how many letters with a width.
  double at;
  unsigned letters;
} Text;

// The units of a font, in the size in which Skia looks at them.
typedef struct { Band band; double scale; } Outline;
static Point place_of(const Outline *o, const FT_Vector *p) { return (Point){ (double)p->x * o->scale, -(double)p->y * o->scale }; }

static int move_to(const FT_Vector *to, void *own) {
  Outline *o = own;
  band_move(&o->band, place_of(o, to));
  return 0;
}
static int line_to(const FT_Vector *to, void *own) {
  Outline *o = own;
  Point p = place_of(o, to);
  return band_line(&o->band, &p, 1), 0;
}
static int conic_to(const FT_Vector *by, const FT_Vector *to, void *own) {
  Outline *o = own;
  Point p[] = { place_of(o, by), place_of(o, to) };
  return band_line(&o->band, p, 2), 0;
}
static int cubic_to(const FT_Vector *a, const FT_Vector *b, const FT_Vector *to, void *own) {
  Outline *o = own;
  Point p[] = { place_of(o, a), place_of(o, b), place_of(o, to) };
  return band_line(&o->band, p, 3), 0;
}
static const FT_Outline_Funcs WAYS = { move_to, line_to, conic_to, cubic_to, 0, 0 };

static bool add_crossings(void *own, const hb_glyph_info_t *glyphs, const hb_glyph_position_t *steps, unsigned n) {
  Text *t = own;
  FT_Face letters = t->face->font->letters;
  double scale = t->face->size / BAND_SIZE;
  for (unsigned i = 0; i < n && t->count + 3 <= t->room; i++) {
    double x = t->at + steps[i].x_offset / 65536.0 + t->spacing * t->letters, y = -steps[i].y_offset / 65536.0;
    t->at += steps[i].x_advance / 65536.0;
    if (width_of(t->face, glyphs[i].codepoint)) t->letters++;
    Outline o = { .band = band_of((t->over - y) / scale, (t->under - y) / scale), .scale = BAND_SIZE / letters->units_per_EM };
    if (FT_Load_Glyph(letters, glyphs[i].codepoint, FT_LOAD_NO_SCALE) || letters->glyph->format != FT_GLYPH_FORMAT_OUTLINE) continue;
    // FreeType closes every part with a line by itself.
    FT_Outline_Decompose(&letters->glyph->outline, &WAYS, &o);
    if (o.band.left >= o.band.right) continue;
    t->out[t->count++] = glyphs[i].cluster;
    t->out[t->count++] = x + o.band.left * scale;
    t->out[t->count++] = x + o.band.right * scale;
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
  Text t = { .face = face, .over = over, .under = under, .spacing = spacing, .out = out, .room = room };
  shape(face, text, size, is_leftward, add_crossings, &t);
  return t.count;
}
