// How far it is from one letter of a text to the next.
#include "faces.h"
#include <math.h>
#include <stdlib.h>

// The text in the units of CoreText, and for each of them its first byte.
typedef struct { UniChar *units; uint32_t *bytes; CFIndex count; bool is_mixed; } Units;

static void read_units(const uint8_t *text, size_t size, Units *out) {
  CFIndex n = 0;
  for (size_t i = 0; i < size;) {
    uint8_t b = text[i];
    int wide = b < 0x80 ? 1 : b < 0xe0 ? 2 : b < 0xf0 ? 3 : 4;
    uint32_t c = wide == 1 ? b : b & (0xff >> (wide + 1));
    for (int k = 1; k < wide && i + (size_t)k < size; k++) c = c << 6 | (text[i + (size_t)k] & 0x3f);
    if (c >= 0x590) out->is_mixed = true;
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
}

// Chrome counts in 65,536ths. It cuts off what is left of a letter's own width, and rounds what comes or goes between two.
static int32_t step_of(double own, double whole) {
  return (int32_t)((float)own * 65536.0f) + (int32_t)lround((whole - own) * 65536.0);
}

// Adds the steps of a run at the first byte of each letter. Glyphs that belong to one letter count together.
static void add_run(const Face *face, CTRunRef run, const Units *units, int32_t *steps) {
  enum { HERE = 256 };
  CFIndex n = CTRunGetGlyphCount(run);
  struct { CGGlyph glyph[HERE]; CGSize own[HERE], whole[HERE]; CFIndex at[HERE]; } here, *room = &here;
  CGGlyph *glyphs = room->glyph;
  CGSize *own = room->own, *whole = room->whole;
  CFIndex *at = room->at;
  void *heap = NULL;
  if (n > HERE) {
    heap = malloc((size_t)n * (sizeof(CGGlyph) + 2 * sizeof(CGSize) + sizeof(CFIndex)));
    if (!heap) return;
    own = heap;
    whole = own + n;
    at = (CFIndex *)(whole + n);
    glyphs = (CGGlyph *)(at + n);
  }
  CTRunGetGlyphs(run, CFRangeMake(0, n), glyphs);
  CTRunGetAdvances(run, CFRangeMake(0, n), whole);
  CTRunGetStringIndices(run, CFRangeMake(0, n), at);
  CTFontGetAdvancesForGlyphs(face->font, kCTFontOrientationHorizontal, glyphs, own, n);
  bool is_leftward = CTRunGetStatus(run) & kCTRunStatusRightToLeft;
  // Glyphs can change places within a syllable, and then all of them belong to where it starts.
  CFIndex first = units->count;
  for (CFIndex k = 0; k < n; k++) {
    CFIndex i = is_leftward ? k : n - 1 - k;
    if (at[i] < first) first = at[i];
    steps[units->bytes[first]] += step_of(own[i].width, whole[i].width);
  }
  free(heap);
}

static bool is_ours(const Face *face, CTRunRef run) {
  CTFontRef font = CFDictionaryGetValue(CTRunGetAttributes(run), kCTFontAttributeName);
  return font == face->font || CFEqual(font, face->font);
}

// Writes for every byte of `text` how far the letter that starts there is from the next one, and 0 elsewhere. Gives whether
// the font has all characters. Otherwise nothing of that counts.
bool lines_widths(uint64_t handle, bool is_leftward, const uint8_t *text, size_t size, int32_t *steps, size_t room) {
  const Face *face = (const Face *)(uintptr_t)handle;
  if (!face || room < size || size > INT32_MAX) return false;
  for (size_t i = 0; i < size; i++) steps[i] = 0;
  if (!size) return true;
  enum { HERE = 1024 };
  UniChar units_here[HERE];
  uint32_t bytes_here[HERE + 1];
  Units units = { units_here, bytes_here, 0, false };
  void *heap = NULL;
  if (size > HERE) {
    heap = malloc((size + 1) * (sizeof(uint32_t) + sizeof(UniChar)));
    if (!heap) return false;
    units.bytes = heap;
    units.units = (UniChar *)(units.bytes + size + 1);
  }
  read_units(text, size, &units);
  CFStringRef string = CFStringCreateWithCharactersNoCopy(NULL, units.units, units.count, kCFAllocatorNull);
  CFDictionaryRef looks = is_leftward ? face->leftward : units.is_mixed ? face->rightward : face->plain;
  CFAttributedStringRef dressed = CFAttributedStringCreate(NULL, string, looks);
  CTLineRef line = CTLineCreateWithAttributedString(dressed);
  CFArrayRef runs = CTLineGetGlyphRuns(line);
  bool has_all = true;
  for (CFIndex k = 0; has_all && k < CFArrayGetCount(runs); k++) {
    CTRunRef run = CFArrayGetValueAtIndex(runs, k);
    has_all = is_ours(face, run);
    if (has_all) add_run(face, run, &units, steps);
  }
  CFRelease(line);
  CFRelease(dressed);
  CFRelease(string);
  free(heap);
  return has_all;
}
