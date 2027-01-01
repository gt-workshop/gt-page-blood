// What somebody has set on their desktop: whether they want less motion, how the cursor in a text blinks, how large text is, and
// what desktop.c keeps. Its portal knows, and says when that changes. This listens in a thread of its own, because a desktop that
// has just started can take a while to answer.
#include "desktop.h"
#include <dlfcn.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

void gt_app_wake(void);
// What `ui` says: 0 unless the window is one of X11.
uint64_t blood_linux_x11_window(void);

// What is used of libdbus, as dbus.h has it. `ui` needs the library too, so it is there.
enum { SESSION = 0, END = 0, TEXT = 's', VARIANT = 'v', BOOLEAN = 'b', NUMBER = 'u', INTEGER = 'i', EXACT = 'd' };
typedef struct { _Alignas(void *) char room[128]; } Place;
#define EACH_FUNCTION(f) \
  f(dbus_bus_get_private, void *, (int, void *)) f(dbus_connection_set_exit_on_disconnect, void, (void *, uint32_t)) \
  f(dbus_bus_add_match, void, (void *, const char *, void *)) \
  f(dbus_message_new_method_call, void *, (const char *, const char *, const char *, const char *)) \
  f(dbus_message_append_args, uint32_t, (void *, int, ...)) f(dbus_connection_send, uint32_t, (void *, void *, uint32_t *)) \
  f(dbus_connection_read_write, uint32_t, (void *, int)) f(dbus_connection_pop_message, void *, (void *)) \
  f(dbus_message_get_reply_serial, uint32_t, (void *)) f(dbus_message_is_signal, uint32_t, (void *, const char *, const char *)) \
  f(dbus_message_unref, void, (void *)) f(dbus_message_iter_init, uint32_t, (void *, Place *)) \
  f(dbus_message_iter_next, uint32_t, (Place *)) f(dbus_message_iter_recurse, void, (Place *, Place *)) \
  f(dbus_message_iter_get_arg_type, int, (Place *)) f(dbus_message_iter_get_basic, void, (Place *, void *))
#define DECLARE(name, result, arguments) static result (*name) arguments;
EACH_FUNCTION(DECLARE)

static bool is_loaded(void) {
  void *library = dlopen("libdbus-1.so.3", RTLD_NOW);
  if (!library) return false;
#define LOAD(name, result, arguments) if (!(*(void **)&name = dlsym(library, #name))) return false;
  EACH_FUNCTION(LOAD)
  return true;
}

#define PORTAL "org.freedesktop.portal.Desktop"
#define SETTINGS "org.freedesktop.portal.Settings"
// GNOME and desktops like it have a setting that stops all motion, and newer ones one that asks for less. How long the cursor
// takes to go and come back is in milliseconds. `number` is that of the question, and `value` is the usual one until the desktop
// has said another.
static struct { const char *group, *name; int type; uint32_t number; double value; } settings[] = {
  {"org.freedesktop.appearance", "reduced-motion", NUMBER, 0, 0}, {"org.gnome.desktop.interface", "enable-animations", BOOLEAN, 0, true},
  {"org.gnome.desktop.interface", "cursor-blink", BOOLEAN, 0, true}, {"org.gnome.desktop.interface", "cursor-blink-time", INTEGER, 0, 1200},
  {"org.gnome.desktop.interface", "text-scaling-factor", EXACT, 0, 0},
  {"org.freedesktop.appearance", "color-scheme", NUMBER, 0, 0}, {"org.gnome.desktop.interface", "font-name", TEXT, 0, 0},
  {"org.gnome.desktop.interface", "gtk-theme", TEXT, 0, 0},
};
enum { REDUCED, ANIMATED, BLINKS, BLINK_TIME, TEXT_SIZE, COLORS, FONT, THEME, COUNT };
static atomic_bool is_still;
static atomic_uint blink = 600;
// How large text is now and was at the start, or 0 as long as nobody has said that.
static _Atomic double text_size, first_text_size;

static void ask(void *bus, int i) {
  void *question = dbus_message_new_method_call(PORTAL, "/org/freedesktop/portal/desktop", SETTINGS, "Read");
  if (!question) return;
  dbus_message_append_args(question, TEXT, &settings[i].group, TEXT, &settings[i].name, END);
  dbus_connection_send(bus, question, &settings[i].number);
  dbus_message_unref(question);
}
// Takes the value of a setting, which lies in one or two others.
static void learn(int i, Place at) {
  while (dbus_message_iter_get_arg_type(&at) == VARIANT) {
    Place outer = at;
    dbus_message_iter_recurse(&outer, &at);
  }
  if (dbus_message_iter_get_arg_type(&at) != settings[i].type) return;
  union { uint32_t whole; double exact; const char *text; } value = {0};
  dbus_message_iter_get_basic(&at, &value);
  if (i >= COLORS) {
    // A program of the desktop has told X11 of the same.
    look_at_x11();
    if (i == COLORS) note_dark(value.whole == 1);
    else if (i == FONT) note_font(value.text);
    else note_theme(value.text);
    return gt_app_wake();
  }
  settings[i].value = settings[i].type == EXACT ? value.exact : value.whole;
  bool stays = settings[REDUCED].value == 1 || !settings[ANIMATED].value;
  uint32_t time = settings[BLINKS].value ? settings[BLINK_TIME].value / 2 : 0;
  // GNOME allows no more than this.
  double size = settings[TEXT_SIZE].value;
  if (!(size >= 0.5 && size <= 3)) size = 0;
  if (!atomic_load(&first_text_size)) atomic_store(&first_text_size, size);
  bool is_same = atomic_exchange(&is_still, stays) == stays;
  is_same &= atomic_exchange(&text_size, size) == size;
  if (atomic_exchange(&blink, time) != time || !is_same) gt_app_wake();
}
// Goes on to the next value if this one is the text.
static bool is_next(Place *at, const char *text) {
  const char *found = "";
  if (dbus_message_iter_get_arg_type(at) != TEXT) return false;
  dbus_message_iter_get_basic(at, &found);
  return !strcmp(found, text) && dbus_message_iter_next(at);
}
// An answer has the value, and the news of a change also the group and the name before it.
static void hear(void *message) {
  for (int i = 0; i < COUNT; i++) {
    Place at;
    if (!dbus_message_iter_init(message, &at)) return;
    bool is_news = dbus_message_is_signal(message, SETTINGS, "SettingChanged");
    if (is_news ? is_next(&at, settings[i].group) && is_next(&at, settings[i].name) : dbus_message_get_reply_serial(message) == settings[i].number) learn(i, at);
  }
}
static void *listen(void *none) {
  look_at_x11();
  void *bus = is_loaded() ? dbus_bus_get_private(SESSION, NULL) : NULL;
  if (!bus) return none;
  dbus_connection_set_exit_on_disconnect(bus, false);
  dbus_bus_add_match(bus, "type='signal',sender='" PORTAL "',interface='" SETTINGS "',member='SettingChanged'", NULL);
  for (int i = 0; i < COUNT; i++) ask(bus, i);
  while (dbus_connection_read_write(bus, -1))
    for (void *message; (message = dbus_connection_pop_message(bus)); dbus_message_unref(message)) hear(message);
  return none;
}

// The first time, it begins to listen. Only the main thread asks.
static void begin(void) {
  static bool has_begun;
  pthread_t thread;
  if (!has_begun && !pthread_create(&thread, NULL, listen, NULL)) pthread_detach(thread);
  has_begun = true;
}
bool gt_app_keeps_still(void) {
  begin();
  return atomic_load(&is_still);
}
// How long the cursor can be seen and then can't, in milliseconds, or 0 when it doesn't blink. Chromium takes half of the
// desktop's time for each.
double gt_app_blink(void) {
  begin();
  return atomic_load(&blink);
}
// How many times as large as usual everything is. X11 has told `ui` about the size at the start, which never makes anything
// smaller, so only what has changed since then counts there.
double gt_app_text_size(uint64_t window) {
  begin();
  double now = atomic_load(&text_size), first = atomic_load(&first_text_size);
  if (!window || !now) return 1;
  return blood_linux_x11_window() ? (now > 1 ? now : 1) / (first > 1 ? first : 1) : now;
}
// Chromium has its own colors for what is selected here, unless somebody lets it look like the desktop, which our app can't.
uint32_t gt_app_selected(bool is_dark) { return (void)is_dark, 0; }
uint32_t gt_app_selected_behind(bool is_dark) { return (void)is_dark, 0; }
// There is only one setting for everything that moves.
bool gt_app_glides(void) { return !gt_app_keeps_still(); }

// What GTK has in its windows as long as nobody has chosen anything else. Chromium makes whole pixels of "10 points".
uint64_t gt_app_font(uint8_t *name, size_t room) {
  static const char usual[] = "Sans";
  if (room < sizeof usual) return 0;
  memcpy(name, usual, sizeof usual);
  return sizeof usual - 1;
}
double gt_app_letters(void) { return 13; }
// Nothing that looks like one of the desktop's windows depends on that.
bool gt_app_is_dark(void) { return false; }
