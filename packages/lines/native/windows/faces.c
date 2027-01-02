// Opens fonts and tells their measures.
#include "faces.h"
#include <math.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include <stdio.h>
#include <stdlib.h>
static double try_ms(void) { LARGE_INTEGER n, f; QueryPerformanceCounter(&n); QueryPerformanceFrequency(&f); return n.QuadPart * 1e3 / f.QuadPart; }
static void try_say(const char *what, double since) { if (getenv("GT_TIMES")) { fprintf(stderr, "GT_TIMES %.2f %s %.2f\n", try_ms(), what, try_ms() - since); fflush(stderr); } }
static const uint32_t WEIGHT = NAME('w', 'g', 'h', 't');

void *as(IUnknown *object, const GUID *kind) {
  void *out = NULL;
  if (!object) return NULL;
  object->lpVtbl->QueryInterface(object, kind, &out);
  object->lpVtbl->Release(object);
  return out;
}
// Keeps the first of its kind. Two threads may have made one at the same time.
static void *keep_first(void *volatile *first, IUnknown *made) {
  if (made && InterlockedCompareExchangePointer(first, made, NULL)) made->lpVtbl->Release(made);
  return *first;
}
Factory *factory(void) {
  static void *volatile one;
  IUnknown *made = NULL;
  return one || FAILED(DWriteCreateFactory(0, &FACTORY_2, &made)) ? one : keep_first(&one, made);
}
Analyzer *analyzer(void) {
  static void *volatile one;
  IUnknown *made = NULL;
  Factory *all = factory();
  return one || !all || FAILED(all->table->CreateTextAnalyzer(all, &made)) ? one : keep_first(&one, as(made, &TEXT_ANALYZER_1));
}

static Font *fonts;
// Keeps a font, or gives the same one if it is known. Lets go of `letters`.
static Font *keep(Letters *letters, uint32_t weight) {
  char *name = letters ? name_of(letters) : NULL;
  for (Font *f = fonts; name && f; f = f->next) {
    if (f->weight != weight || strcmp(f->name, name)) continue;
    RELEASE(letters);
    free(name);
    return f;
  }
  Font *font = name ? calloc(1, sizeof(Font)) : NULL;
  if (!font) {
    RELEASE(letters);
    free(name);
    return NULL;
  }
  Metrics all;
  letters->table->GetMetrics(letters, &all);
  *font = (Font){ .letters = letters, .name = name, .weight = weight, .units = all.units_per_em, .next = fonts };
  open_designed(font);
  return fonts = font;
}
Font *font_of(Found *found) {
  IUnknown *made = NULL;
  return SUCCEEDED(found->table->CreateFontFace(found, &made)) ? keep(as(made, &FONT_FACE_5), 0) : NULL;
}

Letters *open_letters(const char *path, size_t size, uint32_t index, uint32_t made_up) {
  WCHAR wide[1024];
  Factory *all = factory();
  File *file = NULL;
  IUnknown *made = NULL;
  BOOL is_font = FALSE;
  int kind, letters_kind;
  UINT32 count;
  double at = try_ms();
  const int length = size && size < 1000 ? MultiByteToWideChar(CP_UTF8, 0, path, (int)size, wide, 1023) : 0;
  wide[length] = 0;
  if (!all || !length || FAILED(all->table->CreateFontFileReference(all, wide, NULL, &file))) return NULL;
  if (SUCCEEDED(file->table->Analyze(file, &is_font, &kind, &letters_kind, &count)) && is_font)
    all->table->CreateFontFace(all, letters_kind, 1, &file, index, made_up, &made);
  RELEASE(file);
  try_say("fonts:file", at);
  return as(made, &FONT_FACE_5);
}
Letters *on_axes(Letters *letters, uint32_t made_up, const Axis *axes, uint32_t count) {
  Kinds *kinds = NULL;
  Letters *other = NULL;
  if (letters->table->HasVariations(letters) && SUCCEEDED(letters->table->GetFontResource(letters, &kinds)))
    kinds->table->CreateFontFace(kinds, made_up, axes, count, &other);
  RELEASE(kinds);
  if (!other) letters->table->AddRef(other = letters);
  return other;
}

// Rounds a place on an axis as HarfBuzz does, first to 16 bits and then to the 14 of which fonts know.
static float rounded_place(float place) { return floorf((roundf(place * 65536) + 2) / 4) / 16384; }
// Where a place between 0 and 1, or -1, on the only axis of a font lies after the curve that the font has for it.
static float bent(Table curve, float place) {
  enum { COUNT = 8, FIRST = 10, PAIR = 4 };
  const uint32_t count = u16(curve, COUNT);
#define PLACE(i, k) ((float)(int16_t)u16(curve, FIRST + PAIR * (i) + 2 * (k)) / 16384)
  for (uint32_t i = 1; i < count; i++) {
    const float from = PLACE(i - 1, 0), to = PLACE(i, 0);
    if (place <= to && to > from) return PLACE(i - 1, 1) + (place - from) / (to - from) * (PLACE(i, 1) - PLACE(i - 1, 1));
  }
#undef PLACE
  return place;
}
void open_designed(Font *font) {
  enum { AXES = 4, COUNT = 8, LEAST = 4, USUAL = 8, MOST = 12 };
  Letters *letters = font->letters;
  Held axes = hold_table(letters, NAME('f', 'v', 'a', 'r')), curve = hold_table(letters, NAME('a', 'v', 'a', 'r'));
  const size_t at = u16(axes.table, AXES);
#define WEIGHT_AT(where) ((float)(int32_t)u32(axes.table, at + (where)) / 65536)
  const float weight = (float)font->weight, usual = WEIGHT_AT(USUAL), end = weight > usual ? WEIGHT_AT(MOST) : WEIGHT_AT(LEAST);
#undef WEIGHT_AT
  // Nobody has a font with more axes here.
  if (font->weight && u16(axes.table, COUNT) == 1 && weight != usual && (weight > usual ? weight < end : weight > end)) {
    font->usual = on_axes(letters, 0, &(Axis){ WEIGHT, usual }, 1);
    font->utmost = on_axes(letters, 0, &(Axis){ WEIGHT, end }, 1);
    font->way = fabsf(rounded_place(bent(curve.table, (weight - usual) / fabsf(end - usual))));
  }
  let_go(letters, axes);
  let_go(letters, curve);
}
void close_designed(Font *font) {
  RELEASE(font->usual);
  RELEASE(font->utmost);
}

// The first font in a file, or the one that the system has for a name, which has no `/` or `\\`. 0 if there is none.
uint64_t lines_file(const uint8_t *path, size_t size) {
  const char *name = (const char *)path;
  if (memchr(name, '/', size) || memchr(name, '\\', size)) return (uint64_t)(uintptr_t)open_letters(name, size, 0, 0);
  const Font *font = font_called(name, size);
  return font ? (uint64_t)(uintptr_t)font->letters : 0;
}

void ask_for(Face *face, uint32_t name, uint32_t value) {
  if (face->feature_count < sizeof face->features / sizeof *face->features) face->features[face->feature_count++] = (Feature){ name, value };
}
Held hold_table(Letters *letters, uint32_t name) {
  const void *bytes;
  Held out = { { NULL, 0 }, NULL };
  UINT32 size;
  BOOL has = FALSE;
  if (SUCCEEDED(letters->table->TryGetFontTable(letters, name, &bytes, &size, &out.held, &has)) && has) out.table = (Table){ bytes, size };
  return out;
}
void let_go(Letters *letters, Held held) { if (held.table.bytes) letters->table->ReleaseFontTable(letters, held.held); }
bool has_table(Letters *letters, uint32_t name) {
  Held held = hold_table(letters, name);
  let_go(letters, held);
  return held.table.bytes;
}
float size_of_pictures(const Face *face) { return fmaxf(roundf((float)face->size * 64.0f) / 64.0f, 1.0f / 64.0f); }
// Asks for all that HarfBuzz does with every text. DirectWrite does much of it by itself too, but not for all scripts, and
// nothing any more once somebody asks for anything.
static void ask_for_usual(Face *face) {
  static const uint32_t always[] = {
    NAME('c', 'c', 'm', 'p'), NAME('l', 'o', 'c', 'l'), NAME('r', 'l', 'i', 'g'), NAME('r', 'c', 'l', 't'), NAME('c', 'u', 'r', 's'),
    NAME('d', 'i', 's', 't'), NAME('a', 'b', 'v', 'm'), NAME('b', 'l', 'w', 'm'), NAME('m', 'a', 'r', 'k'), NAME('m', 'k', 'm', 'k')
  };
  static const uint32_t ligatures[] = { NAME('l', 'i', 'g', 'a'), NAME('c', 'l', 'i', 'g'), NAME('c', 'a', 'l', 't') };
  for (size_t i = 0; i < sizeof always / sizeof *always; i++) ask_for(face, always[i], 1);
  for (size_t i = 0; !face->has_no_ligatures && i < sizeof ligatures / sizeof *ligatures; i++) ask_for(face, ligatures[i], 1);
  if (!face->has_no_kerning) ask_for(face, NAME('k', 'e', 'r', 'n'), 1);
}
Face *face_of(Font *font, const Face *like) {
  Letters *letters = font->letters;
  Face *face = calloc(1, sizeof(Face));
  if (!face) return NULL;
  *face = (Face){
    .font = font, .size = like->size, .points = like->points, .weight = like->weight, .is_italic = like->is_italic,
    .has_no_kerning = like->has_no_kerning, .has_no_ligatures = like->has_no_ligatures
  };
  face->is_plain = !has_table(letters, NAME('G', 'S', 'U', 'B')) && !has_table(letters, NAME('G', 'P', 'O', 'S')) && !has_table(letters, NAME('k', 'e', 'r', 'n'));
  face->has_pictures = !font->weight && has_pictures(letters, size_of_pictures(face));
  ask_for_usual(face);
  return face;
}
void make_tabular(Face *face) {
  ask_for(face, NAME('t', 'n', 'u', 'm'), 1);
  face->has_wide_space = !glyph_of(face, WIDE_SPACE);
}

// A font of a file in a weight and a size. `size` counts pixels of the screen, and `points` those of CSS. `forms` has a bit
// for each of `cv01` to `cv16`, and then for `ss01` to `ss16`.
uint64_t lines_face(
  uint64_t file, uint32_t weight, bool is_italic, double size, double points, bool is_tabular, bool has_ligatures, bool joins_others,
  bool has_kerning, uint32_t forms
) {
  const Axis axis = { WEIGHT, (float)weight };
  Font *font = file ? keep(on_axes((Letters *)(uintptr_t)file, 0, &axis, 1), weight) : NULL;
  if (!font) return 0;
  const Face like = {
    .size = size, .points = points, .weight = weight, .is_italic = is_italic, .has_no_kerning = !has_kerning,
    .has_no_ligatures = !has_ligatures
  };
  Face *face = face_of(font, &like);
  if (!face) return 0;
  face->has_no_ligatures = !joins_others;
  if (is_tabular) make_tabular(face);
  for (uint32_t k = 0; k < 32; k++) {
    uint32_t n = k % 16 + 1;
    if (forms >> k & 1) ask_for(face, k < 16 ? NAME('c', 'v', '0' + n / 10, '0' + n % 10) : NAME('s', 's', '0' + n / 10, '0' + n % 10), 1);
  }
  return (uint64_t)(uintptr_t)face;
}

double size_of(const Face *face) { return face->size; }
bool makes_wide_space(const Face *face) { return face->has_wide_space; }
uint32_t glyph_of(const Face *face, uint32_t c) {
  UINT32 character = c;
  UINT16 glyph = 0;
  face->font->letters->table->GetGlyphIndices(face->font->letters, &character, 1, &glyph);
  return glyph;
}
// Chrome counts in fractions of 32 bits here, and cuts off what is less than a 65,536th of a pixel.
int32_t width_of(const Face *face, uint32_t glyph) {
  Letters *letters = face->font->letters;
  const UINT16 number = (UINT16)glyph;
  const float size = size_of_pictures(face), all = (float)face->font->units;
  INT32 units = 0;
  if (face->has_pictures && SUCCEEDED(letters->table->GetGdiCompatibleGlyphAdvances(letters, size, 1, NULL, FALSE, FALSE, 1, &number, &units)))
    return (int32_t)floorf(size * (float)units / all + 0.5f) * 65536;
  letters->table->GetDesignGlyphAdvances(letters, 1, &number, &units, FALSE);
  return (int32_t)((float)face->size * (float)units / all * 65536.0f);
}

// All in pixels of the screen: how far the font goes up and down, the space between lines, the height of an x and of capital
// letters, how far below the baseline an underline is and its thickness, the width of the sign for a character that isn't
// there, twice 0 for what only a Mac has, 1 if no letter changes another one, 0 again, and the width of a space without
// any feature.
void lines_sizes(uint64_t handle, double *out, size_t count) {
  const Face *face = (const Face *)(uintptr_t)handle;
  if (!face || count < 13) return;
  Letters *letters = face->font->letters;
  Metrics all;
  letters->table->GetMetrics(letters, &all);
  if (face->has_pictures) letters->table->GetGdiCompatibleMetrics(letters, size_of_pictures(face), 1, NULL, &all);
  double unit = face->size / all.units_per_em;
  out[0] = all.ascent * unit;
  out[1] = all.descent * unit;
  out[2] = fmax(all.gap * unit, 0.0);
  // What Blink takes for a font that doesn't say how high an x is.
  out[3] = all.x ? all.x * unit : out[0] * 0.56;
  out[4] = all.capital * unit;
  out[5] = -all.underline * unit;
  out[6] = all.thickness * unit;
  out[7] = width_of(face, 0) / 65536.0;
  out[8] = out[9] = 0.0;
  out[10] = face->is_plain;
  out[12] = width_of(face, glyph_of(face, ' ')) / 65536.0;
}

// How `ui` opens the font: see `name` in faces.h. Gives the length, and only writes it when there is room.
uint64_t lines_name(uint64_t handle, uint8_t *out, size_t room) {
  const Face *face = (const Face *)(uintptr_t)handle;
  if (!face) return 0;
  int size = snprintf((char *)out, room, "%s%s%s", face->font->name, face->is_thickened ? ",bold" : "", face->is_leaned ? ",slant" : "");
  return size < 0 || (size_t)size >= room ? 0 : (uint64_t)size;
}
