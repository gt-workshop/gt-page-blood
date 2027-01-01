// Plays a desktop of Wayland that says something 500 times a second, to a window whose thread has something else to do for three
// seconds. The desktop is a thread of this program, with the library that desktops have.
#include "gt_page_reader.h"
#include <stdatomic.h>
#include <stdio.h>
#include <string.h>
#include <sys/socket.h>
#include <wayland-client-protocol.h>
#include <wayland-server-core.h>

static atomic_int said;
static atomic_bool is_gone;
static struct wl_resource *screen;

static void on_bind(struct wl_client *client, void *none, uint32_t version, uint32_t id) {
    (void)none;
    screen = wl_resource_create(client, &wl_output_interface, (int)version, id);
}
static void on_gone(struct wl_listener *listener, void *client) { (void)listener, (void)client, is_gone = true; }
static void say_nothing(const char *format, va_list values) { (void)format, (void)values; }
static void *play_desktop(void *end) {
    enum { MODE = 1 };
    struct wl_display *desk = wl_display_create();
    struct wl_event_loop *loop = wl_display_get_event_loop(desk);
    struct wl_listener gone = { .notify = on_gone };
    wl_global_create(desk, &wl_output_interface, 1, NULL, on_bind);
    wl_client_add_destroy_listener(wl_client_create(desk, *(int *)end), &gone);
    while (!is_gone) {
        if (screen) wl_resource_post_event(screen, MODE, 1, 1920, 1080, said++);
        wl_display_flush_clients(desk);
        wl_event_loop_dispatch(loop, 0);
        usleep(2000);
    }
    wl_display_destroy(desk);
    return NULL;
}

static int heard;
static struct wl_output *screen_there;
static void on_place(void *none, struct wl_output *o, int32_t x, int32_t y, int32_t w, int32_t h, int32_t order, const char *maker, const char *name, int32_t turned) {
    (void)none, (void)o, (void)x, (void)y, (void)w, (void)h, (void)order, (void)maker, (void)name, (void)turned;
}
static void on_mode(void *none, struct wl_output *o, uint32_t flags, int32_t w, int32_t h, int32_t number) {
    (void)none, (void)o, (void)flags, (void)w, (void)h;
    // Each of them, in their order.
    if (number == heard) heard++;
}
static const struct wl_output_listener hears = { .geometry = on_place, .mode = on_mode };
static void on_global(void *none, struct wl_registry *all, uint32_t number, const char *kind, uint32_t version) {
    (void)none, (void)version;
    if (strcmp(kind, "wl_output") != 0) return;
    screen_there = wl_registry_bind(all, number, &wl_output_interface, 1);
    wl_output_add_listener(screen_there, &hears, NULL);
}
static void on_global_gone(void *none, struct wl_registry *all, uint32_t number) { (void)none, (void)all, (void)number; }
static const struct wl_registry_listener globals = { .global = on_global, .global_remove = on_global_gone };

// Somebody else asks the desktop something all the time on the same connection, as for the token that the browser needs for a link.
static atomic_bool is_enough;
static void *ask(void *of) {
    struct wl_event_queue *own = wl_display_create_queue(of);
    while (!is_enough && wl_display_roundtrip_queue(of, own) >= 0) usleep(5000);
    wl_event_queue_destroy(own);
    return NULL;
}

int main(int count, char **words) {
    const char *how = count > 1 ? words[1] : "without it";
    bool has_reader = !strncmp(how, "with it", 7), has_other = strstr(how, "somebody else") != NULL;
    wl_log_set_handler_server(say_nothing);
    wl_log_set_handler_client(say_nothing);
    int ends[2];
    pthread_t desktop, other;
    if (socketpair(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0, ends) || pthread_create(&desktop, NULL, play_desktop, &ends[0])) return 1;
    struct wl_display *display = wl_display_connect_to_fd(ends[1]);
    struct wl_registry *all = wl_display_get_registry(display);
    wl_registry_add_listener(all, &globals, NULL);
    wl_display_roundtrip(display);
    wl_display_roundtrip(display);

    if (has_other && pthread_create(&other, NULL, ask, display)) return 1;
    GtReader *reader = has_reader ? gt_reader_begin(display) : NULL;
    gt_reader_stand_in(reader, true);
    sleep(3);
    int until_now = said;
    gt_reader_stand_in(reader, false);
    // All that was said before is heard when this is answered.
    bool is_there = wl_display_roundtrip(display) >= 0;
    printf("%s: %s, and %s\n", how, is_there ? "the window is there" : "the desktop has ended the connection",
           until_now > 700 && heard >= until_now ? "has heard everything" : "hasn't heard everything");
    is_enough = true;
    if (has_other) pthread_join(other, NULL);
    gt_reader_end(reader);
    wl_output_destroy(screen_there);
    wl_registry_destroy(all);
    wl_display_disconnect(display);
    pthread_join(desktop, NULL);
    return 0;
}
