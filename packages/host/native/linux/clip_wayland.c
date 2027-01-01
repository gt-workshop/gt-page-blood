// The clipboard over Wayland. Only a program whose window has the focus hears of it, and only after a key or a click it may
// copy something. So this works on the connection of each window, which `ui` opens, with a queue of its own there: `ui` says
// when there is one, when something has come in, and when it ends (`tools/ui/clipboard-linux.patch`). What one program gives
// to another goes through a pipe. The library is loaded when it is first needed, as in `secrets.c`.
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
#include <unistd.h>

// What is used of wayland-client.h, as it has been since 1.11. The first version of each interface can do all of this.
struct wl_display;
struct wl_event_queue;
struct wl_proxy;
struct wl_interface { const char *name; };
#define EACH_FUNCTION(f) \
  f(wl_display_create_queue, struct wl_event_queue *, (struct wl_display *)) f(wl_event_queue_destroy, void, (struct wl_event_queue *)) \
  f(wl_display_roundtrip_queue, int, (struct wl_display *, struct wl_event_queue *)) f(wl_display_flush, int, (struct wl_display *)) \
  f(wl_display_dispatch_queue_pending, int, (struct wl_display *, struct wl_event_queue *)) \
  f(wl_proxy_create_wrapper, void *, (void *)) f(wl_proxy_wrapper_destroy, void, (void *)) \
  f(wl_proxy_set_queue, void, (struct wl_proxy *, struct wl_event_queue *)) f(wl_proxy_destroy, void, (struct wl_proxy *)) \
  f(wl_proxy_add_listener, int, (struct wl_proxy *, void (**)(void), void *)) f(wl_proxy_marshal, void, (struct wl_proxy *, uint32_t, ...)) \
  f(wl_proxy_marshal_constructor, struct wl_proxy *, (struct wl_proxy *, uint32_t, const struct wl_interface *, ...))
#define EACH_INTERFACE(f) f(wl_registry_interface) f(wl_seat_interface) f(wl_data_device_manager_interface) f(wl_data_device_interface) f(wl_data_source_interface)
#define DECLARE(name, result, arguments) static result (*name) arguments;
#define DECLARE_INTERFACE(name) static const struct wl_interface *name;
EACH_FUNCTION(DECLARE)
EACH_INTERFACE(DECLARE_INTERFACE)
// The numbers of the requests.
enum { DISPLAY_GET_REGISTRY = 1, REGISTRY_BIND = 0, MANAGER_CREATE_SOURCE = 0, MANAGER_GET_DEVICE = 1, DEVICE_SET_SELECTION = 1 };
enum { OFFER_RECEIVE = 1, OFFER_DESTROY = 2, SOURCE_OFFER = 0, SOURCE_DESTROY = 1 };

static bool is_loaded;
static void load(void) {
  void *library = dlopen("libwayland-client.so.0", RTLD_NOW);
  if (!library) return;
#define LOAD(name, result, arguments) if (!(*(void **)&name = dlsym(library, #name))) return;
#define LOAD_INTERFACE(name) if (!(name = dlsym(library, #name))) return;
  EACH_FUNCTION(LOAD)
  EACH_INTERFACE(LOAD_INTERFACE)
  is_loaded = true;
}

// What another program offers, with the names of its formats, each between two line ends.
struct offer { struct wl_proxy *proxy; struct bytes names; };
// The connection of one window.
struct link {
  struct wl_display *display;
  struct wl_event_queue *queue;
  struct wl_proxy *registry, *seat, *manager, *device;
  // What is on the clipboard, and what was offered last, before it is known what for.
  struct offer *now, *last;
  // The number of the last key or click.
  uint32_t serial;
  struct link *next;
};
static struct link *links;
// The one where somebody did something last.
static struct link *newest;
// What this program has copied, on which connection, and whether it is still on the clipboard.
static struct { struct link *link; struct wl_proxy *proxy; struct copied *what; bool is_current; } mine;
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
  wl_proxy_marshal(old->proxy, OFFER_DESTROY);
  wl_proxy_destroy(old->proxy);
  free(old->names.data);
  free(old);
}
static bool has_name(const struct offer *o, const char *name) {
  char line[256];
  snprintf(line, sizeof line, "\n%s\n", name);
  return o && o->names.data && memmem(o->names.data, o->names.size, line, strlen(line));
}
static void stop_offering(void) {
  if (!mine.proxy) return;
  wl_proxy_marshal(mine.proxy, SOURCE_DESTROY);
  wl_proxy_destroy(mine.proxy);
  gt_copied_free(mine.what);
  mine.link = NULL;
  mine.proxy = NULL;
  mine.what = NULL;
  mine.is_current = false;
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
  const struct bytes *all = source == mine.proxy ? gt_copied_find(mine.what, name) : NULL;
  struct gift *g = all ? malloc(sizeof *g) : NULL;
  pthread_t thread;
  if (g) {
    *g = (struct gift){ pipe, gt_copied_keep(mine.what), all };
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
// Another program has copied something.
static void on_cancelled(void *nothing, struct wl_proxy *source) {
  (void)nothing;
  if (source == mine.proxy) stop_offering();
}
static void (*ON_SOURCE[])(void) = { (void (*)(void))on_target, (void (*)(void))on_send, (void (*)(void))on_cancelled };

static void on_name(void *offer, struct wl_proxy *proxy, const char *name) {
  (void)proxy;
  struct offer *o = offer;
  if (gt_bytes_add(&o->names, name, strlen(name))) gt_bytes_add(&o->names, "\n", 1);
}
static void (*ON_OFFER[])(void) = { (void (*)(void))on_name };

static void on_offer(void *link, struct wl_proxy *device, struct wl_proxy *proxy) {
  (void)device;
  struct link *l = link;
  struct offer *o = calloc(1, sizeof *o);
  if (!o) return;
  *o = (struct offer){ proxy, gt_bytes_of("\n", 1) };
  wl_proxy_add_listener(proxy, ON_OFFER, o);
  free_offer(l->last);
  l->last = o;
}
static void on_selection(void *link, struct wl_proxy *device, struct wl_proxy *proxy) {
  (void)device;
  struct link *l = link;
  free_offer(l->now);
  l->now = NULL;
  if (proxy && l->last && l->last->proxy == proxy) {
    l->now = l->last;
    l->last = NULL;
  }
  mine.is_current = has_name(l->now, mark);
}
// Somebody drags something over the window, which nothing here takes.
static void on_enter(void *link, struct wl_proxy *device, uint32_t serial, struct wl_proxy *surface, int32_t x, int32_t y, struct wl_proxy *proxy) {
  (void)device; (void)serial; (void)surface; (void)x; (void)y; (void)proxy;
  struct link *l = link;
  free_offer(l->last);
  l->last = NULL;
}
static void on_motion(void *link, struct wl_proxy *device, uint32_t time, int32_t x, int32_t y) { (void)link; (void)device; (void)time; (void)x; (void)y; }
static void on_end(void *link, struct wl_proxy *device) { (void)link; (void)device; }
static void (*ON_DEVICE[])(void) = {
  (void (*)(void))on_offer, (void (*)(void))on_enter, (void (*)(void))on_end, (void (*)(void))on_motion, (void (*)(void))on_end, (void (*)(void))on_selection
};

static void on_global(void *link, struct wl_proxy *registry, uint32_t number, const char *name, uint32_t version) {
  (void)version;
  struct link *l = link;
  struct wl_proxy **to = strcmp(name, "wl_seat") == 0 ? &l->seat : strcmp(name, "wl_data_device_manager") == 0 ? &l->manager : NULL;
  const struct wl_interface *kind = to == &l->seat ? wl_seat_interface : wl_data_device_manager_interface;
  if (to && !*to) *to = wl_proxy_marshal_constructor(registry, REGISTRY_BIND, kind, number, name, 1, NULL);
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
  if (l->seat && l->manager) {
    l->device = wl_proxy_marshal_constructor(l->manager, MANAGER_GET_DEVICE, wl_data_device_interface, NULL, l->seat);
    wl_proxy_add_listener(l->device, ON_DEVICE, l);
  }
  pthread_mutex_unlock(&lock);
}
// It may have read something. `serial` is the number of the last key or click.
void gt_clip_hear(struct wl_display *display, uint32_t serial) {
  pthread_mutex_lock(&lock);
  struct link *l = *find(display);
  if (l) {
    if (l->serial != serial || !newest) newest = l;
    l->serial = serial;
    wl_display_dispatch_queue_pending(display, l->queue);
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
    if (mine.link == l) stop_offering();
    free_offer(l->now);
    free_offer(l->last);
    struct wl_proxy *all[] = { l->device, l->manager, l->seat, l->registry };
    for (int i = 0; i < 4; i++) if (all[i]) wl_proxy_destroy(all[i]);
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
// Asks for the clipboard in one format, and returns the pipe where that comes, or -1 when there is none.
static int ask(const struct link *l, const struct format *format) {
  int ends[2];
  for (int n = 0; n < MOST_NAMES && format->names[n]; n++) {
    if (!has_name(l->now, format->names[n])) continue;
    if (pipe2(ends, O_CLOEXEC) != 0) return -1;
    wl_proxy_marshal(l->now->proxy, OFFER_RECEIVE, format->names[n], ends[1]);
    close(ends[1]);
    return ends[0];
  }
  return -1;
}
static bool read_board(const char *board, const struct format *const *formats, int count, struct bytes *out) {
  (void)board;
  enum { MOST_AT_ONCE = 4 };
  int pipes[MOST_AT_ONCE] = { -1, -1, -1, -1 };
  pthread_mutex_lock(&lock);
  const struct link *l = newest ? newest : links;
  if (l) wl_display_dispatch_queue_pending(l->display, l->queue);
  for (int i = 0; l && i < count && i < MOST_AT_ONCE; i++) {
    // Whoever asks for what this program has copied would wait for itself.
    if (mine.what && mine.is_current) out[i] = gt_copied_as(mine.what, formats[i]); else pipes[i] = ask(l, formats[i]);
  }
  if (l) wl_display_flush(l->display);
  pthread_mutex_unlock(&lock);
  // Somebody who doesn't answer isn't the same as an empty clipboard.
  bool is_there = l;
  for (int i = 0; i < MOST_AT_ONCE; i++) {
    if (pipes[i] < 0) continue;
    if (is_there) is_there = (out[i] = read_all(pipes[i])).data;
    close(pipes[i]);
  }
  return is_there;
}
static bool write_board(const char *board, struct copied *what) {
  (void)board;
  pthread_mutex_lock(&lock);
  struct link *l = newest;
  bool is_there = l && l->device && l->serial;
  if (is_there) {
    // What was on the clipboard before must not be taken for the answer to this.
    wl_display_dispatch_queue_pending(l->display, l->queue);
    struct wl_proxy *source = wl_proxy_marshal_constructor(l->manager, MANAGER_CREATE_SOURCE, wl_data_source_interface, NULL);
    wl_proxy_add_listener(source, ON_SOURCE, NULL);
    for (int i = 0; i < what->count; i++)
      for (int n = 0; n < MOST_NAMES && what->formats[i]->names[n]; n++) wl_proxy_marshal(source, SOURCE_OFFER, what->formats[i]->names[n]);
    wl_proxy_marshal(source, SOURCE_OFFER, mark);
    wl_proxy_marshal(l->device, DEVICE_SET_SELECTION, source, l->serial);
    stop_offering();
    mine.link = l;
    mine.proxy = source;
    mine.what = what;
    mine.is_current = true;
    wl_display_flush(l->display);
  }
  pthread_mutex_unlock(&lock);
  return is_there;
}
// The desktop keeps what it wants to when the program ends.
static void leave_board(const char *board) { (void)board; }

const struct way GT_WAYLAND = { read_board, write_board, leave_board };
