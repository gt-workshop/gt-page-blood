// Tries what `window-front.patch` asks a desktop with Wayland for when somebody starts the app once more, without one. What a
// desktop and the rest of `ui` do stands in here, and writes down what it hears.
#include <stdarg.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>

struct wl_message { const char *name, *signature; const struct wl_interface **types; };
struct wl_interface { const char *name; int version, method_count; const struct wl_message *methods; int event_count; const struct wl_message *events; };
struct wl_proxy { const struct wl_interface *kind; };
struct wl_display;
struct wl_event_queue;
struct xdg_toplevel;
enum { WL_MARSHAL_FLAG_DESTROY = 1 };
static const struct wl_interface wl_surface_interface = { .name = "the window" }, wl_seat_interface = { .name = "the keyboard" };
static const struct wl_interface *gt_no_kinds[4];

typedef struct { uint32_t last_serial; bool has_serial; } WlClipState;
typedef struct {
    struct wl_display *wl_dpy;
    struct xdg_toplevel *xdg_top;
    struct wl_proxy *starter, *own_token, *wl_surf, *wl_seat;
    bool focused;
    WlClipState input;
} LinuxShell;
#define UI_LINUX_INTERNAL static

static struct wl_proxy made;
static void (*told)(void *, struct wl_proxy *, const char *);

static WlClipState *wl_clip_find(const LinuxShell *s) { return &((LinuxShell *)s)->input; }
static int wl_display_flush(struct wl_display *d) { return (void)d, 0; }
static void *room;
static int wl_proxy_add_listener(struct wl_proxy *p, void (**listener)(void), void *data) {
    (void)p, room = data;
    told = *(void (**)(void *, struct wl_proxy *, const char *))listener;
    return 0;
}
static struct wl_proxy *wl_proxy_marshal_flags(struct wl_proxy *to, uint32_t request, const struct wl_interface *kind, uint32_t version, uint32_t flags, ...) {
    (void)version, (void)flags;
    const struct wl_message *what = &to->kind->methods[request];
    printf(" %s(", what->name);
    va_list all;
    va_start(all, flags);
    for (const char *c = what->signature; *c; c++) {
        if (*c == 's') printf("%s", va_arg(all, const char *));
        if (*c == 'u') printf("%u", va_arg(all, uint32_t));
        if (*c == 'o') printf("%s", va_arg(all, struct wl_proxy *)->kind->name);
        if (c[1] && *c != 'n') printf(", ");
    }
    va_end(all);
    printf(")");
    if (!kind) return NULL;
    made.kind = kind;
    return &made;
}
// The ones for a question from any thread. The desktop answers it at once.
static LinuxShell *g_shells;
static struct wl_event_queue *wl_display_create_queue(struct wl_display *d) { return (void)d, (void *)&made; }
static void wl_event_queue_destroy(struct wl_event_queue *q) { (void)q; }
static void *wl_proxy_create_wrapper(void *p) { return p; }
static void wl_proxy_set_queue(struct wl_proxy *p, struct wl_event_queue *q) { (void)p, (void)q; }
static void wl_proxy_wrapper_destroy(void *p) { (void)p; }
static int wl_display_roundtrip_queue(struct wl_display *d, struct wl_event_queue *q) { return (void)d, (void)q, told(room, &made, "for the browser"), 0; }
static void *ui_host_table_borrow_matching(LinuxShell **all, bool (*fits)(void *, void *), void *d, uint64_t *handle) {
    return *handle = 1, fits(*all, d) ? *all : NULL;
}
static void ui_linux_end_borrow_shell(uint64_t handle) { (void)handle; }
#include "gt_page_front.h"

int main(void) {
    struct wl_proxy starter = { &gt_starter }, surface = { &wl_surface_interface }, seat = { &wl_seat_interface };
    LinuxShell s = { .xdg_top = (void *)&s, .starter = &starter, .wl_surf = &surface, .wl_seat = &seat };
    printf("a new window:");
    wayland_front(&s, "", true);
    printf("\na new one with a token:");
    wayland_front(&s, "given", true);
    printf("\nwithout a token:");
    wayland_front(&s, "", false);
    printf("\nonce more before its own has come:");
    wayland_front(&s, "", false);
    printf("\nit comes:");
    told(&s, s.own_token, "own");
    printf("\nwith a token, after a click:");
    s.input = (WlClipState){ .last_serial = 7, .has_serial = true };
    wayland_front(&s, "given", false);
    printf("\nwhich has brought it to the front:");
    s.focused = true;
    told(&s, s.own_token, "own");
    printf("\nin front:");
    wayland_front(&s, "", false);
    printf("\nfor another program:");
    char token[32];
    g_shells = &s;
    bool is_there = blood_linux_token(token, sizeof token);
    printf(" %s\na desktop that has none:", is_there ? token : "nothing");
    s.starter = NULL;
    wayland_front(&s, "given", false);
    printf(" %s\n", blood_linux_token(token, sizeof token) ? token : "nothing");
}
