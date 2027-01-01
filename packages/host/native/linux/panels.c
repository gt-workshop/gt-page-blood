// The panels for files that a desktop shows for its apps: xdg-desktop-portal, which GNOME, KDE and the others have, asked
// through GIO. Like libsecret it is loaded when it is first needed.
#include <ctype.h>
#include <dlfcn.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>

// What is used of gio.h and glib.h, as they have been since GLib 2.34.
typedef void (*signal_call)(void *, const char *, const char *, const char *, const char *, void *, void *);
#define EACH_FUNCTION(f) \
  f(g_dbus_address_get_for_bus_sync, char *, (int, void *, void **)) \
  f(g_dbus_connection_new_for_address_sync, void *, (const char *, int, void *, void *, void **)) \
  f(g_dbus_connection_get_unique_name, const char *, (void *)) f(g_dbus_connection_is_closed, int, (void *)) \
  f(g_dbus_connection_signal_subscribe, unsigned, (void *, const char *, const char *, const char *, const char *, const char *, int, signal_call, void *, void *)) \
  f(g_dbus_connection_signal_unsubscribe, void, (void *, unsigned)) \
  f(g_dbus_connection_call_sync, void *, (void *, const char *, const char *, const char *, const char *, void *, const char *, int, int, void *, void **)) \
  f(g_main_context_new, void *, (void)) f(g_main_context_unref, void, (void *)) f(g_main_context_wakeup, void, (void *)) \
  f(g_main_context_push_thread_default, void, (void *)) f(g_main_context_pop_thread_default, void, (void *)) \
  f(g_main_context_iteration, int, (void *, int)) f(g_object_unref, void, (void *)) f(g_free, void, (void *)) \
  f(g_variant_parse, void *, (const char *, const char *, const char *, const char **, void **)) \
  f(g_variant_new_string, void *, (const char *)) f(g_variant_print, char *, (void *, int)) f(g_variant_unref, void, (void *)) \
  f(g_variant_is_of_type, int, (void *, const char *)) f(g_variant_get_child_value, void *, (void *, size_t)) \
  f(g_variant_get_uint32, uint32_t, (void *)) f(g_variant_get, void, (void *, const char *, ...)) \
  f(g_variant_lookup, int, (void *, const char *, const char *, ...)) f(g_filename_from_uri, char *, (const char *, char **, void **)) \
  f(g_get_user_special_dir, const char *, (int))
#define DECLARE(name, result, arguments) static result (*name) arguments;
EACH_FUNCTION(DECLARE)

static bool is_loaded;
static void load(void) {
  void *library = dlopen("libgio-2.0.so.0", RTLD_NOW);
  if (!library) return;
#define LOAD(name, result, arguments) if (!(*(void **)&name = dlsym(library, #name))) return;
  EACH_FUNCTION(LOAD)
  is_loaded = true;
}

// What `ui` says, where there is a window of it: its number in X11, or the name under which others find it in Wayland.
__attribute__((weak)) uint64_t blood_linux_x11_window(void);
__attribute__((weak)) bool blood_linux_wayland_window(char *out, size_t size);

static const char PORTAL[] = "org.freedesktop.portal.Desktop", PLACE[] = "/org/freedesktop/portal/desktop", BUS[] = "org.freedesktop.DBus";
enum { SESSION = 2, AS_CLIENT = 1, TO_BUS = 8 };

// What `how` adds up, as `system.blood` says.
enum { SAVE = 1, MANY = 2, FOR_FIELD = 4 };

struct panel {
  uint32_t how;
  // What the portal is asked, as GLib writes values.
  char *question;
  char token[32];
  // Where whoever shows it waits for the answer.
  void *context;
  // The paths, each with a zero byte at its end.
  char *paths;
  size_t size;
  atomic_bool is_done;
};

// A text as GLib writes values, in quotation marks.
static void quote(FILE *out, const uint8_t *text, size_t size) {
  char *copy = strndup((const char *)text, size);
  void *value = copy ? g_variant_new_string(copy) : NULL;
  char *quoted = value ? g_variant_print(value, 0) : NULL;
  fputs(quoted ? quoted : "''", out);
  if (quoted) g_free(quoted);
  if (value) g_variant_unref(value);
  free(copy);
}
// The window that the panel belongs to, in front of which it stays.
static void write_window(FILE *out) {
  char name[128], about[144] = "";
  uint64_t number = blood_linux_x11_window ? blood_linux_x11_window() : 0;
  if (number) snprintf(about, sizeof about, "x11:%llx", (unsigned long long)number);
  else if (blood_linux_wayland_window && blood_linux_wayland_window(name, sizeof name)) snprintf(about, sizeof about, "wayland:%s", name);
  quote(out, (const uint8_t *)about, strlen(about));
}
// A kind of files with its endings, in capitals too. Without endings it is every name with a dot, as in Chrome.
static void write_filter(FILE *out, const char *name, const uint8_t *endings, size_t size) {
  fputc('(', out);
  quote(out, (const uint8_t *)name, strlen(name));
  fputs(", [(uint32 0, '*.", out);
  for (size_t i = 0; i < size; i++) {
    int c = endings[i];
    if (c == '\n') fputs("'), (uint32 0, '*.", out);
    else if (isalpha(c)) fprintf(out, "[%c%c]", tolower(c), toupper(c));
    else if (isdigit(c)) fputc(c, out);
  }
  fputs(size ? "')])" : "*')])", out);
}
// A path as the portal wants it: bytes with a zero at the end.
static void write_folder(FILE *out, const char *path) {
  fputs(", 'current_folder': <b'", out);
  for (; *path; path++) fprintf(out, "\\%03o", (unsigned char)*path);
  fputs("'>", out);
}
static bool is_folder(const char *path) {
  struct stat about;
  return path && !stat(path, &about) && S_ISDIR(about.st_mode);
}
// The folder for downloads. Somebody may have removed it.
static void write_downloads(FILE *out, bool may_make) {
  const char *own = g_get_user_special_dir(2), *home = getenv("HOME");
  char usual[4096];
  snprintf(usual, sizeof usual, "%s/Downloads", home ? home : "");
  if (!own) own = usual;
  if (may_make && !is_folder(own)) mkdir(own, 0755);
  if (is_folder(own)) write_folder(out, own);
  else if (home) write_folder(out, home);
}

uint64_t gt_panel_open(uint32_t how, const uint8_t *title, size_t title_size, const uint8_t *name, size_t name_size,
                       const uint8_t *endings, size_t endings_size, const uint8_t *folder, size_t folder_size) {
  static pthread_once_t once = PTHREAD_ONCE_INIT;
  static atomic_uint count;
  pthread_once(&once, load);
  struct panel *p = is_loaded ? calloc(1, sizeof *p) : NULL;
  if (!p) return 0;
  p->how = how;
  p->context = g_main_context_new();
  snprintf(p->token, sizeof p->token, "gtpage%u", atomic_fetch_add(&count, 1));
  size_t size = 0;
  char *own_name = strndup((const char *)name, name_size), *last = strndup((const char *)folder, folder_size);
  FILE *out = own_name && last ? open_memstream(&p->question, &size) : NULL;
  if (out) {
    const char *usual = how & SAVE ? "Save File" : how & MANY ? "Open Files" : "Open File";
    fputc('(', out);
    write_window(out);
    fputs(", ", out);
    if (title_size) quote(out, title, title_size);
    else quote(out, (const uint8_t *)usual, strlen(usual));
    fprintf(out, ", {'handle_token': <'%s'>, 'modal': <true>", p->token);
    if (how & SAVE) {
      fputs(", 'current_name': <", out);
      quote(out, name, name_size);
      fputc('>', out);
    } else fprintf(out, ", 'multiple': <%s>", how & MANY ? "true" : "false");
    if (is_folder(last)) write_folder(out, last);
    else if (!(how & FOR_FIELD)) write_downloads(out, how & SAVE);
    if (endings_size) {
      fputs(", 'filters': <[", out);
      write_filter(out, own_name, endings, endings_size);
      if (how & FOR_FIELD) {
        fputs(", ", out);
        write_filter(out, "All Files", NULL, 0);
        fputs("]>, 'current_filter': <", out);
        write_filter(out, own_name, endings, endings_size);
        fputc('>', out);
      } else fputs("]>", out);
    }
    fputs("})", out);
    fclose(out);
  }
  free(own_name), free(last);
  return (uint64_t)(uintptr_t)p;
}

static void hear(void *bus, const char *from, const char *path, const char *kind, const char *name, void *answer, void *data) {
  (void)bus, (void)from, (void)path, (void)kind, (void)name;
  struct panel *p = data;
  // GLib takes an answer for what it is asked for, and the program ends when that isn't there.
  bool is_answer = g_variant_is_of_type(answer, "(ua{sv})");
  void *code = is_answer ? g_variant_get_child_value(answer, 0) : NULL, *results = is_answer ? g_variant_get_child_value(answer, 1) : NULL;
  const char **uris = NULL;
  if (is_answer && !g_variant_get_uint32(code) && g_variant_lookup(results, "uris", "^a&s", &uris)) {
    for (size_t i = 0; uris[i]; i++) {
      char *file = g_filename_from_uri(uris[i], NULL, NULL);
      size_t length = file ? strlen(file) + 1 : 0;
      char *more = length ? realloc(p->paths, p->size + length) : NULL;
      if (more) {
        memcpy(more + p->size, file, length);
        p->paths = more;
        p->size += length;
      }
      if (file) g_free(file);
    }
    g_free(uris);
  }
  if (code) g_variant_unref(code);
  if (results) g_variant_unref(results);
  atomic_store(&p->is_done, true);
}
// The portal has ended, and with it the panel. One that begins only now had nobody before it.
static void hear_end(void *bus, const char *from, const char *path, const char *kind, const char *name, void *answer, void *data) {
  (void)bus, (void)from, (void)path, (void)kind, (void)name;
  const char *before = "";
  if (g_variant_is_of_type(answer, "(sss)")) g_variant_get(answer, "(&s&s&s)", NULL, &before, NULL);
  if (*before) atomic_store(&((struct panel *)data)->is_done, true);
}

// The name under which the portal answers: our own on the bus, and the token.
static void path_of(struct panel *p, void *bus, char *out, size_t size) {
  const char *own = g_dbus_connection_get_unique_name(bus);
  int length = snprintf(out, size, "%s/request/", PLACE);
  for (own = own && *own == ':' ? own + 1 : ""; *own && (size_t)length + 1 < size; own++) out[length++] = *own == '.' ? '_' : *own;
  snprintf(out + length, size - (size_t)length, "/%s", p->token);
}
static void ask(struct panel *p, void *bus) {
  char path[256];
  path_of(p, bus, path, sizeof path);
  unsigned number = g_dbus_connection_signal_subscribe(bus, PORTAL, "org.freedesktop.portal.Request", "Response", path, NULL, 0, hear, p, NULL);
  unsigned end = g_dbus_connection_signal_subscribe(bus, BUS, BUS, "NameOwnerChanged", "/org/freedesktop/DBus", PORTAL, 0, hear_end, p, NULL);
  void *question = p->question ? g_variant_parse("(ssa{sv})", p->question, NULL, NULL, NULL) : NULL;
  void *began = question ? g_dbus_connection_call_sync(bus, PORTAL, PLACE, "org.freedesktop.portal.FileChooser", p->how & SAVE ? "SaveFile" : "OpenFile", question, NULL, 0, -1, NULL, NULL) : NULL;
  if (question) g_variant_unref(question);
  while (began && !atomic_load(&p->is_done) && !g_dbus_connection_is_closed(bus)) g_main_context_iteration(p->context, 1);
  // Somebody may have stopped waiting. A request that is answered is gone, and this does nothing.
  void *ended = began ? g_dbus_connection_call_sync(bus, PORTAL, path, "org.freedesktop.portal.Request", "Close", NULL, NULL, 0, 1000, NULL, NULL) : NULL;
  if (ended) g_variant_unref(ended);
  if (began) g_variant_unref(began);
  g_dbus_connection_signal_unsubscribe(bus, number);
  g_dbus_connection_signal_unsubscribe(bus, end);
}
void gt_panel_wait(uint64_t panel) {
  struct panel *p = (struct panel *)(uintptr_t)panel;
  g_main_context_push_thread_default(p->context);
  // A connection of the panel's own. With the one that GIO shares, GIO ends the whole program as soon as the bus ends, and
  // only whoever has made it hears of that.
  char *address = g_dbus_address_get_for_bus_sync(SESSION, NULL, NULL);
  void *bus = address ? g_dbus_connection_new_for_address_sync(address, AS_CLIENT | TO_BUS, NULL, NULL, NULL) : NULL;
  if (bus && !atomic_load(&p->is_done)) ask(p, bus);
  if (bus) g_object_unref(bus);
  if (address) g_free(address);
  g_main_context_pop_thread_default(p->context);
  atomic_store(&p->is_done, true);
}
bool gt_panel_is_done(uint64_t panel) { return atomic_load(&((struct panel *)(uintptr_t)panel)->is_done); }
void gt_panel_close(uint64_t panel) {
  struct panel *p = (struct panel *)(uintptr_t)panel;
  atomic_store(&p->is_done, true);
  g_main_context_wakeup(p->context);
}
uint64_t gt_panel_size(uint64_t panel) { return ((struct panel *)(uintptr_t)panel)->size; }
void gt_panel_read(uint64_t panel, uint8_t *out, size_t size) { if (size) memcpy(out, ((struct panel *)(uintptr_t)panel)->paths, size); }
void gt_panel_free(uint64_t panel) {
  struct panel *p = (struct panel *)(uintptr_t)panel;
  g_main_context_unref(p->context);
  free(p->question), free(p->paths), free(p);
}
