// What somebody drags over a window or out of it on Linux, which X11 and Wayland do in quite different ways.
#include "wayland.h"
#include "x11.h"
#include <math.h>
#include <stdlib.h>

// The number that X11 has for the window, or 0 on Wayland, and how many pixels are a point there. See tools/ui/x11-window.patch.
__attribute__((weak)) uint64_t blood_linux_x11_window(void);
__attribute__((weak)) float blood_linux_x11_scale(void);
// In packages/host/native/linux/clipboard.c.
extern bool gt_clip_drag(const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size, const struct picture *picture);

static bool is_x11;

uint64_t gt_drops_open(uint64_t host) {
  (void)host;
  uint32_t window = blood_linux_x11_window ? (uint32_t)blood_linux_x11_window() : 0;
  is_x11 = window;
  return (uint64_t)(uintptr_t)(is_x11 ? gt_drops_hear_x11(window, blood_linux_x11_scale()) : gt_drops_hear_wayland());
}
void gt_drops_close(uint64_t window) {
  struct drops *d = (struct drops *)(uintptr_t)window;
  if (is_x11) gt_drops_leave_x11(d); else gt_drops_leave_wayland(d);
}
// Lets somebody drag something from now on. False when it can't begin, because nobody holds the button any more. X11 and Wayland
// leave it to the program to let something follow the pointer, each in its own way.
bool gt_drops_start(uint64_t window, const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size, const uint8_t *picture,
                    size_t picture_size, uint32_t across, double x, double y, double width, double height, double held_x, double held_y) {
  // A surface of Wayland can only have a whole number of pixels for each point, and the desktop makes it smaller or larger itself.
  double scale = is_x11 ? blood_linux_x11_scale() : fmax(round(across / fmax(width, 1)), 1);
  struct picture p = gt_drops_picture(picture, picture_size, across, width, height, held_x - x, held_y - y, scale);
  bool is_on = is_x11 ? !gt_drops_own && gt_drops_drag_x11((struct drops *)(uintptr_t)window, html, html_size, text, text_size, p)
                      : gt_clip_drag(html, html_size, text, text_size, p.pixels ? &p : NULL);
  // The one for X11 is needed until the end.
  if (!is_x11 || !is_on) free((void *)p.pixels);
  return is_on;
}
