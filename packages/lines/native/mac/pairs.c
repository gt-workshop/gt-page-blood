#include "pairs.h"
#include <math.h>

static int s16(Table t, size_t at) { return (int16_t)u16(t, at); }
static int s8(Table t, size_t at) { return at < t.size ? (int8_t)t.bytes[at] : 0; }
static float fixed(Table t, size_t at) { return (float)(int32_t)u32(t, at) / 65536.0f; }
static float part(Table t, size_t at) { return (float)s16(t, at) / 16384.0f; }

// How many units of a font are as long as its size. HarfBuzz takes 1,000 when a damaged font says something that can't be.
uint32_t units_of(CTFontRef font) {
  uint32_t units = CTFontGetUnitsPerEm(font);
  return units >= 16 && units <= 16384 ? units : 1000;
}

// The font's file is read once, and what is found here stays until the program ends.
static Table kept(CTFontRef font, CTFontTableTag tag) {
  CFDataRef data = CTFontCopyTable(font, tag, kCTFontTableOptionNoOptions);
  return (Table){ data ? CFDataGetBytePtr(data) : NULL, data ? (size_t)CFDataGetLength(data) : 0 };
}
Pairs read_pairs(CTFontRef font) {
  Pairs pairs = {
    .places = kept(font, 'GPOS'), .kinds = kept(font, 'GDEF'), .axes = kept(font, 'fvar'), .map = kept(font, 'avar'),
    .units = units_of(font)
  };
  Table t = pairs.places;
  size_t features = u16(t, 6), lists = u16(t, 8);
  // Our fonts have the same pairs for all scripts.
  for (uint32_t i = 0; features && !pairs.count && i < u16(t, features); i++) {
    if (u32(t, features + 2 + 6 * i) != 'kern') continue;
    size_t at = features + u16(t, features + 6 + 6 * i);
    for (uint32_t k = 0; k < u16(t, at + 2) && pairs.count < 4; k++) {
      pairs.lists[pairs.count++] = lists + u16(t, lists + 2 + 2 * u16(t, at + 4 + 2 * k));
    }
  }
  return pairs;
}

int weight_in(const Pairs *pairs, uint32_t weight) {
  Table t = pairs->axes, map = pairs->map;
  size_t axis = u16(t, 4);
  float least = fixed(t, axis + 4), normal = fixed(t, axis + 8), most = fixed(t, axis + 12);
  float wanted = fminf(fmaxf((float)weight, least), most);
  if (wanted == normal) return 0;
  float at = (wanted - normal) / (wanted < normal ? normal - least : most - normal);
  at = roundf(at * 65536.0f) / 65536.0f;
  // The font says how heavy some weights really are. What is between two of them is worked out.
  for (uint32_t i = 1; i < u16(map, 8); i++) {
    size_t low = 6 + 4 * i, high = low + 4;
    if (at > part(map, high)) continue;
    float from = part(map, low), to = part(map, low + 2);
    at = to + (part(map, high + 2) - to) * (at - from) / (part(map, high) - from);
    break;
  }
  // Only a damaged font gets any further than its least and its greatest weight.
  return ((int)roundf(fmaxf(-1.0f, fminf(at, 1.0f)) * 65536.0f) + 2) >> 2;
}

// Which one in a list of glyphs a glyph is, or -1.
static int number_in(Table t, size_t at, uint32_t glyph) {
  bool has_ranges = u16(t, at) == 2;
  size_t width = has_ranges ? 6 : 2, last = has_ranges ? 2 : 0;
  uint32_t from = 0, to = u16(t, at + 2);
  while (from < to) {
    uint32_t middle = (from + to) / 2;
    size_t here = at + 4 + width * middle;
    if (glyph < u16(t, here)) to = middle;
    else if (glyph > u16(t, here + last)) from = middle + 1;
    else return (int)(has_ranges ? u16(t, here + 4) + glyph - u16(t, here) : middle);
  }
  return -1;
}
// To which group of glyphs a glyph belongs. 0 is the group of all that are in no other.
static uint32_t group_of(Table t, size_t at, uint32_t glyph) {
  if (u16(t, at) == 1) {
    uint32_t first = u16(t, at + 2);
    return glyph >= first && glyph < first + u16(t, at + 4) ? u16(t, at + 6 + 2 * (glyph - first)) : 0;
  }
  uint32_t from = 0, to = u16(t, at + 2);
  while (from < to) {
    uint32_t middle = (from + to) / 2;
    size_t here = at + 4 + 6 * middle;
    if (glyph < u16(t, here)) to = middle;
    else if (glyph > u16(t, here + 2)) from = middle + 1;
    else return u16(t, here + 4);
  }
  return 0;
}

// By how much a number of the font is greater in a weight. GDEF has these in tables, and each row of one says it for some
// ranges of weights.
static float change_in(Table t, uint32_t table, uint32_t row, int weight) {
  size_t all = u16(t, 2) >= 3 ? u32(t, 14) : 0;
  if (!all || table >= u16(t, all + 6)) return 0;
  size_t ranges = all + u32(t, all + 2), at = all + u32(t, all + 8 + 4 * table);
  uint32_t wide = u16(t, at + 2), count = u16(t, at + 4);
  // None of our fonts has numbers that are longer than two bytes.
  if (row >= u16(t, at) || wide > count) return 0;
  size_t numbers = at + 6 + 2 * count + row * (size_t)(wide + count);
  float sum = 0;
  for (uint32_t i = 0; i < count; i++) {
    size_t range = ranges + 4 + 6 * u16(t, at + 6 + 2 * i);
    int start = s16(t, range), peak = s16(t, range + 2), end = s16(t, range + 4);
    float most = (float)(i < wide ? s16(t, numbers + 2 * i) : s8(t, numbers + wide + i));
    if (weight == peak) sum += most;
    else if (weight > start && weight < peak) sum += (float)(weight - start) / (float)(peak - start) * most;
    else if (weight > peak && weight < end) sum += (float)(end - weight) / (float)(end - peak) * most;
  }
  return sum;
}

// How long the numbers of a pair are in bytes. Each bit of `kinds` stands for one of them.
static size_t length_of(uint32_t kinds) { return 2 * (size_t)__builtin_popcount(kinds & 0xff); }
// How much further the next glyph is by what a pair says at `at`. What changes with the weight is found from `base`.
static int64_t step_at(const Pairs *pairs, size_t base, size_t at, uint32_t kinds, int weight, int32_t scale) {
  Table t = pairs->places;
  int64_t by = kinds & 4 ? (int64_t)s16(t, at + length_of(kinds & 3)) * ((int64_t)scale * 65536 / pairs->units) : 0;
  int64_t step = (by + 32768) >> 16;
  size_t more = kinds & 64 ? u16(t, at + length_of(kinds & 63)) : 0;
  if (!more || !weight || u16(t, base + more + 4) != 0x8000) return step;
  float change = change_in(pairs->kinds, u16(t, base + more), u16(t, base + more + 2), weight);
  return step + llroundf(change * ((float)scale / (float)pairs->units));
}

// Looks for a pair in one part of a list. Gives whether nothing behind that part counts any more.
static bool find_in(const Pairs *pairs, size_t at, int weight, int32_t scale, uint32_t first, uint32_t second, int64_t *sum) {
  Table t = pairs->places;
  int number = number_in(t, at + u16(t, at + 2), first);
  if (number < 0) return false;
  uint32_t kinds = u16(t, at + 4);
  size_t width = length_of(kinds) + length_of(u16(t, at + 6));
  if (u16(t, at) == 2) {
    uint32_t own = group_of(t, at + u16(t, at + 8), first), other = group_of(t, at + u16(t, at + 10), second);
    *sum += step_at(pairs, at, at + 16 + width * (own * u16(t, at + 14) + other), kinds, weight, scale);
    return true;
  }
  size_t set = at + u16(t, at + 10 + 2 * (size_t)number);
  uint32_t from = 0, to = u16(t, set);
  while (from < to) {
    uint32_t middle = (from + to) / 2;
    size_t here = set + 2 + (2 + width) * middle;
    if (second < u16(t, here)) to = middle;
    else if (second > u16(t, here)) from = middle + 1;
    else {
      *sum += step_at(pairs, set, here + 2, kinds, weight, scale);
      return true;
    }
  }
  return false;
}
int32_t kern_of(const Pairs *pairs, int weight, double size, CGGlyph first, CGGlyph second) {
  Table t = pairs->places;
  int32_t scale = (int32_t)((float)size * 65536.0f);
  int64_t sum = 0;
  for (int i = 0; i < pairs->count; i++) {
    size_t list = pairs->lists[i];
    for (uint32_t k = 0; k < u16(t, list + 4); k++) {
      size_t at = list + u16(t, list + 6 + 2 * k);
      // A part that is far away.
      if (u16(t, list) == 9) at += u32(t, at + 4);
      if (find_in(pairs, at, weight, scale, first, second, &sum)) break;
    }
  }
  return (int32_t)sum;
}
