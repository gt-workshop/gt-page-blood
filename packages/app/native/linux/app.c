// The app around its window on Linux. Desktops have no place for its menus, so the window shows them and hears their keys, and its
// questions come from GTK, which is there wherever a desktop is. It is loaded when it is first needed. All of this belongs to the
// main thread, apart from gt_app_wake.
#include <dlfcn.h>
#include <fcntl.h>
#include <ifaddrs.h>
#include <net/if.h>
#include <signal.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

// What `ui` has for a window of its own, which it knows by a number.
void blood_linux_wake_ui(void);
void blood_ui_wait(uint64_t ms);
uint64_t blood_ui_set_visible(uint64_t window, uint64_t visible);
uint64_t blood_ui_set_min_size(uint64_t window, float width, float height);
float blood_ui_ui_scale(uint64_t window);
void blood_linux_attend(uint64_t window);
void blood_linux_front(uint64_t window, const char *token);
void blood_linux_minimize(uint64_t window);
void blood_linux_maximize(uint64_t window);
bool blood_linux_is_full(uint64_t window);
void blood_linux_set_icon(uint64_t window, const void *icon, uint32_t count);

// The Electron app waits for a byte from its helper before it ends, and its windows are closed by then: see
// shell/browser/relauncher.cc of Electron. After that, this program belongs to another parent.
void gt_app_follow(void) {
  enum { BYTE_FOR_PARENT = 3, WAITS = 1500 };
  pid_t last = getppid();
  // Nobody may be there to read it.
  void (*before)(int) = signal(SIGPIPE, SIG_IGN);
  bool is_heard = write(BYTE_FOR_PARENT, "", 1) == 1;
  signal(SIGPIPE, before);
  close(BYTE_FOR_PARENT);
  for (int i = 0; is_heard && i < WAITS && getppid() == last; i++) usleep(20000);
  // What it was writing to may be gone with it.
  int nothing = open("/dev/null", O_RDWR);
  for (int i = 0; nothing >= 0 && i < BYTE_FOR_PARENT; i++) dup2(nothing, i);
  if (nothing >= BYTE_FOR_PARENT) close(nothing);
  setsid();
}
void gt_app_let_front(void) {}
// A window of Wayland comes to the front with what the desktop has given to whoever was started, and that only once.
static char token[1024];
void gt_app_take_token(const uint8_t *text, size_t size) { snprintf(token, sizeof token, "%.*s", (int)size, (const char *)text); }

void gt_app_menus(uint64_t window, const uint8_t *rows, size_t size, int64_t show, int64_t quit) {
  (void)window, (void)rows, (void)size, (void)show, (void)quit;
}
void gt_app_allow(const uint8_t *lines, size_t count) { (void)lines, (void)count; }
int64_t gt_app_next(void) { return -1; }
int64_t gt_app_open_menu(uint64_t window, const uint8_t *rows, size_t size, double x, double y) {
  return (void)window, (void)rows, (void)size, (void)x, (void)y, -1;
}

// Only a Mac puts something in the place of a word, and has a bubble for that.
void gt_app_suggest(uint64_t window, const uint8_t *text, size_t size, double x, double y, double width, double height) {
  (void)window, (void)text, (void)size, (void)x, (void)y, (void)width, (void)height;
}
int32_t gt_app_said(uint64_t window) { return (void)window, 0; }
bool gt_app_withdraw(uint64_t window) { return (void)window, true; }

// Only a Mac hands what is selected to other programs, and has a dictionary and a voice for every app.
void gt_app_serve(uint64_t window, bool has_text, bool takes_text) { (void)window, (void)has_text, (void)takes_text; }
void gt_app_give(uint64_t window, const uint8_t *text, size_t size) { (void)window, (void)text, (void)size; }
void gt_app_surround(uint64_t window, const uint8_t *text, size_t size, uint64_t from, uint64_t to) {
    (void)window, (void)text, (void)size, (void)from, (void)to;
}
int64_t gt_app_returned(uint64_t window) { return (void)window, -1; }
void gt_app_take(uint64_t window, uint8_t *out, size_t room) { (void)window, (void)out, (void)room; }
bool gt_app_looked_up(uint64_t window, double *out, size_t room) { return (void)window, (void)out, (void)room, false; }
void gt_app_define(uint64_t window, const uint8_t *text, size_t size, double points, double x, double y) {
  (void)window, (void)text, (void)size, (void)points, (void)x, (void)y;
}
void gt_app_speak(const uint8_t *text, size_t size) { (void)text, (void)size; }

// Our window shows by itself what there is to say about what is below the pointer. See `Screen.show_tips`.
void gt_app_hint(uint64_t window, const uint8_t *text, size_t size) { (void)window, (void)text, (void)size; }

void gt_app_wake(void) { blood_linux_wake_ui(); }
void gt_app_wait(uint32_t ms) { blood_ui_wait(ms); }

static uint64_t own_window;

// The desktop decides where a window goes, and `ui` has opened it in its size. A frame isn't part of that here.
double gt_app_width_inside(double width) { return width; }
double gt_app_height_inside(double height) { return height; }
void gt_app_frame(uint64_t window, double width, double height, double least_width, double least_height) {
  (void)width, (void)height;
  own_window = window;
  // It counts in points of what the window shows, which can be zoomed.
  float zoom = blood_ui_ui_scale(window);
  blood_ui_set_min_size(window, (float)least_width / zoom, (float)least_height / zoom);
}
void gt_app_front(uint64_t window) {
  blood_linux_front(window, token);
  token[0] = 0;
}
void gt_app_icon(uint64_t window, const uint8_t *icon, size_t size) { blood_linux_set_icon(window, icon, (uint32_t)(size / 4)); }
// `ui` doesn't know when the desktop has put it away.
bool gt_app_is_seen(uint64_t window) { return (void)window, true; }
bool gt_app_fills_screen(uint64_t window) { return blood_linux_is_full(window); }
// A desktop has its own way to show a keyboard, if it has one.
void gt_app_keyboard(uint64_t window, bool comes) { (void)window, (void)comes; }
double gt_app_covered(uint64_t window) { return (void)window, 0; }
// Whether the computer has a connection: an address on something else than itself.
bool gt_app_is_online(void) {
  struct ifaddrs *all;
  if (getifaddrs(&all)) return true;
  bool is_online = false;
  for (struct ifaddrs *one = all; one; one = one->ifa_next) {
    int family = one->ifa_addr ? one->ifa_addr->sa_family : AF_UNSPEC;
    bool is_up = (one->ifa_flags & (IFF_UP | IFF_RUNNING | IFF_LOOPBACK)) == (IFF_UP | IFF_RUNNING);
    if (is_up && (family == AF_INET || family == AF_INET6)) is_online = true;
  }
  freeifaddrs(all);
  return is_online;
}
// Bars for what is scrolled always stay here. A press beside the piece of one goes by a page.
bool gt_app_keeps_bars(void) { return true; }
bool gt_app_bars_jump(void) { return false; }
void gt_app_minimize(uint64_t window) { blood_linux_minimize(window); }
void gt_app_maximize(uint64_t window) { blood_linux_maximize(window); }
// Questions wait for their answer, so none is left.
void gt_app_clear(uint64_t window) { (void)window; }

// What is used of GTK 3, as gtk.h has it.
enum { MODAL = 1, WARNING = 1, ERROR = 3, NO_BUTTONS = 0, CLOSE_BUTTON = 2 };
#define EACH_FUNCTION(f) \
  f(gtk_init_check, int, (int *, char ***)) f(gtk_message_dialog_new, void *, (void *, int, int, int, const char *, ...)) \
  f(gtk_message_dialog_format_secondary_text, void, (void *, const char *, ...)) f(gtk_window_set_title, void, (void *, const char *)) \
  f(gtk_dialog_add_button, void *, (void *, const char *, int)) f(gtk_dialog_set_default_response, void, (void *, int)) \
  f(gtk_dialog_run, int, (void *)) f(gtk_widget_destroy, void, (void *)) f(gtk_events_pending, int, (void)) f(gtk_main_iteration, int, (void)) \
  f(g_timeout_add, unsigned, (unsigned, int (*)(void *), void *)) f(g_source_remove, int, (unsigned))
#define DECLARE(name, result, arguments) static result (*name) arguments;
EACH_FUNCTION(DECLARE)

static bool is_loaded(void) {
  static bool was_tried, is_there;
  if (was_tried) return is_there;
  was_tried = true;
  void *library = dlopen("libgtk-3.so.0", RTLD_NOW);
  if (!library) return false;
#define LOAD(name, result, arguments) if (!(*(void **)&name = dlsym(library, #name))) return false;
  EACH_FUNCTION(LOAD)
  return is_there = gtk_init_check(NULL, NULL);
}
static int attend(void *none) { return (void)none, blood_linux_attend(own_window), true; }
// Shows a dialog with a message and waits for the answer. It has the button `stay` and then `go`, or one to close it.
static int show_dialog(int kind, const char *message, const char *detail, const char *stay, const char *go) {
  void *dialog = gtk_message_dialog_new(NULL, MODAL, kind, go ? NO_BUTTONS : CLOSE_BUTTON, "%s", message);
  gtk_message_dialog_format_secondary_text(dialog, "%s", detail);
  gtk_window_set_title(dialog, "GT Page");
  if (go) {
    gtk_dialog_add_button(dialog, stay, 0);
    gtk_dialog_add_button(dialog, go, 1);
    gtk_dialog_set_default_response(dialog, 0);
  }
  // It keeps the thread until then, but a desktop of Wayland asks our window whether it is still alive. It also says each move of the
  // mouse, 1,000 times a second for some, and ends the connection if a few hundred of these wait.
  unsigned timer = g_timeout_add(16, attend, NULL);
  int answer = gtk_dialog_run(dialog);
  g_source_remove(timer);
  gtk_widget_destroy(dialog);
  while (gtk_events_pending()) gtk_main_iteration();
  return answer;
}
static char *copy(const uint8_t *bytes, size_t size) {
  char *text = strndup((const char *)bytes, size);
  return text ? text : calloc(1, 1);
}
// Without GTK nobody can be asked, and the document stays.
bool gt_app_ask(uint64_t window, const uint8_t *message, size_t message_size, const uint8_t *detail, size_t detail_size,
                const uint8_t *stay, size_t stay_size, const uint8_t *go, size_t go_size) {
  if (!is_loaded()) return false;
  // The question has to stay in front of it.
  blood_ui_set_visible(window, 1);
  char *texts[] = {copy(message, message_size), copy(detail, detail_size), copy(stay, stay_size), copy(go, go_size)};
  int answer = show_dialog(WARNING, texts[0], texts[1], texts[2], texts[3]);
  for (size_t i = 0; i < 4; i++) free(texts[i]);
  return answer == 1;
}
void gt_app_tell(const uint8_t *message, size_t message_size, const uint8_t *detail, size_t detail_size) {
  char *title = copy(message, message_size), *text = copy(detail, detail_size);
  if (is_loaded()) show_dialog(ERROR, title, text, NULL, NULL);
  else fprintf(stderr, "%s: %s\n", title, text);
  free(title);
  free(text);
}
