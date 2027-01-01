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
  // If that lies between two weights that somebody has designed: the font in its usual one and in the one at the end, and how far
  // it is from the first to the second, up to 1. Otherwise both are NULL.
  Letters *usual, *utmost;
  float way;
  // How many units of the font are as long as its size.
  uint16_t units;
  struct Font *next;
} Font;

// A font in one size.
struct Face {
  Font *font;
  Feature features[48];
  uint32_t feature_count;
  // How large it is in pixels of the screen and in those of CSS.
  double size, points;
  uint32_t weight;
  bool is_italic, has_no_kerning, has_no_ligatures;
  // Whether the letters are made bold or slanted, because the system has no such font.
  bool is_thickened, is_leaned;
  // Whether they are drawn in grey at once, as Chrome does for the arrows of scroll bars, and not in stripes that become grey.
  bool is_grey;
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
// Asks an object for another of its interfaces, and lets go of it.
void *as(IUnknown *object, const GUID *kind);
// A font of a file, or NULL. `made_up` says whether DirectWrite makes it bold or slanted.
Letters *open_letters(const char *path, size_t size, uint32_t index, uint32_t made_up);
// The same letters in another weight and the like, if they have several.
Letters *on_axes(Letters *letters, uint32_t made_up, const Axis *axes, uint32_t count);
// Finds the two designed weights around the one of a font, and lets go of them again.
void open_designed(Font *font);
void close_designed(Font *font);
// The font that the system has found. Fonts stay until the program ends.
Font *font_of(Found *found);
// The font that the system has by this name, or NULL.
Font *font_called(const char *name, size_t size);
// A new one in the size and the style of another.
Face *face_of(Font *font, const Face *like);
// Asks the font for something that it can do, or not to do it.
void ask_for(Face *face, uint32_t name, uint32_t value);
// Asks for numbers of equal width.
void make_tabular(Face *face);

// A table of a font, or an empty one. Somebody has to let go of it again.
typedef struct { Table table; void *held; } Held;
Held hold_table(Letters *letters, uint32_t name);
void let_go(Letters *letters, Held held);
bool has_table(Letters *letters, uint32_t name);
// See `features_in`.
uint32_t features_of(Letters *letters, uint32_t script);
// Whether the font has pictures of its letters in a size, which counts pixels of the screen.
bool has_pictures(Letters *letters, double size);
// The size in which a font is asked for pictures of its letters and for how wide these are.
float size_of_pictures(const Face *face);

enum { MOST_AXES = 16 };
// What the name of a font for a window asks for. It has the font's file, and behind a `#` the number of the font in it and what
// DirectWrite has made up of its style, if it is one of the system, its place on every axis if it has some, whether its letters
// are made bold or slanted here or drawn in grey at once, and the space between them, counted in sizes of the font.
typedef struct {
  char path[2048];
  bool is_of_system, is_thickened, is_leaned, is_grey;
  uint32_t index, made_up, axis_count;
  Axis axes[MOST_AXES];
  float spacing;
} Wanted;
bool read_name(const char *name, size_t size, Wanted *out);
// The name of a font of the system, for somebody to free.
char *name_of(Letters *letters);
