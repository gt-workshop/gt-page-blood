// Nothing here reads AVIF pictures yet. With the extensions for HEIF and AV1 from its Store Windows can, but for files that don't
// say which matrix made their colors WIC takes another one than Chrome does, and red turns into orange.
// `system.blood` says what the function gives.
#include <stddef.h>
#include <stdint.h>

uint32_t gt_photos_pixels(
    const uint8_t *file, size_t length, uint32_t width, uint32_t height, uint32_t keeps_colors, uint8_t *out, size_t size
) {
    (void)file, (void)length, (void)width, (void)height, (void)keeps_colors, (void)out, (void)size;
    return 2;
}
