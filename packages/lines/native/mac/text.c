// Puts text into the form that CoreText wants.
#include "text.h"
#include <stdlib.h>

bool read_units(const Face *face, const uint8_t *text, size_t size, Units *out) {
  out->units = out->units_here;
  out->bytes = out->bytes_here;
  out->heap = NULL;
  out->is_mixed = out->has_odd_ones = false;
  if (size > sizeof out->units_here / sizeof *out->units_here) {
    out->heap = malloc((size + 1) * (sizeof(uint32_t) + sizeof(UniChar)));
    if (!out->heap) return false;
    out->bytes = out->heap;
    out->units = (UniChar *)(out->bytes + size + 1);
  }
  CFIndex n = 0;
  for (size_t i = 0; i < size;) {
    uint8_t b = text[i];
    int wide = b < 0x80 ? 1 : b < 0xe0 ? 2 : b < 0xf0 ? 3 : 4;
    uint32_t c = wide == 1 ? b : b & (0xff >> (wide + 1));
    for (int k = 1; k < wide && i + (size_t)k < size; k++) c = c << 6 | (text[i + (size_t)k] & 0x3f);
    if (c >= 0x590) out->is_mixed = true;
    if (is_control(c) || is_separator(c) || (c == WIDE_SPACE && face->makes_wide_space)) out->has_odd_ones = true;
    if (c == WIDE_SPACE && face->makes_wide_space) c = ' ';
    out->bytes[n] = (uint32_t)i;
    if (c >= 0x10000) {
      out->units[n++] = (UniChar)(0xd7c0 + (c >> 10));
      out->bytes[n] = (uint32_t)i;
      out->units[n++] = (UniChar)(0xdc00 | (c & 0x3ff));
    } else {
      out->units[n++] = (UniChar)c;
    }
    i += (size_t)wide;
  }
  out->bytes[n] = (uint32_t)size;
  out->count = n;
  return true;
}

CTLineRef line_of(const Face *face, const Units *units, bool is_leftward) {
  CFStringRef string = CFStringCreateWithCharactersNoCopy(NULL, units->units, units->count, kCFAllocatorNull);
  CFDictionaryRef looks = is_leftward ? face->leftward : units->is_mixed ? face->rightward : face->plain;
  CFAttributedStringRef dressed = CFAttributedStringCreate(NULL, string, looks);
  CTLineRef line = CTLineCreateWithAttributedString(dressed);
  CFRelease(dressed);
  CFRelease(string);
  return line;
}

bool is_in(const Face *face, CTRunRef run) {
  CTFontRef font = CFDictionaryGetValue(CTRunGetAttributes(run), kCTFontAttributeName);
  return font == face->font || CFEqual(font, face->font);
}
