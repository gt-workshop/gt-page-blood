// Reads AVIF pictures with libheif, if it is there. `system.blood` says what the function gives.
#include <dlfcn.h>
#include <pthread.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

enum { BROKEN = 0, THERE = 1, UNKNOWN = 2 };

/// What we need of `libheif/heif.h`. It stays as it is for as long as the name of the library ends with 1.
struct error { int code, more; const char *message; };
enum { FOR_AV1 = 4, IN_RGB = 1, AS_RGBA = 11, ALL_TOGETHER = 10 };
#define EACH_FUNCTION(F) \
    F(heif_context_alloc, void *, (void)) \
    F(heif_context_free, void, (void *)) \
    F(heif_context_set_maximum_image_size_limit, void, (void *, int)) \
    F(heif_context_read_from_memory_without_copy, struct error, (void *, const void *, size_t, const void *)) \
    F(heif_context_get_primary_image_handle, struct error, (void *, void **)) \
    F(heif_image_handle_release, void, (const void *)) \
    F(heif_decode_image, struct error, (const void *, void **, int, int, const void *)) \
    F(heif_image_get_width, int, (const void *, int)) \
    F(heif_image_get_height, int, (const void *, int)) \
    F(heif_image_get_plane_readonly, const uint8_t *, (const void *, int, int *)) \
    F(heif_image_release, void, (const void *)) \
    F(heif_have_decoder_for_format, int, (int))
#define DECLARE(name, result, arguments) static result (*name) arguments;
EACH_FUNCTION(DECLARE)

static bool can_read;
static void load(void) {
    // As for films: C++ needs the functions of this library for its exceptions, and not those of another one.
    dlopen("libgcc_s.so.1", RTLD_NOW | RTLD_GLOBAL);
    void *library = dlopen("libheif.so.1", RTLD_NOW);
    if (!library) return;
#define LOAD(name, result, arguments) if (!(*(void **)&name = dlsym(library, #name))) return;
    EACH_FUNCTION(LOAD)
    // Newer ones have their decoders in files of their own, and only look for those after this.
    struct error (*begin)(void *);
    if ((*(void **)&begin = dlsym(library, "heif_init"))) begin(NULL);
    can_read = heif_have_decoder_for_format(FOR_AV1);
}

/// Writes the rows one after the other. The library can have room between them.
static bool write_pixels(const void *image, uint32_t width, uint32_t height, uint8_t *out) {
    int row = 0;
    const uint8_t *from = heif_image_get_plane_readonly(image, ALL_TOGETHER, &row);
    bool fits = heif_image_get_width(image, ALL_TOGETHER) == (int)width && heif_image_get_height(image, ALL_TOGETHER) == (int)height;
    if (!from || !fits || row < 0 || (size_t)row < (size_t)width * 4) return false;
    for (uint32_t y = 0; y < height; y++) memcpy(out + (size_t)y * width * 4, from + (size_t)y * row, (size_t)width * 4);
    return true;
}

static bool read_main(void *context, const uint8_t *file, size_t length, uint32_t width, uint32_t height, uint8_t *out) {
    // No side can be longer, whatever else is in the file.
    heif_context_set_maximum_image_size_limit(context, (int)(width > height ? width : height));
    if (heif_context_read_from_memory_without_copy(context, file, length, NULL).code) return false;
    void *handle = NULL, *image = NULL;
    if (heif_context_get_primary_image_handle(context, &handle).code || !handle) return false;
    bool is_there = !heif_decode_image(handle, &image, IN_RGB, AS_RGBA, NULL).code && image && write_pixels(image, width, height, out);
    if (image) heif_image_release(image);
    heif_image_handle_release(handle);
    return is_there;
}

uint32_t gt_photos_pixels(
    const uint8_t *file, size_t length, uint32_t width, uint32_t height, uint32_t keeps_colors, uint8_t *out, size_t size
) {
    static pthread_once_t once = PTHREAD_ONCE_INIT;
    // It never changes the colors.
    (void)keeps_colors;
    if ((uint64_t)width * height * 4 != size || width > INT32_MAX || height > INT32_MAX) return BROKEN;
    pthread_once(&once, load);
    if (!can_read) return UNKNOWN;
    void *context = heif_context_alloc();
    if (!context) return BROKEN;
    bool is_there = read_main(context, file, length, width, height, out);
    heif_context_free(context);
    return is_there ? THERE : BROKEN;
}
