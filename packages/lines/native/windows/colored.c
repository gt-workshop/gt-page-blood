// Letters that have colors of their own, as emoji do. Their font says which parts they have, each in one color, and since version 1
// of its table COLR also with gradients. Skia paints them for Chrome, as SkScalerContext_win_dw.cpp says. Here Direct2D does that.
#include "direct2d.h"
#include "pixels.h"
#include <math.h>

// What they are painted on, and who does that. Nothing of it is there before the first one.
static struct {
  Painter *painter;
  Canvas *canvas;
  // The same one on a Windows that knows about gradients, or NULL.
  NewerCanvas *newer;
  HDC context;
  HBITMAP picture;
  // Each has blue in its lowest byte, then green, red and how solid it is. The colors are multiplied with that.
  uint32_t *pixels;
  // How many pixels are beside and below each other.
  uint32_t side;
} paper;

static void close_paper(void) {
  RELEASE(paper.newer);
  RELEASE(paper.canvas);
  RELEASE(paper.painter);
  if (paper.context) DeleteDC(paper.context);
  if (paper.picture) DeleteObject(paper.picture);
  paper.context = NULL;
  paper.picture = NULL;
  paper.pixels = NULL;
  paper.side = 0;
}
static Painter *open_painter(void) {
  enum { ONE_THREAD = 0 };
  HMODULE library = LoadLibraryExW(L"d2d1.dll", NULL, LOAD_LIBRARY_SEARCH_SYSTEM32);
  CreatePainter create = library ? (CreatePainter)(void *)GetProcAddress(library, "D2D1CreateFactory") : NULL;
  Painter *out = NULL;
  return create && SUCCEEDED(create(ONE_THREAD, &PAINTER, NULL, (void **)&out)) ? out : NULL;
}
static bool open_paper(void) {
  enum { WITH_THE_PROCESSOR = 1, BLUE_GREEN_RED_ALPHA = 87, MULTIPLIED = 1 };
  const Canvases like = { WITH_THE_PROCESSOR, BLUE_GREEN_RED_ALPHA, MULTIPLIED, 96, 96, 0, 0 };
  if (paper.canvas) return true;
  paper.painter = open_painter();
  paper.context = CreateCompatibleDC(NULL);
  if (!paper.painter || !paper.context || FAILED(paper.painter->table->CreateDCRenderTarget(paper.painter, &like, &paper.canvas))) {
    close_paper();
    return false;
  }
  if (FAILED(paper.canvas->table->QueryInterface(paper.canvas, &NEWER_CANVAS, (void **)&paper.newer))) paper.newer = NULL;
  return true;
}
// Takes larger paper if a letter needs it.
static bool has_side(uint32_t side) {
  if (side <= paper.side) return true;
  // A height below 0 puts the first row at the top.
  const BITMAPINFO like = { .bmiHeader = {
    .biSize = sizeof like.bmiHeader, .biWidth = (LONG)side, .biHeight = -(LONG)side, .biPlanes = 1, .biBitCount = 32, .biCompression = BI_RGB
  } };
  void *pixels = NULL;
  HBITMAP picture = CreateDIBSection(paper.context, &like, DIB_RGB_COLORS, &pixels, NULL, 0);
  if (!picture) return false;
  SelectObject(paper.context, picture);
  if (paper.picture) DeleteObject(paper.picture);
  paper.picture = picture;
  paper.pixels = pixels;
  paper.side = side;
  return true;
}

// Whether a list with 6 bytes for each glyph, whose numbers rise, has this one.
static bool lists(Table t, size_t at, uint32_t count, uint32_t glyph) {
  for (uint32_t from = 0, to = count; from < to;) {
    const uint32_t middle = from + (to - from) / 2, here = u16(t, at + 6 * (size_t)middle);
    if (here == glyph) return true;
    if (here < glyph) from = middle + 1;
    else to = middle;
  }
  return false;
}
// What a font has for a letter.
typedef struct {
  enum { NO_COLORS, LAYERS, GRADIENTS } kind;
  // The box that gradients may paint in, if it names one. It counts units of the font from the place of the letter upwards.
  bool has_box;
  int16_t left, bottom, right, top;
} Colors;
// Looks up the box of a letter. The list has the first and the last glyph of each, and then where it is.
static void find_box(Table t, size_t list, uint32_t glyph, Colors *out) {
  enum { HEAD = 5, EACH = 7 };
  for (uint32_t i = 0, count = u32(t, list + 1); i < count; i++) {
    const size_t at = list + HEAD + EACH * (size_t)i, box = list + (u32(t, at + 3) & 0xFFFFFF);
    if (at >= t.size || glyph < u16(t, at)) return;
    if (glyph > u16(t, at + 2)) continue;
    out->has_box = true;
    out->left = (int16_t)u16(t, box + 1);
    out->bottom = (int16_t)u16(t, box + 3);
    out->right = (int16_t)u16(t, box + 5);
    out->top = (int16_t)u16(t, box + 7);
    return;
  }
}
static Colors colors_of(Letters *letters, uint32_t glyph) {
  enum { COUNT = 2, LIST = 4, NEWER_LIST = 14, BOXES = 22 };
  Held held = hold_table(letters, NAME('C', 'O', 'L', 'R'));
  const Table t = held.table;
  const bool is_newer = u16(t, 0) > 0;
  const uint32_t older = u32(t, LIST), newer = is_newer ? u32(t, NEWER_LIST) : 0, boxes = is_newer ? u32(t, BOXES) : 0;
  Colors out = { .kind = NO_COLORS };
  if (older && lists(t, older, u16(t, COUNT), glyph)) out.kind = LAYERS;
  if (newer && lists(t, (size_t)newer + 4, u32(t, newer), glyph)) {
    out.kind = GRADIENTS;
    if (boxes) find_box(t, boxes, glyph, &out);
  }
  let_go(letters, held);
  return out;
}

static Ink *ink_of(const Color *color) {
  Ink *out = NULL;
  return SUCCEEDED(paper.canvas->table->CreateSolidColorBrush(paper.canvas, color, NULL, &out)) ? out : NULL;
}
static Outline *outline_of(const Run *run) {
  Letters *letters = run->letters;
  Outline *out = NULL;
  Pen *pen = NULL;
  if (FAILED(paper.painter->table->CreatePathGeometry(paper.painter, &out))) return NULL;
  bool is_drawn = SUCCEEDED(out->table->Open(out, &pen)) && SUCCEEDED(letters->table->GetGlyphRunOutline(
    letters, run->size, run->glyphs, run->steps, run->places, run->count, run->is_sideways, run->level % 2, pen
  ));
  is_drawn &= pen && SUCCEEDED(pen->table->Close(pen));
  RELEASE(pen);
  if (!is_drawn) RELEASE(out);
  return out;
}
// Paints a letter layer by layer. Gives false if it has none.
static bool paint_layers(const Run *run, const Color *ink) {
  enum { LIKE_THE_TEXT = 0xFFFF };
  Factory *all = factory();
  Layers *layers = NULL;
  const Layer *layer = NULL;
  BOOL is_there = FALSE;
  if (!all || FAILED(all->table->TranslateColorGlyphRun(all, 0, 0, run, NULL, 0, NULL, 0, &layers))) return false;
  while (SUCCEEDED(layers->table->MoveNext(layers, &is_there)) && is_there && SUCCEEDED(layers->table->GetCurrentRun(layers, &layer))) {
    Outline *outline = outline_of(&layer->run);
    Ink *own = ink_of(layer->palette == LIKE_THE_TEXT ? ink : &layer->color);
    if (outline && own) paper.canvas->table->FillGeometry(paper.canvas, outline, own, NULL);
    RELEASE(own);
    RELEASE(outline);
  }
  RELEASE(layers);
  return true;
}
static bool paint_gradients(const Run *run, const Color *ink) {
  const Place here = { 0, 0 };
  Ink *own = ink_of(ink);
  if (own) paper.newer->table->DrawGlyphRunWithColorSupport(paper.newer, here, run, NULL, own, NULL, 0, 0, 0);
  const bool is_painted = own != NULL;
  RELEASE(own);
  return is_painted;
}

// Which pixels a letter at a place may paint. Chrome cuts off what is beyond its box, without a soft edge.
static RECT room_of(const Face *face, const Colors *colors, uint32_t side, double x, double y) {
  const double unit = face->size / face->font->units;
  const LONG end = (LONG)side;
  if (!colors->has_box || face->is_leaned) return (RECT){ 0, 0, end, end };
  const LONG left = (LONG)floor(x + colors->left * unit + 0.5), right = (LONG)floor(x + colors->right * unit + 0.5);
  const LONG top = (LONG)floor(y - colors->top * unit + 0.5), bottom = (LONG)floor(y - colors->bottom * unit + 0.5);
  return (RECT){ left < 0 ? 0 : left, top < 0 ? 0 : top, right > end ? end : right, bottom > end ? end : bottom };
}
// Finds what was painted around a place, and moves it to the beginning of the paper, with red first.
static bool read_colors(const RECT *room, int32_t x, int32_t y, Covered *out) {
  uint32_t left = paper.side, right = 0, top = paper.side, bottom = 0;
  for (LONG line = room->top; line < room->bottom; line++) for (LONG column = room->left; column < room->right; column++) {
    const uint32_t row = (uint32_t)line, i = (uint32_t)column;
    if (!(paper.pixels[row * paper.side + i] >> 24)) continue;
    if (i < left) left = i;
    if (i >= right) right = i + 1;
    if (row < top) top = row;
    bottom = row + 1;
  }
  if (left >= right) return false;
  uint32_t *to = paper.pixels;
  for (uint32_t row = top; row < bottom; row++) for (uint32_t i = left; i < right; i++) {
    const uint32_t pixel = paper.pixels[row * paper.side + i];
    *to++ = (pixel & 0xFF00FF00) | (pixel >> 16 & 0xFF) | (pixel & 0xFF) << 16;
  }
  *out = (Covered){ (int32_t)left - x, (int32_t)top - y, right - left, bottom - top, .colors = (const uint8_t *)paper.pixels };
  return true;
}

bool draw_colored(const Face *face, uint32_t glyph, uint32_t quarter, uint32_t shade, Covered *out) {
  enum { MOST = 2000 };
  Letters *letters = face->font->letters;
  // The letter has as much room at its left and below its baseline as the font is large, and twice as much on the other sides.
  const uint32_t size = (uint32_t)ceil(face->size), side = 3 * size;
  const Colors colors = colors_of(letters, glyph);
  if (colors.kind == NO_COLORS || side > MOST || !open_paper() || !has_side(side)) return false;
  const UINT16 number = (UINT16)glyph;
  const FLOAT step = 0;
  const Offset place = { 0, 0 };
  const Run run = { letters, (float)face->size, 1, &number, &step, &place, FALSE, 0 };
  // Letters that are made slanted lean by a quarter of their height. Nothing makes these ones bold.
  const float x = (float)size + (float)quarter / 4, y = (float)(2 * size);
  const Matrix matrix = { 1, 0, face->is_leaned ? -0.25f : 0, 1, x, y };
  const Color nothing = { 0, 0, 0, 0 }, ink = color_of(shade);
  const RECT all = { 0, 0, (LONG)side, (LONG)side }, room = room_of(face, &colors, side, x, y);
  Canvas *canvas = paper.canvas;
  if (FAILED(canvas->table->BindDC(canvas, paper.context, &all))) return false;
  canvas->table->BeginDraw(canvas);
  canvas->table->Clear(canvas, &nothing);
  canvas->table->SetTransform(canvas, &matrix);
  const bool is_painted = colors.kind == GRADIENTS && paper.newer ? paint_gradients(&run, &ink) : paint_layers(&run, &ink);
  const bool is_done = SUCCEEDED(canvas->table->EndDraw(canvas, NULL, NULL));
  GdiFlush();
  if (!is_done) close_paper();
  return is_done && is_painted && read_colors(&room, (int32_t)size, (int32_t)(2 * size), out);
}
