// Opens fonts and tells their measures.
#include "faces.h"
#include <stdlib.h>
#include <string.h>

// How text is given to CoreText. `way` is 0 for any direction, 1 for all letters from the left and 2 for all from the right.
static CFDictionaryRef looks_of(CTFontRef font, int way, bool has_kerning) {
  CFMutableDictionaryRef looks = CFDictionaryCreateMutable(NULL, 0, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  CFDictionarySetValue(looks, kCTFontAttributeName, font);
  if (way) {
    int wanted = (way == 2 ? kCTWritingDirectionRightToLeft : kCTWritingDirectionLeftToRight) | kCTWritingDirectionOverride;
    CFNumberRef number = CFNumberCreate(NULL, kCFNumberIntType, &wanted);
    CFArrayRef ways = CFArrayCreate(NULL, (const void **)&number, 1, &kCFTypeArrayCallBacks);
    CFDictionarySetValue(looks, kCTWritingDirectionAttributeName, ways);
    CFRelease(ways);
    CFRelease(number);
  }
  if (!has_kerning) {
    int none = 0;
    CFNumberRef number = CFNumberCreate(NULL, kCFNumberIntType, &none);
    CFDictionarySetValue(looks, kCTKernAttributeName, number);
    CFRelease(number);
  }
  return looks;
}

// The same font with one thing about it that is different. Releases `value`.
static CTFontRef copy_with(CTFontRef font, CFStringRef name, CFTypeRef value) {
  const void *key = name;
  CFDictionaryRef looks = CFDictionaryCreate(NULL, &key, &value, 1, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  CTFontDescriptorRef wanted = CTFontDescriptorCreateWithAttributes(looks);
  CTFontRef copy = CTFontCreateCopyWithAttributes(font, CTFontGetSize(font), NULL, wanted);
  CFRelease(wanted);
  CFRelease(looks);
  CFRelease(value);
  return copy;
}
// The same font with its letters as far apart as its outlines say. Skia asks for that, and CoreText adds a little by itself.
static CTFontRef without_tracking(CTFontRef font) {
  int none = 0;
  return copy_with(font, CFSTR("NSCTFontUnscaledTrackingAttribute"), CFNumberCreate(NULL, kCFNumberIntType, &none));
}

// A new one, which keeps the font, in the size and the weight of another. Faces stay until the program ends, as there are
// only as many as texts look different.
Face *face_of(CTFontRef font, const Face *like) {
  Face *face = calloc(1, sizeof(Face));
  if (!face) return NULL;
  *face = (Face){
    .size = like->size, .points = like->points, .zoom = 1, .weight = like->weight, .is_italic = like->is_italic,
    .has_no_kerning = like->has_no_kerning, .has_no_ligatures = like->has_no_ligatures
  };
  if (like->points > 0 && has_axis(font, 'opsz')) {
    face->zoom = like->size / like->points;
    font = CTFontCreateCopyWithAttributes(font, like->points, NULL, NULL);
  } else if (has_table(font, 'sbix')) {
    // For others that want such a space, Chrome works it out itself: see `read_tracking`.
    font = without_tracking(font);
  } else {
    CFRetain(font);
  }
  face->font = font;
  face->plain = looks_of(font, 0, !like->has_no_kerning);
  face->rightward = looks_of(font, 1, !like->has_no_kerning);
  face->leftward = looks_of(font, 2, !like->has_no_kerning);
  read_tables(face);
  return face;
}

// The fonts in a file, or 0. They are only read once.
uint64_t lines_file(const uint8_t *path, size_t size) {
  CFURLRef url = CFURLCreateFromFileSystemRepresentation(NULL, path, (CFIndex)size, false);
  if (!url) return 0;
  CFArrayRef all = CTFontManagerCreateFontDescriptorsFromURL(url);
  CFRelease(url);
  CTFontDescriptorRef first = all && CFArrayGetCount(all) ? CFArrayGetValueAtIndex(all, 0) : NULL;
  if (first) CFRetain(first);
  if (all) CFRelease(all);
  return (uint64_t)(uintptr_t)first;
}

static void ask_for(CFMutableArrayRef features, const char *name, int value) {
  CFStringRef tag = CFStringCreateWithCString(NULL, name, kCFStringEncodingASCII);
  CFNumberRef number = CFNumberCreate(NULL, kCFNumberIntType, &value);
  const void *keys[] = { kCTFontOpenTypeFeatureTag, kCTFontOpenTypeFeatureValue }, *values[] = { tag, number };
  CFDictionaryRef one = CFDictionaryCreate(NULL, keys, values, 2, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  CFArrayAppendValue(features, one);
  CFRelease(one);
  CFRelease(number);
  CFRelease(tag);
}

// The features of `lines.Features`. Kerning and the marks of letters are always on.
static CFArrayRef features_of(bool is_tabular, bool has_ligatures, uint32_t forms) {
  CFMutableArrayRef features = CFArrayCreateMutable(NULL, 0, &kCFTypeArrayCallBacks);
  if (is_tabular) ask_for(features, "tnum", 1);
  if (!has_ligatures) { ask_for(features, "liga", 0); ask_for(features, "clig", 0); ask_for(features, "calt", 0); }
  for (int k = 0; k < 32; k++) {
    if (!(forms >> k & 1)) continue;
    char name[] = { k < 16 ? 'c' : 's', k < 16 ? 'v' : 's', (char)('0' + (k % 16 + 1) / 10), (char)('0' + (k % 16 + 1) % 10), 0 };
    ask_for(features, name, 1);
  }
  return features;
}

CTFontRef without_ligatures(CTFontRef font) {
  return copy_with(font, kCTFontFeatureSettingsAttribute, features_of(false, false, 0));
}
CTFontRef with_feature(CTFontRef font, const char *name) {
  CFMutableArrayRef features = CFArrayCreateMutable(NULL, 0, &kCFTypeArrayCallBacks);
  ask_for(features, name, 1);
  return copy_with(font, kCTFontFeatureSettingsAttribute, features);
}

// What the tables of a file say about pairs of letters. An app has three files.
static const Pairs *pairs_in(uint64_t file, CTFontRef font) {
  static struct { uint64_t file; Pairs pairs; } known[8];
  static int count = 0;
  for (int i = 0; i < count; i++) if (known[i].file == file) return &known[i].pairs;
  if (count == 8) return NULL;
  known[count].file = file;
  known[count].pairs = read_pairs(font);
  return &known[count++].pairs;
}

// A font of a file in a weight and a size. `size` counts pixels of the screen, and `points` those of CSS.
uint64_t lines_face(
  uint64_t file, uint32_t weight, bool is_italic, double size, double points, bool is_tabular, bool has_ligatures, bool joins_others,
  bool has_kerning, uint32_t forms
) {
  if (!file) return 0;
  const uint32_t tag = 'wght';
  CFNumberRef axis = CFNumberCreate(NULL, kCFNumberSInt32Type, &tag);
  CTFontDescriptorRef heavy = CTFontDescriptorCreateCopyWithVariation((CTFontDescriptorRef)(uintptr_t)file, axis, weight);
  CFArrayRef features = features_of(is_tabular, has_ligatures, forms);
  const void *key = kCTFontFeatureSettingsAttribute, *value = features;
  CFDictionaryRef more = CFDictionaryCreate(NULL, &key, &value, 1, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  CTFontDescriptorRef whole = heavy ? CTFontDescriptorCreateCopyWithAttributes(heavy, more) : NULL;
  CTFontRef font = whole ? CTFontCreateWithFontDescriptor(whole, size, NULL) : NULL;
  const Face like = {
    .size = size, .points = points, .weight = weight, .is_italic = is_italic, .has_no_kerning = !has_kerning,
    .has_no_ligatures = !joins_others
  };
  Face *face = font ? face_of(font, &like) : NULL;
  if (face) face->pairs = pairs_in(file, font);
  if (face && face->pairs) face->place = weight_in(face->pairs, weight);
  if (face) face->makes_wide_space = is_tabular && !glyph_of(font, 0x3000);
  if (face) face->is_leaned = is_italic && !(CTFontGetSymbolicTraits(font) & kCTFontTraitItalic);
  if (font) CFRelease(font);
  if (whole) CFRelease(whole);
  if (heavy) CFRelease(heavy);
  CFRelease(more);
  CFRelease(features);
  CFRelease(axis);
  return (uint64_t)(uintptr_t)face;
}

CGGlyph glyph_of(CTFontRef font, UniChar c) {
  CGGlyph glyph = 0;
  CTFontGetGlyphsForCharacters(font, &c, &glyph, 1);
  return glyph;
}
double width_of(CTFontRef font, CGGlyph glyph) {
  return CTFontGetAdvancesForGlyphs(font, kCTFontOrientationHorizontal, &glyph, NULL, 1);
}

// Three old fonts of the Mac stand higher in browsers than they say.
static bool is_classic(CTFontRef font) {
  CFStringRef family = CTFontCopyFamilyName(font);
  bool is = family && (CFEqual(family, CFSTR("Times")) || CFEqual(family, CFSTR("Helvetica")) || CFEqual(family, CFSTR("Courier")));
  if (family) CFRelease(family);
  return is;
}

// All in pixels of the screen, not rounded: how far the font goes up and down, the space between lines, the height of an x
// and of capital letters, how far below the baseline an underline is and its thickness, the width of the sign for a
// character that isn't there, 1 for one of the three old fonts, 65,536 times what is added behind every letter, 1 if no
// letter changes another one, 1 if letters don't join those beside the text, and the width of a space without any feature.
void lines_sizes(uint64_t handle, double *out, size_t count) {
  Face *face = (Face *)(uintptr_t)handle;
  if (!face || count < 13) return;
  CTFontRef font = face->font;
  CGGlyph x = glyph_of(font, 'x');
  CGRect bounds = x ? CTFontGetBoundingRectsForGlyphs(font, kCTFontOrientationHorizontal, &x, NULL, 1) : CGRectZero;
  double zoom = face->zoom;
  out[0] = CTFontGetAscent(font) * zoom;
  out[1] = CTFontGetDescent(font) * zoom;
  out[2] = CTFontGetLeading(font) * zoom;
  out[3] = (x ? CGRectGetMaxY(bounds) : CTFontGetXHeight(font)) * zoom;
  out[4] = CTFontGetCapHeight(font) * zoom;
  out[5] = -CTFontGetUnderlinePosition(font) * zoom;
  out[6] = CTFontGetUnderlineThickness(font) * zoom;
  out[7] = width_of(font, 0) * zoom;
  out[8] = is_classic(font);
  out[9] = face->tracking;
  out[10] = face->is_plain;
  out[11] = has_table(font, 'morx');
  out[12] = width_of(font, glyph_of(font, ' ')) * zoom;
}

// The name by which the system knows the font, and what its letters are made into: `Ayuthaya#bold,slant`. Gives its length, and
// only writes it when there is room.
uint64_t lines_name(uint64_t handle, uint8_t *out, size_t room) {
  Face *face = (Face *)(uintptr_t)handle;
  CFStringRef name = face ? CTFontCopyPostScriptName(face->font) : NULL;
  if (!name) return 0;
  const char *made = face->is_thickened ? face->is_leaned ? "#bold,slant" : "#bold" : face->is_leaned ? "#slant" : "";
  CFStringRef whole = CFStringCreateWithFormat(NULL, NULL, CFSTR("%@%s"), name, made);
  CFIndex used = 0;
  CFStringGetBytes(whole, CFRangeMake(0, CFStringGetLength(whole)), kCFStringEncodingUTF8, 0, false, out, (CFIndex)room, &used);
  CFRelease(whole);
  CFRelease(name);
  return (uint64_t)used;
}
