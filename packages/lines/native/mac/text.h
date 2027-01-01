// A text as CoreText takes it, in the letters of a face.
#include "faces.h"

// The text in the units of CoreText, and for each of them its first byte.
typedef struct {
  UniChar *units;
  uint32_t *bytes;
  CFIndex count;
  // Whether some of it may be written from the right, and whether it has characters that Chrome shows in its own way.
  bool is_mixed, has_odd_ones;
  void *heap;
  UniChar units_here[1024];
  uint32_t bytes_here[1025];
} Units;

static const uint32_t WIDE_SPACE = 0x3000;
static inline bool is_separator(uint32_t c) { return c == 0x2028 || c == 0x2029; }
static inline bool is_control(uint32_t c) { return c < ' ' || (c >= 0x7f && c < 0xa0); }

// Reads a text. What it gives is freed with `free(out->heap)`. Gives false when there is no memory.
bool read_units(const Face *face, const uint8_t *text, size_t size, Units *out);
// Its letters in one line, and whether a part of that line is in the font of the face.
CTLineRef line_of(const Face *face, const Units *units, bool is_leftward);
bool is_in(const Face *face, CTRunRef run);
