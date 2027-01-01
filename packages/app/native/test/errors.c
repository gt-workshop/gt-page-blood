// Ends as an app with a mistake does, for shared/errors.c: PROGRAM FOLDER START LINES LAST. Before that it says so many lines, as a
// library with something wrong does for each frame.
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#else
#include <unistd.h>
#endif
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

void gt_app_keep_errors(const uint8_t *path, size_t path_size, const uint8_t *start, size_t start_size);
void gt_app_trim_errors(void);

// Blood's runtime does it like this.
static void say_last(const char *text) {
#ifdef _WIN32
  DWORD written;
  WriteFile(GetStdHandle(STD_ERROR_HANDLE), text, (DWORD)strlen(text), &written, NULL);
#else
  (void)!write(2, text, strlen(text));
#endif
}
int main(int count, char **args) {
  char path[4096];
  if (count != 5) return 2;
  snprintf(path, sizeof path, "%s/%s", args[1], "Wörter.txt");
  gt_app_keep_errors((const uint8_t *)path, strlen(path), (const uint8_t *)args[2], strlen(args[2]));
  for (int i = 0; i < atoi(args[3]); i++) {
    fprintf(stderr, "frame %d\n", i);
    gt_app_trim_errors();
  }
  say_last(args[4]);
  _exit(101);
}
