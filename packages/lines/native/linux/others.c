// The fonts of the system for characters that a font doesn't have, chosen as Chrome does in font_fallback_linux.cc and
// font_cache_linux.cc.
#include "faces.h"
#include <fontconfig/fontconfig.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <unistd.h>

// From this weight on, a font has to be a bold one or is made bold.
enum { BOLD = 600 };

static const char *words(FcPattern *font, const char *what) {
  FcChar8 *found;
  return FcPatternGetString(font, what, 0, &found) == FcResultMatch ? (const char *)found : "";
}
static int number(FcPattern *font, const char *what, int usual) {
  int found;
  return FcPatternGetInteger(font, what, 0, &found) == FcResultMatch ? found : usual;
}
static bool is_slanted(FcPattern *font) { return number(font, FC_SLANT, FC_SLANT_ROMAN) != FC_SLANT_ROMAN; }

// A font of today that this program can read.
static bool is_usable(FcPattern *font) {
  FcBool has_sizes = FcFalse;
  FcPatternGetBool(font, FC_SCALABLE, 0, &has_sizes);
  const char *format = words(font, FC_FONTFORMAT);
  return has_sizes && (!strcmp(format, "TrueType") || !strcmp(format, "CFF")) && !access(words(font, FC_FILE), R_OK);
}
static bool has_character(FcPattern *font, uint32_t c) {
  FcCharSet *all;
  return FcPatternGetCharSet(font, FC_CHARSET, 0, &all) == FcResultMatch && FcCharSetHasChar(all, c);
}

static FcPattern *wish(void) {
  FcPattern *wanted = FcPatternCreate();
  FcPatternAddBool(wanted, FC_SCALABLE, FcTrue);
  return wanted;
}
static void complete(FcPattern *wanted) {
  FcConfigSubstitute(NULL, wanted, FcMatchPattern);
  FcDefaultSubstitute(wanted);
}
// All fonts in the order in which the system likes them for English, or for emoji.
static const FcFontSet *all_for(bool is_emoji) {
  static FcFontSet *all[2];
  if (!all[is_emoji]) {
    FcPattern *wanted = wish();
    FcPatternAddString(wanted, FC_LANG, (const FcChar8 *)(is_emoji ? "und-Zsye" : "en"));
    complete(wanted);
    FcResult result;
    all[is_emoji] = FcFontSort(NULL, wanted, FcFalse, NULL, &result);
    FcPatternDestroy(wanted);
  }
  return all[is_emoji];
}
static FcPattern *first_with(uint32_t c, bool is_emoji) {
  const FcFontSet *all = all_for(is_emoji);
  for (int i = 0; all && i < all->nfont; i++) if (has_character(all->fonts[i], c) && is_usable(all->fonts[i])) return all->fonts[i];
  return NULL;
}
// The font that the system has for a family in the style of a face. It may be another family.
static FcPattern *styled(const char *family, const Face *face) {
  FcPattern *wanted = wish();
  FcPatternAddString(wanted, FC_FAMILY, (const FcChar8 *)family);
  FcPatternAddInteger(wanted, FC_WEIGHT, FcWeightFromOpenType((int)face->weight));
  FcPatternAddInteger(wanted, FC_WIDTH, FC_WIDTH_NORMAL);
  FcPatternAddInteger(wanted, FC_SLANT, face->is_italic ? FC_SLANT_ITALIC : FC_SLANT_ROMAN);
  complete(wanted);
  FcResult result;
  FcPattern *found = FcFontMatch(NULL, wanted, &result);
  FcPatternDestroy(wanted);
  return found;
}
Font *font_called(const char *name) {
  static const Face usual = { .weight = 400 };
  FcPattern *found = FcInit() ? styled(name, &usual) : NULL;
  Font *font = found && is_usable(found) ? font_at(words(found, FC_FILE), number(found, FC_INDEX, 0)) : NULL;
  if (found) FcPatternDestroy(found);
  return font;
}
static bool is_bold(FcPattern *font) { return FcWeightToOpenType(number(font, FC_WEIGHT, FC_WEIGHT_REGULAR)) >= BOLD; }

// The face with a font among those that were found before, or a new one. What the font lacks in style is made up.
static Face *keep(Face *face, FcPattern *found, bool has_weight) {
  Font *font = font_at(words(found, FC_FILE), number(found, FC_INDEX, 0));
  if (!font) return NULL;
  bool is_thickened = face->weight >= BOLD && !has_weight, is_leaned = face->is_italic && !is_slanted(found);
  for (Face *f = face->others; f; f = f->next) if (f->font == font && f->is_thickened == is_thickened && f->is_leaned == is_leaned) return f;
  // HarfBuzz finds out by itself how this one moves letters closer to each other. What the face lacks doesn't count for it.
  Face like = *face;
  like.has_no_kerning = false;
  Face *other = face_of(font, &like);
  if (!other) return NULL;
  other->is_thickened = is_thickened;
  other->is_leaned = is_leaned;
  other->next = face->others;
  return face->others = other;
}

// The first font that has a character. Chrome makes it bold or slanted itself, even if the system has such a font. Versions
// after 159 will look for that one first.
static Face *substitute_for(Face *face, uint32_t c) {
  FcPattern *found = first_with(c, false);
  return found ? keep(face, found, number(found, FC_WEIGHT, FC_WEIGHT_REGULAR) >= FC_WEIGHT_BOLD) : NULL;
}

// What the system has for a family. It may be any other one if `like` is NULL, and otherwise one of these three, which Chrome
// takes for each other because their letters are equally wide.
static Face *named(Face *face, const char *family, const char *const like[3]) {
  FcPattern *found = styled(family, face);
  bool is_right = found && !like;
  for (int i = 0; found && like && i < 3; i++) is_right |= !strcasecmp(words(found, FC_FAMILY), like[i]);
  Face *other = is_right && is_usable(found) ? keep(face, found, is_bold(found)) : NULL;
  if (found) FcPatternDestroy(found);
  return other;
}
static Face *arial_for(Face *face) { return named(face, "Arial", (const char *const[]){ "Arial", "Arimo", "Liberation Sans" }); }
static Face *standard_for(Face *face) {
  Face *times = named(face, "Times New Roman", (const char *const[]){ "Times New Roman", "Tinos", "Liberation Serif" });
  return times ? times : named(face, "Sans", NULL);
}

// The font that shows a character which the face doesn't have, or 0 when nothing on this computer has it. `kind` is 1 for a
// Chinese character, 2 for an emoji that is shown as text, 3 for one in color, and 4 for the font of pages that ask for none.
// From 5 on it is one that the CSS of our pages names after ours: Arial, `sans-serif` and `monospace`.
uint64_t lines_other(uint64_t handle, uint32_t c, uint32_t kind) {
  Face *face = (Face *)(uintptr_t)handle;
  if (!face || !FcInit()) return 0;
  if (kind == 4) return (uint64_t)(uintptr_t)standard_for(face);
  // Arial is also what Chrome's settings have for `sans-serif` here.
  if (kind == 5 || kind == 6) return (uint64_t)(uintptr_t)arial_for(face);
  if (kind == 7) return (uint64_t)(uintptr_t)named(face, "Monospace", NULL);
  if (kind != 3) return (uint64_t)(uintptr_t)substitute_for(face, c);
  // Chrome looks for the font of a whole family, and takes that for every emoji.
  FcPattern *found = first_with(0x1f46a, true);
  return found ? (uint64_t)(uintptr_t)keep(face, found, true) : 0;
}
