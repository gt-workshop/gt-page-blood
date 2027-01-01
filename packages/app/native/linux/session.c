// The end of somebody's session. KDE closes the windows before that, as somebody would. Other desktops end the programs with a
// signal, or only take the display away, and some of them ask first if a program has told them why it shouldn't end yet.
#include "bus.h"
#include "desktop.h"
#include <errno.h>
#include <pthread.h>
#include <signal.h>
#include <stdatomic.h>
#include <string.h>

void gt_app_wake(void);
// What `ui` says: the number of its window under X11, or 0, and whether one can be shown.
uint64_t blood_linux_x11_window(void);
uint64_t blood_ui_set_visible(uint64_t window, uint64_t visible);

static atomic_bool is_called_to_end;

// As in Electron, the first of these signals is like "Quit", and the second one ends the app at once. See
// shell/browser/electron_browser_main_parts_posix.cc there.
static void end(int signal_number) {
  int error = errno;
  signal(signal_number, SIG_DFL);
  atomic_store(&is_called_to_end, true);
  gt_app_wake();
  errno = error;
}
void take_signals(void) {
  static const int all[] = {SIGTERM, SIGHUP, SIGINT};
  // `ui` makes what it wakes with at the first time, which a signal can't.
  gt_app_wake();
  for (size_t i = 0; i < sizeof all / sizeof *all; i++) {
    struct sigaction before, own = {.sa_handler = end, .sa_flags = SA_RESTART};
    // `nohup` starts programs that go on without their terminal.
    if (!sigaction(all[i], NULL, &before) && before.sa_handler == SIG_DFL) sigaction(all[i], &own, NULL);
  }
}
bool gt_app_should_end(void) { return atomic_exchange(&is_called_to_end, false); }
// Without its display no window can be shown.
bool gt_app_is_lost(uint64_t window) { return !blood_ui_set_visible(window, 1); }

// GNOME, Cinnamon and MATE ask with this before somebody logs out. They forget it when the connection ends.
#define MANAGER "org.gnome.SessionManager"
static pthread_mutex_t holds = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t has_changed = PTHREAD_COND_INITIALIZER;
static bool is_held;
static uint32_t x11_window;
static char reason[256];

static void *question(const char *name) { return dbus_message_new_method_call(MANAGER, "/org/gnome/SessionManager", MANAGER, name); }
// Asks, and gives the number in the answer.
static uint32_t answer_to(void *bus, void *message) {
  enum { LONGEST_WAIT = 5000 };
  uint32_t number = 0;
  void *answer = dbus_connection_send_with_reply_and_block(bus, message, LONGEST_WAIT, NULL);
  dbus_message_unref(message);
  if (!answer) return 0;
  dbus_message_get_args(answer, NULL, NUMBER, &number, END);
  dbus_message_unref(answer);
  return number;
}
static void *hold(void *none) {
  enum { LOGGING_OUT = 1 };
  void *bus = open_bus();
  bool is_told = false;
  uint32_t ticket = 0;
  pthread_mutex_lock(&holds);
  while (bus) {
    while (is_held == is_told) pthread_cond_wait(&has_changed, &holds);
    is_told = is_held;
    char why[sizeof reason];
    memcpy(why, reason, sizeof why);
    uint32_t window = x11_window;
    pthread_mutex_unlock(&holds);
    if (is_told) {
      // It shows the name and the picture that the desktop has for the app.
      const char *app = "gt-page", *text = why;
      uint32_t what = LOGGING_OUT;
      void *message = question("Inhibit");
      dbus_message_append_args(message, TEXT, &app, NUMBER, &window, TEXT, &text, NUMBER, &what, END);
      ticket = answer_to(bus, message);
    } else if (ticket) {
      void *message = question("Uninhibit");
      dbus_message_append_args(message, NUMBER, &ticket, END);
      answer_to(bus, message);
      ticket = 0;
    }
    pthread_mutex_lock(&holds);
  }
  pthread_mutex_unlock(&holds);
  return none;
}
// The desktop can take a while to answer, so a thread asks it. Most people never need that one.
void gt_app_hold(bool is_wanted, const uint8_t *why, size_t size) {
  static bool has_begun;
  pthread_t thread;
  pthread_mutex_lock(&holds);
  is_held = is_wanted;
  x11_window = (uint32_t)blood_linux_x11_window();
  if (size >= sizeof reason) size = sizeof reason - 1;
  memcpy(reason, why, size);
  reason[size] = 0;
  pthread_cond_signal(&has_changed);
  pthread_mutex_unlock(&holds);
  if (!has_begun && !pthread_create(&thread, NULL, hold, NULL)) pthread_detach(thread);
  has_begun = true;
}
