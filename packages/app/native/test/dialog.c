// Plays somebody who answers the app's questions late, with the real GTK. Our window has to hear the desktop until then.
#include <dlfcn.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

void gt_app_frame(uint64_t window, double width, double height, double least_width, double least_height);
bool gt_app_ask(uint64_t window, const uint8_t *message, size_t message_size, const uint8_t *detail, size_t detail_size,
                const uint8_t *stay, size_t stay_size, const uint8_t *go, size_t go_size);
void gt_app_tell(const uint8_t *message, size_t message_size, const uint8_t *detail, size_t detail_size);

// What `ui` has for app.c.
void blood_linux_wake_ui(void) {}
void blood_ui_wait(uint64_t ms) { (void)ms; }
uint64_t blood_ui_set_visible(uint64_t window, uint64_t visible) { return window && visible; }
uint64_t blood_ui_set_min_size(uint64_t window, float width, float height) { return (void)width, (void)height, window; }
float blood_ui_ui_scale(uint64_t window) { return (void)window, 1; }
void blood_linux_minimize(uint64_t window) { (void)window; }
void blood_linux_maximize(uint64_t window) { (void)window; }
bool blood_linux_is_full(uint64_t window) { return (void)window, false; }
void blood_linux_set_icon(uint64_t window, const void *icon, uint32_t count) { (void)window, (void)icon, (void)count; }
void blood_linux_front(uint64_t window, const char *token) { (void)window, (void)token; }

static int turns, answer;
// Gives the answer when the window has heard the desktop so many times.
void blood_linux_attend(uint64_t window) {
  enum { PATIENCE = 5 };
  if (window != 7 || ++turns != PATIENCE) return;
  struct List { void *data; struct List *next; };
  void *gtk = dlopen("libgtk-3.so.0", RTLD_NOW);
  struct List *(*windows)(void) = (struct List * (*)(void)) dlsym(gtk, "gtk_window_list_toplevels");
  void (*respond)(void *, int) = (void (*)(void *, int))dlsym(gtk, "gtk_dialog_response");
  respond(windows()->data, answer);
}

static void tell(const char *what, bool is_yes) {
  printf("%s: %s after %d turns\n", what, is_yes ? "yes" : "no", turns);
  turns = 0;
}
#define TEXT(text) (const uint8_t *)text, strlen(text)
static bool ask(void) { return gt_app_ask(7, TEXT("Leave?"), TEXT("Something isn't saved"), TEXT("Stay"), TEXT("Leave")); }

int main(void) {
  gt_app_frame(7, 800, 600, 400, 300);
  answer = 1;
  tell("leave", ask());
  answer = 0;
  tell("stay", !ask());
  gt_app_tell(TEXT("It didn't work"), TEXT("Nobody knows why"));
  tell("told", true);
}
