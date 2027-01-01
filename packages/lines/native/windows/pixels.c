// Draws letters as Skia does for Chrome: SkScalerContext_win_dw.cpp says how it asks DirectWrite, SkMaskGamma.cpp what it makes of
// the answer, and Chrome's font_render_params_win.cc what it takes from the settings of Windows.
#include "pixels.h"
#include <math.h>
#include <stdlib.h>

// How DirectWrite draws: with whole pixels, by the pictures of letters or by their outlines, which are smooth in one direction or
// in both, and whether the letters are as far apart as their pictures.
enum { ROUGH = 1, PICTURES = 2, SMOOTH = 4, SMOOTHER = 5 };
enum { AS_DESIGNED = 0, AS_PICTURES = 1 };
enum { FITTED = 2, WITHOUT_COLORS = 1 };
// The kinds of pixels that it gives: with a number for each, or for each stripe.
enum { WHOLE = 0, STRIPED = 1 };
// Letters that are larger than this never have colored edges.
enum { MOST_WITH_COLORS = 48 };

// How somebody has set up this computer, and by that, what a letter has to cover in eight shades from black to white.
typedef struct { bool has_stripes, is_blue_first; uint8_t covered[8][256]; } Settings;
static Settings settings;
static bool is_known;
void look_again(void) { is_known = false; }

// Opens what Windows notes when somebody uses its tool for the sharpness of text. Gives false without that.
static bool open_choice(HKEY *out) {
  DISPLAY_DEVICEW screen = { .cb = sizeof screen };
  for (DWORD i = 0; EnumDisplayDevicesW(NULL, i, &screen, 0); i++) {
    if (!(screen.StateFlags & DISPLAY_DEVICE_PRIMARY_DEVICE)) continue;
    WCHAR key[128] = L"SOFTWARE\\Microsoft\\Avalon.Graphics\\";
    const WCHAR *name = wcsrchr(screen.DeviceName, L'\\');
    wcscat_s(key, 128, name ? name + 1 : screen.DeviceName);
    return !RegOpenKeyExW(HKEY_CURRENT_USER, key, 0, KEY_READ, out);
  }
  return false;
}
static void find_stripes(HKEY choice, Settings *out) {
  enum { RED_FIRST = 1, BLUE_FIRST = 2 };
  BOOL is_smooth = FALSE;
  UINT how = 0, order = 0;
  DWORD chosen = 0, size = sizeof chosen;
  SystemParametersInfoW(SPI_GETFONTSMOOTHING, 0, &is_smooth, 0);
  SystemParametersInfoW(SPI_GETFONTSMOOTHINGTYPE, 0, &how, 0);
  if (choice && !RegQueryValueExW(choice, L"PixelStructure", NULL, NULL, (BYTE *)&chosen, &size)) order = chosen;
  else if (SystemParametersInfoW(SPI_GETFONTSMOOTHINGORIENTATION, 0, &chosen, 0)) order = chosen == FE_FONTSMOOTHINGORIENTATIONBGR ? BLUE_FIRST : RED_FIRST;
  out->has_stripes = is_smooth && how == FE_FONTSMOOTHINGCLEARTYPE && (order == RED_FIRST || order == BLUE_FIRST);
  out->is_blue_first = order == BLUE_FIRST;
}

// One of eight shades as a number up to 255, and the one that a number of a color belongs to.
static uint32_t shade_at(uint32_t k) { return k << 5 | k << 2 | k >> 1; }
static uint32_t rounded(uint32_t number) { return shade_at((number & 255) >> 5); }

static float light_of(float number, float gamma) {
  if (gamma > 0) return powf(number, gamma);
  return number <= 0.04045f ? number / 12.92f : powf((number + 0.055f) / 1.055f, 2.4f);
}
static float number_of(float light, float gamma) {
  if (gamma > 0) return powf(light, 1 / gamma);
  return light <= 0.0031308f ? light * 12.92f : 1.055f * powf(light, 1 / 2.4f) - 0.055f;
}
// Makes letters look as if light was mixed and not its numbers. Nobody knows what is behind a letter here, so Skia thinks of the
// opposite of its color. Dark letters also get a bit thicker. Without the person's choice, Chrome takes the most `contrast`, and
// the curve of sRGB, for which `gamma` is 0.
static void find_covered(HKEY choice, Settings *out) {
  Factory *all = factory();
  Sharpness *chosen = NULL;
  float contrast = 1, gamma = 0;
  if (choice && all && SUCCEEDED(all->table->CreateRenderingParams(all, &chosen))) {
    // Skia keeps both as bytes.
    contrast = roundf(fminf(fmaxf(chosen->table->GetEnhancedContrast(chosen), 0), 1) * 255) / 255;
    gamma = fminf(floorf(fmaxf(chosen->table->GetGamma(chosen), 0) * 64), 255) / 64;
    RELEASE(chosen);
  }
  for (uint32_t k = 0; k < 8; k++) {
    const float ink = (float)shade_at(k) / 255, paper = 1 - ink;
    const float ink_light = light_of(ink, gamma), paper_light = light_of(paper, gamma);
    for (uint32_t i = 0; i < 256; i++) {
      const float raw = (float)i / 255, share = raw + (1 - raw) * contrast * paper_light * raw;
      const float seen = number_of(ink_light * share + (1 - share) * paper_light, gamma);
      out->covered[k][i] = (uint8_t)floorf(255 * (seen - paper) / (ink - paper) + 0.5f);
    }
  }
}
static const Settings *settings_now(void) {
  HKEY choice = NULL;
  if (is_known) return &settings;
  if (!open_choice(&choice)) choice = NULL;
  find_stripes(choice, &settings);
  find_covered(choice, &settings);
  if (choice) RegCloseKey(choice);
  is_known = true;
  return &settings;
}

// Three bits for what the left, the middle and the right stripe of a pixel show, and then for how light that is together.
uint32_t shade_of(uint32_t color) {
  const uint32_t red = rounded(color >> 16), green = rounded(color >> 8), blue = rounded(color);
  const uint32_t light = (red * 54 + green * 183 + blue * 19) >> 8;
  const bool is_blue_first = settings_now()->is_blue_first;
  return ((is_blue_first ? blue : red) >> 5) << 9 | (green >> 5) << 6 | ((is_blue_first ? red : blue) >> 5) << 3 | light >> 5;
}
Color color_of(uint32_t shade) {
  const float left = (float)shade_at(shade >> 9 & 7) / 255, middle = (float)shade_at(shade >> 6 & 7) / 255;
  const float right = (float)shade_at(shade >> 3 & 7) / 255;
  return settings_now()->is_blue_first ? (Color){ right, middle, left, 1 } : (Color){ left, middle, right, 1 };
}

// Whether the outlines have instructions how to fit them to the pixels.
static bool is_hinted(Letters *letters) {
  enum { VERSION_1 = 0x10000, MOST_INSTRUCTIONS = 26 };
  Held held = hold_table(letters, NAME('m', 'a', 'x', 'p'));
  const bool is = u32(held.table, 0) == VERSION_1 && u16(held.table, MOST_INSTRUCTIONS);
  let_go(letters, held);
  return is;
}
// How smooth a font wants to be in a size, or 0 if it doesn't say.
static int smoothness_of(Letters *letters, uint32_t size) {
  enum { BOTH_WAYS = 8 };
  Held held = hold_table(letters, NAME('g', 'a', 's', 'p'));
  const Table t = held.table;
  int out = 0;
  for (uint32_t i = 0; !out && u16(t, 0) >= 1 && i < u16(t, 2); i++)
    if (size <= u16(t, 4 + 4 * i)) out = u16(t, 6 + 4 * i) & BOTH_WAYS ? SMOOTHER : SMOOTH;
  let_go(letters, held);
  return out;
}
typedef struct { int drawn, measured; float size; } Way;
static Way way_of(const Face *face) {
  Letters *letters = face->font->letters;
  const float size = (float)face->size, rounded = size_of_pictures(face);
  if (face->has_pictures) return (Way){ face->is_leaned ? SMOOTHER : PICTURES, AS_PICTURES, rounded };
  const int asked = smoothness_of(letters, (uint32_t)lroundf(rounded));
  if (asked) return (Way){ asked, AS_DESIGNED, size };
  // Nobody has ever seen small letters of old fonts with edges that are smooth from top to bottom.
  return size > 20 || !is_hinted(letters) ? (Way){ SMOOTHER, AS_DESIGNED, size } : (Way){ SMOOTH, AS_DESIGNED, rounded };
}

// Asks DirectWrite for a letter. NULL if there is nothing to be seen of it in this way.
static Pixels *analyze(const Face *face, Letters *letters, uint32_t glyph, uint32_t quarter, const Way *way, int kind, RECT *edges) {
  Factory *all = factory();
  Pixels *out = NULL;
  const UINT16 number = (UINT16)glyph;
  const FLOAT step = 0;
  const Offset place = { 0, 0 };
  const Run run = { letters, way->size, 1, &number, &step, &place, FALSE, 0 };
  // Letters that are made slanted lean by a quarter of their height.
  const Matrix matrix = { 1, 0, face->is_leaned ? -0.25f : 0, 1, (float)quarter / 4, 0 };
  if (!all) return NULL;
  if (kind == STRIPED || way->drawn == ROUGH) all->table->CreateGlyphRunAnalysis(all, &run, 1, &matrix, way->drawn, way->measured, 0, 0, &out);
  else all->table->CreateGlyphRunAnalysis2(all, &run, &matrix, way->drawn, way->measured, FITTED, WITHOUT_COLORS, 0, 0, &out);
  const bool is_there = out && SUCCEEDED(out->table->GetAlphaTextureBounds(out, kind, edges));
  if (is_there && edges->left < edges->right && edges->top < edges->bottom) return out;
  RELEASE(out);
  return NULL;
}

// Room for what a letter covers, which the next one uses again: `stripes` has three numbers for each pixel, and `grey` one.
static struct { uint8_t *stripes, *grey; size_t size; } room;
static bool has_room(size_t size) {
  if (size <= room.size) return true;
  uint8_t *more = realloc(room.stripes, size * 4);
  if (!more) return false;
  room.stripes = more;
  room.grey = more + size * 3;
  room.size = size;
  return true;
}
// Reads what DirectWrite has drawn, and lets go of it.
static bool read_pixels(Pixels *drawn, int kind, const RECT *edges, Covered *out) {
  enum { MOST = 2000 };
  const uint32_t width = (uint32_t)(edges->right - edges->left), height = (uint32_t)(edges->bottom - edges->top), count = width * height;
  bool is_read = width <= MOST && height <= MOST && has_room(count);
  if (is_read && kind == STRIPED) is_read = SUCCEEDED(drawn->table->CreateAlphaTexture(drawn, kind, edges, room.stripes, count * 3));
  else if (is_read) is_read = SUCCEEDED(drawn->table->CreateAlphaTexture(drawn, kind, edges, room.grey, count));
  RELEASE(drawn);
  *out = (Covered){ edges->left, edges->top, width, height, .grey = room.grey };
  return is_read;
}

// Skia keeps the three numbers of a pixel in 16 bits.
static uint8_t in_bits(uint8_t number, uint32_t bits) {
  const uint32_t most = (1u << bits) - 1;
  return (uint8_t)(((number >> (8 - bits)) * 255u + most / 2) / most);
}
static void correct_stripes(const Settings *s, uint32_t shade, size_t count) {
  const uint8_t *left = s->covered[shade >> 9 & 7], *middle = s->covered[shade >> 6 & 7], *right = s->covered[shade >> 3 & 7];
  const uint8_t *all = s->covered[shade & 7];
  for (size_t i = 0; i < count; i++) {
    uint8_t *pixel = room.stripes + 3 * i;
    room.grey[i] = all[(pixel[0] + pixel[1] + pixel[2]) / 3];
    pixel[0] = in_bits(left[pixel[0]], 5);
    pixel[1] = in_bits(middle[pixel[1]], 6);
    pixel[2] = in_bits(right[pixel[2]], 5);
  }
}

bool draw_pixels(const Face *face, Letters *letters, uint32_t glyph, uint32_t quarter, uint32_t shade, Covered *out) {
  const Settings *s = settings_now();
  const Way smooth = way_of(face), rough = { ROUGH, smooth.measured, smooth.size };
  const int kind = s->has_stripes && !face->is_grey ? STRIPED : WHOLE;
  RECT edges;
  Pixels *drawn = analyze(face, letters, glyph, quarter, &smooth, kind, &edges);
  // DirectWrite says that nothing is there when a letter is too small or too large for it to be smooth.
  if (!drawn) return (drawn = analyze(face, letters, glyph, quarter, &rough, WHOLE, &edges)) && read_pixels(drawn, WHOLE, &edges, out);
  if (!read_pixels(drawn, kind, &edges, out)) return false;
  const size_t count = (size_t)out->width * out->height;
  if (kind == STRIPED) correct_stripes(s, shade, count);
  else for (size_t i = 0; i < count; i++) room.grey[i] = s->covered[shade & 7][room.grey[i]];
  if (kind == STRIPED && face->size <= MOST_WITH_COLORS) out->stripes = room.stripes;
  return true;
}
