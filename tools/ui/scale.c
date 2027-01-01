// Tries what `wayland-scale.patch` works out for a window on a desktop with Wayland, without one: how many pixels the window
// gets, and how large it says it is. What a desktop and the rest of `ui` do stands in here, and writes down what it hears.
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

struct wl_proxy { int unused; };
struct wl_surface;
struct wl_registry;
struct wl_interface;
struct wl_message { const char *name, *signature; const struct wl_interface **types; };
struct wl_interface { const char *name; int version, method_count; const struct wl_message *methods; int event_count; const struct wl_message *events; };
enum { WL_MARSHAL_FLAG_DESTROY = 1 };
static const struct wl_interface wl_surface_interface = { .name = "wl_surface" };

typedef struct {
    uint32_t w_pt, h_pt;
    int32_t pending_w, pending_h, shown_w, shown_h;
    float scale, ui_scale;
    void *gpu;
    struct wl_surface *wl_surf;
    struct wl_proxy *viewporter, *viewport, *scaler, *own_scale;
    bool knows_scale, wl_scale_pending;
} LinuxShell;
#define UI_LINUX_INTERNAL static

static struct wl_proxy made;
static void (*told)(void *, struct wl_proxy *, uint32_t);
static int32_t size[2];
static uint32_t pixels[2];

static void *wl_registry_bind(struct wl_registry *r, uint32_t name, const struct wl_interface *kind, uint32_t version) {
    (void)r, (void)name, (void)kind, (void)version;
    return &made;
}
static int wl_proxy_add_listener(struct wl_proxy *p, void (**listener)(void), void *data) {
    (void)p, (void)data;
    told = *(void (**)(void *, struct wl_proxy *, uint32_t))listener;
    return 0;
}
static struct wl_proxy *ask(const struct wl_interface *kind, int w, int h) {
    if (!kind && w) size[0] = w, size[1] = h;
    return kind ? &made : NULL;
}
#define FIRST_TWO(a, b, ...) (int)(intptr_t)(a), (int)(intptr_t)(b)
#define wl_proxy_marshal_flags(proxy, request, kind, version, flags, ...) ((void)(proxy), ask(kind, FIRST_TWO(__VA_ARGS__ __VA_OPT__(,) 0, 0)))

static float ui_scale_of(const LinuxShell *s) { return s->ui_scale; }
static uint32_t wayland_points(const LinuxShell *s, uint32_t side) { return (uint32_t)lroundf((float)side / s->ui_scale); }
static void ui_gpu_set_pixels(void *g, uint32_t w, uint32_t h) { (void)g, pixels[0] = w, pixels[1] = h; }
static void wayland_take_scale(LinuxShell *s, float scale) { s->scale = scale; }
#include "gt_page_scale.h"

// A window of this size on a desktop that says so many parts of 120, when somebody has zoomed this far.
static void try_it(const char *what, int32_t w, int32_t h, uint32_t parts, float zoom) {
    LinuxShell s = { .pending_w = w, .pending_h = h, .scale = 2, .ui_scale = zoom };
    s.w_pt = wayland_points(&s, (uint32_t)w), s.h_pt = wayland_points(&s, (uint32_t)h);
    gt_scale_bind(&s, NULL, 1, "wp_viewporter");
    gt_scale_bind(&s, NULL, 2, "wp_fractional_scale_manager_v1");
    gt_scale_begin(&s);
    told(&s, NULL, parts);
    wayland_fit_scale(&s);
    printf("%s: %ux%u pixels for %dx%d\n", what, pixels[0], pixels[1], size[0], size[1]);
    gt_scale_end(&s);
}

int main(void) {
    try_it("125 %", 1100, 760, 150, 1);
    try_it("an odd size at 125 %", 1001, 703, 150, 1);
    try_it("half a pixel at 110 %", 1385, 705, 132, 1);
    try_it("190 %", 1385, 705, 228, 1);
    try_it("zoomed to 110 % at 125 %", 1380, 901, 150, 1.1f);
    try_it("zoomed to 500 % at 150 %", 1383, 872, 180, 5);
    LinuxShell whole = { .w_pt = 1100, .h_pt = 760, .scale = 2, .ui_scale = 1 };
    gt_scale_bind(&whole, NULL, 1, "wp_viewporter");
    printf("only whole scales: %s\n", gt_scale_begin(&whole) || wayland_fit_scale(&whole) ? "asks" : "leaves it alone");
}
