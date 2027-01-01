// See wayland.c.
#pragma once
#include "../shared/news.h"

// Hears what is dragged over the window from now on. NULL where the desktop can't do that.
struct drops *gt_drops_hear_wayland(void);
void gt_drops_leave_wayland(struct drops *d);
