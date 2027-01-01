// See picture.h.
#include "picture.h"
#include <math.h>
#include <stdlib.h>

// The pixels of a picture in which each one is the mean of those that it covers, and as solid. NULL when none of them is more
// solid than this, which Chromium takes for nothing (`IsValidDragImage` in desktop_drag_drop_client_ozone.cc).
enum { SEEN = 32 };
static uint32_t *pixels_of(const uint8_t *rgba, size_t across, size_t down, size_t to_across, size_t to_down) {
  uint32_t *out = malloc(to_across * to_down * 4), most = 0;
  for (size_t y = 0; out && y < to_down; y++) {
    size_t top = y * down / to_down, bottom = (y + 1) * down / to_down;
    if (bottom == top) bottom++;
    for (size_t x = 0; x < to_across; x++) {
      size_t left = x * across / to_across, right = (x + 1) * across / to_across;
      if (right == left) right++;
      uint32_t sum[4] = { 0 }, count = (uint32_t)((right - left) * (bottom - top));
      for (size_t v = top; v < bottom; v++) for (size_t u = left; u < right; u++) for (int c = 0; c < 4; c++) sum[c] += rgba[(v * across + u) * 4 + c];
      for (int c = 0; c < 4; c++) sum[c] /= count;
      if (sum[3] > most) most = sum[3];
      out[y * to_across + x] = sum[3] << 24 | sum[0] << 16 | sum[1] << 8 | sum[2];
    }
  }
  if (most > SEEN) return out;
  free(out);
  return NULL;
}
struct picture gt_drops_picture(const uint8_t *rgba, size_t size, uint32_t across, double width, double height, double x, double y, double scale) {
  struct picture p = { 0 };
  // These are whole numbers, but the program has divided and multiplied them by its zoom. A desktop of Wayland ends the
  // connection of whoever has a part of a point.
  width = round(width);
  height = round(height);
  if (!size || width < 1 || height < 1) return p;
  p = (struct picture){ NULL, (int32_t)ceil(width * scale), (int32_t)ceil(height * scale), (int32_t)scale, (int32_t)round(x * scale), (int32_t)round(y * scale) };
  p.pixels = pixels_of(rgba, across, size / 4 / across, (size_t)p.across, (size_t)p.down);
  return p;
}
