// The clipboard of a Linux desktop. This knows the formats, and chooses between X11 and Wayland, where it works in quite
// different ways.
#include "clipboard.h"
#include <stdlib.h>
#include <string.h>
#include <time.h>

static const struct format HTML = { { "text/html" } };
static const struct format TEXT = { { "UTF8_STRING", "text/plain;charset=utf-8", "text/plain", "STRING", "TEXT" } };
static const struct format MADE_UP = { { "chromium/x-web-custom-data" } };
static const struct format PICTURE = { { "image/png" } };
static const struct format ADDRESSES = { { "text/uri-list" } };
// How GNOME's Files says that it has copied or cut some.
static const struct format FILES = { { "x-special/gnome-copied-files" } };

struct bytes gt_bytes_of(const void *data, size_t size) {
  struct bytes out = { malloc(size ? size : 1), size };
  if (!out.data) return (struct bytes){ 0 };
  if (size) memcpy(out.data, data, size);
  return out;
}
bool gt_bytes_add(struct bytes *to, const void *data, size_t size) {
  uint8_t *more = realloc(to->data, to->size + size + 1);
  if (!more) return false;
  if (size) memcpy(more + to->size, data, size);
  *to = (struct bytes){ more, to->size + size };
  return true;
}

struct copied *gt_copied_keep(struct copied *one) {
  one->users++;
  return one;
}
void gt_copied_free(struct copied *one) {
  if (--one->users > 0) return;
  for (int i = 0; i < one->count; i++) free(one->bytes[i].data);
  free(one);
}
const struct bytes *gt_copied_find(const struct copied *one, const char *name) {
  for (int i = 0; i < one->count; i++)
    for (int n = 0; n < MOST_NAMES && one->formats[i]->names[n]; n++)
      if (strcmp(one->formats[i]->names[n], name) == 0) return &one->bytes[i];
  return NULL;
}
struct bytes gt_copied_as(const struct copied *one, const struct format *format) {
  const struct bytes *found = gt_copied_find(one, format->names[0]);
  return found ? gt_bytes_of(found->data, found->size) : (struct bytes){ 0 };
}

uint64_t gt_now(void) {
  struct timespec now;
  clock_gettime(CLOCK_MONOTONIC, &now);
  return (uint64_t)now.tv_sec * 1000 + (uint64_t)now.tv_nsec / 1000000;
}

// A clipboard of its own, which only a test has, is always one of X11.
static const struct way *way(const char *board) { return !*board && gt_is_on_wayland() ? &GT_WAYLAND : &GT_X11; }
static char *board_of(const uint8_t *name, size_t size) { return size ? strndup((const char *)name, size) : strdup(""); }

// What somebody has copied, in the order in which it was asked for.
enum { MOST_TAKEN = 3 };
struct clip { struct bytes bytes[MOST_TAKEN]; };

void gt_clip_free(uint64_t clip) {
  struct clip *old = (struct clip *)(uintptr_t)clip;
  for (int i = 0; i < MOST_TAKEN; i++) free(old->bytes[i].data);
  free(old);
}
static uint64_t take(const uint8_t *name, size_t size, const struct format *const *formats, int count) {
  char *board = board_of(name, size);
  struct clip *clip = calloc(1, sizeof *clip);
  bool is_there = board && clip && way(board)->read(board, formats, count, clip->bytes);
  free(board);
  if (is_there) return (uint64_t)(uintptr_t)clip;
  if (clip) gt_clip_free((uint64_t)(uintptr_t)clip);
  return 0;
}

// Keeps what is on the clipboard now. Returns 0 when it can't be had.
uint64_t gt_clip_take(const uint8_t *name, size_t size) {
  static const struct format *const WANTED[] = { &HTML, &TEXT, &MADE_UP };
  uint64_t clip = take(name, size, WANTED, 3);
  struct bytes *html = clip ? ((struct clip *)(uintptr_t)clip)->bytes : NULL;
  // LibreOffice ends its HTML with a zero.
  if (html && html->size && !html->data[html->size - 1]) html->size--;
  return clip;
}
// The same for a picture, which is the only format then. Returns 0 when there is none.
uint64_t gt_clip_take_picture(const uint8_t *name, size_t size) {
  static const struct format *const WANTED[] = { &PICTURE };
  uint64_t clip = take(name, size, WANTED, 1);
  if (!clip || ((struct clip *)(uintptr_t)clip)->bytes[0].size) return clip;
  gt_clip_free(clip);
  return 0;
}
// Whether a line of a list is the address of a file. The others can be those of pages.
static bool has_file(struct bytes list) {
  for (size_t at = 0; at + 5 <= list.size; at++)
    if ((at == 0 || list.data[at - 1] == '\n') && memcmp(list.data + at, "file:", 5) == 0) return true;
  return false;
}
// Whether somebody has copied files.
bool gt_clip_has_files(const uint8_t *name, size_t size) {
  static const struct format *const WANTED[] = { &FILES, &ADDRESSES };
  uint64_t clip = take(name, size, WANTED, 2);
  if (!clip) return false;
  const struct bytes *found = ((struct clip *)(uintptr_t)clip)->bytes;
  bool is_so = found[0].data || has_file(found[1]);
  gt_clip_free(clip);
  return is_so;
}
// How long a format is: 0 is HTML, 1 plain text, and 2 what a page has made up.
uint64_t gt_clip_size(uint64_t clip, int32_t format) {
  return format < MOST_TAKEN ? ((struct clip *)(uintptr_t)clip)->bytes[format].size : 0;
}
void gt_clip_copy(uint64_t clip, int32_t format, uint8_t *out, size_t room) {
  size_t size = gt_clip_size(clip, format);
  if (size && size <= room) memcpy(out, ((struct clip *)(uintptr_t)clip)->bytes[format].data, size);
}

static bool add(struct copied *to, const struct format *format, const uint8_t *data, size_t size) {
  struct bytes bytes = gt_bytes_of(data, size);
  if (!bytes.data) return false;
  to->formats[to->count] = format;
  to->bytes[to->count++] = bytes;
  return true;
}
// Copies a text in both formats, or only as plain text when there is no HTML. Returns whether that has worked.
bool gt_clip_put(const uint8_t *name, size_t size, const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size) {
  char *board = board_of(name, size);
  struct copied *what = calloc(1, sizeof *what);
  if (what) what->users = 1;
  bool is_there = board && what && (!html_size || add(what, &HTML, html, html_size)) && add(what, &TEXT, text, text_size);
  is_there = is_there && way(board)->write(board, what);
  if (what && !is_there) gt_copied_free(what);
  free(board);
  return is_there;
}
void gt_clip_drop(const uint8_t *name, size_t size) {
  char *board = board_of(name, size);
  if (board) way(board)->leave(board);
  free(board);
}
