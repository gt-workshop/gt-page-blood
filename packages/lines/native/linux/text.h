// A text as HarfBuzz takes it, in the letters of a face.
#include "faces.h"

static const uint32_t WIDE_SPACE = 0x3000;
static inline bool is_control(uint32_t c) { return c < ' ' || (c >= 0x7f && c < 0xa0); }

// The character at a place as Chrome shows it, and where the next one begins.
uint32_t character_at(const uint8_t *text, size_t size, size_t at, size_t *next);

// Divides a text where its script changes, and has HarfBuzz find the glyphs of each part. `look` gets them from left to
// right, the places of their letters in `cluster`, and stops it with `false`. Gives whether it went to the end.
typedef bool (*Look)(void *own, const hb_glyph_info_t *glyphs, const hb_glyph_position_t *steps, unsigned count);
bool shape(const Face *face, const uint8_t *text, size_t size, bool is_leftward, Look look, void *own);
