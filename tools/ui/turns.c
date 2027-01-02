// Tries how `x11-pads.patch` makes scrolling of what XInput says of a touchpad and of a wheel, without an X server. What the
// server and the rest of `ui` do stands in here, and writes down what it hears.
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/uio.h>

typedef struct { const char *name; int number; } xcb_extension_t;
typedef struct { size_t count; xcb_extension_t *ext; uint8_t opcode, isvoid; } xcb_protocol_request_t;
typedef struct { uint8_t kind, pad; uint16_t sequence; uint32_t length; } xcb_generic_reply_t;
typedef struct { uint32_t length, atom; } xcb_intern_atom_reply_t;
typedef int xcb_generic_error_t, xcb_intern_atom_cookie_t;
enum { XCB_REQUEST_CHECKED = 1, XCB_ATOM_NONE = 0, EV_MOVE = 1, EV_SCROLL = 3, TOUCHPAD = 77, PAD = 10, WHEEL = 11 };
enum { UI_WHEEL_PRECISE = 1 << 22, UI_WHEEL_NOTCH = 1 << 23, UI_WHEEL_PHASE_SHIFT = 16, UI_WHEEL_PHASE_BEGAN = 2, UI_WHEEL_PHASE_CHANGED = 3, UI_WHEEL_PHASE_CANCELLED = 6 };

typedef struct { uint32_t kind, mods; int32_t a, b; uint64_t t_ns; } HostEvent;
enum { X11_TURNERS = 12 };
typedef struct { int32_t number; bool is_known; double notch, at; } X11Turn;
typedef struct { uint16_t id; bool is_pad; X11Turn down, aside; } X11Turner;
typedef struct {
    void *xcb; uint8_t x11_xi_op;
    X11Turner x11_turners[X11_TURNERS]; uint32_t x11_turners_n; bool x11_turners_known, x11_pad_runs; uint16_t x11_source; uint8_t x11_turned; uint32_t x11_turned_at;
} LinuxShell;
typedef struct {
    uint8_t response_type, extension; uint16_t sequence; uint32_t length; uint16_t event_type, device;
    uint32_t time, detail, root, event, child, full_sequence;
    int32_t root_x, root_y, event_x, event_y;
    uint16_t buttons_len, valuators_len, source, pad;
    uint32_t flags, base_mods, latched_mods, locked_mods, effective_mods;
} XiTouchWire;

static unsigned asked;
static uint64_t mono_ns(void) { return 0; }
static float effective_scale(LinuxShell *s) { return (void)s, 1.0f; }
static uint32_t x11_pointer_mods(LinuxShell *s, uint16_t state) { return (void)s, state; }
static int32_t clamp_fp16(double v) { return (int32_t)llround(v * 16.0); }
static void ui_linux_push(LinuxShell *s, HostEvent e) {
    (void)s;
    uint32_t phase = e.mods >> UI_WHEEL_PHASE_SHIFT & 7u;
    if (e.kind != EV_SCROLL) return;
    printf(" %s %g %g%s", e.mods & UI_WHEEL_NOTCH ? "wheel" : "fingers", e.a / 16.0, e.b / 16.0, phase == UI_WHEEL_PHASE_BEGAN ? " begin" : phase == UI_WHEEL_PHASE_CANCELLED ? " leave" : "");
}
static void push_point(LinuxShell *s, uint32_t kind, uint32_t mods, double x, double y) { (void)s, (void)kind, (void)mods, printf(" mouse at %g %g", x, y); }

static void put16(uint8_t **at, uint16_t v) { memcpy(*at, &v, 2), *at += 2; }
static void put32(uint8_t **at, uint32_t v) { memcpy(*at, &v, 4), *at += 4; }
static void put_device(uint8_t **at, uint16_t id, uint16_t use) {
    put16(at, id), put16(at, use), put16(at, 2), put16(at, 2), put16(at, 5), put16(at, 1); // two ways, and a name of five letters
    *at += 8;
    for (uint16_t way = 1; way <= 2; way++) {
        put16(at, 3), put16(at, 6), put16(at, id), put16(at, way == 1 ? 3 : 2), put16(at, way), put16(at, 0), put32(at, 0);
        put32(at, 120), put32(at, 0);
    }
}
static unsigned xcb_send_request(void *c, int flags, struct iovec *v, const xcb_protocol_request_t *r) { return (void)c, (void)flags, (void)v, asked++, r->opcode; }
static void *xcb_wait_for_reply(void *c, unsigned request, xcb_generic_error_t **e) {
    uint8_t *rep = calloc(1, 512), *at = rep + 32;
    (void)c, *e = NULL;
    if (request == 48) {
        rep[8] = 3;
        put_device(&at, 2, 1), put_device(&at, PAD, 3), put_device(&at, WHEEL, 3);
    } else {
        rep[8] = 2;
        put32(&at, TOUCHPAD), put32(&at, PAD), put32(&at, 5), put32(&at, WHEEL);
    }
    ((xcb_generic_reply_t *)rep)->length = (uint32_t)(at - rep - 32) / 4;
    return rep;
}
static int xcb_intern_atom(void *c, int only, int size, const char *name) { return (void)c, (void)only, (void)size, (void)name, 0; }
static void *xcb_intern_atom_reply(void *c, int cookie, void *e) {
    xcb_intern_atom_reply_t *r = calloc(1, sizeof(*r));
    return (void)c, (void)cookie, (void)e, r->atom = TOUCHPAD, r;
}
#include "gt_page_turns.h"

// A device says that one of its numbers is so much now, and the server may press a button of the wheel for it.
static uint32_t now;
static void say(LinuxShell *s, uint16_t source, int number, double value, int button) {
    struct { XiTouchWire m; uint32_t group, buttons, mask, value[2]; } e = { .m = { .time = ++now, .source = source, .buttons_len = 1, .valuators_len = 1 } };
    e.m.length = (sizeof(e) - 36) / 4;
    e.mask = 1u << number;
    double whole = floor(value);
    e.value[0] = (uint32_t)(int32_t)whole;
    e.value[1] = (uint32_t)((value - whole) * 4294967296.0);
    gt_take_motion(s, &e.m);
    if (button) printf(" and a button that %s", gt_has_turned(s, (uint8_t)button, now) ? "says nothing new" : "counts");
}

int main(void) {
    LinuxShell s = { .x11_xi_op = 131 };
    printf("a mouse moves:"), say(&s, WHEEL, 0, 5, 0), printf(", asked for %u", asked);
    printf("\nfingers come:"), say(&s, PAD, 3, 1000, 5), printf(", asked for %u", asked);
    printf("\nthey go on:"), say(&s, PAD, 3, 1006.5, 0), say(&s, PAD, 3, 1100, 5), say(&s, PAD, 2, 30, 0), say(&s, PAD, 2, 20, 0);
    printf("\nthey leave:"), say(&s, PAD, 3, 1100, 0), say(&s, PAD, 3, 1100, 0);
    printf("\nthe mouse has been elsewhere:"), gt_forget_turns(&s), say(&s, PAD, 3, 9000, 0), say(&s, PAD, 3, 8990, 0);
    printf("\na wheel turns:"), say(&s, WHEEL, 3, 240, 5), say(&s, WHEEL, 3, 360, 5), say(&s, WHEEL, 3, 120, 4);
    printf("\nby less than a notch:"), say(&s, WHEEL, 3, 150, 0), say(&s, WHEEL, 3, 240, 5);
    printf("\na button alone:"), printf("%s", gt_has_turned(&s, 5, ++now) ? " nothing new" : " counts"), say(&s, WHEEL, 3, 999, 0);
    printf("\nanother device comes:"), s.x11_turners_known = false, say(&s, PAD, 3, 50, 0), printf(" asked for %u\n", asked);
}
