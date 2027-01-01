// Some computers have no driver for their graphics card, or none that the window can use, such as a virtual one. The app
// brings one along that draws with the processor, as the Electron app does: see apps/native/build/driver.ts.
#include <dlfcn.h>
#include <limits.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

// What tells the library for Vulkan which driver to take. One from before 2022 only knows the second name.
static const char *const NAMES[] = {"VK_DRIVER_FILES", "VK_ICD_FILENAMES"};
enum { COUNT = sizeof NAMES / sizeof *NAMES };

// Nothing else looks at the environment yet while the window opens.
bool gt_app_bring_driver(const uint8_t *folder, size_t size) {
  char driver[PATH_MAX], library[PATH_MAX];
  int end = snprintf(driver, sizeof driver, "%.*s/vk_swiftshader_icd.json", (int)size, folder);
  if (end < 0 || end >= PATH_MAX || access(driver, R_OK)) return false;
  for (size_t i = 0; i < COUNT; i++) setenv(NAMES[i], driver, 1);
  if (dlopen("libvulkan.so.1", RTLD_NOW)) return true;
  // The window looks for it by that name, and then finds the one that is loaded already.
  snprintf(library, sizeof library, "%.*s/libvulkan.so.1", (int)size, folder);
  return dlopen(library, RTLD_NOW) != NULL;
}
void gt_app_forget_driver(void) {
  for (size_t i = 0; i < COUNT; i++) unsetenv(NAMES[i]);
}
