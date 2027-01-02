// Carries what screen readers on Linux say over a bus of their own. A program joins that bus once the desktop says that somebody needs it,
// and until then a thread that waits for this is all that it costs. What they say is read and answered in Blood (`../linux.blood`).
// Nothing here holds up the window: without a bus, and when it goes away, everything goes on as if nobody had asked.
#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/epoll.h>
#include <time.h>
#include <unistd.h>

// What `ui` has for this: the window by its number in X11, or 0 under Wayland, and what wakes the program. Tests have no window.
__attribute__((weak)) uint64_t blood_linux_x11_window(void);
void blood_linux_wake_ui(void);
uint64_t blood_ui_watch_fd(uint64_t host, int32_t fd, uint32_t event_kind);
uint64_t blood_ui_rearm_fd(uint64_t watch);
uint64_t blood_ui_unwatch_fd(uint64_t watch);

// The program is on the bus by this name, or not any more if that is empty.
void gt_access_joined(uint64_t box, const uint8_t *name, size_t size, const uint8_t *program, size_t program_size);
// Somebody says something. The window begins at this pixel of the screen. Says what is known then: whether anybody wants to know what is
// in it, whether anybody wants to have its keys first, whether they have left or kept the last one, and whether the window has to do
// something for them.
enum { IS_READ = 1, HEARS_KEYS = 2, LEFT_KEY = 4, KEPT_KEY = 8, HAS_WISHES = 16 };
uint32_t gt_access_heard(uint64_t box, const uint8_t *message, size_t size, int32_t left, int32_t top);
// Somebody is asked whether they keep a key.
void gt_access_pressed(uint64_t box, uint32_t symbol, uint32_t code, uint32_t held, uint32_t time, bool is_up);

// What is used of libdbus, as dbus.h has it. `ui` needs the library too, so it is there.
enum { SESSION = 0, END = 0, TEXT = 's', VARIANT = 'v', BOOLEAN = 'b' };
typedef struct { _Alignas(void *) char room[128]; } Place;
#define EACH_FUNCTION(f) \
  f(dbus_bus_get_private, void *, (int, void *)) f(dbus_bus_register, uint32_t, (void *, void *)) \
  f(dbus_bus_get_unique_name, const char *, (void *)) f(dbus_bus_add_match, void, (void *, const char *, void *)) \
  f(dbus_connection_open_private, void *, (const char *, void *)) f(dbus_connection_close, void, (void *)) \
  f(dbus_connection_unref, void, (void *)) f(dbus_connection_get_is_connected, uint32_t, (void *)) \
  f(dbus_connection_set_exit_on_disconnect, void, (void *, uint32_t)) f(dbus_connection_get_unix_fd, uint32_t, (void *, int *)) \
  f(dbus_connection_read_write, uint32_t, (void *, int)) f(dbus_connection_pop_message, void *, (void *)) \
  f(dbus_connection_send, uint32_t, (void *, void *, uint32_t *)) f(dbus_connection_has_messages_to_send, uint32_t, (void *)) \
  f(dbus_connection_send_with_reply_and_block, void *, (void *, void *, int, void *)) \
  f(dbus_message_new_method_call, void *, (const char *, const char *, const char *, const char *)) \
  f(dbus_message_set_auto_start, void, (void *, uint32_t)) f(dbus_message_append_args, uint32_t, (void *, int, ...)) \
  f(dbus_message_is_signal, uint32_t, (void *, const char *, const char *)) \
  f(dbus_message_unref, void, (void *)) f(dbus_message_marshal, uint32_t, (void *, char **, int *)) \
  f(dbus_message_demarshal, void *, (const char *, int, void *)) f(dbus_message_iter_init, uint32_t, (void *, Place *)) \
  f(dbus_message_iter_recurse, void, (Place *, Place *)) f(dbus_message_iter_get_arg_type, int, (Place *)) \
  f(dbus_message_iter_get_basic, void, (Place *, void *)) f(dbus_free, void, (void *))
#define DECLARE(name, result, arguments) static result (*name) arguments;
EACH_FUNCTION(DECLARE)
static bool has_functions;
static void load(void) {
  void *library = dlopen("libdbus-1.so.3", RTLD_NOW);
  if (!library) return;
#define LOAD(name, result, arguments) if (!(*(void **)&name = dlsym(library, #name))) return;
  EACH_FUNCTION(LOAD)
  has_functions = true;
}
// Each window has a thread that asks for this.
static bool is_loaded(void) {
  static pthread_once_t once = PTHREAD_ONCE_INIT;
  pthread_once(&once, load);
  return has_functions;
}

typedef struct {
  uint64_t host, box;
  // A bus that the thread has joined, until the window takes it over, and whether the desktop has no other one.
  _Atomic(void *) found;
  atomic_bool has_bus, is_closed;
  void *bus;
  // Wakes the program when something comes in, and also when there is room again while something waits to go out.
  int events;
  bool waits_for_room;
  uint64_t watch;
  uint32_t known;
  // When somebody has asked something last, or 0 if that is long ago.
  int64_t asked;
} Window;
// The one that somebody has asked about last. What is said goes to its bus.
static Window *current;

// The thread that waits for somebody who needs this. It asks the desktop's own program for it, and doesn't start that.
#define HOLDER "org.a11y.Bus"
static void *ask(void *bus, const char *face, const char *name, const char *first, const char *second) {
  void *question = dbus_message_new_method_call(HOLDER, "/org/a11y/bus", face, name);
  if (!question) return NULL;
  dbus_message_set_auto_start(question, false);
  if (first) dbus_message_append_args(question, TEXT, &first, TEXT, &second, END);
  void *answer = dbus_connection_send_with_reply_and_block(bus, question, 5000, NULL);
  dbus_message_unref(question);
  return answer;
}
static bool is_on(void *bus, const char *name) {
  Place at, inside;
  uint32_t is_so = false;
  void *answer = ask(bus, "org.freedesktop.DBus.Properties", "Get", "org.a11y.Status", name);
  if (!answer) return false;
  if (dbus_message_iter_init(answer, &at) && dbus_message_iter_get_arg_type(&at) == VARIANT) {
    dbus_message_iter_recurse(&at, &inside);
    if (dbus_message_iter_get_arg_type(&inside) == BOOLEAN) dbus_message_iter_get_basic(&inside, &is_so);
  }
  dbus_message_unref(answer);
  return is_so;
}
static void leave(void *bus) {
  dbus_connection_close(bus);
  dbus_connection_unref(bus);
}
static void join(Window *w, void *bus) {
  Place at;
  const char *address = NULL;
  void *found = NULL, *answer = ask(bus, HOLDER, "GetAddress", NULL, NULL);
  if (!answer) return;
  if (dbus_message_iter_init(answer, &at) && dbus_message_iter_get_arg_type(&at) == TEXT) dbus_message_iter_get_basic(&at, &address);
  if (address && *address) found = dbus_connection_open_private(address, NULL);
  dbus_message_unref(answer);
  if (!found) return;
  dbus_connection_set_exit_on_disconnect(found, false);
  if (!dbus_bus_register(found, NULL)) return leave(found);
  atomic_store(&w->has_bus, true);
  void *before = atomic_exchange(&w->found, found);
  if (before) leave(before);
  blood_linux_wake_ui();
}
static void *wait(void *given) {
  Window *w = given;
  void *bus = is_loaded() ? dbus_bus_get_private(SESSION, NULL) : NULL;
  if (!bus) return NULL;
  dbus_connection_set_exit_on_disconnect(bus, false);
  dbus_bus_add_match(bus, "type='signal',sender='" HOLDER "',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged'", NULL);
  dbus_bus_add_match(bus, "type='signal',sender='org.freedesktop.DBus',member='NameOwnerChanged',arg0='" HOLDER "'", NULL);
  // What comes in while something is asked waits in the library, where nothing wakes this thread any more.
  for (bool has_news = true; !atomic_load(&w->is_closed) && (has_news || dbus_connection_read_write(bus, -1));) {
    if (has_news && !atomic_load(&w->has_bus) && (is_on(bus, "ScreenReaderEnabled") || is_on(bus, "IsEnabled"))) join(w, bus);
    has_news = false;
    for (void *message; (message = dbus_connection_pop_message(bus)); dbus_message_unref(message)) {
      has_news = true;
      // Another program with that name has another bus, and everybody who comes from now on is on that one.
      if (dbus_message_is_signal(message, "org.freedesktop.DBus", "NameOwnerChanged")) atomic_store(&w->has_bus, false);
    }
  }
  return leave(bus), NULL;
}

// Everything from here on belongs to the thread of the window.

static int64_t milliseconds(void) {
  struct timespec now;
  clock_gettime(CLOCK_MONOTONIC, &now);
  return (int64_t)now.tv_sec * 1000 + now.tv_nsec / 1000000;
}

// Where the window begins on the screen. Only X11 knows that, and it is asked a few times a second at most.
static void find_corner(int32_t *left, int32_t *top) {
  typedef struct { const uint32_t *first; int rest, index; } Screens;
  typedef struct { uint8_t kind, is_same_screen; uint16_t number; uint32_t size, child; int16_t x, y; } Corner;
  static void *(*connect)(const char *, int *);
  static const void *(*setup)(void *);
  static Screens (*screens)(const void *);
  static unsigned (*translate)(void *, uint32_t, uint32_t, int16_t, int16_t);
  static Corner *(*reply)(void *, unsigned, void **);
  static void *display;
  static bool has_tried;
  static int64_t last;
  static int32_t x, y;
  uint32_t window = blood_linux_x11_window ? (uint32_t)blood_linux_x11_window() : 0;
  int64_t time = milliseconds();
  if (window && time - last > 200) {
    last = time;
    if (!has_tried) {
      void *library = dlopen("libxcb.so.1", RTLD_NOW);
      has_tried = true;
      if (library && (*(void **)&connect = dlsym(library, "xcb_connect")) && (*(void **)&setup = dlsym(library, "xcb_get_setup")) &&
          (*(void **)&screens = dlsym(library, "xcb_setup_roots_iterator")) &&
          (*(void **)&translate = dlsym(library, "xcb_translate_coordinates")) &&
          (*(void **)&reply = dlsym(library, "xcb_translate_coordinates_reply")))
        display = connect(NULL, NULL);
    }
    const void *known = display ? setup(display) : NULL;
    Corner *corner = known ? reply(display, translate(display, window, *screens(known).first, 0, 0), NULL) : NULL;
    if (corner) x = corner->x, y = corner->y;
    free(corner);
  }
  *left = window ? x : 0;
  *top = window ? y : 0;
}

static void part(Window *w) {
  blood_ui_unwatch_fd(w->watch);
  close(w->events);
  leave(w->bus);
  w->bus = NULL;
  w->known = 0;
  gt_access_joined(w->box, (const uint8_t *)"", 0, (const uint8_t *)"", 0);
}
static void give_up(Window *w) {
  part(w);
  if (!atomic_load(&w->found)) atomic_store(&w->has_bus, false);
}
static void take_over(Window *w, void *bus) {
  int fd = -1;
  struct epoll_event event = {.events = EPOLLIN};
  const char *name = dbus_bus_get_unique_name(bus), *program = program_invocation_short_name;
  w->bus = bus;
  w->waits_for_room = false;
  w->events = epoll_create1(EPOLL_CLOEXEC);
  bool is_heard = dbus_connection_get_unix_fd(bus, &fd) && !epoll_ctl(w->events, EPOLL_CTL_ADD, fd, &event);
  w->watch = is_heard ? blood_ui_watch_fd(w->host, w->events, 0) : 0;
  if (!w->watch || !name) return give_up(w);
  gt_access_joined(w->box, (const uint8_t *)name, strlen(name), (const uint8_t *)program, strlen(program));
}
// Reads and writes this often at most, and for so many milliseconds, before the window has its turn again. Whoever asks something often
// asks the next thing as soon as they have the answer, and would wait for a frame with each of them. So that is waited for, but not for
// long.
enum { MOST_ROUNDS = 64, MOST = 8, NEXT = 1 };
static void carry(Window *w, int patience) {
  int32_t left = 0, top = 0;
  bool is_asked = false;
  int64_t end = milliseconds() + patience + MOST;
  for (int i = 0; i < MOST_ROUNDS && milliseconds() < end; i++) {
    bool has_news = false;
    dbus_connection_read_write(w->bus, patience);
    for (void *message; (message = dbus_connection_pop_message(w->bus)); dbus_message_unref(message)) {
      char *bytes = NULL;
      int size = 0;
      has_news = true;
      if (!dbus_message_marshal(message, &bytes, &size)) continue;
      if (!is_asked) find_corner(&left, &top);
      is_asked = true;
      w->known = gt_access_heard(w->box, (const uint8_t *)bytes, (size_t)size, left, top) | (w->known & (LEFT_KEY | KEPT_KEY));
      if (w->known & IS_READ) w->asked = milliseconds();
      dbus_free(bytes);
    }
    bool has_answers = dbus_connection_has_messages_to_send(w->bus);
    if (!has_news && !has_answers && (patience || !is_asked)) break;
    patience = has_answers ? 0 : NEXT;
  }
  // The window does it at the beginning of a turn, and this can be the end of one.
  if (is_asked && (w->known & HAS_WISHES)) blood_linux_wake_ui();
  if (!dbus_connection_get_is_connected(w->bus)) return give_up(w);
  bool waits = dbus_connection_has_messages_to_send(w->bus);
  int fd = -1;
  if (waits != w->waits_for_room && dbus_connection_get_unix_fd(w->bus, &fd)) {
    struct epoll_event event = {.events = EPOLLIN | (waits ? EPOLLOUT : 0)};
    epoll_ctl(w->events, EPOLL_CTL_MOD, fd, &event);
    w->waits_for_room = waits;
  }
  blood_ui_rearm_fd(w->watch);
}

uint64_t gt_access_open(uint64_t host, uint64_t box) {
  pthread_t thread;
  Window *w = calloc(1, sizeof *w);
  if (!w) return 0;
  w->host = host;
  w->box = box;
  if (pthread_create(&thread, NULL, wait, w)) return free(w), 0;
  pthread_detach(thread);
  return (uint64_t)(uintptr_t)w;
}
// The thread can still be about to join a bus, so the few bytes that it knows stay.
void gt_access_close(uint64_t window) {
  Window *w = (Window *)(uintptr_t)window;
  atomic_store(&w->is_closed, true);
  void *found = atomic_exchange(&w->found, NULL);
  if (found) leave(found);
  if (w->bus) part(w);
  if (current == w) current = NULL;
}
// Scripts often ask one thing, leave, and come again for the next. So they count for a second longer, in which the window does what they
// want and says what has come of it.
enum { STAYS = 1000 };
bool gt_access_is_asked(uint64_t window) {
  Window *w = (Window *)(uintptr_t)window;
  current = w;
  void *found = atomic_load(&w->found) ? atomic_exchange(&w->found, NULL) : NULL;
  if (found && w->bus) part(w);
  if (found) take_over(w, found);
  if (w->bus) carry(w, 0);
  if (w->asked && !(w->known & IS_READ) && milliseconds() - w->asked > STAYS) w->asked = 0;
  return w->asked;
}
void gt_access_say(const uint8_t *bytes, size_t size) {
  void *message = current && current->bus ? dbus_message_demarshal((const char *)bytes, (int)size, NULL) : NULL;
  if (!message) return;
  dbus_connection_send(current->bus, message, NULL);
  dbus_message_unref(message);
}

// `ui` asks this for each key under X11, before anybody else has it. Most of those who listen to keys ask something about the window before
// they say whether they keep one, so they are answered while it waits. Chromium waits as long for them.
enum { PATIENCE = 500 };
bool gt_access_keeps_key(uint32_t symbol, uint32_t code, uint32_t held, uint32_t time, bool is_up) {
  Window *w = current;
  if (!w || !(w->known & HEARS_KEYS)) return false;
  w->known &= ~(uint32_t)(LEFT_KEY | KEPT_KEY);
  gt_access_pressed(w->box, symbol, code, held, time, is_up);
  for (int64_t end = milliseconds() + PATIENCE, now; w->bus && !(w->known & (LEFT_KEY | KEPT_KEY)) && (now = milliseconds()) < end;)
    carry(w, (int)(end - now));
  // Whoever says nothing isn't asked about the next keys before they do.
  if (!(w->known & (LEFT_KEY | KEPT_KEY))) w->known &= ~(uint32_t)HEARS_KEYS;
  // What they want the window to do comes at its next turn.
  blood_linux_wake_ui();
  return w->known & KEPT_KEY;
}

// Everything that has happened is said in Blood, and the desktop's magnifier hears of the focus and the cursor like all others.
void gt_access_drop(uint64_t window, const uint64_t *items, size_t count) { (void)window, (void)items, (void)count; }
void gt_access_post(uint64_t window, uint64_t item, const uint8_t *name, size_t size, const uint8_t *with, size_t with_size,
                    bool is_late) {
  (void)window, (void)item, (void)name, (void)size, (void)with, (void)with_size, (void)is_late;
}
void gt_access_guide_zoom(uint64_t window, double x, double y, double w, double h, bool is_cursor) {
  (void)window, (void)x, (void)y, (void)w, (void)h, (void)is_cursor;
}
