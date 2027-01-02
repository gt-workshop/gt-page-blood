// Plays somebody in GTK's own panel for files, with the real GTK. The panel is a program of its own, which is this one started once more.
#include <dlfcn.h>
#include <pthread.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include "../linux/panels.h"

// In the panel.

static void *gtk;
#define OF_GTK(result, name, ...) ((result (*)(__VA_ARGS__))dlsym(gtk, #name))
struct list {
  void *data;
  struct list *next;
};
static char *folder;

static void *panel(void) {
  for (struct list *all = OF_GTK(struct list *, gtk_window_list_toplevels, void)(); all; all = all->next) {
    if (OF_GTK(int, gtk_widget_get_visible, void *)(all->data)) return all->data;
  }
  return NULL;
}
static char *folder_of(void *dialog) { return OF_GTK(char *, gtk_file_chooser_get_current_folder, void *)(dialog); }
static void look(void *dialog, const char *title) {
  char *in = folder_of(dialog);
  printf("%s, begins in %s, shows", title, in && !strcmp(in, folder) ? "the folder" : "another one");
  struct list *kinds = OF_GTK(struct list *, gtk_file_chooser_list_filters, void *)(dialog);
  if (!kinds) printf(" everything");
  for (; kinds; kinds = kinds->next) printf(" %s", OF_GTK(const char *, gtk_file_filter_get_name, void *)(kinds->data));
  if (OF_GTK(int, gtk_file_chooser_get_action, void *)(dialog)) printf(", calls it %s", OF_GTK(char *, gtk_file_chooser_get_current_name, void *)(dialog));
  puts("");
  fflush(stdout);
}
// Chooses what the title says, as soon as the panel has read its folder, and presses its button.
static int play(void *none) {
  static bool has_looked;
  void *dialog = panel();
  const char *title = dialog ? OF_GTK(const char *, gtk_window_get_title, void *)(dialog) : "";
  // A panel reads its folder beside its window, and only says which one it is after that. Where GTK wants to begin there may be none.
  if (!*title || (strcmp(title, "Cancel") && !folder_of(dialog))) return true;
  if (!has_looked) look(dialog, title);
  has_looked = true;
  if (strstr(title, "nobody")) return kill(getppid(), SIGUSR1), false;
  size_t wanted = strstr(title, "them all") ? 3 : strstr(title, "notes.md") ? 1 : 0, chosen = 0;
  for (struct list *all = OF_GTK(struct list *, gtk_file_chooser_get_filenames, void *)(dialog); all; all = all->next) chosen++;
  if (chosen < wanted) {
    char path[4096];
    snprintf(path, sizeof path, "%s/notes.md", folder);
    // With names it would only be the last one of several.
    if (wanted > 1) OF_GTK(void, gtk_file_chooser_select_all, void *)(dialog);
    else OF_GTK(int, gtk_file_chooser_select_filename, void *, const char *)(dialog, path);
    return true;
  }
  OF_GTK(void, gtk_dialog_response, void *, int)(dialog, strstr(title, "Cancel") ? -6 : 0);
  return (void)none, false;
}
// Comes before the part of chooser.c that shows the panel.
__attribute__((constructor(101))) static void begin(void) {
  if (!getenv("GT_PAGE_PANEL") || !(gtk = dlopen("libgtk-3.so.0", RTLD_NOW))) return;
  folder = getenv("FOLDER");
  OF_GTK(unsigned, g_timeout_add, unsigned, int (*)(void *), void *)(200, play, NULL);
}

// In the program that asks.

static atomic_int line;
static void ask(uint32_t how, char *title, char *name, char *endings, char *in) {
  static const atomic_bool is_over;
  struct paths all = {0};
  atomic_store(&line, -1);
  gt_choose(&(struct choice){.how = how, .title = title, .name = name, .endings = endings, .folder = in}, &line, &is_over, &all);
  close(atomic_load(&line));
  if (!all.size) puts("-> nothing");
  for (size_t i = 0; i < all.size; i += strlen(all.bytes + i) + 1) printf("-> %s\n", strrchr(all.bytes + i, '/'));
  fflush(stdout);
  free(all.bytes);
}
// Ends the last panel as soon as that says that it is there.
static void *stop(void *signals) {
  int which;
  return sigwait(signals, &which), gt_end_choice(&line), NULL;
}
int main(void) {
  char *in = getenv("FOLDER");
  // Nothing was chosen before, so this one begins where GTK wants to.
  ask(FOR_FIELD, "Cancel", "Custom Files", "png", "");
  ask(0, "Open notes.md", "Documents", "md\ntxt", in);
  ask(MANY, "Open them all", "", "", in);
  ask(FOR_FIELD, "Cancel again", "Custom Files", "png", "");
  ask(SAVE, "Save", "new.md", "", in);
  sigset_t signals;
  sigemptyset(&signals), sigaddset(&signals, SIGUSR1);
  pthread_sigmask(SIG_BLOCK, &signals, NULL);
  pthread_t thread;
  pthread_create(&thread, NULL, stop, &signals);
  ask(0, "Open for nobody", "", "", in);
  pthread_join(thread, NULL);
}
