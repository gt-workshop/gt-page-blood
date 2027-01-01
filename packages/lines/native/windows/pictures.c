// Which fonts have pictures of their letters for a size, as Skia finds that out in SkScalerContext_win_dw.cpp. Old fonts for
// Chinese, Japanese and Korean have some, and so has Cambria Math.
#include "faces.h"

enum { VERSION = 0x20000, MOST = 1024, ONLY_FITTED = 1 };
typedef struct { uint32_t from, to; } Sizes;

// A font can ask for letters that are only fitted to the pixels in some sizes, and a picture for one of them speaks for all.
static Sizes sizes_like(Table fitting, uint32_t size) {
  uint32_t from = 0;
  for (uint32_t i = 0; u16(fitting, 0) < 2 && i < u16(fitting, 2); i++) {
    uint32_t to = u16(fitting, 4 + 4 * i);
    if (from <= size && size <= to) return u16(fitting, 6 + 4 * i) == ONLY_FITTED ? (Sizes){ from, to } : (Sizes){ size, size };
    from = to + 1;
  }
  return (Sizes){ size, size };
}
static bool is_among(const uint8_t *across, Sizes sizes) { return across[0] == across[1] && sizes.from <= across[0] && across[0] <= sizes.to; }
// The list of sizes for which there are pictures.
static bool has_drawn(Table places, Sizes sizes) {
  enum { ENTRY = 48, FIRST = 40, LAST = 42, ACROSS = 44 };
  uint32_t count = u32(places, 4);
  if (u32(places, 0) != VERSION || count > MOST || places.size < 8 + ENTRY * (size_t)count) return false;
  for (uint32_t i = 0; i < count; i++) {
    const uint8_t *at = places.bytes + 8 + ENTRY * i;
    // Skia reads these two numbers with their bytes the wrong way round.
    if (is_among(at + ACROSS, sizes) && (at[LAST] | at[LAST + 1] << 8) >= (at[FIRST] | at[FIRST + 1] << 8) + 3) return true;
  }
  return false;
}
// The list of those that are made from pictures of another size.
static bool has_scaled(Table scales, Sizes sizes) {
  enum { ENTRY = 28, ACROSS = 24 };
  uint32_t count = u32(scales, 4);
  if (u32(scales, 0) != VERSION || count > MOST || scales.size < 8 + ENTRY * (size_t)count) return false;
  for (uint32_t i = 0; i < count; i++) if (is_among(scales.bytes + 8 + ENTRY * i + ACROSS, sizes)) return true;
  return false;
}

// These two also have some for Latin letters, which would stand unevenly. Chrome takes none from them: see its
// bitmap_glyphs_block_list.cc.
static bool is_avoided(Letters *letters) {
  Names *names = NULL;
  WCHAR name[32] = L"";
  if (SUCCEEDED(letters->table->GetFamilyNames(letters, &names)) && names) names->table->GetString(names, 0, name, 32);
  RELEASE(names);
  return !wcscmp(name, L"Calibri") || !wcscmp(name, L"Courier New");
}

bool has_pictures(Letters *letters, double size) {
  if (has_table(letters, NAME('C', 'B', 'D', 'T'))) return false;
  Held fitting = hold_table(letters, NAME('g', 'a', 's', 'p')), places = hold_table(letters, NAME('E', 'B', 'L', 'C'));
  Held scales = hold_table(letters, NAME('E', 'B', 'S', 'C'));
  const Sizes sizes = sizes_like(fitting.table, (uint32_t)size);
  bool has = has_drawn(places.table, sizes) || has_scaled(scales.table, sizes);
  let_go(letters, fitting);
  let_go(letters, places);
  let_go(letters, scales);
  return has && !is_avoided(letters);
}
