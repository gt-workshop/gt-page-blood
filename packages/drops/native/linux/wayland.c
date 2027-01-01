// What is dragged over a window of Wayland and out of it. The desktop does most of this, over the same object as the clipboard,
// so packages/host/native/linux/clip_wayland.c speaks with it, and tells of it here.
#include "wayland.h"
#include <stdlib.h>

// As in packages/host/native/linux/clipboard.h.
struct drag_listener {
  void (*over)(void *with, double x, double y, uint32_t held);
  void (*away)(void *with);
  void (*fell)(void *with, double x, double y, uint32_t held, uint64_t clip);
  void (*end)(void *with);
};
extern bool gt_clip_listen(const struct drag_listener *to, void *with);
extern void gt_clip_answer(bool can_drop);

// The bits of `ui`. A window without the focus doesn't know which keys are held.
static uint64_t keys_of(uint32_t held) {
  return (held & 1 ? HELD_CONTROL : 0) | (held & 2 ? HELD_SHIFT : 0) | (held & 4 ? HELD_ALT : 0) | (held & 8 ? HELD_META : 0);
}
static void over(void *with, double x, double y, uint32_t held) { gt_drops_over(with, x, y, keys_of(held)); }
static void away(void *with) { gt_drops_away(with); }
static void fell(void *with, double x, double y, uint32_t held, uint64_t clip) { gt_drops_fell(with, x, y, keys_of(held), clip); }
static void end(void *with) { gt_drops_ended(with); }
static void answer(struct drops *d, bool can_drop) {
  (void)d;
  gt_clip_answer(can_drop);
}
struct drops *gt_drops_hear_wayland(void) {
  static const struct drag_listener HEARS = { over, away, fell, end };
  struct drops *d = calloc(1, sizeof *d);
  if (!d) return NULL;
  *d = (struct drops){ .is_busy = ATOMIC_FLAG_INIT, .answer = answer };
  if (gt_clip_listen(&HEARS, d)) return d;
  free(d);
  return NULL;
}
void gt_drops_leave_wayland(struct drops *d) {
  gt_clip_listen(NULL, NULL);
  gt_drops_forget(d);
  free(d);
}
