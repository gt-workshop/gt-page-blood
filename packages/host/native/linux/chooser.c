// GTK's own panel for files, where a desktop has no portal for them. Chromium shows it there too, and this does what its
// ui/gtk/select_file_dialog_linux_gtk.cc does. GTK wants a thread and a loop for itself, so the program starts once more only for the
// panel. Our window goes on behind it, and both end together.
#define _GNU_SOURCE
#include <dlfcn.h>
#include <pthread.h>
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>
#include "panels.h"

// The name in the surroundings of a program that is only there for a panel, and where it finds the line to whoever asks.
#define MARK "GT_PAGE_PANEL"
enum { LINE = 3 };

bool gt_add_bytes(struct paths *all, const char *more, size_t size) {
  char *bytes = realloc(all->bytes, all->size + size);
  if (!bytes) return false;
  memcpy(bytes + all->size, more, size);
  all->bytes = bytes, all->size += size;
  return true;
}

// The program that asks.

static bool begins(const char *text, const char *with) { return !strncmp(text, with, strlen(with)); }
// The surroundings of the panel: GTK uses the same kind of display as our window, and doesn't take our start for its own.
static char **around_panel(const char *window) {
  size_t count = 0, n = 0;
  while (environ[count]) count++;
  char **all = calloc(count + 4, sizeof *all);
  if (!all) return NULL;
  for (size_t i = 0; i < count; i++) {
    const char *one = environ[i];
    if (!begins(one, "GDK_BACKEND=") && !begins(one, "DESKTOP_STARTUP_ID=") && !begins(one, "XDG_ACTIVATION_TOKEN=")) all[n++] = environ[i];
  }
  all[n++] = MARK "=1";
  if (*window) all[n++] = begins(window, "x11:") ? "GDK_BACKEND=x11" : "GDK_BACKEND=wayland";
  // GTK 3 asks the driver of the graphics card what it can do, which takes a while, and needs none of that here.
  if (!getenv("GDK_GL")) all[n++] = "GDK_GL=disable";
  return all;
}
static bool say(int line, const char *text) {
  for (size_t left = strlen(text) + 1; left;) {
    ssize_t sent = send(line, text, left, MSG_NOSIGNAL);
    if (sent <= 0) return false;
    text += sent, left -= (size_t)sent;
  }
  return true;
}
void gt_end_choice(const atomic_int *line) {
  int own = atomic_load(line);
  if (own >= 0) shutdown(own, SHUT_RDWR);
}
// Where somebody has found the last file in such a panel. One that has no folder of its own begins there, as in Chromium.
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static char last_folder[4096];
static void begin_in(const struct choice *c, char *out, size_t size) {
  pthread_mutex_lock(&lock);
  snprintf(out, size, "%s", *c->folder ? c->folder : last_folder);
  pthread_mutex_unlock(&lock);
}
static void keep_folder(const char *path) {
  pthread_mutex_lock(&lock);
  snprintf(last_folder, sizeof last_folder, "%s", path);
  char *slash = strrchr(last_folder, '/');
  if (slash) slash[slash == last_folder] = 0;
  pthread_mutex_unlock(&lock);
}
void gt_choose(const struct choice *c, atomic_int *line, const atomic_bool *is_over, struct paths *out) {
  int ends[2];
  if (socketpair(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0, ends)) return;
  atomic_store(line, ends[0]);
  char **around = around_panel(c->window);
  posix_spawn_file_actions_t files;
  posix_spawn_file_actions_init(&files);
  posix_spawn_file_actions_adddup2(&files, ends[1], LINE);
  pid_t panel;
  // GTK names its windows after the program.
  char *words[] = {"gt-page", NULL}, how[12], folder[4096];
  bool is_there = around && !posix_spawn(&panel, "/proc/self/exe", &files, NULL, words, around);
  posix_spawn_file_actions_destroy(&files);
  free(around);
  close(ends[1]);
  if (!is_there) return;
  snprintf(how, sizeof how, "%u", c->how);
  begin_in(c, folder, sizeof folder);
  const char *texts[] = {how, c->window, c->title, folder, c->name, c->endings};
  for (size_t i = 0; i < sizeof texts / sizeof *texts && say(ends[0], texts[i]); i++) {}
  // Somebody may have stopped waiting before there was a line.
  if (atomic_load(is_over)) gt_end_choice(line);
  char part[4096];
  for (ssize_t n; (n = recv(ends[0], part, sizeof part, 0)) > 0 && gt_add_bytes(out, part, (size_t)n);) {}
  gt_end_choice(line);
  waitpid(panel, NULL, 0);
  if (out->size && !(c->how & SAVE)) keep_folder(out->bytes);
}

// The program that is only there for the panel.

// What is used of GTK 3, as gtk.h has it.
enum { OPEN_FILES = 0, SAVE_FILE = 1, CANCEL = -6, ACCEPT = 0, ENDS = 1 | 8 | 16 };
struct list {
  void *data;
  struct list *next;
};
#define EACH_FUNCTION(f) \
  f(gtk_init_check, int, (int *, char ***)) f(g_set_prgname, void, (const char *)) f(gtk_widget_get_window, void *, (void *)) \
  f(gtk_file_chooser_dialog_new, void *, (const char *, void *, int, const char *, int, const char *, int, void *)) \
  f(gtk_dialog_set_default_response, void, (void *, int)) f(gtk_dialog_run, int, (void *)) f(gtk_widget_destroy, void, (void *)) \
  f(gtk_widget_realize, void, (void *)) f(gtk_widget_show_all, void, (void *)) f(gtk_window_set_modal, void, (void *, int)) \
  f(gtk_window_present, void, (void *)) f(gtk_file_filter_new, void *, (void)) f(gtk_file_filter_add_pattern, void, (void *, const char *)) \
  f(gtk_file_filter_set_name, void, (void *, const char *)) f(gtk_file_chooser_add_filter, void, (void *, void *)) \
  f(gtk_file_chooser_set_current_folder, int, (void *, const char *)) f(gtk_file_chooser_set_current_name, void, (void *, const char *)) \
  f(gtk_file_chooser_set_select_multiple, void, (void *, int)) f(gtk_file_chooser_set_do_overwrite_confirmation, void, (void *, int)) \
  f(gtk_file_chooser_get_filenames, struct list *, (void *)) f(gtk_file_chooser_get_preview_filename, char *, (void *)) \
  f(gtk_file_chooser_set_preview_widget, void, (void *, void *)) f(gtk_file_chooser_set_preview_widget_active, void, (void *, int)) \
  f(gtk_image_new, void *, (void)) f(gtk_image_set_from_pixbuf, void, (void *, void *)) f(g_object_unref, void, (void *)) f(g_free, void, (void *)) \
  f(gdk_pixbuf_get_file_info, void *, (const char *, int *, int *)) f(gdk_pixbuf_new_from_file_at_size, void *, (const char *, int, int, void **)) \
  f(g_signal_connect_data, unsigned long, (void *, const char *, void (*)(void *, void *), void *, void *, int)) \
  f(g_unix_fd_add, unsigned, (int, int, int (*)(int, int, void *), void *)) f(g_settings_sync, void, (void)) \
  f(gtk_settings_get_default, void *, (void)) f(g_object_set, void, (void *, const char *, ...)) \
  f(gdk_display_get_default, void *, (void)) f(gdk_window_set_transient_for, void, (void *, void *))
#define DECLARE(name, result, arguments) static result (*name) arguments;
EACH_FUNCTION(DECLARE)
// A GTK that is made for only one of both kinds of displays has only one of these.
static void *(*gdk_x11_window_foreign_new_for_display)(void *, unsigned long);
static int (*gdk_wayland_window_set_transient_for_exported)(void *, char *);

static bool load(void) {
  void *library = dlopen("libgtk-3.so.0", RTLD_NOW);
  if (!library) return false;
#define LOAD(name, result, arguments) if (!(*(void **)&name = dlsym(library, #name))) return false;
  EACH_FUNCTION(LOAD)
  *(void **)&gdk_x11_window_foreign_new_for_display = dlsym(library, "gdk_x11_window_foreign_new_for_display");
  *(void **)&gdk_wayland_window_set_transient_for_exported = dlsym(library, "gdk_wayland_window_set_transient_for_exported");
  return true;
}
// Takes so many texts from whoever asks, each with a zero byte at its end.
static char *hear(size_t texts) {
  enum { MOST = 1 << 20 };
  char *all = malloc(MOST);
  for (size_t size = 0; all && texts && size < MOST;) {
    ssize_t n = recv(LINE, all + size, MOST - size, 0);
    if (n <= 0) return NULL;
    for (size_t i = size; i < size + (size_t)n; i++) texts -= !all[i];
    size += (size_t)n;
  }
  return texts ? NULL : all;
}
// The app has ended, or doesn't wait any more.
static int leave(int line, int what, void *none) { return (void)line, (void)what, (void)none, _exit(0), 0; }
static void belong(void *dialog, char *window) {
  unsigned long number;
  gtk_widget_realize(dialog);
  void *own = gtk_widget_get_window(dialog);
  if (sscanf(window, "x11:%lx", &number) == 1 && gdk_x11_window_foreign_new_for_display) {
    void *parent = gdk_x11_window_foreign_new_for_display(gdk_display_get_default(), number);
    if (parent) gdk_window_set_transient_for(own, parent);
  } else if (begins(window, "wayland:") && gdk_wayland_window_set_transient_for_exported) {
    gdk_wayland_window_set_transient_for_exported(own, strchr(window, ':') + 1);
  }
}
// Files are only shown if their names end like one of these, in small letters or in capitals.
static void add_filters(void *dialog, const char *name, char *endings, bool has_all) {
  void *filter = gtk_file_filter_new();
  gtk_file_filter_set_name(filter, name);
  for (char *rest = endings, *one; (one = strsep(&rest, "\n"));) {
    char small[64] = "*.", large[64] = "*.";
    for (size_t i = 0; one[i] && i < sizeof small - 3; i++) {
      bool is_letter = (one[i] | 32) >= 'a' && (one[i] | 32) <= 'z';
      small[i + 2] = (char)(is_letter ? one[i] | 32 : one[i]), large[i + 2] = (char)(is_letter ? one[i] & ~32 : one[i]);
    }
    gtk_file_filter_add_pattern(filter, small), gtk_file_filter_add_pattern(filter, large);
  }
  gtk_file_chooser_add_filter(dialog, filter);
  if (!has_all) return;
  filter = gtk_file_filter_new();
  gtk_file_filter_set_name(filter, "All Files");
  gtk_file_filter_add_pattern(filter, "*");
  gtk_file_chooser_add_filter(dialog, filter);
}
// Shows a picture beside the list, as large as there is room for it. Something that isn't a file might never end.
static void look(void *dialog, void *image) {
  enum { WIDE = 256, HIGH = 512, LARGEST = 100 << 20 };
  char *path = gtk_file_chooser_get_preview_filename(dialog);
  struct stat about;
  int width = 0, height = 0;
  bool is_file = path && !stat(path, &about) && S_ISREG(about.st_mode) && about.st_size <= LARGEST;
  void *picture = is_file && gdk_pixbuf_get_file_info(path, &width, &height)
    ? gdk_pixbuf_new_from_file_at_size(path, width < WIDE ? width : WIDE, height < HIGH ? height : HIGH, NULL) : NULL;
  gtk_image_set_from_pixbuf(image, picture);
  gtk_file_chooser_set_preview_widget_active(dialog, picture != NULL);
  if (picture) g_object_unref(picture);
  g_free(path);
}
static void show(void) {
  char *texts[6], *next = hear(sizeof texts / sizeof *texts);
  if (!next || !load()) return;
  for (size_t i = 0; i < sizeof texts / sizeof *texts; i++, next += strlen(next) + 1) texts[i] = next;
  uint32_t how = (uint32_t)atoi(texts[0]);
  char *window = texts[1], *title = texts[2], *folder = texts[3], *name = texts[4], *endings = texts[5];
  g_set_prgname("gt-page");
  if (!gtk_init_check(NULL, NULL)) return;
  g_unix_fd_add(LINE, ENDS, leave, NULL);
  // The buttons are below the files, as in Electron. Under Wayland, GTK would put them into the title.
  g_object_set(gtk_settings_get_default(), "gtk-dialogs-use-header", false, NULL);
  bool is_save = how & SAVE;
  const char *accept = is_save ? "gtk-save" : "gtk-open";
  void *dialog = gtk_file_chooser_dialog_new(title, NULL, is_save ? SAVE_FILE : OPEN_FILES, "gtk-cancel", CANCEL, accept, ACCEPT, NULL);
  // As in Chromium the Enter key never chooses a file: a page could have it held down by somebody before the panel is there.
  if (!is_save) gtk_dialog_set_default_response(dialog, CANCEL);
  belong(dialog, window);
  if (*endings) add_filters(dialog, name, endings, how & FOR_FIELD);
  if (*folder) gtk_file_chooser_set_current_folder(dialog, folder);
  if (is_save) gtk_file_chooser_set_current_name(dialog, name);
  gtk_file_chooser_set_select_multiple(dialog, (how & MANY) != 0);
  gtk_file_chooser_set_do_overwrite_confirmation(dialog, is_save);
  void *image = gtk_image_new();
  g_signal_connect_data(dialog, "update-preview", look, image, NULL, 0);
  gtk_file_chooser_set_preview_widget(dialog, image);
  gtk_window_set_modal(dialog, true);
  gtk_widget_show_all(dialog);
  gtk_window_present(dialog);
  struct stat about;
  struct list *paths = gtk_dialog_run(dialog) == ACCEPT ? gtk_file_chooser_get_filenames(dialog) : NULL;
  for (; paths; paths = paths->next) {
    bool is_folder = !stat(paths->data, &about) && S_ISDIR(about.st_mode);
    if (!is_folder && !say(LINE, paths->data)) break;
  }
  gtk_widget_destroy(dialog);
  // GTK keeps how large the panel was, and how its list is sorted.
  g_settings_sync();
}
__attribute__((constructor)) static void begin(void) {
  if (!getenv(MARK)) return;
  unsetenv(MARK);
  show();
  _exit(0);
}
