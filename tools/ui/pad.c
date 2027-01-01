// Tries what `window-pad.patch` hears of two fingers that rest on a touchpad, without a desktop with Wayland. What a desktop and
// the rest of `ui` do stands in here, and writes down what it hears.
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>

struct wl_message { const char *name, *signature; const struct wl_interface **types; };
struct wl_interface { const char *name; int version, method_count; const struct wl_message *methods; int event_count; const struct wl_message *events; };
struct wl_proxy { const struct wl_interface *kind; };
struct wl_surface;
enum { WL_MARSHAL_FLAG_DESTROY = 1, EV_SCROLL = 3, UI_WHEEL_PRECISE = 1 << 8, UI_WHEEL_PHASE_MAY_BEGIN = 1, UI_WHEEL_PHASE_SHIFT = 16 };
static const struct wl_interface wl_surface_interface, wl_pointer_interface;

typedef struct { uint32_t kind, mods; uint64_t t_ns; } HostEvent;
typedef struct { struct wl_proxy *pads, *rest, *wl_ptr; bool ptr_inside; void *xkb_st; } LinuxShell;

static uint64_t now;
static struct wl_proxy made;
static const void *told;
static uint64_t mono_ns(void) { return now; }
static uint32_t xkb_mods(void *keys) { return (void)keys, 0; }
static void ui_linux_push(LinuxShell *s, HostEvent e) { (void)s, printf(" phase %u, %llu ms ago", e.mods >> UI_WHEEL_PHASE_SHIFT, (unsigned long long)((now - e.t_ns) / 1000000)); }
static int wl_proxy_add_listener(struct wl_proxy *p, void (**listener)(void), void *data) { return (void)p, (void)data, told = listener, 0; }
static struct wl_proxy *wl_proxy_marshal_flags(struct wl_proxy *to, uint32_t request, const struct wl_interface *kind, uint32_t version, uint32_t flags, ...) {
    printf(" %s%s", to->kind->methods[request].name, flags & WL_MARSHAL_FLAG_DESTROY ? " at the end" : "");
    (void)version;
    return kind ? made.kind = kind, &made : NULL;
}
#include "gt_page_pad.h"

int main(void) {
    struct wl_proxy pads = { &gt_pads }, mouse = { &wl_pointer_interface };
    LinuxShell s = { .pads = &pads, .ptr_inside = true };
    printf("without a mouse:");
    gt_hear_rest(&s);
    printf("\nwith one:");
    s.wl_ptr = &mouse;
    gt_hear_rest(&s);
    gt_hear_rest(&s);
    printf("\nfingers rest:");
    now = 5000 * 1000000uLL;
    gt_rest_l.begin(&s, s.rest, 1, 4970, NULL, 2);
    printf("\nwhere time is counted in another way:");
    gt_rest_l.begin(&s, s.rest, 1, 77, NULL, 2);
    printf("\nthey leave:");
    gt_rest_l.end(&s, s.rest, 2, 4990, 0);
    printf("\nover another window:");
    s.ptr_inside = false;
    gt_rest_l.begin(&s, s.rest, 3, 4995, NULL, 2);
    printf("\nthe mouse goes:");
    gt_forget_rest(&s);
    printf("\nthe window closes:");
    gt_pads_drop(&s);
    gt_pads_drop(&s);
    printf("\n%s\n", told == (const void *)&gt_rest_l && !s.pads && !s.rest ? "nothing is left" : "something is left");
}
