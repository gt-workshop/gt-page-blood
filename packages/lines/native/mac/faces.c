// Opens fonts and tells their measures.
#include "faces.h"
#include <stdlib.h>
#include <string.h>

// A new one, which keeps the font. Faces stay until the program ends, as there are only as many as texts look different.
Face *face_of(CTFontRef font, double size, uint32_t weight, bool is_italic) {
  Face *face = calloc(1, sizeof(Face));
  if (!face) return NULL;
  *face = (Face){ .font = (CTFontRef)CFRetain(font), .size = size, .weight = weight, .is_italic = is_italic };
  const void *font_key = kCTFontAttributeName, *font_value = font;
  face->plain = CFDictionaryCreate(NULL, &font_key, &font_value, 1, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  for (int k = 0; k < 2; k++) {
    int way = (k ? kCTWritingDirectionRightToLeft : kCTWritingDirectionLeftToRight) | kCTWritingDirectionOverride;
    CFNumberRef number = CFNumberCreate(NULL, kCFNumberIntType, &way);
    CFArrayRef ways = CFArrayCreate(NULL, (const void **)&number, 1, &kCFTypeArrayCallBacks);
    const void *keys[] = { kCTFontAttributeName, kCTWritingDirectionAttributeName }, *values[] = { font, ways };
    CFDictionaryRef looks = CFDictionaryCreate(NULL, keys, values, 2, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    if (k) face->leftward = looks; else face->rightward = looks;
    CFRelease(ways);
    CFRelease(number);
  }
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

// A font of a file in a weight and a size. `size` counts pixels of the screen.
uint64_t lines_face(uint64_t file, uint32_t weight, bool is_italic, double size, bool is_tabular, bool has_ligatures, uint32_t forms) {
  if (!file) return 0;
  const uint32_t tag = 'wght';
  CFNumberRef axis = CFNumberCreate(NULL, kCFNumberSInt32Type, &tag);
  CTFontDescriptorRef heavy = CTFontDescriptorCreateCopyWithVariation((CTFontDescriptorRef)(uintptr_t)file, axis, weight);
  CFArrayRef features = features_of(is_tabular, has_ligatures, forms);
  const void *key = kCTFontFeatureSettingsAttribute, *value = features;
  CFDictionaryRef more = CFDictionaryCreate(NULL, &key, &value, 1, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  CTFontDescriptorRef whole = heavy ? CTFontDescriptorCreateCopyWithAttributes(heavy, more) : NULL;
  CTFontRef font = whole ? CTFontCreateWithFontDescriptor(whole, size, NULL) : NULL;
  Face *face = font ? face_of(font, size, weight, is_italic) : NULL;
  if (font) CFRelease(font);
  if (whole) CFRelease(whole);
  if (heavy) CFRelease(heavy);
  CFRelease(more);
  CFRelease(features);
  CFRelease(axis);
  return (uint64_t)(uintptr_t)face;
}

static CGGlyph glyph_of(CTFontRef font, UniChar c) {
  CGGlyph glyph = 0;
  CTFontGetGlyphsForCharacters(font, &c, &glyph, 1);
  return glyph;
}
static double width_of(CTFontRef font, CGGlyph glyph) {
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
// character that isn't there, and 1 for one of the three old fonts.
void lines_sizes(uint64_t handle, double *out, size_t count) {
  Face *face = (Face *)(uintptr_t)handle;
  if (!face || count < 9) return;
  CTFontRef font = face->font;
  CGGlyph x = glyph_of(font, 'x');
  CGRect bounds = x ? CTFontGetBoundingRectsForGlyphs(font, kCTFontOrientationHorizontal, &x, NULL, 1) : CGRectZero;
  out[0] = CTFontGetAscent(font);
  out[1] = CTFontGetDescent(font);
  out[2] = CTFontGetLeading(font);
  out[3] = x ? CGRectGetMaxY(bounds) : CTFontGetXHeight(font);
  out[4] = CTFontGetCapHeight(font);
  out[5] = -CTFontGetUnderlinePosition(font);
  out[6] = CTFontGetUnderlineThickness(font);
  out[7] = width_of(font, 0);
  out[8] = is_classic(font);
}

// The name by which the system knows the font. Gives its length, and only writes it when there is room.
uint64_t lines_name(uint64_t handle, uint8_t *out, size_t room) {
  Face *face = (Face *)(uintptr_t)handle;
  CFStringRef name = face ? CTFontCopyPostScriptName(face->font) : NULL;
  if (!name) return 0;
  CFIndex used = 0;
  CFStringGetBytes(name, CFRangeMake(0, CFStringGetLength(name)), kCFStringEncodingUTF8, 0, false, out, (CFIndex)room, &used);
  CFRelease(name);
  return (uint64_t)used;
}
