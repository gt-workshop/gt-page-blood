// Signs of Chinese and Japanese that leave half of their square empty, such as an opening bracket.
#include "text.h"
#include <float.h>

enum { OTHER, OPEN, CLOSE, MIDDLE };

// What a sign is by where its square is empty, as Blink's han_kerning.cc sees it.
static uint32_t sign_of(const Face *face, uint32_t glyph) {
  Band ink = band_of(-DBL_MAX, DBL_MAX);
  draw(face, glyph, &ink);
  double half = width_of(face, glyph) / 65536.0 / size_of(face) * BAND_SIZE / 2;
  if (ink.right <= half) return CLOSE;
  if (ink.left >= half) return OPEN;
  return ink.right - ink.left <= half && ink.left >= half / 2 ? MIDDLE : OTHER;
}
// The same for several signs. They only count if all that the font has are alike and equally wide.
static uint32_t sign_of_all(const Face *face, const uint32_t *signs, int count) {
  uint32_t first = 0;
  for (int i = 0; i < count; i++) {
    uint32_t glyph = glyph_of(face, signs[i]);
    if (!glyph) continue;
    if (!first) first = glyph;
    if (width_of(face, glyph) != width_of(face, first) || sign_of(face, glyph) != sign_of(face, first)) return OTHER;
  }
  return first ? sign_of(face, first) : OTHER;
}

// 0 if a font can't leave out empty halves. Otherwise 1 and, in two bits each, what its points and commas are, its colon and
// its semicolon, and 128 if its quotes fill a square.
uint32_t lines_halves(uint64_t handle) {
  static const uint32_t points[] = { 0x3001, 0x3002, 0xff0c, 0xff0e }, colon = 0xff1a, semicolon = 0xff1b;
  static const uint32_t opening[] = { 0x201c, 0x2018 }, closing[] = { 0x201d, 0x2019 }, bracket = 0x300d;
  const Face *face = (const Face *)(uintptr_t)handle;
  uint32_t glyph = face ? glyph_of(face, bracket) : 0;
  if (!glyph || halved_width_of(face, bracket) >= width_of(face, glyph)) return 0;
  bool has_wide_quotes = sign_of_all(face, opening, 2) == OPEN && sign_of_all(face, closing, 2) == CLOSE;
  return 1 | sign_of_all(face, points, 4) << 1 | sign_of_all(face, &colon, 1) << 3 | sign_of_all(face, &semicolon, 1) << 5
    | (has_wide_quotes ? 128 : 0);
}
