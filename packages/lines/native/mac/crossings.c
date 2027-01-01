// Where letters cross a line that runs below them, as the tail of a `g` does. Chrome leaves gaps there. This gives what
// Skia finds: see `calculate_path_gap` in SkGlyph.cpp.
#include "text.h"
#include <float.h>
#include <math.h>
#include <stdlib.h>

// Skia looks at all outlines in this size.
static const double SIZE = 64;
// Into how many straight parts a curve is divided.
enum { PARTS = 32 };

// A line from `over` to `under` below the baseline, and how far an outline goes to the left and to the right in it.
typedef struct { double over, under, left, right; CGPoint start, last; } Band;

static void reach(Band *b, double x) {
  b->left = fmin(b->left, x);
  b->right = fmax(b->right, x);
}
static void cross(Band *b, double edge, CGPoint p, CGPoint q) {
  double t = (edge - p.y) / (q.y - p.y);
  if (t >= 0 && t < 1) reach(b, p.x + t * (q.x - p.x));
}
// The point at `t` of a curve with `n` points after the first, by Casteljau's rule.
static CGPoint point_at(const CGPoint *p, int n, double t) {
  CGPoint q[4];
  for (int i = 0; i <= n; i++) q[i] = p[i];
  for (; n > 0; n--)
    for (int i = 0; i < n; i++)
      q[i] = (CGPoint){ q[i].x + (q[i + 1].x - q[i].x) * t, q[i].y + (q[i + 1].y - q[i].y) * t };
  return q[0];
}
static void add_curve(Band *b, const CGPoint *p, int n) {
  double top = p[0].y, bottom = top;
  for (int i = 1; i <= n; i++) { top = fmin(top, p[i].y); bottom = fmax(bottom, p[i].y); }
  if (bottom < b->over || top > b->under) return;
  // The points that pull a curve count as if it went through them.
  for (int i = 0; i <= n; i++) if (p[i].y > b->over && p[i].y < b->under) reach(b, p[i].x);
  CGPoint last = p[0];
  int parts = n == 1 ? 1 : PARTS;
  for (int k = 1; k <= parts; k++) {
    CGPoint next = point_at(p, n, (double)k / parts);
    cross(b, b->over, last, next);
    cross(b, b->under, last, next);
    last = next;
  }
}

static void add_element(void *band, const CGPathElement *e) {
  Band *b = band;
  CGPoint p[4] = { b->last };
  int n = e->type == kCGPathElementAddQuadCurveToPoint ? 2 : e->type == kCGPathElementAddCurveToPoint ? 3 : 1;
  for (int i = 0; i < n && e->type != kCGPathElementCloseSubpath; i++) p[i + 1] = (CGPoint){ e->points[i].x, -e->points[i].y };
  if (e->type == kCGPathElementMoveToPoint) { b->start = b->last = p[1]; return; }
  if (e->type == kCGPathElementCloseSubpath) p[1] = b->start;
  add_curve(b, p, n);
  b->last = p[n];
}

// Adds the crossings of a run: for each the first byte of the letter, and how far its edges are from the start of the text.
static uint64_t add_crossings(Face *face, CTRunRef run, const Units *units, Band line, double spacing, double *out, uint64_t room) {
  double scale = face->size / SIZE;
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
    Band b = { .over = (line.over - y) / scale, .under = (line.under - y) / scale, .left = DBL_MAX, .right = -DBL_MAX };
    CGPathRef path = CTFontCreatePathForGlyph(face->outlines, glyph, NULL);
    if (!path) continue;
    CGPathApply(path, &b, add_element);
    CGPathRelease(path);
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
  if (!face->outlines) face->outlines = CTFontCreateCopyWithAttributes(face->font, SIZE, NULL, NULL);
  CTLineRef line = line_of(face, &units, is_leftward);
  CFArrayRef runs = CTLineGetGlyphRuns(line);
  uint64_t count = 0;
  for (CFIndex k = 0; k < CFArrayGetCount(runs); k++) {
    CTRunRef run = CFArrayGetValueAtIndex(runs, k);
    if (is_in(face, run)) count += add_crossings(face, run, &units, (Band){ .over = over, .under = under }, spacing, out + count, room - count);
  }
  CFRelease(line);
  free(units.heap);
  return count;
}
