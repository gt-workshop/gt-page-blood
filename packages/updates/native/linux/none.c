// What only the other systems do. On Linux packages have no signature, and the hash of the file says that it is ours.
#include <stddef.h>
#include <stdint.h>

int32_t gt_update_check(const uint8_t *path, size_t size, const uint8_t *signer, size_t signer_size) {
  (void)path, (void)size, (void)signer, (void)signer_size;
  return 0;
}
uint64_t gt_update_folder_beside(const uint8_t *path, size_t size, uint8_t *out, size_t room) {
  (void)path, (void)size, (void)out, (void)room;
  return 0;
}
int32_t gt_update_start(const uint8_t *path, size_t size, const uint8_t *arguments, size_t arguments_size) {
  (void)path, (void)size, (void)arguments, (void)arguments_size;
  return -1;
}
