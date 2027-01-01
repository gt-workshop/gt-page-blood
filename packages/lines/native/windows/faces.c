// Opens fonts and tells their measures.
#include "faces.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static const uint32_t WEIGHT = NAME('w', 'g', 'h', 't');

// Asks an object for another of its interfaces, and lets go of it.
static void *as(IUnknown *object, const GUID *kind) {
  void *out = NULL;
  if (!object) return NULL;
  object->lpVtbl->QueryInterface(object, kind, &out);
  object->lpVtbl->Release(object);
  return out;
}
Factory *factory(void) {
  static Factory *one;
  IUnknown *made = NULL;
  if (!one && SUCCEEDED(DWriteCreateFactory(0, &FACTORY_2, &made))) one = (Factory *)made;
  return one;
}
Analyzer *analyzer(void) {
  static Analyzer *one;
  IUnknown *made = NULL;
  Factory *all = factory();
  if (!one && all && SUCCEEDED(all->table->CreateTextAnalyzer(all, &made))) one = as(made, &TEXT_ANALYZER_1);
  return one;
}

// Writes the path of a font's file. Gives false for one that isn't a file of this computer.
static bool find_path(Letters *letters, char *out, size_t room) {
  File *file = NULL;
  UINT32 count = 1, size = 0;
  const void *key = NULL;
  IUnknown *loader = NULL;
  WCHAR path[1024];
  if (FAILED(letters->table->GetFiles(letters, &count, &file)) || !file) return false;
  bool is_known = SUCCEEDED(file->table->GetReferenceKey(file, &key, &size)) && SUCCEEDED(file->table->GetLoader(file, &loader));
  Loader *local = is_known ? as(loader, &LOCAL_LOADER) : NULL;
  is_known = local && SUCCEEDED(local->table->GetFilePathFromKey(local, key, size, path, 1024));
  RELEASE(local);
  RELEASE(file);
  return is_known && WideCharToMultiByte(CP_UTF8, 0, path, -1, out, (int)room, NULL, NULL) > 0;
}
// A file, the number of the font in it, what DirectWrite has made up of its style, and its place on every axis if it has some,
// such as `C:/a.ttf#index=0,wght=550`.
static char *name_of(Letters *letters) {
  char name[2048];
  if (!find_path(letters, name, 1600)) return NULL;
  size_t at = strlen(name);
  at += (size_t)snprintf(name + at, sizeof name - at, "#index=%u", letters->table->GetIndex(letters));
  uint32_t made_up = letters->table->GetSimulations(letters);
  if (made_up) at += (size_t)snprintf(name + at, sizeof name - at, ",made=%u", made_up);
  Axis axes[16];
  UINT32 count = letters->table->HasVariations(letters) ? letters->table->GetFontAxisValueCount(letters) : 0;
  if (count > 16 || FAILED(letters->table->GetFontAxisValues(letters, axes, count))) count = 0;
  for (UINT32 i = 0; i < count && at < sizeof name - 32; i++)
    at += (size_t)snprintf(name + at, sizeof name - at, ",%.4s=%g", (const char *)&axes[i].name, axes[i].value);
  return _strdup(name);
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
  return fonts = font;
}
Font *font_of(Found *found) {
  IUnknown *made = NULL;
  return SUCCEEDED(found->table->CreateFontFace(found, &made)) ? keep(as(made, &FONT_FACE_5), 0) : NULL;
}

// The first font in a file.
static Letters *first_in(const WCHAR *path) {
  Factory *all = factory();
  File *file = NULL;
  IUnknown *made = NULL;
  BOOL is_font = FALSE;
  int kind, letters_kind;
  UINT32 count;
  if (!all || FAILED(all->table->CreateFontFileReference(all, path, NULL, &file))) return NULL;
  if (SUCCEEDED(file->table->Analyze(file, &is_font, &kind, &letters_kind, &count)) && is_font)
    all->table->CreateFontFace(all, letters_kind, 1, &file, 0, 0, &made);
  RELEASE(file);
  return as(made, &FONT_FACE_5);
}
// The same letters in another weight, if they have several.
static Letters *in_weight(Letters *letters, uint32_t weight) {
  Kinds *kinds = NULL;
  Letters *other = NULL;
  const Axis axis = { WEIGHT, (float)weight };
  if (letters->table->HasVariations(letters) && SUCCEEDED(letters->table->GetFontResource(letters, &kinds)))
    kinds->table->CreateFontFace(kinds, 0, &axis, 1, &other);
  RELEASE(kinds);
  if (!other) letters->table->AddRef(other = letters);
  return other;
}

// The first font in a file, or 0.
uint64_t lines_file(const uint8_t *path, size_t size) {
  WCHAR wide[1024];
  int count = size < 1000 ? MultiByteToWideChar(CP_UTF8, 0, (const char *)path, (int)size, wide, 1023) : 0;
  wide[count] = 0;
  return count ? (uint64_t)(uintptr_t)first_in(wide) : 0;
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
// The size in which a font is asked for pictures of its letters and for how wide these are.
static float size_of_pictures(const Face *face) { return fmaxf(roundf((float)face->size * 64.0f) / 64.0f, 1.0f / 64.0f); }
// Multiplies and divides without losing anything, and rounds the result.
static int32_t ratio(int64_t a, int64_t b, int64_t c) {
  int64_t product = a * b;
  return (int32_t)((product < 0 ? product - c / 2 : product + c / 2) / c);
}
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
  face->scale = ratio((int64_t)(face->size * 64.0), 65536, font->units);
  face->is_plain = !has_table(letters, NAME('G', 'S', 'U', 'B')) && !has_table(letters, NAME('G', 'P', 'O', 'S')) && !has_table(letters, NAME('k', 'e', 'r', 'n'));
  face->has_pictures = !font->weight && has_pictures(letters, size_of_pictures(face));
  ask_for_usual(face);
  return face;
}

// A font of a file in a weight and a size. `size` counts pixels of the screen, and `points` those of CSS. `forms` has a bit
// for each of `cv01` to `cv16`, and then for `ss01` to `ss16`.
uint64_t lines_face(
  uint64_t file, uint32_t weight, bool is_italic, double size, double points, bool is_tabular, bool has_ligatures, bool has_kerning,
  uint32_t forms
) {
  Font *font = file ? keep(in_weight((Letters *)(uintptr_t)file, weight), weight) : NULL;
  if (!font) return 0;
  const Face like = {
    .size = size, .points = points, .weight = weight, .is_italic = is_italic, .has_no_kerning = !has_kerning,
    .has_no_ligatures = !has_ligatures
  };
  Face *face = face_of(font, &like);
  if (!face) return 0;
  if (is_tabular) ask_for(face, NAME('t', 'n', 'u', 'm'), 1);
  for (uint32_t k = 0; k < 32; k++) {
    uint32_t n = k % 16 + 1;
    if (forms >> k & 1) ask_for(face, k < 16 ? NAME('c', 'v', '0' + n / 10, '0' + n % 10) : NAME('s', 's', '0' + n / 10, '0' + n % 10), 1);
  }
  face->has_wide_space = is_tabular && !glyph_of(face, WIDE_SPACE);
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
// Chrome counts as FreeType does for our own fonts, in 64ths of a pixel for the size and 65,536ths for the width, and in
// fractions of 32 bits for those of the system.
int32_t width_of(const Face *face, uint32_t glyph) {
  Letters *letters = face->font->letters;
  const UINT16 number = (UINT16)glyph;
  const float size = size_of_pictures(face), all = (float)face->font->units;
  INT32 units = 0;
  if (face->has_pictures && SUCCEEDED(letters->table->GetGdiCompatibleGlyphAdvances(letters, size, 1, NULL, FALSE, FALSE, 1, &number, &units)))
    return (int32_t)floorf(size * (float)units / all + 0.5f) * 65536;
  letters->table->GetDesignGlyphAdvances(letters, 1, &number, &units, FALSE);
  if (face->font->weight) return (int32_t)(float)ratio(units, face->scale, 64);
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
