// See news.h.
#include "news.h"
#include <stdlib.h>
#include <string.h>

extern void gt_clip_free(uint64_t clip);
#ifdef _WIN32
extern void blood_win_wake_ui(void);
#define wake blood_win_wake_ui
#else
extern void blood_linux_wake_ui(void);
#define wake blood_linux_wake_ui
#endif

// Nobody has it for longer than a few steps of the processor.
static void begin(struct drops *d) { while (atomic_flag_test_and_set_explicit(&d->is_busy, memory_order_acquire)) {} }
static void end(struct drops *d) { atomic_flag_clear_explicit(&d->is_busy, memory_order_release); }

static void tell(struct drops *d, struct news one) {
  // Of many places in a row only the last one counts.
  if (one.kind == OVER && d->count && d->news[d->count - 1].kind == OVER) d->count--;
  if (d->count == d->room) {
    size_t room = d->room ? d->room * 2 : 8;
    struct news *more = realloc(d->news, room * sizeof *more);
    if (!more) return;
    d->news = more;
    d->room = room;
  }
  d->news[d->count++] = one;
}

bool gt_drops_over(struct drops *d, double x, double y, uint64_t keys) {
  struct news one = { OVER, x, y, keys, 0 };
  begin(d);
  // The system asks again and again, also when nothing moves.
  bool is_new = !d->is_over || x != d->last.x || y != d->last.y || keys != d->last.keys;
  if (is_new) tell(d, one);
  d->is_over = true;
  d->last = one;
  end(d);
  if (is_new) wake();
  return is_new;
}
static bool is_in_area(const struct drops *d) {
  double x = d->last.x - d->x, y = d->last.y - d->y;
  return d->is_over && x >= 0 && y >= 0 && x < d->width && y < d->height;
}
bool gt_drops_can_fall(struct drops *d) {
  begin(d);
  bool can = is_in_area(d);
  end(d);
  return can;
}
static void tell_end(struct drops *d, struct news one) {
  begin(d);
  tell(d, one);
  d->is_over = false;
  end(d);
  wake();
}
void gt_drops_away(struct drops *d) { tell_end(d, (struct news){ .kind = AWAY }); }
void gt_drops_fell(struct drops *d, double x, double y, uint64_t keys, uint64_t clip) { tell_end(d, (struct news){ DROP, x, y, keys, clip }); }
void gt_drops_ended(struct drops *d) { tell_end(d, (struct news){ .kind = END }); }

// Gives the next thing that has happened, and forgets it: its kind, the place in the window, and the keys and the clip.
uint32_t gt_drops_next(uint64_t window, double *at, size_t count, uint64_t *more, size_t more_count) {
  struct drops *d = (struct drops *)(uintptr_t)window;
  struct news one = { .kind = NOTHING };
  if (count < 2 || more_count < 2) return NOTHING;
  begin(d);
  if (d->count) {
    one = d->news[0];
    memmove(d->news, d->news + 1, --d->count * sizeof one);
  }
  if (one.kind == OVER) d->is_heard = true;
  end(d);
  at[0] = one.x;
  at[1] = one.y;
  more[0] = one.keys;
  more[1] = one.clip;
  return one.kind;
}
// Something can be dropped in this part of the window from now on, and nowhere if that has no size.
void gt_drops_allow(uint64_t window, double x, double y, double width, double height) {
  struct drops *d = (struct drops *)(uintptr_t)window;
  begin(d);
  d->x = x;
  d->y = y;
  d->width = width;
  d->height = height;
  bool can = is_in_area(d), is_answer = d->answer && d->is_over && (d->is_heard || can != d->could_drop);
  d->is_heard = false;
  d->could_drop = can;
  end(d);
  if (is_answer) d->answer(d, can);
}
void gt_drops_forget(struct drops *d) {
  for (size_t i = 0; i < d->count; i++) if (d->news[i].clip) gt_clip_free(d->news[i].clip);
  free(d->news);
  d->news = NULL;
  d->count = d->room = 0;
}
