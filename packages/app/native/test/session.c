// Plays the end of a session for linux/session.c, on a bus of its own: GNOME, made up, hears what the app asks of it, and the
// system sends its signals.
#include "../linux/bus.h"
#include "../linux/desktop.h"
#include <pthread.h>
#include <signal.h>
#include <stdatomic.h>
#include <stdio.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

bool gt_app_should_end(void);
bool gt_app_is_lost(uint64_t window);
void gt_app_hold(bool is_held, const uint8_t *reason, size_t size);

// What `ui` and app.c have for it.
static atomic_int wakes;
static bool has_display = true;
void gt_app_wake(void) { wakes++; }
uint64_t blood_linux_x11_window(void) { return 7; }
uint64_t blood_ui_set_visible(uint64_t window, uint64_t visible) { return window == 1 && visible && has_display; }

static atomic_int heard;
static atomic_bool is_there;
static void *play_desktop(void *none) {
  void *library = dlopen("libdbus-1.so.3", RTLD_NOW), *bus = open_bus();
  int (*request_name)(void *, const char *, unsigned, void *) = (int (*)(void *, const char *, unsigned, void *))dlsym(library, "dbus_bus_request_name");
  const char *(*member)(void *) = (const char *(*)(void *))dlsym(library, "dbus_message_get_member");
  void *(*reply)(void *) = (void *(*)(void *))dlsym(library, "dbus_message_new_method_return");
  request_name(bus, "org.gnome.SessionManager", 0, NULL);
  is_there = true;
  while (dbus_connection_read_write(bus, -1)) {
    for (void *message; (message = dbus_connection_pop_message(bus)); dbus_message_unref(message)) {
      const char *name = member(message), *app = "", *why = "";
      uint32_t window = 0, what = 0, ticket = 42;
      bool begins = name && !strcmp(name, "Inhibit");
      if (!begins && !(name && !strcmp(name, "Uninhibit"))) continue;
      void *answer = reply(message);
      if (begins) {
        dbus_message_get_args(message, NULL, TEXT, &app, NUMBER, &window, TEXT, &why, NUMBER, &what, END);
        printf("%s: %s, window %u, \"%s\", %u\n", name, app, window, why, what);
        dbus_message_append_args(answer, NUMBER, &ticket, END);
      } else {
        dbus_message_get_args(message, NULL, NUMBER, &ticket, END);
        printf("%s: %u\n", name, ticket);
      }
      dbus_connection_send(bus, answer, NULL);
      dbus_message_unref(answer);
      heard++;
    }
  }
  return none;
}
static void wait_for(atomic_int *count, int wanted) {
  for (int i = 0; i < 500 && *count < wanted; i++) usleep(10000);
}
static void hold(bool is_held, const char *why, int wanted) {
  gt_app_hold(is_held, (const uint8_t *)why, strlen(why));
  wait_for(&heard, wanted);
}

// What a program of its own says that has got these signals.
static void try_signals(const char *name, int first, int second, bool is_ignored) {
  fflush(stdout);
  pid_t child = fork();
  if (!child) {
    if (is_ignored) signal(first, SIG_IGN);
    take_signals();
    int before = wakes;
    raise(first);
    bool should_end = gt_app_should_end(), still = gt_app_should_end();
    printf("%s: %s, woken %d times\n", name, should_end && !still ? "ends by itself" : "goes on", wakes - before);
    fflush(stdout);
    if (second) raise(second);
    _exit(0);
  }
  int status = 0;
  waitpid(child, &status, 0);
  if (WIFSIGNALED(status)) printf("%s: killed by %d\n", name, WTERMSIG(status) == second);
}

int main(void) {
  pthread_t desktop;
  pthread_create(&desktop, NULL, play_desktop, NULL);
  for (int i = 0; i < 500 && !is_there; i++) usleep(10000);
  hold(true, "Not saved yet", 1);
  hold(false, "", 2);
  hold(true, "Again", 3);
  printf("the display: %s", gt_app_is_lost(1) ? "gone" : "there");
  has_display = false;
  printf(", then %s\n", gt_app_is_lost(1) ? "gone" : "there");
  try_signals("once", SIGTERM, 0, false);
  try_signals("twice", SIGTERM, SIGTERM, false);
  try_signals("the terminal goes", SIGHUP, 0, false);
  try_signals("with nohup", SIGHUP, 0, true);
  try_signals("Control-C", SIGINT, SIGINT, false);
}
