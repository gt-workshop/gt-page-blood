// A start of a small app, for shared/start.c: PROGRAM FILE END. It says whether the one before was cut short, and ends like this.
#ifdef _WIN32
#include <process.h>
#else
#include <unistd.h>
#endif
#include <signal.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

bool gt_app_was_cut_short(const uint8_t *path, size_t size);
void gt_app_settle(void);

int main(int count, char **args) {
  if (count != 3) return 2;
  puts(gt_app_was_cut_short((const uint8_t *)args[1], strlen(args[1])) ? "after a mistake" : "as always");
  fflush(stdout);
  if (!strcmp(args[2], "signal")) raise(SIGTERM);
  if (!strcmp(args[2], "late mistake")) gt_app_settle();
  // Blood's runtime ends the app like this.
  if (strstr(args[2], "mistake")) _exit(101);
  return 0;
}
