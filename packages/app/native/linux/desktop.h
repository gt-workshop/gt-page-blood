// What settings.c tells desktop.c of the desktop's font and theme. Only its own thread does that.
#pragma once
#include <stdbool.h>

// Looks at what can be known without the portal.
void look_at_desktop(void);
// What the portal says.
void note_font(const char *font);
void note_theme(const char *theme);
void note_dark(bool is_wanted);
// From here on nothing more comes that the first window could wait for.
void end_waiting(void);

// Begins to listen to the portal, for the main thread.
void begin_to_listen(void);
