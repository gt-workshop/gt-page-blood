// What has happened to things that are dragged over a window or out of it, until the program asks for it. Windows and Linux
// share this. The system wants to know at every move whether it could be dropped there. Where it waits for that, it gets the
// last answer that the program has thought of, and the program hears of the move a moment later.
#pragma once
#include <stdatomic.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// As link.blood has them. The keys go by the numbers of a Mac.
enum { NOTHING, OVER, AWAY, DROP, END };
#define HELD_SHIFT (1u << 17)
#define HELD_CONTROL (1u << 18)
#define HELD_ALT (1u << 19)
#define HELD_META (1u << 20)

struct news { uint32_t kind; double x, y; uint64_t keys, clip; };
// The first thing of whatever a system keeps for a window. Other threads can tell it something too.
struct drops {
  atomic_flag is_busy;
  struct news *news;
  size_t count, room;
  // What the program was told last, as long as something is over the window.
  bool is_over;
  struct news last;
  // Where something can be dropped.
  double x, y, width, height;
  // For a system that has time for the right answer: the program calls this from its own thread once it has thought of the
  // last place that it was told, and when it thinks otherwise later, because the page has scrolled.
  void (*answer)(struct drops *d, bool can_drop);
  bool is_heard, could_drop;
};

// Something is over the window, in the system's points from its top left corner. Whether the program hears of that, and so has
// an answer later. It doesn't when nothing has moved.
bool gt_drops_over(struct drops *d, double x, double y, uint64_t keys);
// Whether it can be dropped where it is, as far as the program has thought of that.
bool gt_drops_can_fall(struct drops *d);
// It has left the window.
void gt_drops_away(struct drops *d);
// Somebody lets go of it. `clip` is what another program gives, and 0 for what comes from the window itself.
void gt_drops_fell(struct drops *d, double x, double y, uint64_t keys, uint64_t clip);
// What comes from the window isn't dragged any more.
void gt_drops_ended(struct drops *d);
// Nobody asks any more.
void gt_drops_forget(struct drops *d);
