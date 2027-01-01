// What follows the pointer while something is dragged out of a window of X11: a window of its own, which nobody can touch. As in
// Chromium, it has the type for this, and lets a quarter of everything through in addition to what the picture itself does
// (`kDragWidgetOpacity` in x11_window.cc). Only a desktop that puts windows together from their pictures can do that, which all
// with shadows are. Without one, everything around the letters would be black, so nothing follows the pointer there.
#include "x11.h"
#include <dlfcn.h>
#include <stdlib.h>

// What a server says of its screens, as xproto.h has it: each one comes with its depths, and each of those with its visuals.
struct screen { uint32_t root, others[4]; uint16_t sizes[6]; uint32_t visual; uint8_t more[3], depths; };
struct depth { uint8_t bits, rest; uint16_t count; uint32_t more; };
struct visual { uint32_t number; uint8_t kind, bits; uint16_t entries; uint32_t red, green, blue, rest; };
_Static_assert(sizeof(struct screen) == 40 && sizeof(struct depth) == 8 && sizeof(struct visual) == 24, "as the server sends them");
enum { ALL_BITS = 32, TRUE_COLORS = 4 };

// The one in which each pixel can let something through, or 0.
static uint32_t find_visual(const struct side *s) {
  const struct screen *screen = (const struct screen *)xcb.setup_roots_iterator(xcb.get_setup(s->c)).first;
  const struct depth *d = (const struct depth *)(screen + 1);
  for (int i = 0; i < screen->depths; i++) {
    const struct visual *all = (const struct visual *)(d + 1);
    for (int n = 0; n < d->count; n++)
      if (d->bits == ALL_BITS && all[n].kind == TRUE_COLORS && all[n].red == 0xff0000 && all[n].blue == 0xff) return all[n].number;
    d = (const struct depth *)(all + d->count);
  }
  return 0;
}
// Whether the desktop puts windows together.
static bool puts_together(const struct side *s, uint32_t selection) {
  struct number_reply *owner = xcb.get_selection_owner_reply(s->c, xcb.get_selection_owner(s->c, selection), NULL);
  bool does = owner && owner->value;
  free(owner);
  return does;
}
uint32_t gt_drops_show_x11(const struct side *s, const struct picture *p, int x, int y) {
  // Where a window can be touched is a matter of a library of its own. Without it, everything would fall on the picture.
  void *library = dlopen("libxcb-shape.so.0", RTLD_NOW);
  struct cookie (*shape)(struct connection *, uint8_t, uint8_t, uint8_t, uint32_t, int16_t, int16_t, uint32_t, const void *) = NULL;
  if (library) *(void **)&shape = dlsym(library, "xcb_shape_rectangles");
  enum { DESKTOP, TYPE, DRAGGED, SOLID, COUNT };
  static const char *const NAMES[COUNT] = { "_NET_WM_CM_S0", "_NET_WM_WINDOW_TYPE", "_NET_WM_WINDOW_TYPE_DND", "_NET_WM_WINDOW_OPACITY" };
  uint32_t names[COUNT], visual = find_visual(s);
  gt_drops_numbers(s->c, NAMES, COUNT, names);
  if (!shape || !visual || !puts_together(s, names[DESKTOP])) return 0;

  uint32_t colors = xcb.generate_id(s->c), pixels = xcb.generate_id(s->c), pen = xcb.generate_id(s->c), window = xcb.generate_id(s->c);
  uint16_t across = (uint16_t)p->across, down = (uint16_t)p->down;
  xcb.create_colormap(s->c, 0, colors, s->root, visual);
  xcb.create_pixmap(s->c, ALL_BITS, pixels, s->root, across, down);
  xcb.create_gc(s->c, pen, pixels, 0, NULL);
  // Some rows at a time, because a server only takes 256 KB at once for sure.
  enum { AT_ONCE = 200000, AS_PIXELS = 2 };
  for (int rows = AT_ONCE / 4 / across + 1, row = 0; row < down; row += rows) {
    int count = down - row < rows ? down - row : rows;
    xcb.put_image(s->c, AS_PIXELS, pixels, pen, across, (uint16_t)count, 0, (int16_t)row, 0, ALL_BITS, (uint32_t)(count * across * 4), (const uint8_t *)(p->pixels + row * across));
  }
  // In the order of their bits: what it shows, a border for the other depth, that no window manager cares for it, and its colors.
  enum { HAS_BOTH = 1, HAS = 1 | 8 | 512 | 8192, SET = 0, TOUCHED = 2, A_NUMBER = 6 };
  const uint32_t values[] = { pixels, 0, 1, colors }, three_quarters = 0xbfffffff;
  xcb.create_window(s->c, ALL_BITS, window, s->root, (int16_t)(x - p->x), (int16_t)(y - p->y), across, down, 0, HAS_BOTH, visual, HAS, values);
  gt_drops_write(s, window, names[TYPE], A_NAME, &names[DRAGGED], 1);
  gt_drops_write(s, window, names[SOLID], A_NUMBER, &three_quarters, 1);
  shape(s->c, SET, TOUCHED, 0, window, 0, 0, 0, NULL);
  xcb.map_window(s->c, window);
  xcb.flush(s->c);
  return window;
}
void gt_drops_shift_x11(const struct side *s, const struct picture *p, uint32_t window, int x, int y) {
  const int32_t place[] = { x - p->x, y - p->y };
  enum { ACROSS = 1, DOWN = 2 };
  xcb.configure_window(s->c, window, ACROSS | DOWN, place);
  xcb.flush(s->c);
}
