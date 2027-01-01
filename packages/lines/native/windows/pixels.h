// The pixels of letters, as Chrome would draw them.
#include "faces.h"

// What a letter covers of the pixels around its place on the baseline, 255 for all of one. The left and the upper edge count
// from there, to the right and down.
typedef struct {
  int32_t left, top;
  uint32_t width, height;
  // A number for each pixel. Small letters also have three, for a screen whose pixels have stripes of red, green and blue:
  // they come from left to right. NULL without those. The next letter takes their room again.
  const uint8_t *grey, *stripes;
  // Letters with colors of their own have only this: red, green, blue and how solid it is for each pixel. The colors are
  // multiplied with that.
  const uint8_t *colors;
} Covered;

// Reads the settings of Windows for the next letter again, which somebody may have changed.
void look_again(void);
// What of the color of a text changes its letters, as 12 bits. `color` is 0xRRGGBB.
uint32_t shade_of(uint32_t color);
// Nearly the color that a shade was made from.
Color color_of(uint32_t shade);
// Draws a letter that stands `quarter`s of a pixel to the right of a whole one. `letters` is the face's font, or the same one in
// bold. Gives false when nothing is to be seen.
bool draw_pixels(const Face *face, Letters *letters, uint32_t glyph, uint32_t quarter, uint32_t shade, Covered *out);
// The same for a letter that has colors of its own. Gives false for others too.
bool draw_colored(const Face *face, uint32_t glyph, uint32_t quarter, uint32_t shade, Covered *out);
