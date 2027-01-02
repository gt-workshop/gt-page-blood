// The panels for files that a desktop shows for its apps: xdg-desktop-portal, which GNOME, KDE and the others have, asked
// through GIO. Like libsecret it is loaded when it is first needed. Where nobody is there for files it is GTK's own: see chooser.c.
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
#include <unistd.h>
#include "panels.h"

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
// Nothing that somebody does in that window counts while a panel is open, as in Chromium.
__attribute__((weak)) void blood_linux_deafen(bool is_deaf);

static const char PORTAL[] = "org.freedesktop.portal.Desktop", PLACE[] = "/org/freedesktop/portal/desktop", BUS[] = "org.freedesktop.DBus";
enum { SESSION = 2, AS_CLIENT = 1, TO_BUS = 8 };

struct panel {
  struct choice choice;
  char token[32];
  // Where whoever shows it waits for the answer.
  void *context;
  // How GTK's own panel is ended.
  atomic_int line;
  struct paths paths;
  atomic_bool is_done;
};

// A text as GLib writes values, in quotation marks.
static void quote(FILE *out, const char *text) {
  void *value = g_variant_new_string(text);
  char *quoted = value ? g_variant_print(value, 0) : NULL;
  fputs(quoted ? quoted : "''", out);
  if (quoted) g_free(quoted);
  if (value) g_variant_unref(value);
}
// The window that the panel belongs to, in front of which it stays.
static void find_window(char *out, size_t size) {
  char name[128];
  uint64_t number = blood_linux_x11_window ? blood_linux_x11_window() : 0;
  if (number) snprintf(out, size, "x11:%llx", (unsigned long long)number);
  else if (blood_linux_wayland_window && blood_linux_wayland_window(name, sizeof name)) snprintf(out, size, "wayland:%s", name);
}
// A kind of files with its endings, in capitals too. Without endings it is every name with a dot, as in Chrome.
static void write_filter(FILE *out, const char *name, const char *endings) {
  fputc('(', out);
  quote(out, name);
  fputs(", [(uint32 0, '*.", out);
  for (const char *c = endings; *c; c++) {
    if (*c == '\n') fputs("'), (uint32 0, '*.", out);
    else if (isalpha((unsigned char)*c)) fprintf(out, "[%c%c]", tolower(*c), toupper(*c));
    else if (isdigit((unsigned char)*c)) fputc(*c, out);
  }
  fputs(*endings ? "')])" : "*')])", out);
}
static bool is_folder(const char *path) {
  struct stat about;
  return path && !stat(path, &about) && S_ISDIR(about.st_mode);
}
// Where the panel begins: in the last folder, or in the one for downloads. Somebody may have removed it. Where the desktop has no
// settings for its folders that is the home folder, as libxdg-user-dirs says it to Chromium. A field has none.
static char *first_folder(uint32_t how, const char *last) {
  if (is_folder(last)) return strdup(last);
  if (how & FOR_FIELD) return strdup("");
  const char *home = getenv("HOME"), *own = g_get_user_special_dir(2);
  if (!own) own = home;
  if (own && how & SAVE && !is_folder(own)) mkdir(own, 0755);
  return strdup(is_folder(own) ? own : home ? home : "");
}
static char *write_question(const struct panel *p) {
  const struct choice *c = &p->choice;
  char *question = NULL;
  size_t size = 0;
  FILE *out = open_memstream(&question, &size);
  if (!out) return NULL;
  fputc('(', out);
  quote(out, c->window);
  fputs(", ", out);
  quote(out, c->title);
  fprintf(out, ", {'handle_token': <'%s'>, 'modal': <true>", p->token);
  if (c->how & SAVE) {
    fputs(", 'current_name': <", out);
    quote(out, c->name);
    fputc('>', out);
  } else fprintf(out, ", 'multiple': <%s>", c->how & MANY ? "true" : "false");
  // A path is bytes with a zero at the end here.
  if (*c->folder) {
    fputs(", 'current_folder': <b'", out);
    for (const char *one = c->folder; *one; one++) fprintf(out, "\\%03o", (unsigned char)*one);
    fputs("'>", out);
  }
  if (*c->endings) {
    fputs(", 'filters': <[", out);
    write_filter(out, c->name, c->endings);
    if (c->how & FOR_FIELD) {
      fputs(", ", out);
      write_filter(out, "All Files", "");
      fputs("]>, 'current_filter': <", out);
      write_filter(out, c->name, c->endings);
      fputc('>', out);
    } else fputs("]>", out);
  }
  fputs("})", out);
  fclose(out);
  return question;
}

static void free_panel(struct panel *p) {
  int line = atomic_load(&p->line);
  if (line >= 0) close(line);
  g_main_context_unref(p->context);
  free(p->choice.title), free(p->choice.name), free(p->choice.endings), free(p->choice.folder), free(p->paths.bytes), free(p);
}
uint64_t gt_panel_open(uint32_t how, const uint8_t *title, size_t title_size, const uint8_t *name, size_t name_size,
                       const uint8_t *endings, size_t endings_size, const uint8_t *folder, size_t folder_size) {
  static pthread_once_t once = PTHREAD_ONCE_INIT;
  static atomic_uint count;
  pthread_once(&once, load);
  struct panel *p = is_loaded ? calloc(1, sizeof *p) : NULL;
  if (!p) return 0;
  const char *usual = how & SAVE ? "Save File" : how & MANY ? "Open Files" : "Open File";
  char *last = strndup((const char *)folder, folder_size);
  struct choice *c = &p->choice;
  *c = (struct choice){
    .how = how, .title = title_size ? strndup((const char *)title, title_size) : strdup(usual), .name = strndup((const char *)name, name_size),
    .endings = strndup((const char *)endings, endings_size), .folder = first_folder(how, last)
  };
  free(last);
  find_window(c->window, sizeof c->window);
  p->context = g_main_context_new();
  atomic_init(&p->line, -1);
  snprintf(p->token, sizeof p->token, "gtpage%u", atomic_fetch_add(&count, 1));
  if (c->title && c->name && c->endings && c->folder) return (uint64_t)(uintptr_t)p;
  free_panel(p);
  return 0;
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
      if (file) gt_add_bytes(&p->paths, file, strlen(file) + 1);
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
// Chromium asks a portal only if it says a version of 3 or more here. One that has nobody for files says none.
static bool has_files(void *bus) {
  void *question = g_variant_parse("(ss)", "('org.freedesktop.portal.FileChooser', 'version')", NULL, NULL, NULL), *version = NULL;
  const char *kind = "org.freedesktop.DBus.Properties";
  void *answer = question ? g_dbus_connection_call_sync(bus, PORTAL, PLACE, kind, "Get", question, "(v)", 0, -1, NULL, NULL) : NULL;
  if (question) g_variant_unref(question);
  if (!answer) return false;
  g_variant_get(answer, "(v)", &version);
  bool has = g_variant_is_of_type(version, "u") && g_variant_get_uint32(version) >= 3;
  g_variant_unref(version);
  g_variant_unref(answer);
  return has;
}
static void ask(struct panel *p, void *bus) {
  char path[256];
  path_of(p, bus, path, sizeof path);
  unsigned number = g_dbus_connection_signal_subscribe(bus, PORTAL, "org.freedesktop.portal.Request", "Response", path, NULL, 0, hear, p, NULL);
  unsigned end = g_dbus_connection_signal_subscribe(bus, BUS, BUS, "NameOwnerChanged", "/org/freedesktop/DBus", PORTAL, 0, hear_end, p, NULL);
  char *text = write_question(p);
  void *question = text ? g_variant_parse("(ssa{sv})", text, NULL, NULL, NULL) : NULL;
  free(text);
  void *began = question ? g_dbus_connection_call_sync(bus, PORTAL, PLACE, "org.freedesktop.portal.FileChooser", p->choice.how & SAVE ? "SaveFile" : "OpenFile", question, NULL, 0, -1, NULL, NULL) : NULL;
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
  if (!atomic_load(&p->is_done)) {
    if (blood_linux_deafen) blood_linux_deafen(true);
    if (bus && has_files(bus)) ask(p, bus);
    else gt_choose(&p->choice, &p->line, &p->is_done, &p->paths);
    if (blood_linux_deafen) blood_linux_deafen(false);
  }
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
  gt_end_choice(&p->line);
}
uint64_t gt_panel_size(uint64_t panel) { return ((struct panel *)(uintptr_t)panel)->paths.size; }
void gt_panel_read(uint64_t panel, uint8_t *out, size_t size) { if (size) memcpy(out, ((struct panel *)(uintptr_t)panel)->paths.bytes, size); }
void gt_panel_free(uint64_t panel) { free_panel((struct panel *)(uintptr_t)panel); }
