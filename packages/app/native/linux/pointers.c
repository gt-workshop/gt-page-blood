// What somebody can point with. Chromium gets a list of the devices from the display server, and that one from udev. Whoever may
// use the computer may read there what each device is.
#include <dirent.h>
#include <limits.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>

enum { MOUSE = 1, TOUCH = 2 };
#define DEVICES "/run/udev/data"

// What a line says about the device that it belongs to.
static uint32_t pointer_in(const char *line) {
  static const struct { const char *text; uint32_t pointer; } kinds[] = {
    {"E:ID_INPUT_MOUSE=1\n", MOUSE}, {"E:ID_INPUT_TOUCHPAD=1\n", MOUSE}, {"E:ID_INPUT_POINTINGSTICK=1\n", MOUSE},
    {"E:ID_INPUT_TOUCHSCREEN=1\n", TOUCH},
  };
  for (size_t i = 0; i < sizeof kinds / sizeof *kinds; i++) if (!strcmp(line, kinds[i].text)) return kinds[i].pointer;
  return 0;
}
static uint32_t find_pointers(void) {
  uint32_t found = 0;
  DIR *devices = opendir(DEVICES);
  for (struct dirent *one; devices && (one = readdir(devices));) {
    // All devices for input have this number.
    if (strncmp(one->d_name, "c13:", 4)) continue;
    char path[sizeof DEVICES + NAME_MAX + 1], line[256];
    snprintf(path, sizeof path, DEVICES "/%s", one->d_name);
    FILE *file = fopen(path, "re");
    while (file && fgets(line, sizeof line, file)) found |= pointer_in(line);
    if (file) fclose(file);
  }
  if (devices) closedir(devices);
  // A desktop on another computer has a pointer that no device here stands for.
  return found ? found : MOUSE;
}
// This is only looked up again after a device has come or gone.
uint32_t gt_app_pointers(void) {
  static uint32_t pointers;
  static struct timespec known;
  struct stat now = {0};
  stat("/dev/input", &now);
  if (!pointers || now.st_mtim.tv_sec != known.tv_sec || now.st_mtim.tv_nsec != known.tv_nsec) {
    known = now.st_mtim;
    pointers = find_pointers();
  }
  return pointers;
}

// Only Windows has contrast themes that a page hears of.
uint32_t gt_app_contrast(uint32_t which) { return (void)which, 0; }
