#include "tables.h"

// The names that OpenType has for a script, the best one first, as HarfBuzz tries them. Scripts of India have newer ones.
static int names_of(uint32_t script, uint32_t *out) {
  static const uint32_t newer[][2] = {
    { TAG('b', 'e', 'n', 'g'), TAG('b', 'n', 'g', '2') }, { TAG('d', 'e', 'v', 'a'), TAG('d', 'e', 'v', '2') },
    { TAG('g', 'u', 'j', 'r'), TAG('g', 'j', 'r', '2') }, { TAG('g', 'u', 'r', 'u'), TAG('g', 'u', 'r', '2') },
    { TAG('k', 'n', 'd', 'a'), TAG('k', 'n', 'd', '2') }, { TAG('m', 'l', 'y', 'm'), TAG('m', 'l', 'm', '2') },
    { TAG('m', 'y', 'm', 'r'), TAG('m', 'y', 'm', '2') }, { TAG('o', 'r', 'y', 'a'), TAG('o', 'r', 'y', '2') },
    { TAG('t', 'a', 'm', 'l'), TAG('t', 'm', 'l', '2') }, { TAG('t', 'e', 'l', 'u'), TAG('t', 'e', 'l', '2') }
  };
  static const uint32_t others[][2] = {
    { TAG('h', 'i', 'r', 'a'), TAG('k', 'a', 'n', 'a') }, { TAG('l', 'a', 'o', 'o'), TAG('l', 'a', 'o', ' ') },
    { TAG('n', 'k', 'o', 'o'), TAG('n', 'k', 'o', ' ') }, { TAG('v', 'a', 'i', 'i'), TAG('v', 'a', 'i', ' ') },
    { TAG('y', 'i', 'i', 'i'), TAG('y', 'i', ' ', ' ') }
  };
  int count = 0;
  for (size_t i = 0; i < sizeof newer / sizeof *newer; i++) {
    if (newer[i][0] != script) continue;
    // The third kind is that of the Universal Shaping Engine, which Burmese doesn't have.
    if (script != TAG('m', 'y', 'm', 'r')) out[count++] = newer[i][1] + 1;
    out[count++] = newer[i][1];
  }
  for (size_t i = 0; i < sizeof others / sizeof *others; i++) if (others[i][0] == script) script = others[i][1];
  out[count++] = script;
  out[count++] = TAG('D', 'F', 'L', 'T');
  out[count++] = TAG('d', 'f', 'l', 't');
  out[count++] = TAG('l', 'a', 't', 'n');
  return count;
}
// Where a table has the features of a script, or 0. `exact` asks for the script itself and not for what stands for it.
static size_t features_at(Table t, uint32_t script, bool exact) {
  uint32_t names[8] = { script };
  int count = exact ? 1 : names_of(script, names);
  size_t scripts = u16(t, 4);
  for (int k = 0; scripts && k < count; k++) {
    for (uint32_t i = 0; i < u16(t, scripts); i++) {
      if (u32(t, scripts + 2 + 6 * i) != names[k]) continue;
      size_t at = scripts + u16(t, scripts + 6 + 6 * i);
      return u16(t, at) ? at + u16(t, at) : 0;
    }
  }
  return 0;
}
static bool has_feature(Table t, size_t at, uint32_t name) {
  size_t all = u16(t, 6);
  for (uint32_t i = 0; at && i < u16(t, at + 4); i++) if (u32(t, all + 2 + 6 * u16(t, at + 6 + 2 * i)) == name) return true;
  return false;
}

uint32_t features_in(Table shapes, Table places, uint32_t script) {
  size_t at = features_at(shapes, script, false);
  uint32_t out = (has_feature(shapes, at, TAG('t', 'n', 'u', 'm')) ? 1u : 0u) | (has_feature(shapes, at, TAG('c', 'a', 'l', 't')) ? 2u : 0u)
    | (has_feature(shapes, at, TAG('c', 'v', '0', '1')) ? 4u : 0u);
  if (script != TAG('h', 'e', 'b', 'r') || features_at(places, script, true)) out |= 8;
  return out;
}
