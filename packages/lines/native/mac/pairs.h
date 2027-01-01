// How close two letters of our fonts stand to each other, worked out from the tables of the font as HarfBuzz does.
#pragma once
#include "../shared/tables.h"
#include <CoreText/CoreText.h>

typedef struct {
  // The tables GPOS, GDEF, `fvar` and `avar`, and how many units of the font are as long as its size.
  Table places, kinds, axes, map;
  uint32_t units;
  // Where GPOS has lists of pairs. Each of them can move a letter.
  size_t lists[4];
  int count;
} Pairs;

uint32_t units_of(CTFontRef font);
Pairs read_pairs(CTFontRef font);
// A weight as the tables count it: 0 is the font's normal one, -16,384 the least and 16,384 the greatest.
int weight_in(const Pairs *pairs, uint32_t weight);
// How much further it is from a glyph to the next one, in 65,536ths of a pixel.
int32_t kern_of(const Pairs *pairs, int weight, double size, CGGlyph first, CGGlyph second);
