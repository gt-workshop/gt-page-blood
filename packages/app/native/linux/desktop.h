// What settings.c tells of the desktop's font and theme, see desktop.c. None of it is for the main thread.
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

void look_at_x11(void);
void note_font(const char *font);
void note_theme(const char *theme);
void note_dark(bool is_wanted);
