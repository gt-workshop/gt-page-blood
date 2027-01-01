// The Secret Service of the person's desktop, such as GNOME's Keyring or KDE's KWallet, through libsecret. Each secret is
// an item that is found by the app's name and its own. The library is loaded when it is first needed, so that a program
// can be built without its headers, and runs where it is missing.
#include <dlfcn.h>
#include <pthread.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/types.h>

// What is used of secret.h and glib.h, as they have been since libsecret 0.19.
struct error { uint32_t domain; int code; char *message; };
struct list { void *data; struct list *next, *before; };
struct schema { const char *name; int flags; struct { const char *name; int type; } attributes[32]; int reserved; void *more[7]; };
static const struct schema SCHEMA = { .name = "page.gt.Secret", .attributes = { { "app", 0 }, { "name", 0 } } };
enum { SECRET_SEARCH_NONE = 0, SECRET_SEARCH_UNLOCK = 4 };
#define EACH_FUNCTION(f) \
  f(secret_password_search_sync, struct list *, (const struct schema *, int, void *, struct error **, ...)) \
  f(secret_password_store_binary_sync, int, (const struct schema *, const char *, const char *, void *, void *, struct error **, ...)) \
  f(secret_password_clear_sync, int, (const struct schema *, void *, struct error **, ...)) \
  f(secret_retrievable_retrieve_secret_sync, void *, (void *, void *, struct error **)) \
  f(secret_value_new, void *, (const char *, ssize_t, const char *)) f(secret_value_get, const char *, (void *, size_t *)) \
  f(secret_value_unref, void, (void *)) f(g_list_free_full, void, (struct list *, void (*)(void *))) \
  f(g_bus_get_sync, void *, (int, void *, struct error **)) f(g_dbus_connection_set_exit_on_close, void, (void *, int)) \
  f(g_object_unref, void, (void *)) f(g_error_free, void, (struct error *))
#define DECLARE(name, result, arguments) static result (*name) arguments;
EACH_FUNCTION(DECLARE)

static bool is_loaded;
static void load(void) {
  void *library = dlopen("libsecret-1.so.0", RTLD_NOW);
  if (!library) return;
#define LOAD(name, result, arguments) if (!(*(void **)&name = dlsym(library, #name))) return;
  EACH_FUNCTION(LOAD)
  is_loaded = true;
}

// What went wrong last in this thread. The caller asks for it at once.
static _Thread_local char problem[512];
static int32_t fail(const char *why) {
  snprintf(problem, sizeof problem, "%s", why);
  return 2;
}
static int32_t fail_with(struct error *error) {
  int32_t code = fail(error->message);
  g_error_free(error);
  return code;
}
static bool is_ready(void) {
  static pthread_once_t once = PTHREAD_ONCE_INIT;
  pthread_once(&once, load);
  return is_loaded || (fail("This desktop has no libsecret, which keeps secrets"), false);
}

// The connection to the desktop that libsecret is about to use. Without this, GIO ends the whole program when the bus ends while
// somebody thinks about their passphrase. Whoever has it lets go of it afterwards.
static void *open_bus(void) {
  void *bus = g_bus_get_sync(2, NULL, NULL);
  if (bus) g_dbus_connection_set_exit_on_close(bus, false);
  return bus;
}
static void close_bus(void *bus) { if (bus) g_object_unref(bus); }

// The names as strings, for the attributes of an item.
struct names { char app[256], name[256]; };
static struct names names_of(const uint8_t *app, size_t app_size, const uint8_t *name, size_t name_size) {
  struct names n;
  snprintf(n.app, sizeof n.app, "%.*s", (int)app_size, (const char *)app);
  snprintf(n.name, sizeof n.name, "%.*s", (int)name_size, (const char *)name);
  return n;
}

// Each returns 0 when it worked, 1 when there is no such secret, and otherwise a code for gt_secret_problem. `size` is
// how long the secret is, and it is only copied when there is room for all of it.

int32_t gt_secret_get(const uint8_t *app, size_t app_size, const uint8_t *name, size_t name_size, bool may_ask, uint8_t *out, size_t room, uint64_t *size) {
  *size = 0;
  if (!is_ready()) return 2;
  struct names n = names_of(app, app_size, name, name_size);
  struct error *error = NULL;
  void *bus = open_bus();
  struct list *found = secret_password_search_sync(&SCHEMA, may_ask ? SECRET_SEARCH_UNLOCK : SECRET_SEARCH_NONE, NULL, &error, "app", n.app, "name", n.name, NULL);
  void *value = found ? secret_retrievable_retrieve_secret_sync(found->data, NULL, &error) : NULL;
  close_bus(bus);
  int32_t code = error ? fail_with(error) : !found ? 1 : value ? 0 : fail("The secret is locked");
  if (value) {
    size_t length = 0;
    const char *bytes = secret_value_get(value, &length);
    *size = length;
    if (length && length <= room) memcpy(out, bytes, length);
    secret_value_unref(value);
  }
  g_list_free_full(found, g_object_unref);
  return code;
}

// The system asks the person for the passphrase if it has to, whatever `may_ask` says.
int32_t gt_secret_set(const uint8_t *app, size_t app_size, const uint8_t *name, size_t name_size, bool may_ask, const uint8_t *secret, size_t size) {
  (void)may_ask;
  if (!is_ready()) return 2;
  struct names n = names_of(app, app_size, name, name_size);
  char label[520];
  snprintf(label, sizeof label, "%s: %s", n.app, n.name);
  struct error *error = NULL;
  void *value = secret_value_new(size ? (const char *)secret : "", (ssize_t)size, "text/plain"), *bus = open_bus();
  int is_kept = secret_password_store_binary_sync(&SCHEMA, "default", label, value, NULL, &error, "app", n.app, "name", n.name, NULL);
  close_bus(bus);
  secret_value_unref(value);
  return error ? fail_with(error) : is_kept ? 0 : fail("The secret wasn't kept");
}

int32_t gt_secret_remove(const uint8_t *app, size_t app_size, const uint8_t *name, size_t name_size, bool may_ask) {
  (void)may_ask;
  if (!is_ready()) return 2;
  struct names n = names_of(app, app_size, name, name_size);
  struct error *error = NULL;
  void *bus = open_bus();
  int is_gone = secret_password_clear_sync(&SCHEMA, NULL, &error, "app", n.app, "name", n.name, NULL);
  close_bus(bus);
  return error ? fail_with(error) : is_gone ? 0 : 1;
}

void gt_secret_problem(int32_t code, uint8_t *out, size_t room, uint64_t *size) {
  size_t length = code == 2 ? strlen(problem) : 0;
  *size = length < room ? length : room;
  memcpy(out, problem, *size);
}
