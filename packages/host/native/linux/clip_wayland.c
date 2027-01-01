// The clipboard over Wayland, and what is dragged, because both come over the same object there. Only a program whose window
// has the focus hears of the clipboard, and only after a key or a click it may copy something. So this works on the connection
// of each window, which `ui` opens, with a queue of its own there: `ui` says when there is one, when something has come in,
// when somebody presses on the window, and when it ends (`tools/ui/clipboard-linux.patch`). What one program gives to another
// goes through a pipe. The library is loaded when it is first needed, as in `secrets.c`.
#define _GNU_SOURCE
#include "clipboard.h"
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <pthread.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>

// What is used of wayland-client.h, as it has been since 1.11. The first version of each interface can do all of this, apart
// from dragging and what follows the pointer then, which need the third.
struct wl_display;
struct wl_event_queue;
struct wl_proxy;
struct wl_interface;
struct wl_message { const char *name, *arguments; const struct wl_interface **types; };
struct wl_interface { const char *name; int version, asks_count; const struct wl_message *asks; int tells_count; const struct wl_message *tells; };
#define EACH_FUNCTION(f) \
  f(wl_display_create_queue, struct wl_event_queue *, (struct wl_display *)) f(wl_event_queue_destroy, void, (struct wl_event_queue *)) \
  f(wl_display_roundtrip_queue, int, (struct wl_display *, struct wl_event_queue *)) f(wl_display_flush, int, (struct wl_display *)) \
  f(wl_display_dispatch_queue_pending, int, (struct wl_display *, struct wl_event_queue *)) \
  f(wl_proxy_create_wrapper, void *, (void *)) f(wl_proxy_wrapper_destroy, void, (void *)) \
  f(wl_proxy_set_queue, void, (struct wl_proxy *, struct wl_event_queue *)) f(wl_proxy_destroy, void, (struct wl_proxy *)) \
  f(wl_proxy_add_listener, int, (struct wl_proxy *, void (**)(void), void *)) f(wl_proxy_marshal, void, (struct wl_proxy *, uint32_t, ...)) \
  f(wl_proxy_marshal_constructor, struct wl_proxy *, (struct wl_proxy *, uint32_t, const struct wl_interface *, ...)) \
  f(wl_proxy_marshal_constructor_versioned, struct wl_proxy *, (struct wl_proxy *, uint32_t, const struct wl_interface *, uint32_t, ...))
#define EACH_INTERFACE(f) \
  f(wl_registry_interface) f(wl_seat_interface) f(wl_data_device_manager_interface) f(wl_data_device_interface) f(wl_data_source_interface) \
  f(wl_compositor_interface) f(wl_surface_interface) f(wl_shm_interface) f(wl_shm_pool_interface) f(wl_buffer_interface)
#define DECLARE(name, result, arguments) static result (*name) arguments;
#define DECLARE_INTERFACE(name) static const struct wl_interface *name;
EACH_FUNCTION(DECLARE)
EACH_INTERFACE(DECLARE_INTERFACE)
// What is selected goes by a protocol of its own, `primary-selection-unstable-v1`, which is like the one of the clipboard. No
// library knows it, so this says what there is in it, in the order of its file.
static const struct wl_interface PRIMARY_DEVICE, PRIMARY_OFFER, PRIMARY_SOURCE;
static const struct wl_interface *NOTHING[] = { NULL, NULL }, *A_SOURCE[] = { &PRIMARY_SOURCE, NULL }, *A_DEVICE[] = { &PRIMARY_DEVICE, NULL };
static const struct wl_interface *AN_OFFER[] = { &PRIMARY_OFFER };
static const struct wl_message MANAGER_ASKS[] = { { "create_source", "n", A_SOURCE }, { "get_device", "no", A_DEVICE }, { "destroy", "", NOTHING } };
static const struct wl_message DEVICE_ASKS[] = { { "set_selection", "?ou", A_SOURCE }, { "destroy", "", NOTHING } };
static const struct wl_message DEVICE_TELLS[] = { { "data_offer", "n", AN_OFFER }, { "selection", "?o", AN_OFFER } };
static const struct wl_message OFFER_ASKS[] = { { "receive", "sh", NOTHING }, { "destroy", "", NOTHING } }, OFFER_TELLS[] = { { "offer", "s", NOTHING } };
static const struct wl_message SOURCE_ASKS[] = { { "offer", "s", NOTHING }, { "destroy", "", NOTHING } };
static const struct wl_message SOURCE_TELLS[] = { { "send", "sh", NOTHING }, { "cancelled", "", NOTHING } };
static const struct wl_interface PRIMARY_MANAGER = { "zwp_primary_selection_device_manager_v1", 1, 3, MANAGER_ASKS, 0, NULL };
static const struct wl_interface PRIMARY_DEVICE = { "zwp_primary_selection_device_v1", 1, 2, DEVICE_ASKS, 2, DEVICE_TELLS };
static const struct wl_interface PRIMARY_OFFER = { "zwp_primary_selection_offer_v1", 1, 2, OFFER_ASKS, 1, OFFER_TELLS };
static const struct wl_interface PRIMARY_SOURCE = { "zwp_primary_selection_source_v1", 1, 2, SOURCE_ASKS, 2, SOURCE_TELLS };

// Where something is that programs share: what somebody has copied, and what they have selected.
enum { CLIPBOARD, PRIMARY, BOARDS };
// The numbers of the requests. Some of them are others for what is selected.
enum { DISPLAY_GET_REGISTRY = 1, REGISTRY_BIND = 0, MANAGER_CREATE_SOURCE = 0, MANAGER_GET_DEVICE = 1, DEVICE_START_DRAG = 0 };
enum { OFFER_ACCEPT = 0, OFFER_FINISH = 3, OFFER_SET_ACTIONS = 4, SOURCE_OFFER = 0, SOURCE_DESTROY = 1, SOURCE_SET_ACTIONS = 2 };
static const uint32_t OFFER_RECEIVE[] = { 1, 0 }, OFFER_DESTROY[] = { 2, 1 }, DEVICE_SET_SELECTION[] = { 1, 0 };
enum { COMPOSITOR_CREATE_SURFACE = 0, SURFACE_DESTROY = 0, SURFACE_ATTACH = 1, SURFACE_DAMAGE = 2, SURFACE_COMMIT = 6, SURFACE_SET_SCALE = 8 };
enum { SHM_CREATE_POOL = 0, POOL_CREATE_BUFFER = 0, POOL_DESTROY = 1, BUFFER_DESTROY = 0, BLUE_FIRST = 0 };
// Who says that a surface is theirs, which only libraries do. It is there since 1.18, as libdecor is.
static const char *const *(*wl_proxy_get_tag)(struct wl_proxy *);
// What becomes of something that is dragged.
enum { COPY = 1, MOVE = 2 };
enum { WITH_DRAGS = 3, WITH_SCALES = 3 };

static bool is_loaded;
static void load(void) {
  void *library = dlopen("libwayland-client.so.0", RTLD_NOW);
  if (!library) return;
#define LOAD(name, result, arguments) if (!(*(void **)&name = dlsym(library, #name))) return;
#define LOAD_INTERFACE(name) if (!(name = dlsym(library, #name))) return;
  EACH_FUNCTION(LOAD)
  EACH_INTERFACE(LOAD_INTERFACE)
  *(void **)&wl_proxy_get_tag = dlsym(library, "wl_proxy_get_tag");
  is_loaded = true;
}

// What another program offers, with the names of its formats, each between two line ends. For something that is dragged, also
// what may become of it, what we have said last that it should, and what does as far as the desktop has decided.
struct offer { struct wl_proxy *proxy; int board; struct bytes names; uint32_t can, wants, does; };
// The connection of one window.
struct link {
  struct wl_display *display;
  struct wl_event_queue *queue;
  struct wl_proxy *registry, *seat, *managers[BOARDS], *devices[BOARDS];
  // What is on each board, and what was offered last, before it is known what for.
  struct offer *now[BOARDS], *last[BOARDS];
  // The number of the last key or click, and the keys that are held as `ui` has them.
  uint32_t serial, held;
  uint32_t version;
  // The numbers of what makes a picture that follows the pointer. 0 where the desktop can't do that.
  uint32_t compositor, memory;
  // What is dragged over the window, the number of the moment when that came in, and where it is.
  struct offer *over;
  uint32_t entered;
  double x, y;
  // The surface that somebody presses on, and the number of that, or 0 when nobody does.
  struct wl_proxy *surface;
  uint32_t pressed;
  struct link *next;
};
static struct link *links;
// The one where somebody did something last.
static struct link *newest;
// What this program has put on each board, on which connection, and whether it is still there.
static struct { struct link *link; struct wl_proxy *proxy; struct copied *what; bool is_current; } mine[BOARDS];
// The same for what is dragged from here, with the picture that follows the pointer, whether it goes on, and whether the desktop
// has shown that it knows of it.
static struct { struct link *link; struct wl_proxy *proxy, *surface, *buffer; struct copied *what; bool is_on, is_known; } dragged;
// Who hears of what is dragged, which is packages/drops/native/linux/wayland.c. They must not ask for anything then.
static struct drag_listener listener;
static void *listens;
// A format that only this program has, by which it knows its own things again.
static char mark[64];
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;

bool gt_is_on_wayland(void) {
  pthread_mutex_lock(&lock);
  bool is_so = links;
  pthread_mutex_unlock(&lock);
  return is_so;
}
static void free_offer(struct offer *old) {
  if (!old) return;
  wl_proxy_marshal(old->proxy, OFFER_DESTROY[old->board]);
  wl_proxy_destroy(old->proxy);
  free(old->names.data);
  free(old);
}
static bool has_name(const struct offer *o, const char *name) {
  char line[256];
  snprintf(line, sizeof line, "\n%s\n", name);
  return o && o->names.data && memmem(o->names.data, o->names.size, line, strlen(line));
}
// Nobody drags it any more, and nothing follows the pointer.
static void say_end(void) {
  if (dragged.is_on && listens) listener.end(listens);
  dragged.is_on = false;
  if (dragged.surface) {
    wl_proxy_marshal(dragged.surface, SURFACE_DESTROY);
    wl_proxy_destroy(dragged.surface);
  }
  if (dragged.buffer) {
    wl_proxy_marshal(dragged.buffer, BUFFER_DESTROY);
    wl_proxy_destroy(dragged.buffer);
  }
  dragged.surface = dragged.buffer = NULL;
}
static void stop_dragging(void) {
  if (!dragged.proxy) return;
  say_end();
  wl_proxy_marshal(dragged.proxy, SOURCE_DESTROY);
  wl_proxy_destroy(dragged.proxy);
  gt_copied_free(dragged.what);
  dragged.link = NULL;
  dragged.proxy = NULL;
  dragged.what = NULL;
}
static void stop_offering(int board) {
  if (!mine[board].proxy) return;
  wl_proxy_marshal(mine[board].proxy, SOURCE_DESTROY);
  wl_proxy_destroy(mine[board].proxy);
  gt_copied_free(mine[board].what);
  mine[board].link = NULL;
  mine[board].proxy = NULL;
  mine[board].what = NULL;
  mine[board].is_current = false;
}

// Gives another program what it wants. That can take as long as it likes, so each time has a short thread of its own.
struct gift { int pipe; struct copied *from; const struct bytes *all; };
static void *give(void *data) {
  struct gift *g = data;
  // Whoever stops listening must not end this program.
  sigset_t signals;
  sigemptyset(&signals);
  sigaddset(&signals, SIGPIPE);
  pthread_sigmask(SIG_BLOCK, &signals, NULL);
  fcntl(g->pipe, F_SETFL, fcntl(g->pipe, F_GETFL) | O_NONBLOCK);
  for (size_t at = 0; at < g->all->size;) {
    ssize_t size = write(g->pipe, g->all->data + at, g->all->size - at);
    struct pollfd room = { .fd = g->pipe, .events = POLLOUT };
    if (size > 0) at += (size_t)size;
    else if (errno != EINTR && (errno != EAGAIN || poll(&room, 1, PATIENCE) == 0)) break;
  }
  close(g->pipe);
  gt_copied_free(g->from);
  free(g);
  return NULL;
}
static void on_send(void *nothing, struct wl_proxy *source, const char *name, int32_t pipe) {
  (void)nothing;
  struct copied *what = source == dragged.proxy ? dragged.what : NULL;
  for (int b = 0; b < BOARDS; b++) if (source == mine[b].proxy) what = mine[b].what;
  const struct bytes *all = what ? gt_copied_find(what, name) : NULL;
  struct gift *g = all ? malloc(sizeof *g) : NULL;
  pthread_t thread;
  if (g) {
    *g = (struct gift){ pipe, gt_copied_keep(what), all };
    if (pthread_create(&thread, NULL, give, g) == 0) {
      pthread_detach(thread);
      return;
    }
    gt_copied_free(g->from);
    free(g);
  }
  close(pipe);
}
static void on_target(void *nothing, struct wl_proxy *source, const char *name) { (void)nothing; (void)source; (void)name; }
// Another program has something there now, or nobody takes what is dragged.
static void on_cancelled(void *nothing, struct wl_proxy *source) {
  (void)nothing;
  for (int b = 0; b < BOARDS; b++) if (source == mine[b].proxy) stop_offering(b);
  if (source == dragged.proxy) stop_dragging();
}
static bool is_over_here(void) {
  for (const struct link *l = links; l; l = l->next) if (has_name(l->over, mark)) return true;
  return false;
}
// Somebody has let go of it. Not every desktop says later that whoever has it now is done with it, so nothing waits for that,
// unless it has been dropped here and the window is about to hear of that.
static void on_dropped(void *nothing, struct wl_proxy *source) {
  (void)nothing;
  if (source == dragged.proxy && !is_over_here()) say_end();
}
static void on_finished(void *nothing, struct wl_proxy *source) {
  (void)nothing;
  if (source == dragged.proxy) stop_dragging();
}
static void on_source_action(void *nothing, struct wl_proxy *source, uint32_t action) { (void)nothing; (void)source; (void)action; }
static void (*ON_SOURCE[])(void) = {
  (void (*)(void))on_target, (void (*)(void))on_send, (void (*)(void))on_cancelled,
  (void (*)(void))on_dropped, (void (*)(void))on_finished, (void (*)(void))on_source_action
};
static void (*ON_PRIMARY_SOURCE[])(void) = { (void (*)(void))on_send, (void (*)(void))on_cancelled };

static void on_name(void *offer, struct wl_proxy *proxy, const char *name) {
  (void)proxy;
  struct offer *o = offer;
  if (gt_bytes_add(&o->names, name, strlen(name))) gt_bytes_add(&o->names, "\n", 1);
}
static void on_can(void *offer, struct wl_proxy *proxy, uint32_t actions) { (void)proxy; ((struct offer *)offer)->can = actions; }
static void on_does(void *offer, struct wl_proxy *proxy, uint32_t action) { (void)proxy; ((struct offer *)offer)->does = action; }
static void (*ON_OFFER[])(void) = { (void (*)(void))on_name, (void (*)(void))on_can, (void (*)(void))on_does };

static void on_offer(void *link, struct wl_proxy *device, struct wl_proxy *proxy) {
  struct link *l = link;
  int board = device == l->devices[PRIMARY] ? PRIMARY : CLIPBOARD;
  struct offer *o = calloc(1, sizeof *o);
  if (!o) return;
  *o = (struct offer){ .proxy = proxy, .board = board, .names = gt_bytes_of("\n", 1) };
  // Something that is selected only says its names.
  wl_proxy_add_listener(proxy, ON_OFFER, o);
  free_offer(l->last[board]);
  l->last[board] = o;
}
// Gives what was offered last, if it is this.
static struct offer *take_last(struct link *l, int board, const struct wl_proxy *proxy) {
  struct offer *o = l->last[board];
  if (!proxy || !o || o->proxy != proxy) return NULL;
  l->last[board] = NULL;
  return o;
}
static void on_selection(void *link, struct wl_proxy *device, struct wl_proxy *proxy) {
  struct link *l = link;
  int board = device == l->devices[PRIMARY] ? PRIMARY : CLIPBOARD;
  free_offer(l->now[board]);
  l->now[board] = take_last(l, board, proxy);
  mine[board].is_current = has_name(l->now[board], mark);
}
// Something is dragged over the window. Places are 256 times as large here.
static void move_to(struct link *l, int32_t x, int32_t y) {
  l->x = x / 256.0;
  l->y = y / 256.0;
  if (l->over && listens) listener.over(listens, l->x, l->y, l->held);
}
static void on_enter(void *link, struct wl_proxy *device, uint32_t serial, struct wl_proxy *surface, int32_t x, int32_t y, struct wl_proxy *proxy) {
  (void)device;
  struct link *l = link;
  free_offer(l->over);
  // On GNOME libdecor draws the title and the edges on surfaces of their own. Nothing can be dropped there.
  bool is_ours = !surface || !wl_proxy_get_tag || !wl_proxy_get_tag(surface);
  l->over = is_ours ? take_last(l, CLIPBOARD, proxy) : NULL;
  l->entered = serial;
  dragged.is_known = true;
  move_to(l, x, y);
}
static void on_motion(void *link, struct wl_proxy *device, uint32_t time, int32_t x, int32_t y) {
  (void)device; (void)time;
  move_to(link, x, y);
}
static void on_leave(void *link, struct wl_proxy *device) {
  (void)device;
  struct link *l = link;
  if (l->over && listens) listener.away(listens);
  free_offer(l->over);
  l->over = NULL;
}
static uint64_t take_dropped(struct link *l);
static void on_drop(void *link, struct wl_proxy *device) {
  (void)device;
  struct link *l = link;
  struct offer *o = l->over;
  if (!o || !listens) return;
  // The desktop ends the connection of whoever says that they have taken something that nothing should become of. So both have
  // to think that something does: somebody can let go just when we have changed our mind, and what it said is from before that.
  bool is_own = has_name(o, mark), is_taken = o->does && o->wants;
  uint64_t clip = is_own || !is_taken ? 0 : take_dropped(l);
  if (is_taken && (is_own || clip)) listener.fell(listens, l->x, l->y, l->held, clip); else listener.away(listens);
  if (is_taken) wl_proxy_marshal(o->proxy, OFFER_FINISH);
  free_offer(o);
  l->over = NULL;
  wl_display_flush(l->display);
}
static void (*ON_DEVICE[])(void) = {
  (void (*)(void))on_offer, (void (*)(void))on_enter, (void (*)(void))on_leave, (void (*)(void))on_motion, (void (*)(void))on_drop, (void (*)(void))on_selection
};
static void (*ON_PRIMARY_DEVICE[])(void) = { (void (*)(void))on_offer, (void (*)(void))on_selection };

// Something that the desktop has under a number.
static struct wl_proxy *take(struct wl_proxy *registry, uint32_t number, const struct wl_interface *kind, uint32_t version) {
  return wl_proxy_marshal_constructor_versioned(registry, REGISTRY_BIND, kind, version, number, kind->name, version, NULL);
}
static void on_global(void *link, struct wl_proxy *registry, uint32_t number, const char *name, uint32_t version) {
  struct link *l = link;
  if (strcmp(name, "wl_seat") == 0 && !l->seat) l->seat = take(registry, number, wl_seat_interface, 1);
  if (strcmp(name, PRIMARY_MANAGER.name) == 0 && !l->managers[PRIMARY]) l->managers[PRIMARY] = take(registry, number, &PRIMARY_MANAGER, 1);
  if (strcmp(name, "wl_compositor") == 0 && version >= WITH_SCALES) l->compositor = number;
  if (strcmp(name, "wl_shm") == 0) l->memory = number;
  if (strcmp(name, "wl_data_device_manager") != 0 || l->managers[CLIPBOARD]) return;
  l->version = version < WITH_DRAGS ? version : WITH_DRAGS;
  l->managers[CLIPBOARD] = take(registry, number, wl_data_device_manager_interface, l->version);
}
static void on_global_gone(void *link, struct wl_proxy *registry, uint32_t number) { (void)link; (void)registry; (void)number; }
static void (*ON_REGISTRY[])(void) = { (void (*)(void))on_global, (void (*)(void))on_global_gone };

static struct link **find(struct wl_display *display) {
  struct link **at = &links;
  while (*at && (*at)->display != display) at = &(*at)->next;
  return at;
}
// `ui` has opened the connection of a window, which has no focus yet.
void gt_clip_meet(struct wl_display *display) {
  static pthread_once_t once = PTHREAD_ONCE_INIT;
  pthread_once(&once, load);
  struct link *l = is_loaded ? calloc(1, sizeof *l) : NULL;
  if (!l) return;
  pthread_mutex_lock(&lock);
  if (!*mark) snprintf(mark, sizeof mark, "application/x-gt-page-%d-%llu", getpid(), (unsigned long long)gt_now());
  *l = (struct link){ .display = display, .queue = wl_display_create_queue(display), .next = links };
  links = l;
  struct wl_proxy *start = wl_proxy_create_wrapper(display);
  wl_proxy_set_queue(start, l->queue);
  l->registry = wl_proxy_marshal_constructor(start, DISPLAY_GET_REGISTRY, wl_registry_interface, NULL);
  wl_proxy_wrapper_destroy(start);
  wl_proxy_add_listener(l->registry, ON_REGISTRY, l);
  wl_display_roundtrip_queue(display, l->queue);
  for (int b = 0; b < BOARDS; b++) {
    if (!l->seat || !l->managers[b]) continue;
    l->devices[b] = wl_proxy_marshal_constructor(l->managers[b], MANAGER_GET_DEVICE, b == PRIMARY ? &PRIMARY_DEVICE : wl_data_device_interface, NULL, l->seat);
    wl_proxy_add_listener(l->devices[b], b == PRIMARY ? ON_PRIMARY_DEVICE : ON_DEVICE, l);
  }
  pthread_mutex_unlock(&lock);
}
// It may have read something. `serial` is the number of the last key or click, and `held` is which keys are held now.
void gt_clip_hear(struct wl_display *display, uint32_t serial, uint32_t held) {
  pthread_mutex_lock(&lock);
  struct link *l = *find(display);
  if (l) {
    if (l->serial != serial || !newest) newest = l;
    l->serial = serial;
    l->held = held;
    wl_display_dispatch_queue_pending(display, l->queue);
  }
  pthread_mutex_unlock(&lock);
}
// Somebody presses on a surface of the window, which has this number, or lets go of it, which has none.
void gt_clip_press(struct wl_display *display, struct wl_proxy *surface, uint32_t serial) {
  pthread_mutex_lock(&lock);
  struct link *l = *find(display);
  if (l) {
    l->surface = surface;
    l->pressed = serial;
    // They have let go before the desktop could begin to move something, and it doesn't say then that it won't. Chromium takes
    // it for begun too once it has come over a window (`WaylandDataDragController::DispatchEvent`).
    if (!serial && dragged.link == l && !dragged.is_known) stop_dragging();
  }
  pthread_mutex_unlock(&lock);
}
// It is about to end the connection.
void gt_clip_part(struct wl_display *display) {
  pthread_mutex_lock(&lock);
  struct link **at = find(display), *l = *at;
  if (l) {
    *at = l->next;
    if (newest == l) newest = links;
    if (dragged.link == l) stop_dragging();
    free_offer(l->over);
    for (int b = 0; b < BOARDS; b++) {
      if (mine[b].link == l) stop_offering(b);
      free_offer(l->now[b]);
      free_offer(l->last[b]);
      if (l->devices[b]) wl_proxy_destroy(l->devices[b]);
      if (l->managers[b]) wl_proxy_destroy(l->managers[b]);
    }
    if (l->seat) wl_proxy_destroy(l->seat);
    wl_proxy_destroy(l->registry);
    wl_event_queue_destroy(l->queue);
    free(l);
  }
  pthread_mutex_unlock(&lock);
}

// Reads from a pipe until whoever writes there closes it. There is no data when that takes too long.
static struct bytes read_all(int pipe) {
  struct bytes out = gt_bytes_of(NULL, 0);
  uint8_t part[1 << 14];
  while (out.data) {
    struct pollfd more = { .fd = pipe, .events = POLLIN };
    int is_there = poll(&more, 1, PATIENCE);
    ssize_t size = is_there > 0 ? read(pipe, part, sizeof part) : is_there;
    if (is_there > 0 && size == 0) return out;
    if (size < 0 && errno == EINTR) continue;
    if (size > 0 && gt_bytes_add(&out, part, (size_t)size)) continue;
    free(out.data);
    out.data = NULL;
  }
  return (struct bytes){ 0 };
}
// Asks for one format of an offer, and returns the pipe where that comes, or -1 when there is none.
static int ask(const struct offer *o, const struct format *format) {
  int ends[2];
  for (int n = 0; n < MOST_NAMES && format->names[n]; n++) {
    if (!has_name(o, format->names[n])) continue;
    if (pipe2(ends, O_CLOEXEC) != 0) return -1;
    wl_proxy_marshal(o->proxy, OFFER_RECEIVE[o->board], format->names[n], ends[1]);
    close(ends[1]);
    return ends[0];
  }
  return -1;
}
enum { MOST_AT_ONCE = 4 };
// Takes what comes there. Somebody who doesn't answer isn't the same as an empty clipboard.
static bool take_all(const int pipes[MOST_AT_ONCE], struct bytes *out) {
  bool is_there = true;
  for (int i = 0; i < MOST_AT_ONCE; i++) {
    if (pipes[i] < 0) continue;
    if (is_there) is_there = (out[i] = read_all(pipes[i])).data;
    close(pipes[i]);
  }
  return is_there;
}
static bool read_board(const char *name, const struct format *const *formats, int count, struct bytes *out) {
  int board = *name ? PRIMARY : CLIPBOARD;
  int pipes[MOST_AT_ONCE] = { -1, -1, -1, -1 };
  pthread_mutex_lock(&lock);
  const struct link *l = newest ? newest : links;
  if (l) wl_display_dispatch_queue_pending(l->display, l->queue);
  for (int i = 0; l && i < count && i < MOST_AT_ONCE; i++) {
    // Whoever asks for what this program has put there would wait for itself.
    if (mine[board].what && mine[board].is_current) out[i] = gt_copied_as(mine[board].what, formats[i]); else pipes[i] = ask(l->now[board], formats[i]);
  }
  if (l) wl_display_flush(l->display);
  pthread_mutex_unlock(&lock);
  return take_all(pipes, out) && l;
}
static bool read_dropped(const void *link, const struct format *const *formats, int count, struct bytes *out) {
  const struct link *l = link;
  int pipes[MOST_AT_ONCE] = { -1, -1, -1, -1 };
  for (int i = 0; i < count && i < MOST_AT_ONCE; i++) pipes[i] = ask(l->over, formats[i]);
  wl_display_flush(l->display);
  return take_all(pipes, out);
}
static uint64_t take_dropped(struct link *l) { return gt_clip_take_dropped(read_dropped, l); }

// Offers all formats of something, and the one by which this program knows it again.
static struct wl_proxy *offer_all(const struct link *l, int board, const struct copied *what) {
  const struct wl_interface *kind = board == PRIMARY ? &PRIMARY_SOURCE : wl_data_source_interface;
  struct wl_proxy *source = wl_proxy_marshal_constructor(l->managers[board], MANAGER_CREATE_SOURCE, kind, NULL);
  wl_proxy_add_listener(source, board == PRIMARY ? ON_PRIMARY_SOURCE : ON_SOURCE, NULL);
  for (int i = 0; i < what->count; i++)
    for (int n = 0; n < MOST_NAMES && what->formats[i]->names[n]; n++) wl_proxy_marshal(source, SOURCE_OFFER, what->formats[i]->names[n]);
  wl_proxy_marshal(source, SOURCE_OFFER, mark);
  return source;
}
static bool write_board(const char *name, struct copied *what) {
  int board = *name ? PRIMARY : CLIPBOARD;
  pthread_mutex_lock(&lock);
  struct link *l = newest;
  bool is_there = l && l->devices[board] && l->serial;
  if (is_there) {
    // What was there before must not be taken for the answer to this.
    wl_display_dispatch_queue_pending(l->display, l->queue);
    struct wl_proxy *source = offer_all(l, board, what);
    wl_proxy_marshal(l->devices[board], DEVICE_SET_SELECTION[board], source, l->serial);
    stop_offering(board);
    mine[board].link = l;
    mine[board].proxy = source;
    mine[board].what = what;
    mine[board].is_current = true;
    wl_display_flush(l->display);
  }
  pthread_mutex_unlock(&lock);
  return is_there;
}

// Dragging, for packages/drops/native/linux/wayland.c.

// Says who hears of it from now on, and whether the desktop knows enough of it.
bool gt_clip_listen(const struct drag_listener *to, void *with) {
  pthread_mutex_lock(&lock);
  bool can = links && links->devices[CLIPBOARD] && links->version >= WITH_DRAGS;
  if (to) listener = *to;
  listens = can ? with : NULL;
  pthread_mutex_unlock(&lock);
  return can;
}
// Says whether it can be dropped where it is now.
void gt_clip_answer(bool can_drop) {
  pthread_mutex_lock(&lock);
  for (struct link *l = links; l; l = l->next) {
    if (!l->over) continue;
    // What becomes of it, as browsers decide that when a page doesn't.
    uint32_t can = l->over->can, does = !can_drop ? 0 : can & MOVE ? MOVE : can & COPY;
    char *name = does && l->over->names.data ? strndup((const char *)l->over->names.data + 1, strcspn((const char *)l->over->names.data + 1, "\n")) : NULL;
    wl_proxy_marshal(l->over->proxy, OFFER_ACCEPT, l->entered, name);
    wl_proxy_marshal(l->over->proxy, OFFER_SET_ACTIONS, does, does);
    free(name);
    l->over->wants = does;
    wl_display_flush(l->display);
  }
  pthread_mutex_unlock(&lock);
}
// Gives the desktop a copy of a picture's pixels, which goes through memory that both can read.
static struct wl_proxy *share(const struct link *l, const struct picture *p) {
  int32_t row = p->across * 4, size = row * p->down;
  int file = memfd_create("gt-page-drag", MFD_CLOEXEC);
  void *to = file >= 0 && ftruncate(file, size) == 0 ? mmap(NULL, (size_t)size, PROT_READ | PROT_WRITE, MAP_SHARED, file, 0) : MAP_FAILED;
  struct wl_proxy *out = NULL;
  if (to != MAP_FAILED) {
    memcpy(to, p->pixels, (size_t)size);
    munmap(to, (size_t)size);
    struct wl_proxy *memory = take(l->registry, l->memory, wl_shm_interface, 1);
    struct wl_proxy *pool = wl_proxy_marshal_constructor(memory, SHM_CREATE_POOL, wl_shm_pool_interface, NULL, file, size);
    out = wl_proxy_marshal_constructor(pool, POOL_CREATE_BUFFER, wl_buffer_interface, NULL, 0, p->across, p->down, row, BLUE_FIRST);
    wl_proxy_marshal(pool, POOL_DESTROY);
    wl_proxy_destroy(pool);
    wl_proxy_destroy(memory);
  }
  if (file >= 0) close(file);
  return out;
}
// Lets the desktop move something from now on. False when nobody holds the button any more.
bool gt_wayland_drag(struct copied *what, const struct picture *picture) {
  pthread_mutex_lock(&lock);
  struct link *l = newest;
  bool is_on = l && listens && l->pressed;
  if (is_on) {
    // The one before may still be waiting for a desktop that never says that it is over.
    stop_dragging();
    dragged.proxy = offer_all(l, CLIPBOARD, what);
    dragged.link = l;
    dragged.what = what;
    dragged.is_on = true;
    dragged.is_known = false;
    wl_proxy_marshal(dragged.proxy, SOURCE_SET_ACTIONS, COPY | MOVE);
    if (picture && l->compositor && l->memory && (dragged.buffer = share(l, picture))) {
      struct wl_proxy *compositor = take(l->registry, l->compositor, wl_compositor_interface, WITH_SCALES);
      dragged.surface = wl_proxy_marshal_constructor(compositor, COMPOSITOR_CREATE_SURFACE, wl_surface_interface, NULL);
      wl_proxy_destroy(compositor);
    }
    wl_proxy_marshal(l->devices[CLIPBOARD], DEVICE_START_DRAG, dragged.proxy, l->surface, dragged.surface, l->pressed);
    if (dragged.surface) {
      // Only now the desktop knows what it is for, and where the pointer is there.
      wl_proxy_marshal(dragged.surface, SURFACE_SET_SCALE, picture->scale);
      wl_proxy_marshal(dragged.surface, SURFACE_ATTACH, dragged.buffer, -picture->x / picture->scale, -picture->y / picture->scale);
      wl_proxy_marshal(dragged.surface, SURFACE_DAMAGE, 0, 0, picture->across, picture->down);
      wl_proxy_marshal(dragged.surface, SURFACE_COMMIT);
    }
    l->pressed = 0;
    wl_display_flush(l->display);
  }
  pthread_mutex_unlock(&lock);
  return is_on;
}
// The desktop keeps what it wants to when the program ends.
static void leave_board(const char *name) { (void)name; }

const struct way GT_WAYLAND = { read_board, write_board, leave_board };
