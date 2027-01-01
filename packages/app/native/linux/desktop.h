// What these files have for each other.
#pragma once
#include <stdbool.h>

// From here to end_waiting, settings.c tells desktop.c of the desktop's font, its theme and its screen. Only its own thread does
// that.

// Looks at what can be known without the portal.
void look_at_desktop(void);
// What the portal says.
void note_font(const char *font);
void note_theme(const char *theme);
// How letters get smooth edges, and in which order the screen has its stripes of red, green and blue. One of them is NULL.
void note_edges(const char *edges, const char *order);
void note_dark(bool is_wanted);
// From here on nothing more comes that the first window could wait for.
void end_waiting(void);

// Begins to listen to the portal, for the main thread.
void begin_to_listen(void);
// Lets the app end by itself when the system wants it to. See session.c.
void take_signals(void);
