// What somebody has chosen for all programs of their desktop, as far as our window shows it: the font and the theme of GTK, and
// whether everything should be dark. Under X11 a program of the desktop keeps such settings in a property of a window, for
// everybody to read: see the "XSETTINGS" protocol of freedesktop.org. Under Wayland GTK takes those of GNOME, which the portal
// knows, see settings.c. Where neither says anything, files of GTK do. All of this is found out beside the main thread.
#include "desktop.h"
#include <dlfcn.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

// The title of our window has the color of the desktop too, where `ui` draws it, as on GNOME.
void blood_linux_is_dark(bool is_dark);
// `ui` gives letters colored edges where the screen's stripes have this order, such as "rgb", and fontconfig doesn't say anything.
void blood_linux_stripes(const char *order);

// What is used of xcb.h and xproto.h, as they have been since libxcb 1.0. Windows and names are numbers there.
struct connection;
struct cookie { unsigned number; };
struct number_reply { uint8_t kind, more; uint16_t number; uint32_t length, value; };
struct property_reply;
enum { ANY_TYPE = 0, MOST_WORDS = 1 << 16 };
#define EACH_FUNCTION(f) \
  f(xcb_connect, struct connection *, (const char *, int *)) f(xcb_disconnect, void, (struct connection *)) \
  f(xcb_connection_has_error, int, (struct connection *)) \
  f(xcb_intern_atom, struct cookie, (struct connection *, uint8_t, uint16_t, const char *)) \
  f(xcb_intern_atom_reply, struct number_reply *, (struct connection *, struct cookie, void **)) \
  f(xcb_get_selection_owner, struct cookie, (struct connection *, uint32_t)) \
  f(xcb_get_selection_owner_reply, struct number_reply *, (struct connection *, struct cookie, void **)) \
  f(xcb_get_property, struct cookie, (struct connection *, uint8_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t)) \
  f(xcb_get_property_reply, struct property_reply *, (struct connection *, struct cookie, void **)) \
  f(xcb_get_property_value, void *, (const struct property_reply *)) f(xcb_get_property_value_length, int, (const struct property_reply *))
#define DECLARE(name, result, arguments) static result (*name) arguments;
EACH_FUNCTION(DECLARE)

static bool is_loaded(void) {
  void *library = dlopen("libxcb.so.1", RTLD_NOW);
  if (!library) return false;
#define LOAD(name, result, arguments) if (!(*(void **)&name = dlsym(library, #name))) return false;
  EACH_FUNCTION(LOAD)
  return true;
}

// What is known so far. The main thread reads it.
enum { ROOM = 128 };
static struct known { char font[ROOM], theme[ROOM], stripes[ROOM]; } of_desktop, of_files;
static bool is_dark, is_asked, is_told;
static pthread_mutex_t knows = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t learned = PTHREAD_COND_INITIALIZER;

// Keeps a text up to the first character that can't be in a name.
static void keep(char *out, const char *text, size_t size) {
  size_t n = 0;
  while (n < size && n < ROOM - 1 && (uint8_t)text[n] >= ' ') out[n] = text[n], n++;
  out[n] = 0;
}

static uint32_t number(const uint8_t *at, int bytes, bool is_big) {
  uint32_t n = 0;
  for (int i = 0; i < bytes; i++) n |= (uint32_t)at[is_big ? bytes - 1 - i : i] << 8 * i;
  return n;
}
static size_t padded(size_t size) { return (size + 3) & ~(size_t)3; }
// Finds a text among all settings. They have a header, and then for each its kind, its name, the number of its last change, and
// its value, which is a number, a text or a color.
static void find(const uint8_t *all, size_t size, const char *wanted, char *out) {
  enum { HEADER = 12, NUMBER = 0, TEXT = 1 };
  bool is_big = size > 0 && all[0] == 1;
  size_t at = HEADER;
  for (uint32_t left = size >= HEADER ? number(all + 8, 4, is_big) : 0; left > 0 && at + 4 <= size; left--) {
    int kind = all[at];
    size_t length = number(all + at + 2, 2, is_big), name = at + 4;
    at = name + padded(length) + 4;
    if (at + 4 > size) return;
    bool is_wanted = kind == TEXT && length == strlen(wanted) && !memcmp(all + name, wanted, length);
    size_t value = kind == TEXT ? number(all + at, 4, is_big) : 0;
    at += kind == TEXT || kind == NUMBER ? 4 : 8;
    if (value > size - (at < size ? at : size)) return;
    if (is_wanted) return keep(out, (const char *)all + at, value);
    at += padded(value);
  }
}

static uint32_t value_of(struct number_reply *r) {
  uint32_t value = r ? r->value : 0;
  free(r);
  return value;
}
static uint32_t name_of(struct connection *c, const char *name) {
  return value_of(xcb_intern_atom_reply(c, xcb_intern_atom(c, false, (uint16_t)strlen(name), name), NULL));
}
static void ask(struct connection *c, int screen, struct known *out) {
  char name[32];
  snprintf(name, sizeof name, "_XSETTINGS_S%d", screen);
  uint32_t owner = value_of(xcb_get_selection_owner_reply(c, xcb_get_selection_owner(c, name_of(c, name)), NULL));
  if (!owner) return;
  struct property_reply *all = xcb_get_property_reply(c, xcb_get_property(c, false, owner, name_of(c, "_XSETTINGS_SETTINGS"), ANY_TYPE, 0, MOST_WORDS), NULL);
  if (!all) return;
  const uint8_t *bytes = xcb_get_property_value(all);
  size_t size = (size_t)xcb_get_property_value_length(all);
  find(bytes, size, "Gtk/FontName", out->font);
  find(bytes, size, "Net/ThemeName", out->theme);
  find(bytes, size, "Xft/RGBA", out->stripes);
  free(all);
}
static void pass_on_stripes(void) { blood_linux_stripes(of_desktop.stripes[0] ? of_desktop.stripes : of_files.stripes); }
static bool has_x11(void) { return getenv("DISPLAY") && !getenv("WAYLAND_DISPLAY"); }
static void look_at_x11(void) {
  static bool was_tried, is_there;
  if (!was_tried) is_there = is_loaded();
  was_tried = true;
  if (!is_there) return;
  struct known now = {0};
  int screen = 0;
  struct connection *c = xcb_connect(NULL, &screen);
  if (!xcb_connection_has_error(c)) ask(c, screen, &now);
  xcb_disconnect(c);
  pthread_mutex_lock(&knows);
  of_desktop = now;
  pthread_mutex_unlock(&knows);
  pass_on_stripes();
  if (now.font[0]) end_waiting();
}

// Takes `text` after the spaces at its start, and without what ends the line.
static void keep_word(char *out, const char *text) {
  while (*text == ' ' || *text == '\t') text++;
  keep(out, text, strlen(text));
}
// Reads the settings of GTK in a file, with lines such as "gtk-font-name = Sans 10".
static void read_file(const char *path) {
  char line[512], word[ROOM];
  FILE *file = fopen(path, "re");
  if (!file) return;
  pthread_mutex_lock(&knows);
  while (fgets(line, sizeof line, file)) {
    const char *value = strchr(line, '=');
    size_t length = strcspn(line, " \t=");
    if (!value) continue;
    line[length] = 0;
    if (!strcmp(line, "gtk-font-name")) keep_word(of_files.font, value + 1);
    else if (!strcmp(line, "gtk-theme-name")) keep_word(of_files.theme, value + 1);
    else if (!strcmp(line, "gtk-xft-rgba")) keep_word(of_files.stripes, value + 1);
    else if (!strcmp(line, "gtk-application-prefer-dark-theme")) {
      keep_word(word, value + 1);
      is_dark = !strcmp(word, "1") || !strcmp(word, "true");
    }
  }
  pthread_mutex_unlock(&knows);
  fclose(file);
}
void look_at_desktop(void) {
  char path[4096];
  const char *config = getenv("XDG_CONFIG_HOME"), *home = getenv("HOME");
  bool is_moved = config && *config;
  read_file("/etc/gtk-3.0/settings.ini");
  snprintf(path, sizeof path, "%s%s/gtk-3.0/settings.ini", is_moved ? config : home ? home : "", is_moved ? "" : "/.config");
  read_file(path);
  pass_on_stripes();
  if (has_x11()) look_at_x11();
}

// A program of the desktop has told X11 of the same.
static void note(char *out, const char *text) {
  if (has_x11()) return look_at_x11();
  pthread_mutex_lock(&knows);
  keep(out, text, strlen(text));
  pthread_mutex_unlock(&knows);
}
void note_font(const char *font) { note(of_desktop.font, font); }
void note_theme(const char *theme) { note(of_desktop.theme, theme); }
// GTK makes one setting of these two.
void note_edges(const char *edges, const char *order) {
  static bool has_stripes;
  static char last[ROOM] = "rgb";
  if (edges) has_stripes = !strcmp(edges, "rgba");
  if (order) keep(last, order, strlen(order));
  note(of_desktop.stripes, has_stripes ? last : "none");
  if (!has_x11()) pass_on_stripes();
}
void note_dark(bool is_wanted) {
  pthread_mutex_lock(&knows);
  is_dark = is_wanted;
  pthread_mutex_unlock(&knows);
  blood_linux_is_dark(is_wanted);
}
void end_waiting(void) {
  pthread_mutex_lock(&knows);
  is_told = true;
  pthread_cond_broadcast(&learned);
  pthread_mutex_unlock(&knows);
}

// Writes the first of these that says something, and gives its length.
static uint64_t give(uint8_t *out, size_t room, const char *first, const char *second, const char *third) {
  const char *text = first && *first ? first : *second ? second : third;
  int size = snprintf((char *)out, room, "%s", text);
  return size < 0 || (size_t)size >= room ? 0 : (uint64_t)size;
}
// The window needs its fonts before it opens. So the first time this waits for the desktop, which has mostly answered by then.
uint64_t gt_app_font(uint8_t *out, size_t room) {
  enum { LONGEST_WAIT = 200000000, SECOND = 1000000000 };
  struct timespec end;
  clock_gettime(CLOCK_REALTIME, &end);
  end.tv_nsec += LONGEST_WAIT;
  if (end.tv_nsec >= SECOND) end.tv_sec++, end.tv_nsec -= SECOND;
  pthread_mutex_lock(&knows);
  while (is_asked && !is_told) if (pthread_cond_timedwait(&learned, &knows, &end)) is_told = true;
  uint64_t size = give(out, room, of_desktop.font, of_files.font, "Sans 10");
  pthread_mutex_unlock(&knows);
  return size;
}
uint64_t gt_app_theme(uint8_t *out, size_t room) {
  pthread_mutex_lock(&knows);
  uint64_t size = give(out, room, getenv("GTK_THEME"), of_desktop.theme, of_files.theme);
  pthread_mutex_unlock(&knows);
  return size;
}
bool gt_app_is_dark(void) {
  pthread_mutex_lock(&knows);
  bool now = is_dark;
  pthread_mutex_unlock(&knows);
  return now;
}
// An automatic run doesn't listen, and looks the same everywhere.
void gt_app_begin(const uint8_t *id, size_t size, bool is_hidden) {
  (void)id, (void)size;
  // It was for us, and not for the programs that we start. See `Start.token`.
  unsetenv("XDG_ACTIVATION_TOKEN");
  if (is_hidden) return;
  take_signals();
  is_asked = true;
  begin_to_listen();
}
