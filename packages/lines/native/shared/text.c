#include "text.h"

// The signs for a new line and a new paragraph are shown as a space.
static uint32_t shown(uint32_t c) { return c == 0x2028 || c == 0x2029 ? ' ' : c; }

uint32_t character_at(const uint8_t *text, size_t size, size_t at, size_t *next) {
  uint8_t b = text[at];
  size_t wide = b < 0x80 ? 1 : b < 0xe0 ? 2 : b < 0xf0 ? 3 : 4;
  uint32_t c = wide == 1 ? b : b & (0xffu >> (wide + 1));
  for (size_t k = 1; k < wide && at + k < size; k++) c = c << 6 | (text[at + k] & 0x3f);
  *next = at + wide < size ? at + wide : size;
  return shown(c);
}
