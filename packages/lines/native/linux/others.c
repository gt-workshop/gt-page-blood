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
static bool is_bold(FcPattern *font) { return FcWeightToOpenType(number(font, FC_WEIGHT, FC_WEIGHT_REGULAR)) >= BOLD; }

// The face with a font among those that were found before, or a new one. What the font lacks in style is made up.
static Face *keep(Face *face, FcPattern *found, bool has_weight) {
  Font *font = font_at(words(found, FC_FILE), number(found, FC_INDEX, 0));
  if (!font) return NULL;
  bool is_thickened = face->weight >= BOLD && !has_weight, is_leaned = face->is_italic && !is_slanted(found);
  for (Face *f = face->others; f; f = f->next) if (f->font == font && f->is_thickened == is_thickened && f->is_leaned == is_leaned) return f;
  Face *other = face_of(font, face);
  if (!other) return NULL;
  other->is_thickened = is_thickened;
  other->is_leaned = is_leaned;
  other->next = face->others;
  return face->others = other;
}

// The font that shows a character: the first that has it, or its bold or slanted sibling if there is one.
static Face *substitute_for(Face *face, uint32_t c) {
  FcPattern *found = first_with(c, false);
  if (!found) return NULL;
  bool has_weight = number(found, FC_WEIGHT, FC_WEIGHT_REGULAR) >= FC_WEIGHT_BOLD;
  bool wants_weight = face->weight >= BOLD && !has_weight, wants_slant = face->is_italic && !is_slanted(found);
  if (!wants_weight && !wants_slant) return keep(face, found, has_weight);
  FcPattern *sibling = styled(words(found, FC_FAMILY), face);
  bool fits = sibling && !strcmp(words(sibling, FC_FAMILY), words(found, FC_FAMILY)) && (!wants_weight || is_bold(sibling))
    && (!wants_slant || is_slanted(sibling)) && has_character(sibling, c) && is_usable(sibling);
  Face *other = fits ? keep(face, sibling, is_bold(sibling)) : keep(face, found, has_weight);
  if (sibling) FcPatternDestroy(sibling);
  return other;
}

// The last font of all: Times New Roman or one with the same widths, and otherwise the usual one without serifs.
static Face *last_for(Face *face) {
  static const char *const times[] = { "Times New Roman", "Tinos", "Liberation Serif" };
  FcPattern *found = styled(times[0], face);
  bool is_times = false;
  for (size_t i = 0; found && i < sizeof times / sizeof *times; i++) if (!strcasecmp(words(found, FC_FAMILY), times[i])) is_times = true;
  if (!is_times || !is_usable(found)) {
    if (found) FcPatternDestroy(found);
    found = styled("Sans", face);
  }
  Face *other = found && is_usable(found) ? keep(face, found, is_bold(found)) : NULL;
  if (found) FcPatternDestroy(found);
  return other;
}

// The font that shows a character which the face doesn't have, or 0 when nothing on this computer has it. `kind` is 1 for a
// Chinese character, 2 for an emoji that is shown as text, 3 for one in color, and 4 for the last font of all. From 5 on it
// is one that the CSS of our pages names after ours: Arial, `sans-serif` and `monospace`.
uint64_t lines_other(uint64_t handle, uint32_t c, uint32_t kind) {
  Face *face = (Face *)(uintptr_t)handle;
  if (!face || !FcInit()) return 0;
  if (kind == 4) return (uint64_t)(uintptr_t)last_for(face);
  // Nobody has worked out yet which fonts Chrome takes for those here.
  if (kind > 4) return 0;
  if (kind != 3) return (uint64_t)(uintptr_t)substitute_for(face, c);
  // Chrome looks for the font of a whole family, and takes that for every emoji.
  FcPattern *found = first_with(0x1f46a, true);
  return found ? (uint64_t)(uintptr_t)keep(face, found, true) : 0;
}
