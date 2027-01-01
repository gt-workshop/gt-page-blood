// What is dragged over a window of X11. The window says that another one stands for it, which belongs to a thread here. That
// one gets the messages of whoever drags something, and answers each place once the program has thought of it, because
// everybody waits for that.
#include "x11.h"
#include <pthread.h>
#include <stdlib.h>
#include <string.h>

// In packages/host/native/linux/clipboard.c. `types` are the formats in which it comes.
extern uint64_t gt_clip_take_dropped_x11(const uint32_t *types, size_t count, uint32_t time);

enum { MOST_TYPES = 256 };
struct target {
  // What the program knows of it.
  struct drops drops;
  uint32_t window;
  // How many pixels are a point there.
  double scale;
  // The program, the thread, and another one while something is dragged from here.
  _Atomic int users;
  struct side side;
  // Whoever drags something over it, and everything they have said about that. The program's own thread reads it to answer.
  pthread_mutex_t lock;
  uint32_t source, types[MOST_TYPES], action;
  size_t count;
  // The window that the last message was about, which the answer has to name too. That can be one or the other.
  uint32_t about;
  bool is_asked, can_drop;
};

static void say(struct target *t, int what, uint32_t flags, uint32_t action) {
  uint32_t data[5] = { t->about, flags, what == FINISHED ? action : 0, 0, what == STATUS ? action : 0 };
  gt_drops_send(&t->side, t->source, t->source, t->side.names[what], data);
}
static void reply(struct target *t, bool can_drop) {
  t->is_asked = false;
  t->can_drop = can_drop && t->action;
  // 2 says that we want to hear of every place.
  say(t, STATUS, t->can_drop ? 3 : 2, t->can_drop ? t->action : 0);
}
// The program has thought of the last place, or thinks otherwise now.
static void answer(struct drops *d, bool can_drop) {
  struct target *t = (struct target *)d;
  pthread_mutex_lock(&t->lock);
  if (t->source && t->about) reply(t, can_drop);
  pthread_mutex_unlock(&t->lock);
}

// What becomes of it, as browsers decide that when a page doesn't.
static uint32_t action_of(const struct target *t, uint32_t suggested) {
  const uint32_t *names = t->side.names, best[] = { names[MOVE], names[COPY], names[LINK] };
  struct cookie asked = xcb.get_property(t->side.c, false, t->source, names[ACTION_LIST], A_NAME, 0, 32);
  struct property_reply *r = xcb.get_property_reply(t->side.c, asked, NULL);
  size_t count = r && r->format == 32 ? (size_t)xcb.get_property_value_length(r) / 4 : 0;
  // Who only has one way doesn't list it.
  const uint32_t *can = count ? xcb.get_property_value(r) : &suggested;
  if (!count) count = 1;
  uint32_t out = 0;
  for (int i = 0; i < 3 && !out; i++)
    for (size_t n = 0; n < count; n++) if (can[n] == best[i]) out = best[i];
  free(r);
  return out;
}
static void enter(struct target *t, const struct message *m) {
  uint32_t version = m->data[1] >> 24;
  if (version < 3 || version > 5) return;
  t->source = m->data[0];
  t->about = 0;
  t->action = 0;
  t->count = 0;
  t->is_asked = t->can_drop = false;
  if (!(m->data[1] & 1)) {
    for (int i = 2; i < 5; i++) if (m->data[i]) t->types[t->count++] = m->data[i];
    return;
  }
  // There are more than three.
  struct cookie asked = xcb.get_property(t->side.c, false, t->source, t->side.names[TYPE_LIST], A_NAME, 0, MOST_TYPES);
  struct property_reply *r = xcb.get_property_reply(t->side.c, asked, NULL);
  if (r && r->format == 32) {
    size_t size = (size_t)xcb.get_property_value_length(r);
    t->count = size / 4;
    memcpy(t->types, xcb.get_property_value(r), size);
  }
  free(r);
}
static void move_to(struct target *t, const struct message *m) {
  t->about = m->window;
  if (!t->action) t->action = action_of(t, m->data[4]);
  // Places come as those of the screen.
  int16_t x = (int16_t)(m->data[2] >> 16), y = (int16_t)(m->data[2] & 0xffff);
  struct place_reply *r = xcb.translate_coordinates_reply(t->side.c, xcb.translate_coordinates(t->side.c, t->side.root, t->window, x, y), NULL);
  if (!r) return;
  int screen_x, screen_y;
  uint16_t held = 0;
  gt_drops_pointer(&t->side, &screen_x, &screen_y, &held);
  uint64_t keys = (held & 1 ? HELD_SHIFT : 0) | (held & 4 ? HELD_CONTROL : 0) | (held & 8 ? HELD_ALT : 0) | (held & 64 ? HELD_META : 0);
  bool is_thinking = t->is_asked;
  t->is_asked = true;
  bool is_new = gt_drops_over(&t->drops, r->x / t->scale, r->y / t->scale, keys);
  free(r);
  // Programs ask again and again, also when nothing moves. What can't be dropped there can be later, when the page has scrolled.
  if (!is_new && !is_thinking) reply(t, gt_drops_can_fall(&t->drops));
}
static void leave(struct target *t) {
  t->source = 0;
  t->is_asked = false;
  gt_drops_away(&t->drops);
}
static void fall(struct target *t, const struct message *m) {
  t->about = m->window;
  // As it was when somebody let go, because the program may think of another place while this waits below.
  bool is_own = t->source == gt_drops_own, can_drop = t->can_drop;
  struct news last = t->drops.last;
  // Whoever drags it may wait for the answer, so the program goes on meanwhile.
  uint64_t clip = 0;
  if (can_drop && !is_own) {
    pthread_mutex_unlock(&t->lock);
    clip = gt_clip_take_dropped_x11(t->types, t->count, m->data[2]);
    pthread_mutex_lock(&t->lock);
  }
  bool is_done = can_drop && (is_own || clip);
  say(t, FINISHED, is_done, is_done ? t->action : 0);
  if (!is_done) return leave(t);
  t->source = 0;
  gt_drops_fell(&t->drops, last.x, last.y, last.keys, clip);
}
// Names the window that stands for the one of the program.
static void stand_for(const struct target *t) {
  const uint32_t *names = t->side.names, version = 5;
  const uint32_t windows[] = { t->side.window, t->window };
  for (int i = 0; i < 2; i++) {
    gt_drops_write(&t->side, windows[i], names[PROXY], A_WINDOW, &t->side.window, 1);
    gt_drops_write(&t->side, windows[i], names[AWARE], A_NAME, &version, 1);
  }
  xcb.flush(t->side.c);
}
static void *hear(void *with) {
  struct target *t = with;
  // It takes a moment to get there, for which no window has to wait.
  pthread_mutex_lock(&t->lock);
  bool is_open = gt_drops_begin(&t->side);
  if (is_open) stand_for(t);
  pthread_mutex_unlock(&t->lock);
  const uint32_t *names = t->side.names;
  for (struct message *m; is_open && (m = xcb.wait_for_event(t->side.c)); free(m)) {
    if ((m->kind & 127) != MESSAGE) continue;
    pthread_mutex_lock(&t->lock);
    bool is_from_source = t->source && m->data[0] == t->source;
    if (m->type == names[ENTER]) enter(t, m);
    else if (m->type == names[POSITION] && is_from_source) move_to(t, m);
    else if (m->type == names[LEAVE] && is_from_source) leave(t);
    else if (m->type == names[DROPPED] && is_from_source) fall(t, m);
    else if (m->type == names[CLOSED]) is_open = false;
    pthread_mutex_unlock(&t->lock);
  }
  gt_drops_release_x11(&t->drops);
  return NULL;
}

void gt_drops_hold_x11(struct drops *d) { ((struct target *)d)->users++; }
void gt_drops_release_x11(struct drops *d) {
  struct target *t = (struct target *)d;
  if (--t->users > 0) return;
  if (t->side.c) gt_drops_end(&t->side);
  gt_drops_forget(d);
  free(t);
}
struct drops *gt_drops_hear_x11(uint32_t window, double scale) {
  struct target *t = calloc(1, sizeof *t);
  if (!t) return NULL;
  *t = (struct target){
    .drops = { .is_busy = ATOMIC_FLAG_INIT, .answer = answer }, .window = window, .scale = scale, .users = 2, .lock = PTHREAD_MUTEX_INITIALIZER
  };
  pthread_t thread;
  if (pthread_create(&thread, NULL, hear, t) != 0) return free(t), NULL;
  pthread_detach(thread);
  return &t->drops;
}
void gt_drops_leave_x11(struct drops *d) {
  struct target *t = (struct target *)d;
  pthread_mutex_lock(&t->lock);
  if (t->side.c) gt_drops_send(&t->side, t->side.window, t->side.window, t->side.names[CLOSED], (const uint32_t[5]){ 0 });
  pthread_mutex_unlock(&t->lock);
  gt_drops_release_x11(d);
}
