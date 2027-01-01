// A font as DirectWrite has it. Chrome asks the same for the fonts of Windows, and reads those of a page by itself.
#include "dwrite.h"
#include "../shared/tables.h"
#include "../shared/text.h"

// One font of a file in one weight, which all sizes share.
typedef struct Font {
  Letters *letters;
  // How `ui` opens it: its file, and behind a `#` what it needs to know about it.
  char *name;
  // Which weight one of our own fonts was asked for, or 0 for a font of the system.
  uint32_t weight;
  // How many units of the font are as long as its size.
  uint16_t units;
  struct Font *next;
} Font;

// A font in one size.
struct Face {
  Font *font;
  Feature features[48];
  uint32_t feature_count;
  // How large it is in pixels of the screen and in those of CSS, and what a unit of the font is multiplied by.
  double size, points;
  int32_t scale;
  uint32_t weight;
  bool is_italic, has_no_kerning, has_no_ligatures;
  // Whether the letters are made bold or slanted, because the system has no such font.
  bool is_thickened, is_leaned;
  // Whether the font has pictures of its letters in this size. Chrome takes those, and letters are whole pixels wide then.
  bool has_pictures;
  // Whether no letter changes another one.
  bool is_plain;
  // See `makes_wide_space` in shared/text.h.
  bool has_wide_space;
  // The fonts that were found for characters that this one doesn't have.
  Face *others, *next;
};

// What makes everything else, and what finds the glyphs of a text. NULL if this Windows is too old.
Factory *factory(void);
Analyzer *analyzer(void);
// The font that the system has found. Fonts stay until the program ends.
Font *font_of(Found *found);
// A new one in the size and the style of another.
Face *face_of(Font *font, const Face *like);
// Asks the font for something that it can do, or not to do it.
void ask_for(Face *face, uint32_t name, uint32_t value);

// A table of a font, or an empty one. Somebody has to let go of it again.
typedef struct { Table table; void *held; } Held;
Held hold_table(Letters *letters, uint32_t name);
void let_go(Letters *letters, Held held);
bool has_table(Letters *letters, uint32_t name);
// Whether the font has pictures of its letters in a size, which counts pixels of the screen.
bool has_pictures(Letters *letters, double size);
