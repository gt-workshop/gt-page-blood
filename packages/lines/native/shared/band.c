#include "band.h"
#include <float.h>
#include <math.h>

// Into how many straight parts a curve is divided.
enum { PARTS = 32 };

Band band_of(double over, double under) {
  return (Band){ .over = over, .under = under, .left = DBL_MAX, .right = -DBL_MAX };
}
static void reach(Band *b, double x) {
  b->left = fmin(b->left, x);
  b->right = fmax(b->right, x);
}
static void cross(Band *b, double edge, Point p, Point q) {
  double t = (edge - p.y) / (q.y - p.y);
  if (t >= 0 && t < 1) reach(b, p.x + t * (q.x - p.x));
}
// The point at `t` of a curve with `n` points after the first, by Casteljau's rule.
static Point point_at(const Point *p, int n, double t) {
  Point q[4];
  for (int i = 0; i <= n; i++) q[i] = p[i];
  for (; n > 0; n--)
    for (int i = 0; i < n; i++)
      q[i] = (Point){ q[i].x + (q[i + 1].x - q[i].x) * t, q[i].y + (q[i + 1].y - q[i].y) * t };
  return q[0];
}

static void add(Band *b, const Point *p, int n) {
  double top = p[0].y, bottom = top;
  for (int i = 1; i <= n; i++) { top = fmin(top, p[i].y); bottom = fmax(bottom, p[i].y); }
  if (bottom < b->over || top > b->under) return;
  // The points that pull a curve count as if it went through them.
  for (int i = 0; i <= n; i++) if (p[i].y > b->over && p[i].y < b->under) reach(b, p[i].x);
  Point last = p[0];
  int parts = n == 1 ? 1 : PARTS;
  for (int k = 1; k <= parts; k++) {
    Point next = point_at(p, n, (double)k / parts);
    cross(b, b->over, last, next);
    cross(b, b->under, last, next);
    last = next;
  }
}

void band_move(Band *b, Point to) { b->start = b->last = to; }
void band_line(Band *b, const Point *points, int n) {
  Point p[4] = { b->last };
  for (int i = 0; i < n; i++) p[i + 1] = points[i];
  add(b, p, n);
  b->last = p[n];
}
void band_close(Band *b) { band_line(b, &b->start, 1); }
