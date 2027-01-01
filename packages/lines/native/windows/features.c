#include "faces.h"

// What a font does for the letters of a script, whose name is given in small letters: 1 if it has digits of equal
// width, 2 if signs can become one, 4 if it has other forms of letters, and 8 if letters stand closer to each other.
// HarfBuzz only moves the letters of Hebrew when the font says something about Hebrew.
uint32_t features_of(Letters *letters, uint32_t script) {
  if (!letters) return 15;
  Held shapes = hold_table(letters, NAME('G', 'S', 'U', 'B')), places = hold_table(letters, NAME('G', 'P', 'O', 'S'));
  uint32_t out = features_in(shapes.table, places.table, script);
  let_go(letters, shapes);
  let_go(letters, places);
  return out;
}
uint32_t lines_features(uint64_t file, uint32_t script) { return features_of((Letters *)(uintptr_t)file, script); }
