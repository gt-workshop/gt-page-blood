// A font as FreeType and HarfBuzz have it. Chrome asks the same two on Linux, and works out widths in the same whole numbers.
#include <ft2build.h>
#include FT_FREETYPE_H
#include <hb.h>
#include <stdbool.h>
#include <stdint.h>

// One font of a file in one weight, which all sizes share.
typedef struct Font {
  char *path;
  // Which font of the file, with the number of one of its named styles in the upper half, as fontconfig counts them.
  int index;
  // 0 if it is as the file has it.
  uint32_t weight;
  FT_Face letters;
  hb_face_t *tables;
  // Tells how wide letters are, in units of the font.
  hb_font_t *units;
  struct Font *next;
} Font;

// A font in one size.
typedef struct Face {
  Font *font;
  // All measures of the font in 65,536ths of a pixel, and the same with the widths that Chrome has for letters.
  hb_font_t *measures, *shapes;
  hb_feature_t features[40];
  unsigned feature_count;
  // How large it is in pixels of the screen and in those of CSS, and what a unit of the font is multiplied by.
  double size, points;
  FT_Fixed scale;
  uint32_t weight;
  bool is_italic, has_no_kerning, has_no_ligatures;
  // Whether the letters are made bold or slanted, because the system has no such font.
  bool is_thickened, is_leaned;
  // Whether no letter changes another one.
  bool is_plain;
  // Whether the wide space of Chinese text, which the font doesn't have, is made from the narrow one: see widths.c.
  bool makes_wide_space;
  // The fonts that were found for characters that this one doesn't have.
  struct Face *others, *next;
} Face;

// The font in a file, or NULL. Files and fonts are only opened once, and stay until the program ends.
Font *font_at(const char *path, int index);
// The same one in another weight, if it has several.
Font *font_in(Font *font, uint32_t weight);
// A new one in the size and the style of another.
Face *face_of(Font *font, const Face *like);
// The glyph of a character, or 0, and how wide a glyph is in 65,536ths of a pixel.
hb_codepoint_t glyph_of(const Face *face, uint32_t c);
int32_t width_of(const Face *face, hb_codepoint_t glyph);
