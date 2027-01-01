// What follows the pointer while something is dragged, for Windows and Linux.
#pragma once
#include <stddef.h>
#include <stdint.h>

// So many pixels, with blue first, and colors that are as dark as they are thin. The pointer stays at this place of it. `scale`
// is how many pixels are a point, and packages/host/native/linux/clipboard.h has the same.
struct picture { const uint32_t *pixels; int32_t across, down, scale, x, y; };
// Makes one of what the program has painted, which is `across` pixels wide and stands for so many points. It is held at this
// point of it, and `scale` pixels are a point where it will be. Without pixels there is nothing to see.
struct picture gt_drops_picture(const uint8_t *rgba, size_t size, uint32_t across, double width, double height, double x, double y, double scale);
