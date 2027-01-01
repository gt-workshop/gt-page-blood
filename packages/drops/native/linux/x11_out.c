// What is dragged out of a window of X11. The window itself goes on getting everything that the mouse does, until somebody
// lets go. So a thread here asks where the pointer is, and sends the window below it the messages of x11.h. What is dragged
// belongs to the clipboard meanwhile, under a name of its own.
#include "x11.h"
#include <poll.h>
#include <pthread.h>
#include <stdlib.h>
#include <string.h>

// In packages/host/native/linux/clipboard.c.
extern bool gt_clip_put(const uint8_t *name, size_t size, const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size);
extern void gt_clip_drop(const uint8_t *name, size_t size);
enum { MOST_TYPES = 10 };
extern int gt_clip_names(bool has_html, const char *out[MOST_TYPES]);
static const uint8_t BOARD[] = "XdndSelection";
enum { BOARD_SIZE = sizeof BOARD - 1 };

_Atomic uint32_t gt_drops_own;

// In milliseconds: how often this looks where the pointer is, how often the window below hears of the same place, and how long
// it may take once somebody has let go. The last two are those of Chromium.
enum { LOOKS = 8, REPEATS = 350, PATIENCE = 1000 };
// Every server has had this key there for decades.
enum { ESCAPE = 9 };

struct source {
  struct drops *drops;
  uint8_t *html, *text;
  size_t html_size, text_size;
  struct side side;
  uint32_t types[MOST_TYPES];
  int count;
  // The window below the pointer, and the one that stands for it. 0 when nothing can be dropped there.
  uint32_t about, to;
  bool is_waiting, can_drop, is_finished;
  // Where the pointer is, and whether the window hasn't heard of that.
  int x, y;
  bool is_behind;
  // What follows it, and the window with that, or 0.
  struct picture picture;
  uint32_t follower;
  uint64_t told_at, released_at, fallen_at;
};

static void say(const struct source *s, int what, uint32_t a, uint32_t b, uint32_t c, uint32_t d) {
  uint32_t data[5] = { s->side.window, a, b, c, d };
  gt_drops_send(&s->side, s->to, s->about, s->side.names[what], data);
}
// The window at a place that things can be dropped on, and who stands for it.
static uint32_t find(const struct side *side, int x, int y, uint32_t *to) {
  for (uint32_t window = side->root;;) {
    struct place_reply *r = xcb.translate_coordinates_reply(side->c, xcb.translate_coordinates(side->c, side->root, window, (int16_t)x, (int16_t)y), NULL);
    window = r ? r->child : 0;
    free(r);
    if (!window) return *to = 0;
    uint32_t proxy = gt_drops_number_in(side, window, side->names[PROXY], A_WINDOW);
    *to = proxy && gt_drops_number_in(side, proxy, side->names[PROXY], A_WINDOW) == proxy ? proxy : window;
    if (gt_drops_number_in(side, *to, side->names[AWARE], A_NAME) >= 3) return window;
  }
}
// Tells the window below the pointer, unless it still thinks about the last place.
static void follow(struct source *s, uint64_t now) {
  uint32_t to, about = find(&s->side, s->x, s->y, &to);
  if (about != s->about) {
    if (s->about) say(s, LEAVE, 0, 0, 0, 0);
    s->about = about;
    s->to = to;
    s->is_waiting = s->can_drop = false;
    uint32_t version = about ? gt_drops_number_in(&s->side, to, s->side.names[AWARE], A_NAME) : 0;
    if (version > 5) version = 5;
    if (about) say(s, ENTER, version << 24 | (s->count > 3), s->types[0], s->types[1], s->types[2]);
  }
  if (s->is_waiting) return;
  s->is_behind = false;
  s->told_at = now;
  if (!about) return;
  s->is_waiting = true;
  // Chromium suggests a copy whenever that is allowed.
  say(s, POSITION, 0, (uint32_t)s->x << 16 | (uint32_t)(s->y & 0xffff), 0, s->side.names[COPY]);
}
static void hear(struct source *s, const struct message *m) {
  if ((m->kind & 127) != MESSAGE || !s->about || (m->data[0] != s->about && m->data[0] != s->to)) return;
  if (m->type == s->side.names[STATUS]) {
    s->is_waiting = false;
    s->can_drop = m->data[1] & 1;
  }
  if (m->type == s->side.names[FINISHED] && s->fallen_at) s->is_finished = true;
}
static bool is_escape(const struct side *side) {
  struct keys_reply *r = xcb.query_keymap_reply(side->c, xcb.query_keymap(side->c), NULL);
  bool is_down = r && r->is_down[ESCAPE / 8] >> ESCAPE % 8 & 1;
  free(r);
  return is_down;
}
// One look at everything. False when there is nothing more to do.
static bool go_on(struct source *s) {
  uint64_t now = gt_drops_now();
  if (!s->released_at) {
    int x = s->x, y = s->y;
    uint16_t held;
    if (!gt_drops_pointer(&s->side, &x, &y, &held) || is_escape(&s->side)) return false;
    bool has_moved = x != s->x || y != s->y;
    if (has_moved || now - s->told_at >= REPEATS) s->is_behind = true;
    s->x = x;
    s->y = y;
    if (has_moved && s->follower) gt_drops_shift_x11(&s->side, &s->picture, s->follower, x, y);
    if (!(held & BUTTON)) s->released_at = now;
  }
  if (s->is_behind) follow(s, now);
  if (s->released_at && !s->fallen_at && !s->is_waiting && !s->is_behind) {
    if (!s->can_drop) return false;
    s->fallen_at = now;
    say(s, DROPPED, 0, 0, 0, 0);
  }
  return !s->is_finished && (!s->released_at || now - s->released_at < PATIENCE);
}
static void forget(struct source *s) {
  free(s->html);
  free(s->text);
  free((void *)s->picture.pixels);
  free(s);
}
static void *drag(void *with) {
  struct source *s = with;
  if (gt_drops_begin(&s->side)) {
    const uint32_t *names = s->side.names, actions[] = { names[COPY], names[MOVE] };
    const char *types[MOST_TYPES];
    s->count = gt_clip_names(s->html_size, types);
    gt_drops_numbers(s->side.c, types, s->count, s->types);
    gt_drops_write(&s->side, s->side.window, names[TYPE_LIST], A_NAME, s->types, (size_t)s->count);
    gt_drops_write(&s->side, s->side.window, names[ACTION_LIST], A_NAME, actions, 2);
    gt_drops_own = s->side.window;
    uint16_t held;
    bool is_on = gt_clip_put(BOARD, BOARD_SIZE, s->html, s->html_size, s->text, s->text_size) && gt_drops_pointer(&s->side, &s->x, &s->y, &held);
    if (is_on && s->picture.pixels) s->follower = gt_drops_show_x11(&s->side, &s->picture, s->x, s->y);
    while (is_on && !xcb.connection_has_error(s->side.c) && go_on(s)) {
      struct pollfd server = { .fd = xcb.get_file_descriptor(s->side.c), .events = POLLIN };
      poll(&server, 1, LOOKS);
      for (struct message *m; (m = xcb.poll_for_event(s->side.c)); free(m)) hear(s, m);
    }
    if (s->about && !s->is_finished) say(s, LEAVE, 0, 0, 0, 0);
    gt_clip_drop(BOARD, BOARD_SIZE);
    gt_drops_own = 0;
    gt_drops_end(&s->side);
  }
  gt_drops_ended(s->drops);
  gt_drops_release_x11(s->drops);
  forget(s);
  return NULL;
}
static uint8_t *copy_of(const uint8_t *data, size_t size) {
  uint8_t *out = malloc(size + 1);
  if (out && size) memcpy(out, data, size);
  return out;
}
bool gt_drops_drag_x11(struct drops *d, const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size, struct picture picture) {
  struct source *s = calloc(1, sizeof *s);
  if (!s) return false;
  *s = (struct source){ .drops = d, .html = copy_of(html, html_size), .text = copy_of(text, text_size), .html_size = html_size, .text_size = text_size };
  gt_drops_hold_x11(d);
  pthread_t thread;
  s->picture = picture;
  if (s->html && s->text && pthread_create(&thread, NULL, drag, s) == 0) return pthread_detach(thread), true;
  gt_drops_release_x11(d);
  s->picture.pixels = NULL;
  forget(s);
  return false;
}
