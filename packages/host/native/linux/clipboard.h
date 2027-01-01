// What the clipboard over X11 (`clip_x11.c`) and the one over Wayland (`clip_wayland.c`) have in common.
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// Bytes that belong to whoever has them. `data` is NULL when there are none at all, and not when they are only empty.
struct bytes { uint8_t *data; size_t size; };
struct bytes gt_bytes_of(const void *data, size_t size);
// Adds more at the end. Without memory for that, nothing changes, and it returns false.
bool gt_bytes_add(struct bytes *to, const void *data, size_t size);

// A format, by all the names that programs give it, from the best one to the last.
enum { MOST_NAMES = 5 };
struct format { const char *names[MOST_NAMES]; };

// What this program has copied. The clipboard keeps it, and so does everybody who is giving it to another program just then.
enum { MOST_COPIED = 2 };
struct copied {
  _Atomic int users;
  int count;
  const struct format *formats[MOST_COPIED];
  struct bytes bytes[MOST_COPIED];
  // What the X server calls each name of them.
  uint32_t numbers[MOST_COPIED][MOST_NAMES];
};
struct copied *gt_copied_keep(struct copied *one);
void gt_copied_free(struct copied *one);
// What it is under a name, or NULL.
const struct bytes *gt_copied_find(const struct copied *one, const char *name);
// A copy of it in one of the formats.
struct bytes gt_copied_as(const struct copied *one, const struct format *format);

// How long another program may keep quiet before this gives up, in milliseconds.
enum { PATIENCE = 5000 };
uint64_t gt_now(void);

// One of the two ways. `board` is the name of a clipboard that only a test has, and empty for the one of the desktop.
struct way {
  // Gets what is there in each of these formats, and nothing for the others. False when there is no clipboard.
  bool (*read)(const char *board, const struct format *const *formats, int count, struct bytes *out);
  // Copies something, which belongs to the clipboard when that has worked.
  bool (*write)(const char *board, struct copied *what);
  // Comes before the program ends.
  void (*leave)(const char *board);
};
extern const struct way GT_X11, GT_WAYLAND;

// What another program drops, in the formats of a page: `read` gets them from there. 0 when that doesn't work.
typedef bool reader(const void *from, const struct format *const *formats, int count, struct bytes *out);
uint64_t gt_clip_take_dropped(reader *read, const void *from);
// That of X11. Whoever drags something says at once what it can be, by the numbers of the server, and some of them only give it
// to somebody who knows when it was dropped.
struct dropped { const uint32_t *types; size_t count; uint32_t time; };
reader gt_x11_read_dropped;
// Who hears of what is dragged over a window of Wayland, with places in points from its top left corner, and the keys that are
// held as `ui` has them. `clip` is what gt_clip_take_dropped gives, or 0 for what comes from this program.
struct drag_listener {
  void (*over)(void *with, double x, double y, uint32_t held);
  void (*away)(void *with);
  void (*fell)(void *with, double x, double y, uint32_t held, uint64_t clip);
  // What comes from here isn't dragged any more.
  void (*end)(void *with);
};
// What follows the pointer meanwhile: so many pixels, with blue first, and colors that are as dark as they are thin. The pointer
// stays at this place of it, and `scale` of them are a point.
struct picture { const uint32_t *pixels; int32_t across, down, scale, x, y; };
// Lets the desktop move something, which belongs to it when that has worked. `picture` is NULL when nothing follows the pointer.
bool gt_wayland_drag(struct copied *what, const struct picture *picture);
// Whether a window of this program is shown over Wayland.
bool gt_is_on_wayland(void);
