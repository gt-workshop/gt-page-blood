// What somebody has chosen for all programs of their desktop, as far as the bar with the menus shows it: GTK's font and theme,
// and whether everything should be dark. Under X11 a program of the desktop keeps such settings in a property of a window, for
// everybody to read: see the "XSETTINGS" protocol of freedesktop.org. Under Wayland GTK takes those of GNOME, which the portal
// knows, see settings.c. This is done beside the main thread, which only looks at what is known so far.
#include "desktop.h"
#include <dlfcn.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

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
static struct known { char font[ROOM], theme[ROOM]; } of_x11, of_portal;
static bool is_dark;
static pthread_mutex_t knows = PTHREAD_MUTEX_INITIALIZER;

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
  free(all);
}
void look_at_x11(void) {
  static bool was_tried, is_there;
  if (!was_tried) is_there = getenv("DISPLAY") && is_loaded();
  was_tried = true;
  if (!is_there) return;
  struct known now = {0};
  int screen = 0;
  struct connection *c = xcb_connect(NULL, &screen);
  if (!xcb_connection_has_error(c)) ask(c, screen, &now);
  xcb_disconnect(c);
  pthread_mutex_lock(&knows);
  of_x11 = now;
  pthread_mutex_unlock(&knows);
}
void note_font(const char *font) {
  pthread_mutex_lock(&knows);
  keep(of_portal.font, font, strlen(font));
  pthread_mutex_unlock(&knows);
}
void note_theme(const char *theme) {
  pthread_mutex_lock(&knows);
  keep(of_portal.theme, theme, strlen(theme));
  pthread_mutex_unlock(&knows);
}
void note_dark(bool is_wanted) {
  pthread_mutex_lock(&knows);
  is_dark = is_wanted;
  pthread_mutex_unlock(&knows);
}

// Writes the font, the theme and a 1 if everything should be dark, with tabs between them, and gives the length of that. What
// nobody knows is empty. The portal has something to say about GTK on every desktop, but under X11 no program asks it for that.
size_t gt_app_desktop(uint8_t *out, size_t room) {
  bool has_wayland = getenv("WAYLAND_DISPLAY");
  pthread_mutex_lock(&knows);
  const struct known *from = of_x11.font[0] || of_x11.theme[0] || !has_wayland ? &of_x11 : &of_portal;
  int size = snprintf((char *)out, room, "%s\t%s\t%d", from->font, from->theme, is_dark);
  pthread_mutex_unlock(&knows);
  return size < 0 || (size_t)size >= room ? 0 : (size_t)size;
}
