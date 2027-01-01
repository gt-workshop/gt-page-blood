// What the app uses of libdbus, as dbus.h has it. `ui` needs the library too, so it is there.
#pragma once
#include <dlfcn.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

enum { SESSION = 0, END = 0, TEXT = 's', VARIANT = 'v', BOOLEAN = 'b', NUMBER = 'u', INTEGER = 'i', EXACT = 'd' };
typedef struct { _Alignas(void *) char room[128]; } Place;
#define EACH_BUS_FUNCTION(f) \
  f(dbus_bus_get_private, void *, (int, void *)) f(dbus_connection_set_exit_on_disconnect, void, (void *, uint32_t)) \
  f(dbus_bus_add_match, void, (void *, const char *, void *)) \
  f(dbus_message_new_method_call, void *, (const char *, const char *, const char *, const char *)) \
  f(dbus_message_append_args, uint32_t, (void *, int, ...)) f(dbus_message_get_args, uint32_t, (void *, void *, int, ...)) \
  f(dbus_connection_send, uint32_t, (void *, void *, uint32_t *)) \
  f(dbus_connection_send_with_reply_and_block, void *, (void *, void *, int, void *)) \
  f(dbus_connection_read_write, uint32_t, (void *, int)) f(dbus_connection_pop_message, void *, (void *)) \
  f(dbus_message_get_reply_serial, uint32_t, (void *)) f(dbus_message_is_signal, uint32_t, (void *, const char *, const char *)) \
  f(dbus_message_unref, void, (void *)) f(dbus_message_iter_init, uint32_t, (void *, Place *)) \
  f(dbus_message_iter_next, uint32_t, (Place *)) f(dbus_message_iter_recurse, void, (Place *, Place *)) \
  f(dbus_message_iter_get_arg_type, int, (Place *)) f(dbus_message_iter_get_basic, void, (Place *, void *))
#define DECLARE(name, result, arguments) static result (*name) arguments;
EACH_BUS_FUNCTION(DECLARE)
#undef DECLARE

// Gives a connection to the bus of the session, for one thread alone, or nothing if there is none.
static void *open_bus(void) {
  void *library = dlopen("libdbus-1.so.3", RTLD_NOW);
  if (!library) return NULL;
#define LOAD(name, result, arguments) if (!(*(void **)&name = dlsym(library, #name))) return NULL;
  EACH_BUS_FUNCTION(LOAD)
#undef LOAD
  void *bus = dbus_bus_get_private(SESSION, NULL);
  // Otherwise the app would end with the bus, before it has saved anything.
  if (bus) dbus_connection_set_exit_on_disconnect(bus, false);
  return bus;
}
