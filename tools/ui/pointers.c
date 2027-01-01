// Tries which pictures of a theme `wayland-without-shapes.patch` gives to a desktop with Wayland, without one. What a desktop
// does stands in here, and writes down what it hears.
// On Linux, the headers only have all of POSIX for programs that ask for it, as the files of `ui` do.
#define _POSIX_C_SOURCE 200809L
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <pthread.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

enum { UI_CURSOR_DEFAULT, UI_CURSOR_POINTER, UI_CURSOR_TEXT, UI_CURSOR_RESIZE_EW, UI_CURSOR_RESIZE_NS, UI_CURSOR_GRAB, UI_CURSOR_GRABBING };
enum { WL_SHM_FORMAT_ARGB8888 = 0 };
struct wl_interface { const char *name; } static const wl_shm_interface = { "wl_shm" };
struct wl_buffer { int width, height; bool is_gone; } static made[32];
struct wl_shm_pool { int unused; } static pool;
struct wl_shm;
struct wl_surface;
struct wl_registry;
struct wl_compositor;
struct wl_pointer;
typedef struct { struct wl_buffer *picture; uint32_t news, wanted; int32_t scale, x, y; } GtPointer;
typedef struct {
    float scale;
    void *cur_mgr;
    struct wl_registry *wl_reg;
    struct wl_compositor *wl_comp;
    uint32_t wl_comp_ver, shm_name, ptr_serial;
    struct wl_pointer *wl_ptr;
    struct wl_shm *shm;
    struct wl_surface *ptr_surf;
    GtPointer pointers[UI_CURSOR_GRABBING + 1];
} LinuxShell;

static int count, there, scale, hot[2], is_wrong;
static struct wl_buffer *shown;
static void *wl_registry_bind(struct wl_registry *r, uint32_t name, const struct wl_interface *kind, uint32_t version) {
    (void)r, (void)name, (void)kind, (void)version;
    return &pool;
}
static struct wl_shm_pool *wl_shm_create_pool(struct wl_shm *s, int file, int32_t size) {
    struct stat about;
    is_wrong |= !s || fstat(file, &about) != 0 || about.st_size != size;
    return &pool;
}
static struct wl_buffer *wl_shm_pool_create_buffer(struct wl_shm_pool *p, int32_t from, int32_t w, int32_t h, int32_t row, uint32_t format) {
    is_wrong |= p != &pool || from != 0 || row != w * 4 || format != WL_SHM_FORMAT_ARGB8888;
    there++;
    made[count] = (struct wl_buffer){ .width = w, .height = h };
    return &made[count++];
}
static void wl_shm_pool_destroy(struct wl_shm_pool *p) { (void)p; }
static void wl_shm_destroy(struct wl_shm *s) { (void)s; }
static void wl_buffer_destroy(struct wl_buffer *b) { is_wrong |= b->is_gone, b->is_gone = true, there--; }
static struct wl_surface *wl_compositor_create_surface(struct wl_compositor *c) { return (void)c, (struct wl_surface *)&pool; }
static void wl_pointer_set_cursor(struct wl_pointer *p, uint32_t serial, struct wl_surface *s, int32_t x, int32_t y) {
    is_wrong |= !s || serial != 7, (void)p, hot[0] = x, hot[1] = y;
}
static void wl_surface_set_buffer_scale(struct wl_surface *s, int32_t to) { (void)s, scale = to; }
static void wl_surface_attach(struct wl_surface *s, struct wl_buffer *b, int32_t x, int32_t y) { (void)s, (void)x, (void)y, shown = b; }
static void wl_surface_damage(struct wl_surface *s, int32_t x, int32_t y, int32_t w, int32_t h) { (void)s, (void)x, (void)y, (void)w, (void)h; }
static void wl_surface_commit(struct wl_surface *s) { (void)s, is_wrong |= shown->is_gone || shown->width % scale || shown->height % scale; }
static void wl_surface_destroy(struct wl_surface *s) { (void)s; }
// A Mac has no files that are only in memory.
int memfd_create(const char *name, unsigned int how) {
    char path[] = "/tmp/pointer-XXXXXX";
    int file = ((void)name, (void)how, mkstemp(path));
    if (file >= 0) unlink(path);
    return file;
}
#include "gt_page_pointers.h"

static LinuxShell s = { .wl_comp_ver = 4, .shm_name = 1, .ptr_serial = 7 };
static void try_it(const char *what, uint32_t kind, float at) {
    s.scale = at;
    bool is_shown = gt_pointer_show(&s, kind);
    if (is_shown) printf("%s: %dx%d pixels, %d for a point, and it points with %d,%d\n", what, shown->width, shown->height, scale, hot[0], hot[1]);
    else printf("%s: none\n", what);
}
int main(void) {
    printf("without a theme: %s\n", gt_can_point(&s) ? "can point" : "can't point");
    try_it("without a theme", UI_CURSOR_DEFAULT, 1);
    blood_linux_pointer_theme("Own", 0);
    printf("with one: %s\n", gt_can_point(&s) ? "can point" : "can't point");
    try_it("a hand at 100 %", UI_CURSOR_POINTER, 1);
    try_it("a hand at 125 %", UI_CURSOR_POINTER, 1.25f);
    int before = count;
    try_it("the same again", UI_CURSOR_POINTER, 1.5f);
    printf("made again: %d\n", count - before);
    try_it("the theme that it goes on with, without a large one", UI_CURSOR_DEFAULT, 2);
    try_it("what no theme has is the arrow", UI_CURSOR_GRAB, 1);
    blood_linux_pointer_theme(NULL, 48);
    try_it("somebody wants them large", UI_CURSOR_POINTER, 1);
    setenv("XCURSOR_SIZE", "24", 1);
    try_it("but not for this program", UI_CURSOR_POINTER, 1);
    gt_pointers_end(&s);
    printf("left over: %d, and wrong: %s\n", there, is_wrong ? "something" : "nothing");
}
