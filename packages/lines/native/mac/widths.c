// How far it is from one letter of a text to the next.
#include "text.h"
#include <math.h>
#include <stdlib.h>

bool lines_widths(uint64_t handle, bool is_leftward, const uint8_t *text, size_t size, int32_t *steps, size_t room);

// In a damaged font a width can be too much or no number at all, and C doesn't say whether a program goes on after converting
// those.
static int32_t to_step(double step) { return isnan(step) ? 0 : (int32_t)fmax(INT32_MIN, fmin(step, INT32_MAX)); }
// What HarfBuzz makes of a distance. It cuts the size of the font to 65,536ths of a pixel before it multiplies, and rounds in
// the end. What is lost in calculating here doesn't count.
static int32_t rounded_step(const Face *face, double distance) {
  int64_t units = units_of(face->font), size = (int64_t)(face->size * 65536.0) * 65536 / units;
  double own = distance * face->zoom / face->size * (double)units;
  return to_step(floor(own * (double)size / 65536.0 + 0.500001));
}
// Chrome counts in 65,536ths. It cuts off what is left of a letter's own width, unless HarfBuzz has worked it out.
static int32_t own_step(const Face *face, double own) {
  return face->is_tracked || face->zoom != 1 ? rounded_step(face, own) : to_step((double)((float)own * 65536.0f));
}
// A space, which in some fonts is another one in numbers of equal width.
static int32_t narrow_space(const Face *face) {
  int32_t step = 0;
  lines_widths((uint64_t)(uintptr_t)face, false, (const uint8_t *)" ", 1, &step, 1);
  return step;
}
// The same for our fonts. CoreText adds up all that a font says about two letters before it rounds, and HarfBuzz rounds every
// number of it. That is less than a thousandth of a pixel, but there are many pairs in a line.
static int32_t exact_change(const Face *face, int32_t change, const CGGlyph *glyphs, const CGSize *own, CFIndex i, CFIndex n) {
  CFIndex next = i + 1;
  while (next < n && own[next].width == 0) next++;
  if (next == n) return change;
  int32_t exact = kern_of(face->pairs, face->place, face->size, glyphs[i], glyphs[next]);
  return llabs((int64_t)exact - change) < 64 ? exact : change;
}

// CoreText draws what nobody sees, such as a joiner, as a space that takes no room.
static void leave_out_unseen(const Face *face, const CGGlyph *glyphs, CGSize *own, const CGSize *whole, CFIndex n) {
  for (CFIndex k = 0; k < n; k++) {
    if (whole[k].width == 0 && own[k].width != 0 && glyphs[k] == glyph_of(face->font, ' ')) own[k].width = 0;
  }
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

// Vowels of Malayalam that stand below a consonant. Unlike other such signs, they have a width of their own. HarfBuzz works out
// how close the letters before and behind one stand to each other as if it weren't there, and CoreText doesn't. So CoreText isn't
// asked for them, and here their own width is added.
static void take_low_vowels(const Face *face, Units *units, int32_t *steps) {
  CFIndex n = 0;
  for (CFIndex k = 0; k < units->count; k++) {
    UniChar c = units->units[k], before = n ? units->units[n - 1] : 0;
    bool is_low = (c >= 0xd41 && c <= 0xd44) || c == 0xd62 || c == 0xd63;
    CGGlyph glyph = is_low && before >= 0xd15 && before <= 0xd3a ? glyph_of(face->font, c) : 0;
    if (glyph) {
      steps[units->bytes[k]] = own_step(face, width_of(face->font, glyph));
      continue;
    }
    units->units[n] = c;
    units->bytes[n++] = units->bytes[k];
  }
  units->bytes[n] = units->bytes[units->count];
  units->count = n;
}

// Whether a letter of Malayalam is joined to the next one. However that is written, HarfBuzz doesn't move what comes behind it.
static bool is_joined(const Units *units, CFIndex at) {
  const UniChar joins = 0xd4d;
  return units->units[at] == joins || (at + 1 < units->count && units->units[at + 1] == joins);
}

// Adds something to a step, as far as one can go.
static void add(int32_t *step, int64_t more) {
  int64_t all = *step + more;
  *step = all < INT32_MIN ? INT32_MIN : all > INT32_MAX ? INT32_MAX : (int32_t)all;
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
  leave_out_unseen(face, glyphs, own, whole, n);
  leave_out_accents(run, own, whole, n);
  bool is_leftward = CTRunGetStatus(run) & kCTRunStatusRightToLeft;
  // Glyphs can change places within a syllable, and then all of them belong to where it starts.
  CFIndex first = units->count, last = first;
  // What goes between two letters from the right belongs to the one on the right, which comes next here.
  bool is_late = is_leftward;
  int64_t late = 0;
  for (CFIndex k = 0; k < n; k++) {
    CFIndex i = is_leftward ? k : n - 1 - k;
    if (at[i] < first) first = at[i];
    // What comes or goes between two letters is rounded in every font.
    int32_t rounded = rounded_step(face, whole[i].width - own[i].width);
    int64_t change = rounded && face->pairs ? exact_change(face, rounded, glyphs, own, i, n) : rounded;
    if (face->has_halves && !is_leftward && k) {
      if (is_joined(units, at[i])) change = 0;
      add(&steps[units->bytes[last]], change - (change >> 1));
      change >>= 1;
    }
    last = first;
    if (is_late && own[i].width > 0 && k + 1 < n) {
      int64_t now = late;
      late = change;
      change = now;
    } else if (is_late) {
      change += late;
      late = 0;
    }
    add(&steps[units->bytes[first]], own_step(face, own[i].width) + change);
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

// CoreText shows some signs as colored emoji although the font has them. A single one is as wide as the font says.
static bool set_single(const Face *face, const Units *units, int32_t *steps) {
  CGGlyph glyphs[2] = { 0, 0 };
  bool is_one = units->count == 1 || (units->count == 2 && units->bytes[0] == units->bytes[1]);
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
  Units units;
  if (!read_units(face, text, size, &units)) return false;
  if (face->has_halves) take_low_vowels(face, &units, steps);
  CTLineRef line = line_of(face, &units, is_leftward);
  CFArrayRef runs = CTLineGetGlyphRuns(line);
  bool has_all = true;
  for (CFIndex k = 0; has_all && k < CFArrayGetCount(runs); k++) {
    CTRunRef run = CFArrayGetValueAtIndex(runs, k);
    has_all = is_in(face, run);
    if (has_all) add_run(face, run, &units, steps);
  }
  if (!has_all) has_all = set_single(face, &units, steps);
  if (has_all && units.has_odd_ones) set_odd_ones(face, &units, text, steps);
  CFRelease(line);
  free(units.heap);
  return has_all;
}
