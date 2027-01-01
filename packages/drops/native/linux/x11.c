// See x11.h.
#include "x11.h"
#include <dlfcn.h>
#include <pthread.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

struct library gt_drops_xcb;
static bool is_loaded;
static void load(void) {
  void *library = dlopen("libxcb.so.1", RTLD_NOW);
  if (!library) return;
#define LOAD(name, result, arguments) if (!(*(void **)&xcb.name = dlsym(library, "xcb_" #name))) return;
  EACH_FUNCTION(LOAD)
  is_loaded = true;
}

uint64_t gt_drops_now(void) {
  struct timespec now;
  clock_gettime(CLOCK_MONOTONIC, &now);
  return (uint64_t)now.tv_sec * 1000 + (uint64_t)now.tv_nsec / 1000000;
}
void gt_drops_numbers(struct connection *c, const char *const *names, int count, uint32_t *out) {
  enum { MOST = 32 };
  struct cookie asked[MOST];
  for (int i = 0; i < count && i < MOST; i++) asked[i] = xcb.intern_atom(c, false, (uint16_t)strlen(names[i]), names[i]);
  for (int i = 0; i < count && i < MOST; i++) {
    struct number_reply *r = xcb.intern_atom_reply(c, asked[i], NULL);
    out[i] = r ? r->value : 0;
    free(r);
  }
}
bool gt_drops_begin(struct side *s) {
  static const char *const NAMES[ALL_NAMES] = {
    "XdndAware", "XdndProxy", "XdndEnter", "XdndPosition", "XdndStatus", "XdndLeave", "XdndDrop", "XdndFinished", "XdndTypeList", "XdndActionList",
    "XdndActionCopy", "XdndActionMove", "XdndActionLink", "GT_PAGE_CLOSED"
  };
  static pthread_once_t once = PTHREAD_ONCE_INIT;
  pthread_once(&once, load);
  if (!is_loaded) return false;
  s->c = xcb.connect(NULL, NULL);
  if (xcb.connection_has_error(s->c)) {
    gt_drops_end(s);
    return false;
  }
  s->root = *xcb.setup_roots_iterator(xcb.get_setup(s->c)).first;
  s->window = xcb.generate_id(s->c);
  xcb.create_window(s->c, 0, s->window, s->root, 0, 0, 1, 1, 0, ONLY_INPUT, 0, 0, NULL);
  gt_drops_numbers(s->c, NAMES, ALL_NAMES, s->names);
  return true;
}
void gt_drops_end(struct side *s) {
  xcb.disconnect(s->c);
  s->c = NULL;
}
uint32_t gt_drops_number_in(const struct side *s, uint32_t window, uint32_t property, uint32_t type) {
  struct property_reply *r = xcb.get_property_reply(s->c, xcb.get_property(s->c, false, window, property, type, 0, 1), NULL);
  uint32_t out = r && r->format == 32 && xcb.get_property_value_length(r) >= 4 ? *(uint32_t *)xcb.get_property_value(r) : 0;
  free(r);
  return out;
}
void gt_drops_write(const struct side *s, uint32_t window, uint32_t property, uint32_t type, const uint32_t *numbers, size_t count) {
  xcb.change_property(s->c, REPLACE, window, property, type, 32, (uint32_t)count, numbers);
}
void gt_drops_send(const struct side *s, uint32_t to, uint32_t about, uint32_t type, const uint32_t data[5]) {
  struct message m = { .kind = MESSAGE, .format = 32, .window = about, .type = type };
  memcpy(m.data, data, sizeof m.data);
  xcb.send_event(s->c, false, to, 0, (const char *)&m);
  xcb.flush(s->c);
}
bool gt_drops_pointer(const struct side *s, int *x, int *y, uint16_t *held) {
  struct pointer_reply *r = xcb.query_pointer_reply(s->c, xcb.query_pointer(s->c, s->root), NULL);
  if (!r) return false;
  *x = r->x;
  *y = r->y;
  *held = r->held;
  free(r);
  return true;
}
