// A font as CoreText has it: one file or one font of the system, in one weight and one size.
#include "pairs.h"
#include <CoreText/CoreText.h>
#include <stdbool.h>
#include <stdint.h>

typedef struct Face {
  CTFontRef font;
  // What the system gave for it, if it is one of the system's fonts.
  CTFontRef given;
  // The same font in the size in which its outlines are looked at, once somebody has asked for them: see crossings.c.
  CTFontRef outlines;
  // How text is given to CoreText: as it is, and with every letter from left to right or from right to left.
  CFDictionaryRef plain, rightward, leftward;
  // How large it is in pixels of the screen and in those of CSS.
  double size, points;
  // By how much everything that `font` says is multiplied. That is 1 but for fonts whose letters look different at each size:
  // Chrome takes the letters for the size in CSS, and enlarges them.
  double zoom;
  uint32_t weight;
  // What the tables of one of our fonts say about pairs of letters, and its weight as they count it.
  const Pairs *pairs;
  int place;
  bool is_italic, has_no_kerning, has_no_ligatures;
  // What Chrome adds behind every letter because the font asks for it, in 65,536ths of a pixel, and whether it asks.
  int32_t tracking;
  bool is_tracked;
  // Whether no letter changes another one, and whether half of a change goes to the second letter of a pair. HarfBuzz does
  // that when the pairs are in a plain list of an old table.
  bool is_plain, has_halves;
  // Whether the wide space of Chinese text, which the font doesn't have, is made from another one: see widths.c.
  bool makes_wide_space;
  // Whether the letters are made bold or slanted, because there is no such font. It doesn't change how wide they are.
  bool is_thickened, is_leaned;
  // The fonts that were found for characters that this one doesn't have.
  struct Face *others;
  struct Face *next;
  // The one that was found for the first Chinese character.
  struct Face *ideographs;
} Face;

Face *face_of(CTFontRef font, const Face *like);
// The same font without signs that stand for several letters.
CTFontRef without_ligatures(CTFontRef font);
// The same font with a feature that isn't on by itself.
CTFontRef with_feature(CTFontRef font, const char *name);
// The glyph of a character, or 0, and how wide a glyph is.
CGGlyph glyph_of(CTFontRef font, UniChar c);
double width_of(CTFontRef font, CGGlyph glyph);
bool has_table(CTFontRef font, CTFontTableTag tag);
bool has_axis(CTFontRef font, uint32_t name);
// Whether the font has a feature with this name that moves letters.
bool has_place_feature(CTFontRef font, uint32_t name);
// Finds out about the tables of a new one.
void read_tables(Face *face);
