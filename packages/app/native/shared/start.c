// An empty file that is there while a start of the app is young. Only what ends the app at once leaves it behind, such as a mistake
// in it, so the next start can tell. Nobody waits until the disk has any of this. All of it belongs to the main thread.
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#else
#include <errno.h>
#include <fcntl.h>
#include <unistd.h>
#endif
#include <signal.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// Whether the file is there.
static volatile sig_atomic_t is_young;
void gt_app_settle(void);

#ifdef _WIN32

static wchar_t *name;
static void take_name(const char *path, int size) {
  int count = MultiByteToWideChar(CP_UTF8, 0, path, size, NULL, 0);
  name = calloc((size_t)count + 1, sizeof *name);
  if (name) MultiByteToWideChar(CP_UTF8, 0, path, size, name, count);
}
// Makes the file, and says whether it was there.
static bool make(void) {
  HANDLE file = CreateFileW(name, GENERIC_WRITE, 0, NULL, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, NULL);
  bool is_new = file != INVALID_HANDLE_VALUE, was_there = !is_new && GetLastError() == ERROR_FILE_EXISTS;
  if (is_new) CloseHandle(file);
  is_young = is_new || was_there;
  return was_there;
}
// Says whether it is gone. Another program can look at it in this moment, such as one against viruses.
static bool take_away(void) { return DeleteFileW(name) || GetLastError() == ERROR_FILE_NOT_FOUND; }
// The end of a session comes to the window, see windows/app.c.
static void hear_signals(void) {}

#else

static char *name;
static void take_name(const char *path, int size) {
  name = calloc((size_t)size + 1, sizeof *name);
  if (name) memcpy(name, path, (size_t)size);
}
static bool make(void) {
  int file = open(name, O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC, 0600);
  bool is_new = file >= 0, was_there = !is_new && errno == EEXIST;
  if (is_new) close(file);
  is_young = is_new || was_there;
  return was_there;
}
static bool take_away(void) { return !unlink(name) || errno == ENOENT; }

// Whoever ends the app with one of these wants that. On Linux it quits then, see linux/session.c.
static void end(int number) {
  gt_app_settle();
  signal(number, SIG_DFL);
  raise(number);
}
static void hear_signals(void) {
  static const int all[] = {SIGTERM, SIGHUP, SIGINT};
  for (size_t i = 0; i < sizeof all / sizeof *all; i++) {
    struct sigaction before, own = {.sa_handler = end};
    if (!sigaction(all[i], NULL, &before) && before.sa_handler == SIG_DFL) sigaction(all[i], &own, NULL);
  }
}

#endif

// Takes the file away. It can be called again and again, and by a signal.
void gt_app_settle(void) {
  if (is_young && take_away()) is_young = false;
}
// Makes the file, which goes away when the app settles or ends by `exit`. Says whether the last start has left it behind.
bool gt_app_was_cut_short(const uint8_t *path, size_t size) {
  take_name((const char *)path, (int)size);
  if (!name) return false;
  atexit(gt_app_settle);
  hear_signals();
  return make();
}
