// Gives text to HarfBuzz in the parts that Chrome gives to it.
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

// The script of a character, or one that stands for several.
static hb_script_t script_of(uint32_t c) { return hb_unicode_script(hb_unicode_funcs_get_default(), c); }
static bool is_shared(hb_script_t script) {
  return script == HB_SCRIPT_COMMON || script == HB_SCRIPT_INHERITED || script == HB_SCRIPT_UNKNOWN;
}

static bool shape_part(const Face *face, const uint8_t *text, size_t size, size_t from, size_t to, hb_script_t script, bool is_leftward, Look look, void *own) {
  static hb_buffer_t *buffer;
  if (!buffer) buffer = hb_buffer_create();
  hb_buffer_clear_contents(buffer);
  for (size_t i = from, next; i < to; i = next) {
    uint32_t c = character_at(text, size, i, &next);
    hb_buffer_add(buffer, c, (unsigned)i);
  }
  hb_buffer_set_content_type(buffer, HB_BUFFER_CONTENT_TYPE_UNICODE);
  hb_buffer_set_direction(buffer, is_leftward ? HB_DIRECTION_RTL : HB_DIRECTION_LTR);
  hb_buffer_set_script(buffer, script);
  hb_buffer_set_language(buffer, hb_language_from_string("en", -1));
  hb_shape(face->shapes, buffer, face->features, face->feature_count);
  unsigned count = 0;
  const hb_glyph_info_t *glyphs = hb_buffer_get_glyph_infos(buffer, &count);
  return look(own, glyphs, hb_buffer_get_glyph_positions(buffer, NULL), count);
}

bool shape(const Face *face, const uint8_t *text, size_t size, bool is_leftward, Look look, void *own) {
  // Where a part begins, and its script once a character has said which one it is.
  size_t from = 0;
  hb_script_t script = HB_SCRIPT_COMMON;
  for (size_t i = 0, next; i < size; i = next) {
    hb_script_t here = script_of(character_at(text, size, i, &next));
    if (is_shared(here) || here == script) continue;
    if (!is_shared(script)) {
      if (!shape_part(face, text, size, from, i, script, is_leftward, look, own)) return false;
      from = i;
    }
    script = here;
  }
  return from == size || shape_part(face, text, size, from, size, script, is_leftward, look, own);
}
