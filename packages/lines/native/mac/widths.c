// How far it is from one letter of a text to the next.
#include "faces.h"
#include <math.h>
#include <stdlib.h>

bool lines_widths(uint64_t handle, bool is_leftward, const uint8_t *text, size_t size, int32_t *steps, size_t room);

// The text in the units of CoreText, and for each of them its first byte.
typedef struct { UniChar *units; uint32_t *bytes; CFIndex count; bool is_mixed, has_odd_ones; } Units;

static const uint32_t WIDE_SPACE = 0x3000;
static bool is_separator(uint32_t c) { return c == 0x2028 || c == 0x2029; }
static bool is_control(uint32_t c) { return c < ' ' || c >= 0x7f && c < 0xa0; }

static void read_units(const Face *face, const uint8_t *text, size_t size, Units *out) {
  CFIndex n = 0;
  for (size_t i = 0; i < size;) {
    uint8_t b = text[i];
    int wide = b < 0x80 ? 1 : b < 0xe0 ? 2 : b < 0xf0 ? 3 : 4;
    uint32_t c = wide == 1 ? b : b & (0xff >> (wide + 1));
    for (int k = 1; k < wide && i + (size_t)k < size; k++) c = c << 6 | (text[i + (size_t)k] & 0x3f);
    if (c >= 0x590) out->is_mixed = true;
    if (is_control(c) || is_separator(c) || c == WIDE_SPACE && face->makes_wide_space) out->has_odd_ones = true;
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
}

// Chrome counts in 65,536ths. It cuts off what is left of a letter's own width, unless HarfBuzz has worked it out.
static int32_t own_step(const Face *face, double own) {
  bool is_rounded = face->is_tracked || face->zoom != 1;
  return is_rounded ? (int32_t)lround(own * face->zoom * 65536.0) : (int32_t)((float)own * 65536.0f);
}
// A space, which in some fonts is another one in numbers of equal width.
static int32_t narrow_space(const Face *face) {
  int32_t step = 0;
  lines_widths((uint64_t)(uintptr_t)face, false, (const uint8_t *)" ", 1, &step, 1);
  return step;
}
// What comes or goes between two letters is rounded.
static int32_t change_of(const Face *face, double own, double whole) {
  return (int32_t)lround((whole - own) * face->zoom * 65536.0);
}

// CoreText counts from one glyph to the next, and so it has the way from a letter to its accent and back as steps. Chrome
// only has the one from letter to letter. Changes `whole` into that.
static void leave_out_accents(CTRunRef run, const CGSize *own, CGSize *whole, CFIndex n) {
  CFIndex k = 0;
  while (k < n && own[k].width != 0) k++;
  if (k == n) return;
  CGPoint *places = malloc((size_t)n * sizeof(CGPoint));
  if (!places) return;
  CTRunGetPositions(run, CFRangeMake(0, n), places);
  double next = places[n - 1].x + whole[n - 1].width;
  for (k = n - 1; k >= 0; k--) {
    whole[k].width = own[k].width == 0 ? 0 : next - places[k].x;
    if (own[k].width != 0) next = places[k].x;
  }
  free(places);
}

// Vowels of Malayalam that stand below a letter. Unlike other such signs, they have a width of their own.
static bool is_low_vowel(UniChar c) { return c >= 0xd41 && c <= 0xd44; }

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
  leave_out_accents(run, own, whole, n);
  bool is_leftward = CTRunGetStatus(run) & kCTRunStatusRightToLeft;
  // Glyphs can change places within a syllable, and then all of them belong to where it starts.
  CFIndex first = units->count, last = first;
  // What goes between two letters from the right belongs to the one on the right, which comes next here.
  bool is_late = is_leftward;
  int32_t late = 0;
  for (CFIndex k = 0; k < n; k++) {
    CFIndex i = is_leftward ? k : n - 1 - k;
    if (at[i] < first) first = at[i];
    int32_t change = change_of(face, own[i].width, whole[i].width);
    // HarfBuzz doesn't move a letter and the sign below it closer to each other.
    if (is_low_vowel(units->units[at[i]]) || i + 1 < n && is_low_vowel(units->units[at[i + 1]])) change = 0;
    if (face->has_halves && !is_leftward && k) {
      steps[units->bytes[last]] += change - (change >> 1);
      change >>= 1;
    }
    last = first;
    if (is_late && own[i].width > 0 && k + 1 < n) {
      int32_t now = late;
      late = change;
      change = now;
    } else if (is_late) {
      change += late;
      late = 0;
    }
    steps[units->bytes[first]] += own_step(face, own[i].width) + change;
  }
  free(heap);
}

// Some characters are as wide as Chrome has them. CoreText ends a line at a separator and hides control characters, and Chrome
// shows what the font has for them. HarfBuzz makes the wide space of Chinese text from the narrow one, and Chrome takes it
// from another font then. But it only does so if the font's narrow space isn't another one in numbers of equal width.
static void set_odd_ones(const Face *face, const Units *units, const uint8_t *text, int32_t *steps) {
  for (CFIndex k = 0; k < units->count; k++) {
    uint32_t at = units->bytes[k];
    if (is_control(units->units[k])) steps[at] = own_step(face, width_of(face->font, glyph_of(face->font, units->units[k])));
    if (is_separator(units->units[k])) steps[at] = narrow_space(face);
    if (units->units[k] == ' ' && text[at] != ' ') steps[at] = (int32_t)(face->size * 65536.0);
  }
}

static bool is_ours(const Face *face, CTRunRef run) {
  CTFontRef font = CFDictionaryGetValue(CTRunGetAttributes(run), kCTFontAttributeName);
  return font == face->font || CFEqual(font, face->font);
}

// CoreText shows some signs as colored emoji although the font has them. A single one is as wide as the font says.
static bool set_single(const Face *face, const Units *units, int32_t *steps) {
  CGGlyph glyphs[2] = { 0, 0 };
  bool is_one = units->count == 1 || units->count == 2 && units->bytes[0] == units->bytes[1];
  if (!is_one || !CTFontGetGlyphsForCharacters(face->font, units->units, glyphs, units->count)) return false;
  steps[0] = own_step(face, width_of(face->font, glyphs[0]));
  return true;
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
  Units units = { units_here, bytes_here, 0, false, false };
  void *heap = NULL;
  if (size > HERE) {
    heap = malloc((size + 1) * (sizeof(uint32_t) + sizeof(UniChar)));
    if (!heap) return false;
    units.bytes = heap;
    units.units = (UniChar *)(units.bytes + size + 1);
  }
  read_units(face, text, size, &units);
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
  if (!has_all) has_all = set_single(face, &units, steps);
  if (has_all && units.has_odd_ones) set_odd_ones(face, &units, text, steps);
  CFRelease(line);
  CFRelease(dressed);
  CFRelease(string);
  free(heap);
  return has_all;
}
