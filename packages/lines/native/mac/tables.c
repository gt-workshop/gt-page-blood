// What the tables of a font say that CoreText doesn't tell.
#include "faces.h"
#include "../shared/tables.h"
#include <math.h>

static CFDataRef table_of(CTFontRef font, CTFontTableTag tag) { return CTFontCopyTable(font, tag, kCTFontTableOptionNoOptions); }
bool has_table(CTFontRef font, CTFontTableTag tag) {
  CFDataRef data = table_of(font, tag);
  if (data) CFRelease(data);
  return data != NULL;
}

// The bytes of a table. They are there until `data` is released, and there are none if the font hasn't got it.
static Table bytes_of(CFDataRef data) { return (Table){ data ? CFDataGetBytePtr(data) : NULL, data ? (size_t)CFDataGetLength(data) : 0 }; }
static float fixed(Table t, size_t at) { return (float)(int32_t)u32(t, at) / 65536.0f; }

// Whether the letters of a font change along an axis, such as `opsz` for its size. Asking CoreText for the axes takes longer
// than making the font, since it gives their names too.
bool has_axis(CTFontRef font, uint32_t name) {
  CFDataRef data = table_of(font, 'fvar');
  if (!data) return false;
  Table t = { CFDataGetBytePtr(data), (size_t)CFDataGetLength(data) };
  bool has = false;
  for (uint32_t i = 0; i < u16(t, 8); i++) if (u32(t, u16(t, 4) + i * u16(t, 10)) == name) has = true;
  CFRelease(data);
  return has;
}

// The space that a list of `trak` has for a size, in units of the font, as HarfBuzz reads it.
static float space_in(Table t, size_t sizes, uint32_t count, size_t values, float points) {
  if (!count) return 0.0f;
  uint32_t i = 0;
  while (i < count && fixed(t, sizes + 4 * i) < points) i++;
  if (i == count) i--;
  float high = (float)(int16_t)u16(t, values + 2 * i), to = fixed(t, sizes + 4 * i);
  if (!i || to <= points) return high;
  float low = (float)(int16_t)u16(t, values + 2 * i - 2), from = fixed(t, sizes + 4 * i - 4);
  return low + (points - from) / (to - from) * (high - low);
}
// The list for the tracking 0 in the part of the table for lines that go across.
static float normal_space(Table t, float points) {
  size_t part = u16(t, 6);
  uint32_t tracks = u16(t, part), count = u16(t, part + 2);
  size_t sizes = u32(t, part + 4);
  float before = 0.0f, before_at = 0.0f;
  for (uint32_t i = 0; part && i < tracks; i++) {
    size_t entry = part + 8 + 8 * i;
    float at = fixed(t, entry), space = space_in(t, sizes, count, u16(t, entry + 6), points);
    if (at == 0.0f || tracks == 1) return space;
    if (at > 0.0f) return i ? before + (0.0f - before_at) / (at - before_at) * (space - before) : space;
    before = space;
    before_at = at;
  }
  return before;
}

// Chrome asks HarfBuzz for the letters of fonts that want space between them, and CoreText for all others. CoreText adds that
// space by itself to the fonts that look different at each size.
static void read_tracking(Face *face) {
  if (face->zoom != 1 || !has_table(face->font, 'STAT') || has_table(face->font, 'sbix')) return;
  CFDataRef data = table_of(face->font, 'trak');
  if (!data) return;
  float space = normal_space(bytes_of(data), (float)face->points);
  face->is_tracked = true;
  face->tracking = (int32_t)lroundf(space * (float)(face->size * 65536.0) / (float)CTFontGetUnitsPerEm(face->font));
  CFRelease(data);
}

// What a font of ours does for the letters of a script, whose name is given in small letters: 1 if it has digits of equal
// width, 2 if signs can become one, 4 if it has other forms of letters, and 8 if letters stand closer to each other.
// HarfBuzz only moves the letters of Hebrew when the font says something about Hebrew.
uint32_t lines_features(uint64_t file, uint32_t script) {
  CTFontRef font = file ? CTFontCreateWithFontDescriptor((CTFontDescriptorRef)(uintptr_t)file, 16, NULL) : NULL;
  if (!font) return 15;
  CFDataRef shapes = table_of(font, 'GSUB'), places = table_of(font, 'GPOS');
  uint32_t out = features_in(bytes_of(shapes), bytes_of(places), script);
  if (shapes) CFRelease(shapes);
  if (places) CFRelease(places);
  CFRelease(font);
  return out;
}

bool has_place_feature(CTFontRef font, uint32_t name) {
  CFDataRef data = table_of(font, 'GPOS');
  if (!data) return false;
  Table t = bytes_of(data);
  size_t all = u16(t, 6);
  bool has = false;
  for (uint32_t i = 0; all && i < u16(t, all); i++) if (u32(t, all + 2 + 6 * i) == name) has = true;
  CFRelease(data);
  return has;
}

// Whether the first list of an old table of pairs, if it has one, has just pairs, and doesn't look at what is around them.
static bool has_plain_list(CTFontRef font, CTFontTableTag tag) {
  CFDataRef data = table_of(font, tag);
  if (!data) return false;
  Table t = bytes_of(data);
  // The number of its format is the low half of a word, but the high one in the tables that don't come from Apple.
  uint32_t word = tag == 'kerx' ? u16(t, 14) : u16(t, 0) ? u16(t, 12) : u16(t, 8) >> 8;
  CFRelease(data);
  return (word & 0xff) != 1;
}

void read_tables(Face *face) {
  CTFontRef font = face->font;
  bool has_pairs = has_table(font, 'GPOS'), has_old = has_table(font, 'kern') || has_table(font, 'kerx');
  face->has_halves = !has_pairs && (has_table(font, 'kerx') ? has_plain_list(font, 'kerx') : has_plain_list(font, 'kern'));
  face->is_plain = !has_pairs && !has_old && !has_table(font, 'morx');
  read_tracking(face);
}
