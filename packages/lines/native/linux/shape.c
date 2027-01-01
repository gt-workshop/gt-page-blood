// Gives text to HarfBuzz in the parts that Chrome gives to it, and glyphs to FreeType.
#include "faces.h"
#include <stdlib.h>
#include FT_OUTLINE_H

// The script of a character, or one that stands for several.
static hb_script_t script_of(uint32_t c) { return hb_unicode_script(hb_unicode_funcs_get_default(), c); }
static bool is_shared(hb_script_t script) {
  return script == HB_SCRIPT_COMMON || script == HB_SCRIPT_INHERITED || script == HB_SCRIPT_UNKNOWN;
}

// Room for so many glyphs, which the next text uses again.
static Glyph *room_for(unsigned count) {
  static Glyph *room;
  static unsigned size;
  if (count <= size) return room;
  Glyph *more = realloc(room, count * 2 * sizeof(Glyph));
  if (!more) return NULL;
  size = count * 2;
  return room = more;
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
  const hb_glyph_info_t *infos = hb_buffer_get_glyph_infos(buffer, &count);
  const hb_glyph_position_t *places = hb_buffer_get_glyph_positions(buffer, NULL);
  Glyph *glyphs = room_for(count);
  if (!glyphs) return false;
  for (unsigned i = 0; i < count; i++)
    glyphs[i] = (Glyph){ infos[i].codepoint, infos[i].cluster, places[i].x_advance, places[i].x_offset, places[i].y_offset };
  return look(own, glyphs, count);
}

// A part of a text in one script. Signs that stand in many scripts are in that of the letters before them, or behind them at the
// start. Without any letter it is HB_SCRIPT_COMMON.
typedef struct { size_t from, to; hb_script_t script; } Part;
// Finds the parts in their order. The next text takes their room again.
static size_t parts_of(const uint8_t *text, size_t size, const Part **out) {
  static Part *parts;
  static size_t room;
  size_t count = 0;
  for (size_t i = 0, next; i < size; i = next) {
    hb_script_t script = script_of(character_at(text, size, i, &next));
    if (is_shared(script)) script = HB_SCRIPT_COMMON;
    Part *last = count ? &parts[count - 1] : NULL;
    if (last && (script == HB_SCRIPT_COMMON || last->script == HB_SCRIPT_COMMON || last->script == script)) {
      last->to = next;
      if (script != HB_SCRIPT_COMMON) last->script = script;
      continue;
    }
    if (count == room) {
      Part *more = realloc(parts, (room * 2 + 16) * sizeof(Part));
      if (!more) return 0;
      parts = more;
      room = room * 2 + 16;
    }
    parts[count++] = (Part){ i, next, script };
  }
  *out = parts;
  return count;
}

bool shape(const Face *face, const uint8_t *text, size_t size, bool is_leftward, Look look, void *own) {
  const Part *parts;
  size_t count = parts_of(text, size, &parts);
  // From left to right, a text that is written from the right begins with its last part.
  for (size_t k = 0; k < count; k++) {
    const Part *p = &parts[is_leftward ? count - 1 - k : k];
    if (!shape_part(face, text, size, p->from, p->to, p->script, is_leftward, look, own)) return false;
  }
  return !size || count;
}

int32_t halved_width_of(const Face *face, uint32_t c) {
  const hb_feature_t halved = { HB_TAG('h', 'a', 'l', 't'), 1, HB_FEATURE_GLOBAL_START, HB_FEATURE_GLOBAL_END };
  hb_buffer_t *buffer = hb_buffer_create();
  hb_buffer_add_utf32(buffer, &c, 1, 0, 1);
  hb_buffer_set_direction(buffer, HB_DIRECTION_LTR);
  hb_buffer_set_script(buffer, HB_SCRIPT_HAN);
  hb_shape(face->shapes, buffer, &halved, 1);
  int32_t width = hb_buffer_get_glyph_positions(buffer, NULL)->x_advance;
  hb_buffer_destroy(buffer);
  return width;
}

// A glyph in units of the font, and what makes them those of a band.
typedef struct { Band *band; double scale; } Outline;
static BandPoint place_of(const Outline *o, const FT_Vector *p) { return (BandPoint){ (double)p->x * o->scale, -(double)p->y * o->scale }; }

static int move_to(const FT_Vector *to, void *own) {
  Outline *o = own;
  band_move(o->band, place_of(o, to));
  return 0;
}
static int line_to(const FT_Vector *to, void *own) {
  Outline *o = own;
  BandPoint p = place_of(o, to);
  return band_line(o->band, &p, 1), 0;
}
static int conic_to(const FT_Vector *by, const FT_Vector *to, void *own) {
  Outline *o = own;
  BandPoint p[] = { place_of(o, by), place_of(o, to) };
  return band_line(o->band, p, 2), 0;
}
static int cubic_to(const FT_Vector *a, const FT_Vector *b, const FT_Vector *to, void *own) {
  Outline *o = own;
  BandPoint p[] = { place_of(o, a), place_of(o, b), place_of(o, to) };
  return band_line(o->band, p, 3), 0;
}
static const FT_Outline_Funcs WAYS = { move_to, line_to, conic_to, cubic_to, 0, 0 };

void draw(const Face *face, uint32_t glyph, Band *band) {
  FT_Face letters = face->font->letters;
  Outline o = { .band = band, .scale = BAND_SIZE / letters->units_per_EM };
  // FreeType closes every part with a line by itself.
  if (!FT_Load_Glyph(letters, glyph, FT_LOAD_NO_SCALE) && letters->glyph->format == FT_GLYPH_FORMAT_OUTLINE)
    FT_Outline_Decompose(&letters->glyph->outline, &WAYS, &o);
}
