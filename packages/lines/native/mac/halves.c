// Signs of Chinese and Japanese that leave half of their square empty, such as an opening bracket.
#include "faces.h"

enum { OTHER, OPEN, CLOSE, MIDDLE };

// What a sign is by where its square is empty, as Blink's han_kerning.cc sees it.
static uint32_t sign_of(CTFontRef font, CGGlyph glyph) {
  CGRect ink = CTFontGetBoundingRectsForGlyphs(font, kCTFontOrientationHorizontal, &glyph, NULL, 1);
  double half = width_of(font, glyph) / 2, left = CGRectGetMinX(ink), right = CGRectGetMaxX(ink);
  if (right <= half) return CLOSE;
  if (left >= half) return OPEN;
  return right - left <= half && left >= half / 2 ? MIDDLE : OTHER;
}
// The same for several signs. They only count if all that the font has are alike and equally wide.
static uint32_t sign_of_all(CTFontRef font, const UniChar *signs, size_t count) {
  CGGlyph first = 0;
  for (size_t i = 0; i < count; i++) {
    CGGlyph glyph = glyph_of(font, signs[i]);
    if (!glyph) continue;
    if (!first) first = glyph;
    if (width_of(font, glyph) != width_of(font, first) || sign_of(font, glyph) != sign_of(font, first)) return OTHER;
  }
  return first ? sign_of(font, first) : OTHER;
}

// Whether a closing bracket gets narrower when the font is asked to leave out empty halves.
static bool can_halve(CTFontRef font) {
  if (!has_place_feature(font, 'halt')) return false;
  CTFontRef halved = with_feature(font, "halt");
  const void *key = kCTFontAttributeName, *value = halved;
  CFDictionaryRef looks = CFDictionaryCreate(NULL, &key, &value, 1, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  CFAttributedStringRef text = CFAttributedStringCreate(NULL, CFSTR("\u300d"), looks);
  CTLineRef line = CTLineCreateWithAttributedString(text);
  double width = CTLineGetTypographicBounds(line, NULL, NULL, NULL);
  CFRelease(line);
  CFRelease(text);
  CFRelease(looks);
  CFRelease(halved);
  return width < width_of(font, glyph_of(font, 0x300d));
}

// 0 if a font can't leave out empty halves. Otherwise 1 and, in two bits each, what its points and commas are, its colon and
// its semicolon, and 128 if its quotes fill a square.
uint32_t lines_halves(uint64_t handle) {
  static const UniChar points[] = { 0x3001, 0x3002, 0xff0c, 0xff0e }, colon = 0xff1a, semicolon = 0xff1b;
  static const UniChar opening[] = { 0x201c, 0x2018 }, closing[] = { 0x201d, 0x2019 };
  const Face *face = (const Face *)(uintptr_t)handle;
  if (!face || !can_halve(face->font)) return 0;
  bool has_wide_quotes = sign_of_all(face->font, opening, 2) == OPEN && sign_of_all(face->font, closing, 2) == CLOSE;
  return 1 | sign_of_all(face->font, points, 4) << 1 | sign_of_all(face->font, &colon, 1) << 3
    | sign_of_all(face->font, &semicolon, 1) << 5 | (has_wide_quotes ? 128 : 0);
}
