// On Windows and Linux nothing gets in from other programs yet, or out to them. In the window its own mouse moves things.
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

uint64_t gt_drops_open(uint64_t host) { (void)host; return 0; }
void gt_drops_close(uint64_t window) { (void)window; }
uint32_t gt_drops_next(uint64_t window, double *at, size_t count, uint64_t *more, size_t more_count) {
  (void)window, (void)at, (void)count, (void)more, (void)more_count;
  return 0;
}
void gt_drops_allow(uint64_t window, double x, double y, double width, double height) {
  (void)window, (void)x, (void)y, (void)width, (void)height;
}
bool gt_drops_start(uint64_t window, const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size, const uint8_t *picture,
                    size_t picture_size, uint32_t across, double x, double y, double width, double height) {
  (void)window, (void)html, (void)html_size, (void)text, (void)text_size, (void)picture, (void)picture_size, (void)across;
  (void)x, (void)y, (void)width, (void)height;
  return false;
}
