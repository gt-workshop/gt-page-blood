// What a font can do for the letters of a script.
#include "faces.h"
#include <hb-ot.h>

// Whether a table has something about a script, by its own name or by one that stands for it if `exact` isn't asked for, and
// whether that has a feature, if one is named.
static bool has(hb_face_t *font, hb_tag_t table, hb_script_t script, bool exact, hb_tag_t feature) {
  hb_tag_t names[HB_OT_MAX_TAGS_PER_SCRIPT], chosen;
  unsigned count = HB_OT_MAX_TAGS_PER_SCRIPT, at = 0, index;
  hb_ot_tags_from_script_and_language(script, HB_LANGUAGE_INVALID, &count, names, NULL, NULL);
  bool is_named = hb_ot_layout_table_select_script(font, table, count, names, &at, &chosen);
  if (exact && !is_named) return false;
  return !feature || hb_ot_layout_language_find_feature(font, table, at, HB_OT_LAYOUT_DEFAULT_LANGUAGE_INDEX, feature, &index);
}

// What a font of ours does for the letters of a script, whose name is given in small letters: 1 if it has digits of equal
// width, 2 if signs can become one, 4 if it has other forms of letters, and 8 if letters stand closer to each other.
// HarfBuzz only moves the letters of Hebrew when the font says something about Hebrew.
uint32_t lines_features(uint64_t file, uint32_t script) {
  if (!file) return 15;
  hb_face_t *font = ((const Font *)(uintptr_t)file)->tables;
  const hb_tag_t shapes = HB_TAG('G', 'S', 'U', 'B'), places = HB_TAG('G', 'P', 'O', 'S');
  hb_script_t own = hb_script_from_iso15924_tag(script);
  uint32_t out = (has(font, shapes, own, false, HB_TAG('t', 'n', 'u', 'm')) ? 1u : 0u)
    | (has(font, shapes, own, false, HB_TAG('c', 'a', 'l', 't')) ? 2u : 0u) | (has(font, shapes, own, false, HB_TAG('c', 'v', '0', '1')) ? 4u : 0u);
  if (own != HB_SCRIPT_HEBREW || has(font, places, own, true, 0)) out |= 8;
  return out;
}
