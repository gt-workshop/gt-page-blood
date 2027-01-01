#include <stdint.h>
#include <string.h>
#include <sys/utsname.h>

// Writes the version of the kernel, and gives its length.
uint64_t gt_update_kernel(uint8_t *out, size_t room) {
  struct utsname name;
  size_t size = uname(&name) ? 0 : strlen(name.release);
  if (size > room) return 0;
  memcpy(out, name.release, size);
  return size;
}
