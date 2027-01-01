// Drags something over a window by the messages that programs send each other over X11. Kinds go by their names on a Mac, and
// what becomes of a thing by the numbers there, as in the other tests.
#include "../../linux/x11.h"
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// In packages/host/native/linux/clipboard.c, which gives a text to others under any name.
extern bool gt_clip_put(const uint8_t *name, size_t size, const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size);
enum { MOST_TYPES = 10 };
extern int gt_clip_names(bool has_html, const char *out[MOST_TYPES]);

static char html[256], text[256];
// Another program, the window that something is dragged over, and who stands for that.
static struct side side;
static uint32_t window, proxy;

// The window isn't one of `ui`, which a test doesn't have here, but it is as good as one for everybody else. Nobody sees it.
uint64_t blood_linux_x11_window(void) {
  if (!window && gt_drops_begin(&side)) {
    window = xcb.generate_id(side.c);
    xcb.create_window(side.c, 0, window, side.root, 0, 0, 800, 600, 0, ONLY_INPUT, 0, 0, NULL);
    xcb.flush(side.c);
  }
  return window;
}
float blood_linux_x11_scale(void) { return 2; }

void gt_probe_stay_out(void) {}
// Lets another program drag something by the system's name for its kind. Without a kind, it has nothing after this.
void gt_probe_put(const uint8_t *board, size_t board_size, const uint8_t *kind, size_t kind_size, const uint8_t *what, size_t size) {
  (void)board, (void)board_size;
  if (!kind_size) *html = *text = 0;
  else snprintf(memcmp(kind, "public.html", kind_size < 11 ? kind_size : 11) == 0 ? html : text, sizeof text, "%.*s", (int)size, (const char *)what);
}

static void rest(int ms) { poll(NULL, 0, ms); }
// The window says who stands for it a moment after it has been opened.
static bool find_proxy(void) {
  for (int i = 0; window && i < 300; i++, rest(10)) if ((proxy = gt_drops_number_in(&side, window, side.names[PROXY], A_WINDOW))) return true;
  return false;
}
static void say(int what, uint32_t a, uint32_t b, uint32_t c, uint32_t d) {
  gt_drops_send(&side, proxy, window, side.names[what], (const uint32_t[5]){ side.window, a, b, c, d });
}
static void begin(uint64_t can) {
  static const uint8_t BOARD[] = "XdndSelection";
  const char *names[MOST_TYPES];
  uint32_t types[MOST_TYPES], actions[3];
  size_t count = 0;
  int kinds = gt_clip_names(*html, names);
  gt_drops_numbers(side.c, names, kinds, types);
  if (can & 1) actions[count++] = side.names[COPY];
  if (can & 2) actions[count++] = side.names[LINK];
  if (can & 16) actions[count++] = side.names[MOVE];
  gt_drops_write(&side, side.window, side.names[TYPE_LIST], A_NAME, types, (size_t)kinds);
  gt_drops_write(&side, side.window, side.names[ACTION_LIST], A_NAME, actions, count);
  gt_clip_put(BOARD, sizeof BOARD - 1, (const uint8_t *)html, strlen(html), (const uint8_t *)text, strlen(text));
  say(ENTER, 5u << 24 | 1, types[0], types[1], types[2]);
}
static void say_place(double x, double y) {
  double scale = blood_linux_x11_scale();
  struct cookie asked = xcb.translate_coordinates(side.c, window, side.root, (int16_t)(x * scale), (int16_t)(y * scale));
  struct place_reply *r = xcb.translate_coordinates_reply(side.c, asked, NULL);
  if (r) say(POSITION, 0, (uint32_t)(uint16_t)r->x << 16 | (uint16_t)r->y, 0, side.names[COPY]);
  free(r);
}
// What the next answer says, or that there is none for so many milliseconds.
static uint64_t hear(double patience) {
  for (uint64_t from = gt_drops_now(); gt_drops_now() - from <= (uint64_t)patience;) {
    struct message *m = xcb.poll_for_event(side.c);
    if (!m) {
      rest(2);
      continue;
    }
    struct message got = *m;
    free(m);
    bool is_end = got.type == side.names[FINISHED];
    if (got.data[0] != window || (!is_end && got.type != side.names[STATUS])) continue;
    uint32_t action = got.data[1] & 1 ? got.data[is_end ? 2 : 4] : 0;
    return action == side.names[MOVE] ? 16 : action == side.names[COPY] ? 1 : action ? 2 : 0;
  }
  return 1ull << 32;
}

// What happens to it, as `Step` in probe.blood has it.
enum { STEP_ENTER, STEP_MOVE, STEP_LEAVE, STEP_FALL, STEP_END, STEP_ANSWER };
// Nobody gets an answer at once here. The next one is a step of its own, in which `x` is how long to wait.
uint64_t gt_probe_drag(uint64_t host, uint32_t step, double x, double y, uint64_t can, const uint8_t *board, size_t size, bool is_own) {
  (void)host, (void)board, (void)size, (void)is_own;
  switch (step) {
    case STEP_ENTER:
      if (!find_proxy()) return 0;
      begin(can);
      say_place(x, y);
      return 0;
    case STEP_MOVE: return say_place(x, y), 0;
    case STEP_LEAVE: return say(LEAVE, 0, 0, 0, 0), 0;
    case STEP_FALL: return say(DROPPED, 0, 0, 0, 0), hear(3000);
    case STEP_ANSWER: return hear(x);
  }
  return 0;
}
