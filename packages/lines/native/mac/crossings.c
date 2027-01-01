// Where letters cross a line that runs below them: see shared/band.h.
#include "text.h"
#include "../shared/band.h"
#include <stdlib.h>

static BandPoint point_of(CGPoint p) { return (BandPoint){ p.x, -p.y }; }
static void add_element(void *band, const CGPathElement *e) {
  Band *b = band;
  if (e->type == kCGPathElementCloseSubpath) { band_close(b); return; }
  if (e->type == kCGPathElementMoveToPoint) { band_move(b, point_of(e->points[0])); return; }
  int n = e->type == kCGPathElementAddQuadCurveToPoint ? 2 : e->type == kCGPathElementAddCurveToPoint ? 3 : 1;
  BandPoint points[3];
  for (int i = 0; i < n; i++) points[i] = point_of(e->points[i]);
  band_line(b, points, n);
}

// Adds the outline of a letter to a band. Those that are made slanted lean by a quarter of their height, and those that are made
// bold get a line along their edge.
static void add_outline(const Face *face, CGGlyph glyph, Band *band) {
  const CGAffineTransform leaned = { 1, 0, 0.25, 1, 0, 0 };
  CGPathRef path = CTFontCreatePathForGlyph(face->outlines, glyph, face->is_leaned ? &leaned : NULL);
  CGPathRef edge = path && face->is_thickened ? CGPathCreateCopyByStrokingPath(path, NULL, BAND_SIZE / 32, kCGLineCapButt, kCGLineJoinMiter, 4) : NULL;
  if (path) CGPathApply(path, band, add_element);
  if (edge) CGPathApply(edge, band, add_element);
  CGPathRelease(edge);
  CGPathRelease(path);
}

// Adds the crossings of a run: for each the first byte of the letter, and how far its edges are from the start of the text.
static uint64_t add_crossings(
  Face *face, CTRunRef run, const Units *units, double over, double under, double spacing, double *out, uint64_t room
) {
  double scale = face->size / BAND_SIZE;
  CFIndex n = CTRunGetGlyphCount(run), letters = 0;
  uint64_t count = 0;
  for (CFIndex i = 0; i < n && count + 3 <= room; i++) {
    CGGlyph glyph;
    CGPoint place;
    CFIndex at;
    CTRunGetGlyphs(run, CFRangeMake(i, 1), &glyph);
    CTRunGetPositions(run, CFRangeMake(i, 1), &place);
    CTRunGetStringIndices(run, CFRangeMake(i, 1), &at);
    double x = place.x * face->zoom + spacing * (double)letters, y = -place.y * face->zoom;
    if (width_of(face->outlines, glyph) != 0) letters++;
    Band b = band_of((over - y) / scale, (under - y) / scale);
    add_outline(face, glyph, &b);
    if (b.left >= b.right) continue;
    out[count++] = units->bytes[at];
    out[count++] = x + b.left * scale;
    out[count++] = x + b.right * scale;
  }
  return count;
}

// Writes three numbers for every letter of a text that crosses a line: its first byte, and how far the left and the right
// edge of the crossing are from the left edge of the text. The line goes from `over` to `under` below the baseline, and
// `spacing` is added behind every letter, all in pixels of the screen. Gives how many numbers there are.
uint64_t lines_crossings(
  uint64_t handle, bool is_leftward, const uint8_t *text, size_t size, double over, double under, double spacing, double *out, size_t room
) {
  Face *face = (Face *)(uintptr_t)handle;
  Units units;
  if (!face || !size || size > INT32_MAX || !read_units(face, text, size, &units)) return 0;
  if (!face->outlines) face->outlines = CTFontCreateCopyWithAttributes(face->font, BAND_SIZE, NULL, NULL);
  CTLineRef line = line_of(face, &units, is_leftward);
  CFArrayRef runs = CTLineGetGlyphRuns(line);
  uint64_t count = 0;
  for (CFIndex k = 0; k < CFArrayGetCount(runs); k++) {
    CTRunRef run = CFArrayGetValueAtIndex(runs, k);
    if (is_in(face, run)) count += add_crossings(face, run, &units, over, under, spacing, out + count, room - count);
  }
  CFRelease(line);
  free(units.heap);
  return count;
}
