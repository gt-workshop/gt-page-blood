// Opens fonts and tells their measures.
#include "faces.h"
#include <hb-ft.h>
#include <hb-ot.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include FT_MULTIPLE_MASTERS_H

static FT_Library library(void) {
  static FT_Library one;
  if (!one) FT_Init_FreeType(&one);
  return one;
}
static Font *fonts;

// What HarfBuzz reads in a file. All weights and named styles of a font share it.
static hb_face_t *tables_of(const char *path, int index, FT_Face letters) {
  int plain = index & 0xffff;
  for (Font *f = fonts; f; f = f->next) if ((f->index & 0xffff) == plain && !strcmp(f->path, path)) return hb_face_reference(f->tables);
  hb_face_t *tables = hb_ft_face_create_referenced(letters);
  hb_face_set_index(tables, (unsigned)plain);
  return tables;
}
// Gives what HarfBuzz says about a font the weight or the named style of that, if it has several.
static void set_style(hb_font_t *measures, const Font *font) {
  hb_variation_t weight = { HB_TAG('w', 'g', 'h', 't'), (float)font->weight };
  if (font->weight) hb_font_set_variations(measures, &weight, 1);
  else if (font->index >> 16) hb_font_set_var_named_instance(measures, (unsigned)(font->index >> 16) - 1);
}
static Font *open_font(const char *path, int index, uint32_t weight) {
  FT_Face letters;
  if (!library() || FT_New_Face(library(), path, index, &letters)) return NULL;
  Font *font = calloc(1, sizeof(Font));
  bool is_pictures = !FT_IS_SCALABLE(letters) && FT_HAS_FIXED_SIZES(letters);
  if (!font || !(FT_IS_SCALABLE(letters) || is_pictures) || !(font->path = strdup(path))) return FT_Done_Face(letters), free(font), NULL;
  font->is_pictures = is_pictures;
  font->index = index;
  font->weight = weight;
  font->letters = letters;
  font->tables = tables_of(path, index, letters);
  font->units = hb_font_create(font->tables);
  set_style(font->units, font);
  font->next = fonts;
  return fonts = font;
}
Font *font_at(const char *path, int index) {
  for (Font *f = fonts; f; f = f->next) if (!f->weight && f->index == index && !strcmp(f->path, path)) return f;
  return open_font(path, index, 0);
}

// Gives the outlines of a font the weight that its widths have.
static void set_weight(Font *font) {
  hb_ot_var_axis_info_t axes[16];
  FT_Fixed places[16];
  unsigned count = 16;
  hb_ot_var_get_axis_infos(font->tables, 0, &count, axes);
  for (unsigned i = 0; i < count; i++) places[i] = (FT_Fixed)((axes[i].tag == HB_TAG('w', 'g', 'h', 't') ? (float)font->weight : axes[i].default_value) * 65536.0f);
  FT_Set_Var_Design_Coordinates(font->letters, count, places);
}
Font *font_in(Font *font, uint32_t weight) {
  hb_ot_var_axis_info_t axis;
  if (!hb_ot_var_find_axis_info(font->tables, HB_TAG('w', 'g', 'h', 't'), &axis)) return font;
  for (Font *f = fonts; f; f = f->next) if (f->weight == weight && f->index == font->index && !strcmp(f->path, font->path)) return f;
  Font *other = open_font(font->path, font->index, weight);
  if (other) set_weight(other);
  return other;
}

// Pictures exist in a few sizes. Skia takes the smallest one that is large enough, or else the largest, and scales it.
static int picture_size(FT_Face letters, double size) {
  int best = 0;
  for (int i = 1; i < letters->num_fixed_sizes; i++) {
    FT_Pos here = letters->available_sizes[i].y_ppem, last = letters->available_sizes[best].y_ppem;
    if (last < size * 64.0 ? here > last : here >= size * 64.0 && here < last) best = i;
  }
  return best;
}
static int32_t picture_width(const Face *face, uint32_t glyph) {
  FT_Face letters = face->font->letters;
  if (FT_Select_Size(letters, picture_size(letters, face->size)) || FT_Load_Glyph(letters, glyph, FT_LOAD_COLOR | FT_LOAD_BITMAP_METRICS_ONLY)) return 0;
  float scale = (float)face->size / (float)letters->size->metrics.x_ppem;
  return (int32_t)(scale * ((float)letters->glyph->advance.x / 64.0f) * 65536.0f);
}

// Chrome takes what FreeType says at a resolution of 64ths of a pixel for the size, and 65,536ths for the width.
static hb_position_t step_of(hb_font_t *font, void *face, hb_codepoint_t glyph, void *none) {
  (void)font, (void)none;
  return width_of(face, glyph);
}
int32_t width_of(const Face *face, uint32_t glyph) {
  if (face->font->is_pictures) return picture_width(face, glyph);
  return (int32_t)(float)FT_MulDiv(hb_font_get_glyph_h_advance(face->font->units, glyph), face->scale, 64);
}
double size_of(const Face *face) { return face->size; }
bool makes_wide_space(const Face *face) { return face->has_wide_space; }
uint32_t glyph_of(const Face *face, uint32_t c) {
  hb_codepoint_t glyph = 0;
  hb_font_get_nominal_glyph(face->measures, c, &glyph);
  return glyph;
}

static hb_font_t *measures_of(const Font *font, const Face *face) {
  hb_font_t *measures = hb_font_create(font->tables);
  int whole = (int)(face->size * 65536.0);
  hb_font_set_scale(measures, whole, whole);
  hb_font_set_ptem(measures, (float)face->points);
  set_style(measures, font);
  return measures;
}
static hb_font_t *shapes_of(Face *face) {
  static hb_font_funcs_t *ways;
  if (!ways) {
    ways = hb_font_funcs_create();
    hb_font_funcs_set_glyph_h_advance_func(ways, step_of, NULL, NULL);
    hb_font_funcs_make_immutable(ways);
  }
  hb_font_t *shapes = hb_font_create_sub_font(face->measures);
  hb_font_set_funcs(shapes, ways, face, NULL);
  return shapes;
}
static bool has_table(const Font *font, hb_tag_t tag) {
  hb_blob_t *table = hb_face_reference_table(font->tables, tag);
  bool has = hb_blob_get_length(table) > 0;
  hb_blob_destroy(table);
  return has;
}

static void ask_for(Face *face, hb_tag_t name, uint32_t value) {
  face->features[face->feature_count++] = (hb_feature_t){ name, value, HB_FEATURE_GLOBAL_START, HB_FEATURE_GLOBAL_END };
}
Face *face_of(Font *font, const Face *like) {
  Face *face = calloc(1, sizeof(Face));
  if (!face) return NULL;
  *face = (Face){
    .font = font, .size = like->size, .points = like->points, .weight = like->weight, .is_italic = like->is_italic,
    .has_no_kerning = like->has_no_kerning, .has_no_ligatures = like->has_no_ligatures
  };
  face->scale = FT_DivFix((FT_Long)(face->size * 64.0), hb_face_get_upem(font->tables));
  face->measures = measures_of(font, face);
  face->shapes = shapes_of(face);
  face->is_plain = !has_table(font, HB_TAG('G', 'S', 'U', 'B')) && !has_table(font, HB_TAG('G', 'P', 'O', 'S'))
    && !has_table(font, HB_TAG('k', 'e', 'r', 'n')) && !has_table(font, HB_TAG('k', 'e', 'r', 'x')) && !has_table(font, HB_TAG('m', 'o', 'r', 'x'));
  if (face->has_no_kerning) ask_for(face, HB_TAG('k', 'e', 'r', 'n'), 0);
  if (face->has_no_ligatures) {
    ask_for(face, HB_TAG('l', 'i', 'g', 'a'), 0);
    ask_for(face, HB_TAG('c', 'l', 'i', 'g'), 0);
    ask_for(face, HB_TAG('c', 'a', 'l', 't'), 0);
  }
  return face;
}

// The first font in a file, or the one that the system has for a name, which has no `/`. 0 if there is none.
uint64_t lines_file(const uint8_t *path, size_t size) {
  char *name = strndup((const char *)path, size);
  Font *font = !name ? NULL : strchr(name, '/') ? font_at(name, 0) : font_called(name);
  free(name);
  return (uint64_t)(uintptr_t)font;
}

// A font of a file in a weight and a size. `size` counts pixels of the screen, and `points` those of CSS. `forms` has a bit
// for each of `cv01` to `cv16`, and then for `ss01` to `ss16`.
uint64_t lines_face(
  uint64_t file, uint32_t weight, bool is_italic, double size, double points, bool is_tabular, bool has_ligatures, bool joins_others,
  bool has_kerning, uint32_t forms
) {
  Font *font = file ? font_in((Font *)(uintptr_t)file, weight) : NULL;
  if (!font) return 0;
  const Face like = {
    .size = size, .points = points, .weight = weight, .is_italic = is_italic, .has_no_kerning = !has_kerning,
    .has_no_ligatures = !has_ligatures
  };
  Face *face = face_of(font, &like);
  if (!face) return 0;
  face->has_no_ligatures = !joins_others;
  if (is_tabular) ask_for(face, HB_TAG('t', 'n', 'u', 'm'), 1);
  for (uint32_t k = 0; k < 32; k++) {
    uint32_t n = k % 16 + 1;
    if (forms >> k & 1) ask_for(face, k < 16 ? HB_TAG('c', 'v', '0' + n / 10, '0' + n % 10) : HB_TAG('s', 's', '0' + n / 10, '0' + n % 10), 1);
  }
  face->has_wide_space = is_tabular && !glyph_of(face, WIDE_SPACE);
  return (uint64_t)(uintptr_t)face;
}

static double measure(const Face *face, hb_ot_metrics_tag_t tag) {
  hb_position_t at = 0;
  return hb_ot_metrics_get_position(face->measures, tag, &at) ? at / 65536.0 : 0.0;
}
// How high a letter is, for a font that doesn't say it.
static double top_of(const Face *face, uint32_t c) {
  hb_glyph_extents_t box;
  hb_codepoint_t glyph = glyph_of(face, c);
  return glyph && hb_font_get_glyph_extents(face->measures, glyph, &box) ? box.y_bearing / 65536.0 : 0.0;
}

// Pictures have their own height, and go by that.
static void picture_heights(const Face *face, double *up, double *down, double *gap) {
  FT_Face letters = face->font->letters;
  if (FT_Select_Size(letters, picture_size(letters, face->size))) return;
  const FT_Size_Metrics *m = &letters->size->metrics;
  double scale = face->size / (m->y_ppem * 64.0);
  *up = m->ascender * scale;
  *down = -m->descender * scale;
  *gap = m->height * scale - *up - *down;
}

// All in pixels of the screen: how far the font goes up and down, the space between lines, the height of an x and of capital
// letters, how far below the baseline an underline is and its thickness, the width of the sign for a character that isn't
// there, twice 0 for what only a Mac has, 1 if no letter changes another one, 0 again, and the width of a space without
// any feature.
void lines_sizes(uint64_t handle, double *out, size_t count) {
  const Face *face = (const Face *)(uintptr_t)handle;
  if (!face || count < 13) return;
  double up = measure(face, HB_OT_METRICS_TAG_HORIZONTAL_ASCENDER), down = -measure(face, HB_OT_METRICS_TAG_HORIZONTAL_DESCENDER);
  double gap = measure(face, HB_OT_METRICS_TAG_HORIZONTAL_LINE_GAP);
  double x = measure(face, HB_OT_METRICS_TAG_X_HEIGHT), capital = measure(face, HB_OT_METRICS_TAG_CAP_HEIGHT);
  if (face->font->is_pictures) {
    picture_heights(face, &up, &down, &gap);
    if (x == 0.0) x = up;
    if (capital == 0.0) capital = up;
  }
  // Where a pixel of CSS has several of the screen, Chrome takes care that rounding cuts nothing off below the line. Otherwise
  // both sizes are the same, but one of them was rounded to 32 bits.
  bool has_small_pixels = face->size > face->points * 1.001;
  if (has_small_pixels && up >= 3.0 && up + down >= 2.0 && round(down) < down) {
    up = round(up) - 1.0;
    down = round(down) + 1.0;
  }
  out[0] = up;
  out[1] = down;
  out[2] = fmax(gap, 0.0);
  out[3] = x != 0.0 ? x : top_of(face, 'x');
  out[4] = capital != 0.0 ? capital : top_of(face, 'H');
  out[5] = -measure(face, HB_OT_METRICS_TAG_UNDERLINE_OFFSET);
  out[6] = measure(face, HB_OT_METRICS_TAG_UNDERLINE_SIZE);
  out[7] = width_of(face, 0) / 65536.0;
  out[8] = out[9] = 0.0;
  out[10] = face->is_plain;
  out[12] = width_of(face, glyph_of(face, ' ')) / 65536.0;
}

// How `ui` opens the font: its file, and behind a `#` what it needs to know about it. Gives the length, and only writes it
// when there is room.
uint64_t lines_name(uint64_t handle, uint8_t *out, size_t room) {
  const Face *face = (const Face *)(uintptr_t)handle;
  if (!face) return 0;
  const Font *font = face->font;
  int size = snprintf((char *)out, room, "%s#index=%d,wght=%u%s%s", font->path, font->index, font->weight, face->is_thickened ? ",bold" : "", face->is_leaned ? ",slant" : "");
  return size < 0 || (size_t)size >= room ? 0 : (uint64_t)size;
}
