// A text in the form in which DirectWrite asks for it, and the parts of it that are in one script.
#include "dwrite.h"
#include <stdbool.h>

// It doesn't keep the text. `units` are those of UTF-16.
typedef struct { Source source; const WCHAR *units; uint32_t count; } Given;
Given give(const WCHAR *units, uint32_t count);

typedef struct { uint32_t from, to; Script script; } Part;
// Finds the parts of a text in one script, in their order. Signs that stand in many scripts are in that of the letters before
// them. Gives how many there are, and the next text takes their room again.
size_t parts_of(const WCHAR *units, uint32_t count, const Part **out);
// The name of a script in ISO 15924, as `NAME` writes it.
uint32_t name_of_script(Script script);
// The script whose rules a part of a text follows: HarfBuzz takes those for Latin letters for a text without any letters, and
// DirectWrite would take none.
Script rules_for(Script script);
// Whether a character is a letter that is written from the right.
bool is_leftward(uint32_t c);

// Writes a character, and gives how many units it takes.
static inline uint32_t write_character(uint32_t c, WCHAR *out) {
  if (c < 0x10000) return out[0] = (WCHAR)c, 1;
  out[0] = (WCHAR)(0xd7c0 + (c >> 10));
  out[1] = (WCHAR)(0xdc00 | (c & 0x3ff));
  return 2;
}
