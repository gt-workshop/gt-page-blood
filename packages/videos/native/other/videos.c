// Nobody plays films here on other systems yet, and no film has a number.
#include <stddef.h>
#include <stdint.h>

uint64_t gt_videos_open(const uint8_t *address, size_t size, uint32_t is_silent) {
  (void)address, (void)size, (void)is_silent;
  return 0;
}
void gt_videos_close(uint64_t film) { (void)film; }
void gt_videos_save(const uint8_t *address, size_t size, const uint8_t *path, size_t path_size) {
  (void)address, (void)size, (void)path, (void)path_size;
}
void gt_videos_float(uint64_t film, double x, double y, double width, double height) {
  (void)film, (void)x, (void)y, (void)width, (void)height;
}
void gt_videos_tell(uint64_t film, uint32_t wish, double amount) { (void)film, (void)wish, (void)amount; }
uint64_t gt_videos_news(uint64_t film, double *out, size_t room) {
  (void)film, (void)out, (void)room;
  return 0;
}
uint64_t gt_videos_picture(uint64_t film) {
  (void)film;
  return 0;
}
