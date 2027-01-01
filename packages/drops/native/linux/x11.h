// What both halves of dragging over X11 need: `x11_in.c` for what comes over the window, and `x11_out.c` for what leaves it.
// Programs send each other messages for that, which are written down at https://freedesktop.org/wiki/Specifications/XDND. Each
// half has a connection and a thread of its own, because `ui` knows nothing of these messages. The library is loaded when it
// is first needed, so that a program can be built without its headers, and runs where it is missing.
#pragma once
#include "../shared/news.h"
#include "../shared/picture.h"

// What is used of xcb.h and xproto.h, as they have been since libxcb 1.0. Windows, and names that the server knows, are
// numbers there.
struct connection;
struct cookie { unsigned number; };
struct screens { const uint32_t *first; int rest, index; };
struct message { uint8_t kind, format; uint16_t number; uint32_t window, type, data[5]; };
_Static_assert(sizeof(struct message) == 32, "every event has 32 bytes");
struct number_reply { uint8_t kind, more; uint16_t number; uint32_t length, value; };
struct property_reply { uint8_t kind, format; uint16_t number; uint32_t length, type; };
struct place_reply { uint8_t kind, more; uint16_t number; uint32_t length, child; int16_t x, y; };
struct pointer_reply { uint8_t kind, more; uint16_t number; uint32_t length, root, child; int16_t x, y, window_x, window_y; uint16_t held; };
struct keys_reply { uint8_t kind, more; uint16_t number; uint32_t length; uint8_t is_down[32]; };
enum { MESSAGE = 33, ONLY_INPUT = 2, REPLACE = 0, A_NAME = 4, A_WINDOW = 33, BUTTON = 1 << 8 };

#define EACH_FUNCTION(f) \
  f(connect, struct connection *, (const char *, int *)) f(disconnect, void, (struct connection *)) \
  f(connection_has_error, int, (struct connection *)) f(get_file_descriptor, int, (struct connection *)) \
  f(flush, int, (struct connection *)) f(generate_id, uint32_t, (struct connection *)) \
  f(get_setup, const void *, (struct connection *)) f(setup_roots_iterator, struct screens, (const void *)) \
  f(poll_for_event, struct message *, (struct connection *)) f(wait_for_event, struct message *, (struct connection *)) \
  f(create_window, struct cookie, (struct connection *, uint8_t, uint32_t, uint32_t, int16_t, int16_t, uint16_t, uint16_t, uint16_t, uint16_t, uint32_t, uint32_t, const void *)) \
  f(intern_atom, struct cookie, (struct connection *, uint8_t, uint16_t, const char *)) \
  f(intern_atom_reply, struct number_reply *, (struct connection *, struct cookie, void **)) \
  f(send_event, struct cookie, (struct connection *, uint8_t, uint32_t, uint32_t, const char *)) \
  f(change_property, struct cookie, (struct connection *, uint8_t, uint32_t, uint32_t, uint32_t, uint8_t, uint32_t, const void *)) \
  f(delete_property, struct cookie, (struct connection *, uint32_t, uint32_t)) \
  f(get_property, struct cookie, (struct connection *, uint8_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t)) \
  f(get_property_reply, struct property_reply *, (struct connection *, struct cookie, void **)) \
  f(get_property_value, void *, (const struct property_reply *)) f(get_property_value_length, int, (const struct property_reply *)) \
  f(translate_coordinates, struct cookie, (struct connection *, uint32_t, uint32_t, int16_t, int16_t)) \
  f(translate_coordinates_reply, struct place_reply *, (struct connection *, struct cookie, void **)) \
  f(query_pointer, struct cookie, (struct connection *, uint32_t)) \
  f(query_pointer_reply, struct pointer_reply *, (struct connection *, struct cookie, void **)) \
  f(query_keymap, struct cookie, (struct connection *)) \
  f(query_keymap_reply, struct keys_reply *, (struct connection *, struct cookie, void **)) \
  f(get_selection_owner, struct cookie, (struct connection *, uint32_t)) \
  f(get_selection_owner_reply, struct number_reply *, (struct connection *, struct cookie, void **)) \
  f(create_colormap, struct cookie, (struct connection *, uint8_t, uint32_t, uint32_t, uint32_t)) \
  f(create_pixmap, struct cookie, (struct connection *, uint8_t, uint32_t, uint32_t, uint16_t, uint16_t)) \
  f(create_gc, struct cookie, (struct connection *, uint32_t, uint32_t, uint32_t, const void *)) \
  f(put_image, struct cookie, (struct connection *, uint8_t, uint32_t, uint32_t, uint16_t, uint16_t, int16_t, int16_t, uint8_t, uint8_t, uint32_t, const uint8_t *)) \
  f(map_window, struct cookie, (struct connection *, uint32_t)) f(configure_window, struct cookie, (struct connection *, uint32_t, uint16_t, const void *))
#define DECLARE(name, result, arguments) result (*name) arguments;
extern struct library { EACH_FUNCTION(DECLARE) } gt_drops_xcb;
#define xcb gt_drops_xcb

// What programs call the messages and the properties.
enum { AWARE, PROXY, ENTER, POSITION, STATUS, LEAVE, DROPPED, FINISHED, TYPE_LIST, ACTION_LIST, COPY, MOVE, LINK, CLOSED, ALL_NAMES };
// A connection with a window that is never shown.
struct side { struct connection *c; uint32_t window, root, names[ALL_NAMES]; };
bool gt_drops_begin(struct side *s);
void gt_drops_end(struct side *s);
// The numbers of several names, with only one way to the server and back.
void gt_drops_numbers(struct connection *c, const char *const *names, int count, uint32_t *out);
// The first of the numbers in a property, or 0.
uint32_t gt_drops_number_in(const struct side *s, uint32_t window, uint32_t property, uint32_t type);
void gt_drops_write(const struct side *s, uint32_t window, uint32_t property, uint32_t type, const uint32_t *numbers, size_t count);
// Sends a message that is about a window, which another one may stand for.
void gt_drops_send(const struct side *s, uint32_t to, uint32_t about, uint32_t type, const uint32_t data[5]);
// Where the pointer is on the screen, and what is held.
bool gt_drops_pointer(const struct side *s, int *x, int *y, uint16_t *held);
uint64_t gt_drops_now(void);

// Hears what is dragged over a window from now on, until nobody holds that any more. `scale` is how many pixels are a point.
struct drops *gt_drops_hear_x11(uint32_t window, double scale);
void gt_drops_leave_x11(struct drops *d);
void gt_drops_hold_x11(struct drops *d);
void gt_drops_release_x11(struct drops *d);
// Drags a text from now on, until somebody lets go of it. False when it can't begin. What follows the pointer then is a picture,
// if it has pixels. They belong to this when that has worked.
bool gt_drops_drag_x11(struct drops *d, const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size, struct picture picture);
// A window with a picture, for a pointer that is there, or 0 where that can't be. It goes with the connection.
uint32_t gt_drops_show_x11(const struct side *s, const struct picture *p, int x, int y);
// The pointer is somewhere else.
void gt_drops_shift_x11(const struct side *s, const struct picture *p, uint32_t window, int x, int y);
// The window that something is dragged from right now, if that is done here, or 0.
extern _Atomic uint32_t gt_drops_own;
