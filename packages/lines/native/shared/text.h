// A text in the letters of a font. Linux and Windows measure it in the same way, once the system has found the glyphs.
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "band.h"

static const uint32_t WIDE_SPACE = 0x3000;
static inline bool is_control(uint32_t c) { return c < ' ' || (c >= 0x7f && c < 0xa0); }

// The character at a place as Chrome shows it, and where the next one begins.
uint32_t character_at(const uint8_t *text, size_t size, size_t at, size_t *next);

// A font in one size. What follows is different on each system.
typedef struct Face Face;
double size_of(const Face *face);
// The glyph of a character, or 0, and how wide a glyph is in 65,536ths of a pixel.
uint32_t glyph_of(const Face *face, uint32_t c);
int32_t width_of(const Face *face, uint32_t glyph);
// Whether the wide space of Chinese text, which the font doesn't have, is made from the narrow one: see widths.c.
bool makes_wide_space(const Face *face);
// Draws a glyph in the size `BAND_SIZE`.
void draw(const Face *face, uint32_t glyph, Band *band);
// How wide a sign such as `」` is when the font leaves out the empty half of it, or as it is if the font can't do that.
int32_t halved_width_of(const Face *face, uint32_t c);

// A glyph of a text: where its letters start there, how far it is to the next one, and how far from its place it is drawn.
// The last three are in 65,536ths of a pixel.
typedef struct { uint32_t glyph, at; int32_t step, right, up; } Glyph;
// Gives the glyphs of a text from left to right, in parts, until `look` stops it with `false`. Gives whether it went to the end.
typedef bool (*Look)(void *own, const Glyph *glyphs, size_t count);
bool shape(const Face *face, const uint8_t *text, size_t size, bool is_leftward, Look look, void *own);
