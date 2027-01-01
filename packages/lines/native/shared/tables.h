// What the tables of OpenType in a font say about its letters. HarfBuzz answers that by itself, and DirectWrite doesn't.
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// A table as it is in the file, or an empty one if the font hasn't got it.
typedef struct { const uint8_t *bytes; size_t size; } Table;
// Reads a number out of it, and 0 beyond its end.
static inline uint32_t u16(Table t, size_t at) { return at + 2 <= t.size ? (uint32_t)t.bytes[at] << 8 | t.bytes[at + 1] : 0; }
static inline uint32_t u32(Table t, size_t at) { return u16(t, at) << 16 | u16(t, at + 2); }
// The name of a script or a feature as a number, with the first letter in the highest byte.
#define TAG(a, b, c, d) ((uint32_t)(a) << 24 | (uint32_t)(b) << 16 | (uint32_t)(c) << 8 | (uint32_t)(d))

// What a font does for the letters of a script, whose name is given in small letters: see `lines_features`. `shapes` is the
// table GSUB, and `places` is GPOS.
uint32_t features_in(Table shapes, Table places, uint32_t script);
