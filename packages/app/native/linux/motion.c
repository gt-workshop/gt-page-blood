// Whether somebody has asked their desktop for less motion. Its portal knows, and says when that changes. This listens in a
// thread of its own, because a desktop that has just started can take a while to answer.
#include <dlfcn.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

void gt_app_wake(void);

// What is used of libdbus, as dbus.h has it. `ui` needs the library too, so it is there.
enum { SESSION = 0, END = 0, TEXT = 's', VARIANT = 'v', BOOLEAN = 'b', NUMBER = 'u' };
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
// The settings that say something about it. GNOME and those like it have one that stops all motion, and newer desktops one that
// asks for less. `number` is that of the question.
static struct { const char *group, *name; uint32_t number; bool is_still; } settings[] = {
  {"org.freedesktop.appearance", "reduced-motion", 0, false}, {"org.gnome.desktop.interface", "enable-animations", 0, false},
};
enum { REDUCED, ANIMATED, COUNT };
static atomic_bool is_still;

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
  uint32_t value = 0;
  if (dbus_message_iter_get_arg_type(&at) != (i == REDUCED ? NUMBER : BOOLEAN)) return;
  dbus_message_iter_get_basic(&at, &value);
  settings[i].is_still = i == REDUCED ? value == 1 : !value;
  bool now = settings[REDUCED].is_still || settings[ANIMATED].is_still;
  if (atomic_exchange(&is_still, now) != now) gt_app_wake();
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
  void *bus = is_loaded() ? dbus_bus_get_private(SESSION, NULL) : NULL;
  if (!bus) return none;
  dbus_connection_set_exit_on_disconnect(bus, false);
  dbus_bus_add_match(bus, "type='signal',sender='" PORTAL "',interface='" SETTINGS "',member='SettingChanged'", NULL);
  for (int i = 0; i < COUNT; i++) ask(bus, i);
  while (dbus_connection_read_write(bus, -1))
    for (void *message; (message = dbus_connection_pop_message(bus)); dbus_message_unref(message)) hear(message);
  return none;
}

// The first time, it begins to listen. Until the desktop has said something, everything moves.
bool gt_app_keeps_still(void) {
  static bool has_begun;
  pthread_t thread;
  if (!has_begun && !pthread_create(&thread, NULL, listen, NULL)) pthread_detach(thread);
  has_begun = true;
  return atomic_load(&is_still);
}
// There is only one setting for everything that moves.
bool gt_app_glides(void) { return !gt_app_keeps_still(); }
