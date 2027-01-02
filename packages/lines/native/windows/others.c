// The fonts of the system for characters that a font doesn't have, chosen as Chrome does in font_fallback_win.cc and
// font_cache_skia_win.cc.
#include "faces.h"
#include "given.h"
#include <stdlib.h>
#include <string.h>

// From this weight on, a font has to be a bold one or is made bold.
enum { BOLD = 600 };
enum { NORMAL = 400 };

static const uint32_t HAN = NAME('H', 'a', 'n', 'i'), HIRAGANA = NAME('H', 'i', 'r', 'a'), HANGUL = NAME('H', 'a', 'n', 'g');
// Traditional Chinese, which Unicode has no script for.
static const uint32_t TRADITIONAL = NAME('H', 'a', 'n', 't');

// The fonts for each script, the best one first. The list with no name is for signs that Chrome shows in a font for emoji.
static const struct { char script[5]; const WCHAR *families; } FAMILIES[] = {
  { "Arab", L"Tahoma\0Segoe UI\0" }, { "Armn", L"Segoe UI\0Sylfaen\0" }, { "Beng", L"Nirmala UI\0Vrinda\0" },
  { "Brah", L"Segoe UI Historic\0" }, { "Brai", L"Segoe UI Symbol\0" }, { "Bugi", L"Leelawadee UI\0" },
  { "Cans", L"Gadugi\0Euphemia\0" }, { "Cari", L"Segoe UI Historic\0" }, { "Cher", L"Gadugi\0Plantagenet\0" },
  { "Copt", L"Segoe UI Symbol\0" }, { "Xsux", L"Segoe UI Historic\0" }, { "Cprt", L"Segoe UI Historic\0" },
  { "Cyrl", L"Times New Roman\0" }, { "Dsrt", L"Segoe UI Symbol\0" }, { "Deva", L"Nirmala UI\0Mangal\0" },
  { "Egyp", L"Segoe UI Historic\0" },
  { "Ethi", L"Nyala\0Abyssinica SIL\0Ethiopia Jiret\0Visual Geez Unicode\0GF Zemen Unicode\0Ebrima\0" },
  { "Geor", L"Sylfaen\0Segoe UI\0" }, { "Glag", L"Segoe UI Historic\0Segoe UI Symbol\0" },
  { "Goth", L"Segoe UI Historic\0Segoe UI Symbol\0" }, { "Grek", L"Times New Roman\0" }, { "Gujr", L"Nirmala UI\0Shruti\0" },
  { "Guru", L"Nirmala UI\0Raavi\0" }, { "Hang", L"Noto Sans KR\0Noto Sans CJK KR\0Malgun Gothic\0Gulim\0" },
  { "Hebr", L"David\0Segoe UI\0" }, { "Armi", L"Segoe UI Historic\0" }, { "Phli", L"Segoe UI Historic\0" },
  { "Prti", L"Segoe UI Historic\0" }, { "Java", L"Javanese Text\0" }, { "Knda", L"Tunga\0Nirmala UI\0" },
  { "Hira", L"Noto Sans JP\0Noto Sans CJK JP\0Meiryo\0Yu Gothic\0MS PGothic\0Microsoft YaHei\0" },
  { "Khar", L"Segoe UI Historic\0" }, { "Khmr", L"Leelawadee UI\0Khmer UI\0Khmer OS\0MoolBoran\0DaunPenh\0" },
  { "Laoo", L"Leelawadee UI\0Lao UI\0DokChampa\0Saysettha OT\0Phetsarath OT\0Code2000\0" }, { "Latn", L"Times New Roman\0" },
  { "Lisu", L"Segoe UI\0" }, { "Lyci", L"Segoe UI Historic\0" }, { "Lydi", L"Segoe UI Historic\0" },
  { "Mlym", L"Nirmala UI\0Kartika\0" }, { "Mtei", L"Nirmala UI\0" }, { "Merc", L"Segoe UI Historic\0Segoe UI Symbol\0" },
  { "Mong", L"Mongolian Baiti\0" }, { "Mymr", L"Myanmar Text\0Padauk\0Parabaik\0Myanmar3\0Code2000\0" },
  { "Talu", L"Microsoft New Tai Lue\0" }, { "Nkoo", L"Ebrima\0" }, { "Ogam", L"Segoe UI Historic\0Segoe UI Symbol\0" },
  { "Olck", L"Nirmala UI\0" }, { "Ital", L"Segoe UI Historic\0Segoe UI Symbol\0" }, { "Xpeo", L"Segoe UI Historic\0" },
  { "Sarb", L"Segoe UI Historic\0" }, { "Orya", L"Kalinga\0ori1Uni\0Lohit Oriya\0Nirmala UI\0" },
  { "Orkh", L"Segoe UI Historic\0Segoe UI Symbol\0" }, { "Osma", L"Ebrima\0" }, { "Phag", L"Microsoft PhagsPa\0" },
  { "Runr", L"Segoe UI Historic\0Segoe UI Symbol\0" }, { "Shaw", L"Segoe UI Historic\0" },
  { "Hani", L"Noto Sans SC\0Noto Sans CJK SC\0Microsoft YaHei\0simsun\0" }, { "Sinh", L"Iskoola Pota\0AksharUnicode\0Nirmala UI\0" },
  { "Sora", L"Nirmala UI\0" }, { "Syrc", L"Estrangelo Edessa\0Estrangelo Nisibin\0Code2000\0" }, { "Tale", L"Microsoft Tai Le\0" },
  { "Taml", L"Nirmala UI\0Latha\0" }, { "Telu", L"Nirmala UI\0Gautami\0" }, { "Thaa", L"MV Boli\0" },
  { "Thai", L"Tahoma\0Leelawadee UI\0Leelawadee\0" }, { "Tibt", L"Microsoft Himalaya\0Jomolhari\0Tibetan Machine Uni\0" },
  { "Tfng", L"Ebrima\0" }, { "Hant", L"Noto Sans TC\0Noto Sans CJK TC\0Microsoft JhengHei\0pmingli\0" }, { "Vaii", L"Ebrima\0" },
  { "Yiii", L"Microsoft Yi Baiti\0Nuosu SIL\0Code2000\0" }
};
static const WCHAR SIGNS[] = L"Segoe UI Symbol\0", PLAIN_EMOJI[] = L"Segoe UI Symbol\0Segoe UI Emoji\0";
static const WCHAR COLORED_EMOJI[] = L"Segoe UI Emoji\0Segoe UI Symbol\0", MATHEMATICS[] = L"Cambria Math\0Segoe UI Symbol\0Code2000\0";
// Fonts with very many characters, for when those of the script don't have one.
static const WCHAR LARGE_FOR_HAN[] = L"arial unicode ms\0ms pgothic\0simsun\0gulim\0pmingliu\0wenquanyi zen hei\0ar pl shanheisun uni\0"
  L"ar pl zenkai uni\0han nom a\0code2000\0";
static const WCHAR LARGE[] = L"tahoma\0arial unicode ms\0lucida sans unicode\0microsoft sans serif\0palatino linotype\0dejavu serif\0"
  L"dejavu sasns\0freeserif\0freesans\0gentium\0gentiumalt\0ms pgothic\0simsun\0gulim\0pmingliu\0code2000\0";

// Blocks of Unicode with signs that no script owns, and the fonts for them.
static const struct { uint32_t from, to; const WCHAR *families; } SIGN_BLOCKS[] = {
  { 0x2190, 0x23ff, MATHEMATICS }, { 0x25a0, 0x25ff, MATHEMATICS }, { 0x2600, 0x27bf, SIGNS }, { 0x27c0, 0x27ff, MATHEMATICS },
  { 0x2900, 0x2aff, MATHEMATICS }, { 0x2b00, 0x2bff, SIGNS }, { 0x10330, 0x1034f, SIGNS }, { 0x1d400, 0x1d7ff, MATHEMATICS },
  { 0x1ee00, 0x1eeff, MATHEMATICS }, { 0x1f0a0, 0x1f0ff, SIGNS }, { 0x1f100, 0x1f1ff, PLAIN_EMOJI }, { 0x1f300, 0x1f5ff, SIGNS },
  { 0x1f600, 0x1f64f, PLAIN_EMOJI }, { 0x1f680, 0x1f77f, SIGNS }, { 0x1f780, 0x1f7ff, MATHEMATICS }
};
// The script of signs that several scripts use, by their block.
static const struct { uint32_t from, to, script; } SCRIPT_BLOCKS[] = {
  { 0x370, 0x3ff, NAME('G', 'r', 'e', 'k') }, { 0x530, 0x58f, NAME('A', 'r', 'm', 'n') }, { 0x600, 0x6ff, NAME('A', 'r', 'a', 'b') },
  { 0x900, 0x97f, NAME('D', 'e', 'v', 'a') }, { 0xc80, 0xcff, NAME('K', 'n', 'd', 'a') }, { 0xe00, 0xe7f, NAME('T', 'h', 'a', 'i') },
  { 0x10a0, 0x10ff, NAME('G', 'e', 'o', 'r') }, { 0x3000, 0x303f, NAME('H', 'a', 'n', 'i') }, { 0x3040, 0x30ff, NAME('H', 'i', 'r', 'a') }
};
#define COUNT(list) (sizeof (list) / sizeof *(list))

// The script of Chinese characters in the first of the person's languages that has them.
static uint32_t script_for_han(void) {
  static uint32_t known;
  WCHAR names[512];
  ULONG count = 0, size = COUNT(names);
  if (known) return known;
  known = HAN;
  if (!GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &count, names, &size)) return known;
  for (const WCHAR *name = names; *name; name += wcslen(name) + 1) {
    if (!_wcsnicmp(name, L"ja", 2)) return known = HIRAGANA;
    if (!_wcsnicmp(name, L"ko", 2)) return known = HANGUL;
    bool is_traditional = wcsstr(name, L"Hant") || wcsstr(name, L"TW") || wcsstr(name, L"HK") || wcsstr(name, L"MO");
    if (!_wcsnicmp(name, L"zh", 2)) return known = is_traditional ? TRADITIONAL : HAN;
  }
  return known;
}
static uint32_t script_of(uint32_t c) {
  const Part *parts;
  WCHAR text[2];
  if (c > 0xff00 && c < 0xff5f) return script_for_han();
  uint32_t name = parts_of(text, write_character(c, text), &parts) ? name_of_script(parts->script) : 0;
  bool is_shared = !name || name == NAME('Z', 'y', 'y', 'y') || name == NAME('Z', 'i', 'n', 'h') || name == NAME('Z', 'z', 'z', 'z');
  for (size_t i = 0; is_shared && i < COUNT(SCRIPT_BLOCKS); i++)
    if (c >= SCRIPT_BLOCKS[i].from && c <= SCRIPT_BLOCKS[i].to) name = SCRIPT_BLOCKS[i].script;
  if (name == NAME('K', 'a', 'n', 'a')) return HIRAGANA;
  if (name == NAME('B', 'o', 'p', 'o')) return TRADITIONAL;
  return name == HAN ? script_for_han() : name;
}

#include <stdio.h>
#include <stdlib.h>
static double try_ms(void) { LARGE_INTEGER n, f; QueryPerformanceCounter(&n); QueryPerformanceFrequency(&f); return n.QuadPart * 1e3 / f.QuadPart; }
static void try_say(const char *what, double since) { if (getenv("GT_TIMES")) { fprintf(stderr, "GT_TIMES %.2f %s %.2f\n", try_ms(), what, try_ms() - since); fflush(stderr); } }
static Families *families(void) {
  static Families *all;
  Factory *f = factory();
  double at = try_ms();
  bool is_new = !all;
  if (!all && f) f->table->GetSystemFontCollection(f, &all, FALSE);
  if (is_new) try_say("fonts:system", at);
  return all;
}
static Family *family_called(const WCHAR *name) {
  Families *all = families();
  Family *family = NULL;
  UINT32 at;
  BOOL is_there = FALSE;
  if (all && SUCCEEDED(all->table->FindFamilyName(all, name, &at, &is_there)) && is_there) all->table->GetFontFamily(all, at, &family);
  return family;
}
// The font of a family in a style, as the family really has it. What Windows makes up only counts for fonts with pictures of
// their letters, which people in Korea like better that way.
static Found *styled(Family *family, uint32_t weight, uint32_t style) {
  Found *found = NULL;
  while (SUCCEEDED(family->table->GetFirstMatchingFont(family, weight, NORMAL_WIDTH, style, &found)) && found) {
    uint32_t made_up = found->table->GetSimulations(found);
    if (!made_up || (weight == NORMAL && style == UPRIGHT)) break;
    Font *font = font_of(found);
    if (font && has_table(font->letters, NAME('E', 'B', 'D', 'T'))) break;
    RELEASE(found);
    if (made_up & MADE_BOLD) weight = NORMAL;
    else style = UPRIGHT;
  }
  return found;
}

Font *font_called(const char *name, size_t size) {
  WCHAR wide[LF_FACESIZE] = { 0 };
  const int length = MultiByteToWideChar(CP_UTF8, 0, name, (int)size, wide, LF_FACESIZE - 1);
  Family *family = length ? family_called(wide) : NULL;
  Found *found = family ? styled(family, NORMAL, UPRIGHT) : NULL;
  Font *font = found ? font_of(found) : NULL;
  RELEASE(family);
  RELEASE(found);
  return font;
}

// The face with a font among those that were found before, or a new one.
static Face *keep(Face *face, Font *font, bool is_thickened, bool is_leaned) {
  if (!font) return NULL;
  for (Face *f = face->others; f; f = f->next) if (f->font == font && f->is_thickened == is_thickened && f->is_leaned == is_leaned) return f;
  // What the face lacks for Hebrew, this one may have.
  Face like = *face;
  like.has_no_kerning &= !(features_of(font->letters, TAG('h', 'e', 'b', 'r')) & 8);
  Face *other = face_of(font, &like);
  if (!other) return NULL;
  other->is_thickened = is_thickened;
  other->is_leaned = is_leaned;
  other->next = face->others;
  return face->others = other;
}
// A family in a style. What it lacks of that is made up. Lets go of the family.
static Face *face_in(Face *face, Family *family, uint32_t weight, uint32_t style) {
  Found *found = family ? styled(family, weight, style) : NULL;
  RELEASE(family);
  if (!found) return NULL;
  bool is_bold = found->table->GetWeight(found) >= BOLD, is_slanted = found->table->GetStyle(found) != UPRIGHT;
  Font *font = font_of(found);
  RELEASE(found);
  return keep(face, font, weight >= BOLD && !is_bold, style != UPRIGHT && !is_slanted);
}
static uint32_t style_of(const Face *face) { return face->is_italic ? ITALIC : UPRIGHT; }
static Face *face_called(Face *face, const WCHAR *name) { return face_in(face, family_called(name), face->weight, style_of(face)); }
// The first family of a list that is there.
static Face *first_of(Face *face, const WCHAR *names) {
  Face *other = NULL;
  for (const WCHAR *name = names; names && !other && *name; name += wcslen(name) + 1) other = face_called(face, name);
  return other;
}

// Chrome has one family for most of what is beyond the first plane.
static const WCHAR *names_beyond(uint32_t c) {
  if (c >= 0x30000 || (c >= 0x2ebf0 && c <= 0x2ee5f)) return L"simsun-extg\0";
  if (c >= 0x20000) return script_for_han() == TRADITIONAL ? L"pmingliu-extb\0" : L"simsun-extb\0";
  return c >= 0x10000 ? L"code2001\0" : L"lucida sans unicode\0";
}
static const WCHAR *names_for(uint32_t c, uint32_t script) {
  for (size_t i = 0; i < COUNT(SIGN_BLOCKS); i++) if (c >= SIGN_BLOCKS[i].from && c <= SIGN_BLOCKS[i].to) return SIGN_BLOCKS[i].families;
  for (size_t i = 0; c < 0x10000 && i < COUNT(FAMILIES); i++) if (!memcmp(FAMILIES[i].script, &script, 4)) return FAMILIES[i].families;
  return names_beyond(c);
}
// What DirectWrite itself takes for a character. Chrome then asks for the family of that, in the style that it came with.
static Face *choice_of_system(Face *face, uint32_t c) {
  static Fallback *fallback;
  Factory *f = factory();
  WCHAR text[2];
  Given given = give(text, write_character(c, text));
  Found *found = NULL;
  Family *family = NULL;
  UINT32 mapped;
  FLOAT scale;
  if (!fallback && (!f || FAILED(f->table->GetSystemFontFallback(f, &fallback)))) return NULL;
  fallback->table->MapCharacters(
    fallback, &given.source, 0, given.count, families(), NULL, face->weight, style_of(face), NORMAL_WIDTH, &mapped, &found, &scale
  );
  if (!found) return NULL;
  const uint32_t weight = found->table->GetWeight(found), style = found->table->GetStyle(found);
  found->table->GetFontFamily(found, &family);
  RELEASE(found);
  return face_in(face, family, weight, style);
}

// Whether the edges of letters are smoothed with colors. Chrome only likes Consolas for `monospace` then.
static bool has_clear_type(void) {
  UINT kind = 0;
  return SystemParametersInfoW(SPI_GETFONTSMOOTHINGTYPE, 0, &kind, 0) && kind == FE_FONTSMOOTHINGCLEARTYPE;
}
static Face *substitute_for(Face *face, uint32_t c, const WCHAR *names) {
  uint32_t script = names ? 0 : script_of(c);
  Face *other = first_of(face, names ? names : names_for(c, script));
  if (other && glyph_of(other, c)) return other;
  bool is_han = script == HAN;
  for (const WCHAR *name = is_han ? LARGE_FOR_HAN : LARGE; *name; name += wcslen(name) + 1) {
    other = face_called(face, name);
    if (other && glyph_of(other, c)) return other;
  }
  other = choice_of_system(face, c);
  return other && glyph_of(other, c) ? other : NULL;
}

// The font that shows a character which the face doesn't have, or 0 when nothing on this computer has it. `kind` is 1 for a
// Chinese character, 2 for an emoji that is shown as text, 3 for one in color, and 4 for the font of pages that ask for none.
// From 5 on it is one that the CSS of our pages names after ours: Arial, `sans-serif` and `monospace`. And 8 is what Windows
// itself takes, for letters of its own windows, as Chromium asks for it in font_fallback_win.cc of ui/gfx.
uint64_t lines_other(uint64_t handle, uint32_t c, uint32_t kind) {
  Face *face = (Face *)(uintptr_t)handle;
  if (!face) return 0;
  if (kind == 4) return (uint64_t)(uintptr_t)first_of(face, L"Times New Roman\0Arial\0");
  // Arial is also what Chrome's settings have for `sans-serif` here.
  if (kind == 5 || kind == 6) return (uint64_t)(uintptr_t)face_called(face, L"Arial");
  if (kind == 7) return (uint64_t)(uintptr_t)face_called(face, has_clear_type() ? L"Consolas" : L"Courier New");
  Face *own = kind == 8 ? choice_of_system(face, c) : NULL;
  if (own && glyph_of(own, c)) return (uint64_t)(uintptr_t)own;
  return (uint64_t)(uintptr_t)substitute_for(face, c, kind == 3 ? COLORED_EMOJI : kind == 2 ? PLAIN_EMOJI : NULL);
}
