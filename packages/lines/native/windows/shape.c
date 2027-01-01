// Gives text to DirectWrite in parts of one script, and takes outlines from it.
#include "faces.h"
#include "given.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

// How much text DirectWrite takes at once, in units of UTF-16.
enum { MOST = 16000 };

// Room for a text and for its glyphs, which the next one uses again. The window draws text while another thread may measure it.
static _Thread_local struct {
  // For each unit of the text: itself, the byte where its character begins, its first glyph, and what DirectWrite notes.
  WCHAR *units; uint32_t *bytes; UINT16 *firsts, *notes;
  size_t count;
  // For each glyph: itself, what DirectWrite notes, how far it is to the next one and where it is drawn, both in units of
  // the font, how wide it is there by itself, the unit of the text where it begins, and all of that for who asks.
  UINT16 *glyphs, *kinds; FLOAT *steps; Offset *places; INT32 *own; uint32_t *begins; Glyph *out;
  // The steps in two other weights, for which nobody looks at the rest, and what the weight between them adds to `steps`.
  FLOAT *usual, *utmost, *more; Offset *other_places; INT32 *other_own;
  size_t glyph_count;
  // Whether the text has a sign that nobody sees.
  bool has_silent;
} room;

#define GROW(field, size) do { void *more = realloc(room.field, (size) * sizeof *room.field); if (!more) return false; room.field = more; } while (0)
static bool room_for_units(size_t count) {
  if (count <= room.count) return true;
  count = count * 3 / 2;
  GROW(units, count); GROW(bytes, count); GROW(firsts, count); GROW(notes, count);
  room.count = count;
  return true;
}
static bool room_for_glyphs(size_t count) {
  if (count <= room.glyph_count) return true;
  GROW(glyphs, count); GROW(kinds, count); GROW(steps, count); GROW(places, count); GROW(own, count); GROW(begins, count); GROW(out, count);
  GROW(usual, count); GROW(utmost, count); GROW(more, count); GROW(other_places, count); GROW(other_own, count);
  room.glyph_count = count;
  return true;
}

// A part of a text in one script, and what the font is asked to do with it.
typedef struct { const WCHAR *text; uint32_t count; Script script; bool is_leftward; Features features; } Passage;

// Finds out how far the glyphs in the room are from each other in a weight, and how wide each is by itself.
static bool find_steps(Letters *letters, uint16_t units, const Passage *p, uint32_t made, FLOAT *steps, Offset *places, INT32 *own) {
  Analyzer *a = analyzer();
  const Features *features = &p->features;
  HRESULT how = a->table->GetGlyphPlacements(
    a, p->text, room.firsts, room.notes, p->count, room.glyphs, room.kinds, made, letters, units, FALSE, p->is_leftward, &p->script,
    L"en-us", &features, &p->count, features->count ? 1 : 0, steps, places
  );
  return SUCCEEDED(how) && SUCCEEDED(letters->table->GetDesignGlyphAdvances(letters, made, room.glyphs, own, FALSE));
}
// Between two weights that somebody has designed, DirectWrite rounds the space between two letters to whole units of the font, and
// HarfBuzz doesn't. It is exact in those two, and grows evenly from one to the other.
static void find_exact_steps(const Font *font, const Passage *p, uint32_t made) {
  memset(room.more, 0, made * sizeof *room.more);
  if (!font->usual || !font->utmost) return;
  if (!find_steps(font->usual, font->units, p, made, room.usual, room.other_places, room.other_own)) return;
  for (uint32_t i = 0; i < made; i++) room.usual[i] -= (float)room.other_own[i];
  if (!find_steps(font->utmost, font->units, p, made, room.utmost, room.other_places, room.other_own)) return;
  for (uint32_t i = 0; i < made; i++) {
    const float own = (float)room.own[i], more = (room.utmost[i] - (float)room.other_own[i] - room.usual[i]) * font->way;
    // A font with more weights than that would be further away, and glyphs without a width keep none.
    if (room.steps[i] == 0 || fabsf(room.steps[i] - own - room.usual[i] - more) >= 1) continue;
    room.steps[i] = own + room.usual[i];
    room.more[i] = more;
  }
}
// Finds the glyphs of a part of the text and puts them into the room. Gives how many there are, or 0.
static uint32_t find_glyphs(const Face *face, const Passage *p) {
  Analyzer *a = analyzer();
  const Font *font = face->font;
  const Features *features = &p->features;
  const uint32_t lists = features->count ? 1 : 0;
  UINT32 made = 0, most = p->count * 3 / 2 + 16;
  HRESULT how = E_FAIL;
  for (; a && most <= UINT16_MAX; most *= 2) {
    if (!room_for_glyphs(most)) return 0;
    how = a->table->GetGlyphs(
      a, p->text, p->count, font->letters, FALSE, p->is_leftward, &p->script, L"en-us", NULL, &features, &p->count, lists, most,
      room.firsts, room.notes, room.glyphs, room.kinds, &made
    );
    if (how != HRESULT_FROM_WIN32(ERROR_INSUFFICIENT_BUFFER)) break;
  }
  if (FAILED(how) || !made || !find_steps(font->letters, font->units, p, made, room.steps, room.places, room.own)) return 0;
  find_exact_steps(font, p, made);
  return made;
}

// Glyphs without a letter of their own belong to the one before them.
static void find_begins(uint32_t count, uint32_t made) {
  for (uint32_t i = 0; i < made; i++) room.begins[i] = UINT32_MAX;
  for (uint32_t i = count; i-- > 0;) if (room.firsts[i] < made) room.begins[room.firsts[i]] = i;
  for (uint32_t i = 0, last = 0; i < made; i++) {
    if (room.begins[i] == UINT32_MAX) room.begins[i] = last;
    last = room.begins[i];
  }
}

// Joiners, marks for the direction of a text and the like.
static bool is_silent(uint32_t c) {
  return c == 0xad || c == 0x34f || c == 0x61c || c == 0x17b4 || c == 0x17b5 || (c >= 0x180b && c <= 0x180f) || (c >= 0x200b && c <= 0x200f)
    || (c >= 0x202a && c <= 0x202e) || (c >= 0x2060 && c <= 0x206f) || (c >= 0xfe00 && c <= 0xfe0f) || c == 0xfeff || (c >= 0xfff0 && c <= 0xfff8)
    || (c >= 0x1bca0 && c <= 0x1bca3) || (c >= 0x1d173 && c <= 0x1d17a) || (c >= 0xe0000 && c <= 0xe0fff);
}
// Whether the glyph with the number `i` stands for such a sign. Some fonts draw something for them, and HarfBuzz hides it.
static bool is_hidden(const Face *face, const uint8_t *text, size_t size, uint32_t from, uint32_t count, uint32_t i) {
  if (!room.has_silent) return false;
  for (uint32_t at = room.begins[i], first = room.firsts[at]; at < count && room.firsts[at] == first; at++) {
    size_t next;
    const uint32_t c = character_at(text, size, room.bytes[from + at], &next);
    if (is_silent(c) && glyph_of(face, c) == room.glyphs[i]) return true;
  }
  return false;
}

static bool shape_part(const Face *face, const uint8_t *text, size_t size, uint32_t from, uint32_t to, const Script *script, bool is_leftward, Look look, void *own) {
  const Passage passage = { room.units + from, to - from, *script, is_leftward, { face->features, face->feature_count } };
  const uint32_t made = find_glyphs(face, &passage);
  if (!made) return false;
  find_begins(to - from, made);
  // HarfBuzz counts the size in 65,536ths of a pixel too.
  const double unit = floor(face->size * 65536.0) / face->font->units;
  for (uint32_t i = 0; i < made; i++) {
    uint32_t glyph = room.glyphs[i], at = room.bytes[from + room.begins[i]];
    size_t next;
    uint32_t c = character_at(text, size, at, &next);
    // What goes or comes between two letters is rounded, and what the weight adds to that by itself.
    const double between = floor((room.steps[i] - room.own[i]) * unit + 0.5) + round(room.more[i] * unit);
    int32_t step = room.steps[i] == 0 ? 0 : width_of(face, glyph) + (int32_t)between;
    if (is_control(c)) step = width_of(face, glyph = glyph_of(face, c));
    if (c == WIDE_SPACE && face->has_wide_space) step = (int32_t)(face->size * 65536.0);
    int32_t along = (int32_t)lround(room.places[i].along * unit), up = (int32_t)lround(room.places[i].up * unit);
    if (is_hidden(face, text, size, from, to - from, i)) glyph = glyph_of(face, ' '), step = along = up = 0;
    room.out[is_leftward ? made - 1 - i : i] = (Glyph){ glyph, at, step, is_leftward ? -along : along, up };
  }
  return look(own, room.out, made);
}

// Writes the text in units of UTF-16. Gives how many there are, or 0.
static uint32_t read_units(const Face *face, const uint8_t *text, size_t size) {
  uint32_t count = 0;
  if (!room_for_units(size)) return 0;
  room.has_silent = false;
  for (size_t i = 0, next; i < size; i = next) {
    uint32_t c = character_at(text, size, i, &next);
    if (c == WIDE_SPACE && face->has_wide_space) c = ' ';
    room.has_silent |= is_silent(c);
    room.bytes[count] = room.bytes[count + (c >= 0x10000)] = (uint32_t)i;
    count += write_character(c, room.units + count);
  }
  return count;
}
// Where a part ends if it has to, which is behind a space if there is one.
static uint32_t end_of(uint32_t from, uint32_t to) {
  if (to - from <= MOST) return to;
  for (uint32_t end = from + MOST; end > from + MOST / 2; end--) if (room.units[end - 1] == ' ') return end;
  bool is_half = room.units[from + MOST] >= 0xdc00 && room.units[from + MOST] < 0xe000;
  return from + MOST - is_half;
}

bool shape(const Face *face, const uint8_t *text, size_t size, bool is_leftward, Look look, void *own) {
  const Part *parts;
  uint32_t count = read_units(face, text, size);
  size_t all = count ? parts_of(room.units, count, &parts) : 0;
  // From left to right, a text that is written from the right begins with its last part.
  for (size_t k = 0; k < all; k++) {
    const Part *p = &parts[is_leftward ? all - 1 - k : k];
    const Script rules = rules_for(p->script);
    for (uint32_t from = p->from, to; from < p->to; from = to) {
      to = end_of(from, p->to);
      if (!shape_part(face, text, size, from, to, &rules, is_leftward, look, own)) return false;
    }
  }
  return !size || all;
}

int32_t halved_width_of(const Face *face, uint32_t c) {
  static const Feature halved = { NAME('h', 'a', 'l', 't'), 1 };
  const Part *parts;
  WCHAR text[2];
  uint32_t count = write_character(c, text);
  if (!room_for_units(2) || !parts_of(text, count, &parts)) return INT32_MAX;
  bool is_found = find_glyphs(face, &(Passage){ text, count, parts->script, false, { &halved, 1 } });
  return is_found ? (int32_t)(room.steps[0] * face->size / face->font->units * 65536.0) : INT32_MAX;
}

// Draws into a band.
typedef struct { Pen pen; Band *band; BandPoint last; } Drawing;
static BandPoint point_of(Place p) { return (BandPoint){ p.x, p.y }; }

static HRESULT __stdcall ask_pen(Pen *self, const GUID *wanted, void **out) { (void)self, (void)wanted; return *out = NULL, E_NOINTERFACE; }
static ULONG __stdcall hold_pen(Pen *self) { (void)self; return 1; }
static void __stdcall set_mode(Pen *self, int mode) { (void)self, (void)mode; }
static void __stdcall begin(Pen *self, Place at, int fills) {
  Drawing *d = (Drawing *)self;
  (void)fills;
  band_move(d->band, d->last = point_of(at));
}
static void __stdcall add_lines(Pen *self, const Place *to, UINT32 count) {
  Drawing *d = (Drawing *)self;
  for (UINT32 i = 0; i < count; i++) band_line(d->band, &(BandPoint){ to[i].x, to[i].y }, 1), d->last = point_of(to[i]);
}
// Curves of TrueType have one point that pulls them, and DirectWrite makes two of it. Skia takes that back.
static void __stdcall add_curves(Pen *self, const Curve *curves, UINT32 count) {
  Drawing *d = (Drawing *)self;
  for (UINT32 i = 0; i < count; i++) {
    BandPoint p[] = { point_of(curves[i].a), point_of(curves[i].b), point_of(curves[i].to) };
    BandPoint one = { (3 * p[0].x - d->last.x) / 2, (3 * p[0].y - d->last.y) / 2 }, same = { (3 * p[1].x - p[2].x) / 2, (3 * p[1].y - p[2].y) / 2 };
    d->last = p[2];
    if (fabs(one.x - same.x) < 0.01 && fabs(one.y - same.y) < 0.01) band_line(d->band, (BandPoint[]){ one, p[2] }, 2);
    else band_line(d->band, p, 3);
  }
}
static void __stdcall end(Pen *self, int how) { (void)how; band_close(((Drawing *)self)->band); }
static HRESULT __stdcall done(Pen *self) { (void)self; return S_OK; }

void draw(const Face *face, uint32_t glyph, Band *band) {
  static const struct PenTable ways = { ask_pen, hold_pen, hold_pen, set_mode, set_mode, begin, add_lines, add_curves, end, done };
  Drawing drawing = { { &ways }, band, { 0, 0 } };
  const UINT16 number = (UINT16)glyph;
  face->font->letters->table->GetGlyphRunOutline(face->font->letters, (FLOAT)BAND_SIZE, &number, NULL, NULL, 1, FALSE, FALSE, &drawing.pen);
}
