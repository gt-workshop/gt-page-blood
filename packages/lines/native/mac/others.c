// The fonts of the system for characters that a font doesn't have, chosen as Chrome does in font_cache_mac.mm.
#include "faces.h"

static const CTFontSymbolicTraits TRAITS = kCTFontTraitItalic | kCTFontTraitBold | kCTFontTraitCondensed | kCTFontTraitExpanded;

static CFStringRef text_of(uint32_t c) {
  const uint8_t bytes[] = { (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16), (uint8_t)(c >> 24) };
  return CFStringCreateWithBytes(NULL, bytes, 4, kCFStringEncodingUTF32LE, false);
}
static bool is_called(CTFontRef font, CFStringRef key, CFStringRef name) {
  CFStringRef own = CTFontCopyName(font, key);
  bool is = own && CFStringCompare(own, name, kCFCompareCaseInsensitive) == kCFCompareEqualTo;
  if (own) CFRelease(own);
  return is;
}

// What CoreText calls the weights from 100 to 900.
static float weight_of(uint32_t css) {
  static const float all[] = { -0.80f, -0.60f, -0.40f, 0.0f, 0.23f, 0.30f, 0.40f, 0.56f, 0.62f };
  return css <= 50 || css >= 950 ? 0.0f : all[(css - 50) / 100];
}
static float own_weight(CTFontRef font) {
  CFDictionaryRef traits = CTFontCopyTraits(font);
  float weight = 0.0f;
  CFNumberRef number = traits ? CFDictionaryGetValue(traits, kCTFontWeightTrait) : NULL;
  if (number) CFNumberGetValue(number, kCFNumberFloatType, &weight);
  if (traits) CFRelease(traits);
  return weight;
}

static CFDictionaryRef pair_of(CFStringRef a, CFTypeRef x, CFStringRef b, CFTypeRef y) {
  const void *keys[] = { a, b }, *values[] = { x, y };
  return CFDictionaryCreate(NULL, keys, values, 2, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
}
static CTFontRef font_with(CFDictionaryRef looks, double size) {
  CTFontDescriptorRef desc = CTFontDescriptorCreateWithAttributes(looks);
  CTFontRef font = desc ? CTFontCreateWithFontDescriptor(desc, size, NULL) : NULL;
  if (desc) CFRelease(desc);
  return font;
}

// The same family in another weight, or NULL.
static CTFontRef sibling_of(CTFontRef font, CTFontSymbolicTraits traits, float weight, double size) {
  CFStringRef family = CTFontCopyFamilyName(font);
  if (!family) return NULL;
  CFNumberRef traits_number = CFNumberCreate(NULL, kCFNumberSInt32Type, &traits);
  CFNumberRef weight_number = CFNumberCreate(NULL, kCFNumberFloatType, &weight);
  CFDictionaryRef wanted = pair_of(kCTFontSymbolicTrait, traits_number, kCTFontWeightTrait, weight_number);
  CFDictionaryRef looks = pair_of(kCTFontFamilyNameAttribute, family, kCTFontTraitsAttribute, wanted);
  CTFontRef sibling = font_with(looks, size);
  CFRelease(looks);
  CFRelease(wanted);
  CFRelease(weight_number);
  CFRelease(traits_number);
  CFRelease(family);
  return sibling;
}
static bool font_has(CTFontRef font, uint32_t c) {
  CFCharacterSetRef all = CTFontCopyCharacterSet(font);
  bool has = all && CFCharacterSetIsLongCharacterMember(all, c);
  if (all) CFRelease(all);
  return has;
}

// An emoji that is shown as text, such as a phone in black and white. The system would give the one in color.
static CTFontRef sign_for(CTFontRef emoji, CFStringRef text, double size) {
  CFStringRef english = CFSTR("en");
  CFArrayRef languages = CFArrayCreate(NULL, (const void **)&english, 1, &kCFTypeArrayCallBacks);
  CFArrayRef next = CTFontCopyDefaultCascadeListForLanguages(emoji, languages);
  CFDictionaryRef looks = next ? pair_of(kCTFontNameAttribute, CFSTR("Apple Symbols"), kCTFontCascadeListAttribute, next) : NULL;
  CTFontRef symbols = looks ? font_with(looks, size) : NULL;
  CTFontRef font = symbols ? CTFontCreateForString(symbols, text, CFRangeMake(0, CFStringGetLength(text))) : NULL;
  if (symbols) CFRelease(symbols);
  if (looks) CFRelease(looks);
  if (next) CFRelease(next);
  CFRelease(languages);
  return font;
}

// The fonts that the CSS of our pages names after ours, and Times at the end: plain, bold, slanted, and both. On a Mac,
// `sans-serif` is Helvetica and `monospace` is Courier. Every weight above 500 is bold.
static CTFontRef named(const Face *face, uint32_t which) {
  static const CFStringRef names[][4] = {
    { CFSTR("Times-Roman"), CFSTR("Times-Bold"), CFSTR("Times-Italic"), CFSTR("Times-BoldItalic") },
    { CFSTR("ArialMT"), CFSTR("Arial-BoldMT"), CFSTR("Arial-ItalicMT"), CFSTR("Arial-BoldItalicMT") },
    { CFSTR("Helvetica"), CFSTR("Helvetica-Bold"), CFSTR("Helvetica-Oblique"), CFSTR("Helvetica-BoldOblique") },
    { CFSTR("Courier"), CFSTR("Courier-Bold"), CFSTR("Courier-Oblique"), CFSTR("Courier-BoldOblique") },
  };
  if (which >= sizeof names / sizeof *names) return NULL;
  return CTFontCreateWithName(names[which][(face->weight > 500 ? 1 : 0) + (face->is_italic ? 2 : 0)], face->size, NULL);
}

// A family without slanted letters of its own still asks others for theirs.
static CTFontSymbolicTraits wanted_traits(const Face *face) {
  return CTFontGetSymbolicTraits(face->font) | (face->is_italic ? kCTFontTraitItalic : 0);
}

// What the system shows a character with in the style of a face.
static CTFontRef substitute_for(const Face *face, uint32_t c, bool is_emoji) {
  // Chrome asks for a whole number of pixels here.
  double size = (double)(int)(face->size + 0.5);
  CFStringRef text = text_of(c);
  if (!text) return NULL;
  CTFontRef font = CTFontCreateForString(face->font, text, CFRangeMake(0, CFStringGetLength(text)));
  if (font && is_called(font, kCTFontPostScriptNameKey, CFSTR("LastResort"))) { CFRelease(font); font = NULL; }
  if (font && is_emoji && (is_called(font, kCTFontFamilyNameKey, CFSTR("Apple Color Emoji")) || is_called(font, kCTFontFamilyNameKey, CFSTR(".Apple Color Emoji UI")))) {
    CTFontRef sign = sign_for(font, text, size);
    CFRelease(font);
    font = sign;
  }
  CFRelease(text);
  if (!font) return NULL;
  CTFontSymbolicTraits wanted = wanted_traits(face), found = CTFontGetSymbolicTraits(font);
  float weight = weight_of(face->weight), found_weight = own_weight(font);
  if ((wanted & TRAITS) != (found & TRAITS) || weight != found_weight) {
    CTFontRef better = sibling_of(font, wanted, weight, size);
    if (better && (CTFontGetSymbolicTraits(better) != found || own_weight(better) != found_weight) && font_has(better, c)) {
      CFRelease(font);
      font = (CTFontRef)CFRetain(better);
    }
    if (better) CFRelease(better);
  }
  return font;
}

// A font in a size, with all of its characters. When the system gives a font for a sign, such as Apple Symbols, it hides
// those that it would take from another one. Chrome reads the font itself.
static CTFontRef whole_font(CTFontRef font, double size) {
  CGFontRef letters = CTFontCopyGraphicsFont(font, NULL);
  CTFontRef whole = CTFontCreateWithGraphicsFont(letters, size, NULL, NULL);
  CFCharacterSetRef all = CTFontCopyCharacterSet(whole), shown = CTFontCopyCharacterSet(font);
  bool hides = !CFEqual(all, shown);
  CFRelease(shown);
  CFRelease(all);
  CFRelease(letters);
  if (hides) return whole;
  CFRelease(whole);
  return CTFontGetSize(font) == size ? (CTFontRef)CFRetain(font) : CTFontCreateCopyWithAttributes(font, size, NULL, NULL);
}

// The face with this font among those that were found before, or a new one.
static Face *keep(Face *face, CTFontRef font, bool is_thickened, bool is_leaned) {
  for (Face *other = face->others; other; other = other->next) {
    if (CFEqual(other->given, font) && other->is_thickened == is_thickened && other->is_leaned == is_leaned) return other;
  }
  CTFontRef wanted = face->has_no_ligatures ? without_ligatures(font) : (CTFontRef)CFRetain(font);
  Face *other = face_of(wanted, face);
  CFRelease(wanted);
  if (!other) return NULL;
  other->given = CFRetain(font);
  other->is_thickened = is_thickened;
  other->is_leaned = is_leaned;
  other->next = face->others;
  face->others = other;
  return other;
}

// The font that shows a character which the face doesn't have, or 0 when nothing on this Mac has it. `kind` is 1 for a
// Chinese character, 2 for an emoji that is shown as text and 3 for one in color. From 4 on it is a font that the page names,
// whatever the character: Times, Arial, `sans-serif` and `monospace`.
uint64_t lines_other(uint64_t handle, uint32_t c, uint32_t kind) {
  Face *face = (Face *)(uintptr_t)handle;
  if (!face) return 0;
  // The font of the first Chinese character is used for all others that it has.
  if (kind == 1 && face->ideographs && font_has(face->ideographs->font, c)) return (uint64_t)(uintptr_t)face->ideographs;
  CTFontRef found = kind == 3 ? CTFontCreateWithName(CFSTR("Apple Color Emoji"), face->size, NULL)
    : kind >= 4 ? named(face, kind - 4) : substitute_for(face, c, kind == 2);
  if (!found) return 0;
  CTFontRef sized = whole_font(found, face->size);
  // Chrome makes letters as they are wanted if the font has none. Emoji are only slanted, and the fonts of the page have all.
  CTFontSymbolicTraits made = kind >= 4 ? 0 : wanted_traits(face) & ~CTFontGetSymbolicTraits(found);
  Face *other = keep(face, sized, made & kCTFontTraitBold && kind != 3, made & kCTFontTraitItalic);
  CFRelease(sized);
  CFRelease(found);
  if (kind == 1 && !face->ideographs) face->ideographs = other;
  return (uint64_t)(uintptr_t)other;
}

// Whether a font has a sign for every one of these characters.
bool lines_has(uint64_t handle, const uint8_t *text, size_t size) {
  const Face *face = (const Face *)(uintptr_t)handle;
  CFStringRef string = face ? CFStringCreateWithBytes(NULL, text, (CFIndex)size, kCFStringEncodingUTF8, false) : NULL;
  if (!string) return false;
  UniChar units[64];
  CGGlyph glyphs[64];
  CFIndex count = CFStringGetLength(string);
  bool has = count <= 64;
  if (has) {
    CFStringGetCharacters(string, CFRangeMake(0, count), units);
    bool is_made = count == 1 && units[0] == 0x3000 && face->makes_wide_space;
    has = is_made || CTFontGetGlyphsForCharacters(face->font, units, glyphs, count);
  }
  CFRelease(string);
  return has;
}
