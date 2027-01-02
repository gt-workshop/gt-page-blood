// The fonts of a window. `ui` asks here for those whose names faces.h explains, and draws them as they are given here, which is as
// Chrome draws them. The patch fonts-windows.patch in tools/ui calls this, always from the thread of the window.
#include "given.h"
#include "pixels.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
  Font font;
  // The same in bold, if nobody has designed that.
  Letters *thick;
  // The space behind each letter, counted in sizes of the font.
  float spacing;
  bool is_leaned, is_grey, is_tabular, has_no_ligatures;
  // Whether some letters have colors of their own.
  bool has_colors;
  // It in each size that it was asked for.
  Face *sizes;
} Drawn;

static void forget_sizes(Drawn *drawn) {
  for (Face *face = drawn->sizes, *next; face; face = next) {
    next = face->next;
    free(face);
  }
  drawn->sizes = NULL;
}
void lines_drawn_close(void *font) {
  Drawn *drawn = font;
  if (!drawn) return;
  forget_sizes(drawn);
  RELEASE(drawn->thick);
  close_designed(&drawn->font);
  RELEASE(drawn->font.letters);
  free(drawn);
}

static Letters *open_wanted(const Wanted *wanted, uint32_t made_up) {
  Letters *all = open_letters(wanted->path, strlen(wanted->path), wanted->index, made_up), *out = NULL;
  if (all) out = on_axes(all, made_up, wanted->axes, wanted->axis_count);
  RELEASE(all);
  return out;
}
static uint32_t weight_in(const Wanted *wanted) {
  for (uint32_t i = 0; i < wanted->axis_count; i++) if (wanted->axes[i].name == NAME('w', 'g', 'h', 't')) return (uint32_t)wanted->axes[i].value;
  return 400;
}
// Opens a font by its name. NULL for one that is called otherwise, which `ui` then draws itself.
void *lines_drawn_open(const char *name, size_t size) {
  Wanted wanted;
  Metrics all;
  Drawn *drawn = read_name(name, size, &wanted) ? calloc(1, sizeof(Drawn)) : NULL;
  Letters *letters = drawn ? open_wanted(&wanted, wanted.made_up) : NULL;
  if (!letters) {
    free(drawn);
    return NULL;
  }
  letters->table->GetMetrics(letters, &all);
  *drawn = (Drawn){
    .font = { .letters = letters, .weight = wanted.is_of_system ? 0 : weight_in(&wanted), .units = all.units_per_em },
    .thick = wanted.is_thickened ? open_wanted(&wanted, wanted.made_up | MADE_BOLD) : NULL,
    .spacing = wanted.spacing, .is_leaned = wanted.is_leaned, .is_grey = wanted.is_grey,
    .has_colors = has_table(letters, NAME('C', 'O', 'L', 'R'))
  };
  open_designed(&drawn->font);
  return drawn;
}
// The same font for DirectWrite. Somebody has to let go of it.
void *lines_drawn_letters(void *font) {
  Letters *letters = ((Drawn *)font)->font.letters;
  letters->table->AddRef(letters);
  return letters;
}
// What the font is asked for, or not to do, as `tnum` and `-liga,-clig,-calt`. All of that is as it was before with an empty text.
void lines_drawn_features(void *font, const char *names, size_t size) {
  Drawn *drawn = font;
  drawn->is_tabular = drawn->has_no_ligatures = false;
  for (size_t from = 0, to; from + 4 <= size; from = to + 1) {
    for (to = from; to < size && names[to] != ',';) to++;
    drawn->is_tabular |= to - from == 4 && !memcmp(names + from, "tnum", 4);
    drawn->has_no_ligatures |= to - from == 5 && !memcmp(names + from, "-liga", 5);
  }
  forget_sizes(drawn);
}

// Sizes count pixels of the screen. Two are the same if nobody could tell them apart.
static const Face *in_size(Drawn *drawn, float size) {
  const long key = lroundf(size * 64);
  for (Face *face = drawn->sizes; face; face = face->next) if (lround(face->size * 64) == key) return face;
  const Face like = { .size = size, .points = size, .weight = drawn->font.weight, .has_no_ligatures = drawn->has_no_ligatures };
  Face *face = face_of(&drawn->font, &like);
  if (!face) return NULL;
  face->is_leaned = drawn->is_leaned;
  face->is_grey = drawn->is_grey;
  if (drawn->is_tabular) make_tabular(face);
  face->next = drawn->sizes;
  return drawn->sizes = face;
}

// The glyphs of a text, whose room the next text uses again.
static struct { Glyph *glyphs; size_t count, room; } line;
static bool add_glyphs(void *own, const Glyph *glyphs, size_t count) {
  (void)own;
  if (line.count + count > line.room) {
    const size_t size = (line.count + count) * 2;
    Glyph *more = realloc(line.glyphs, size * sizeof(Glyph));
    if (!more) return false;
    line.glyphs = more;
    line.room = size;
  }
  memcpy(line.glyphs + line.count, glyphs, count * sizeof(Glyph));
  line.count += count;
  return true;
}
// Nobody asks for a text with letters of both directions, and brackets in one are turned around already.
static bool is_text_leftward(const uint8_t *text, size_t size) {
  for (size_t i = 0, next; i < size; i = next) if (is_leftward(character_at(text, size, i, &next))) return true;
  return false;
}
// Finds the glyphs of a text from left to right. Gives how many there are.
size_t lines_drawn_shape(void *font, float size, const uint8_t *text, size_t length, const Glyph **out) {
  Drawn *drawn = font;
  const Face *face = in_size(drawn, size);
  line.count = 0;
  *out = NULL;
  if (!face || !shape(face, text, length, is_text_leftward(text, length), add_glyphs, NULL)) return 0;
  // Space goes behind every letter, and so behind the marks that belong to it. Chrome cuts off what is less than a 65,536th of a
  // pixel, but not what only the numbers of 32 bits here have taken from a whole one.
  const double exact = (double)drawn->spacing * size * 65536;
  const int32_t space = (int32_t)(exact + copysign(0.05, exact));
  for (size_t i = 0; space && i < line.count; i++) if (i + 1 == line.count || line.glyphs[i + 1].step) line.glyphs[i].step += space;
  *out = line.glyphs;
  return line.count;
}

void lines_drawn_look_again(void) { look_again(); }
uint32_t lines_drawn_shade(uint32_t color) { return shade_of(color); }
bool lines_drawn_pixels(void *font, float size, uint32_t glyph, uint32_t quarter, uint32_t shade, Covered *out) {
  Drawn *drawn = font;
  const Face *face = in_size(drawn, size);
  if (!face) return false;
  if (drawn->has_colors && draw_colored(face, glyph, quarter, shade, out)) return true;
  return draw_pixels(face, drawn->thick ? drawn->thick : drawn->font.letters, glyph, quarter, shade, out);
}
