// What panels.c and chooser.c share: what a panel is asked, and what comes of it.
#pragma once
#include <stdatomic.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// What `how` adds up, as `system.blood` says.
enum { SAVE = 1, MANY = 2, FOR_FIELD = 4 };

// A text that says nothing is empty. `endings` has one in each line, and `name` is the name of their kind or the one to save as.
struct choice {
  uint32_t how;
  char window[144], *title, *name, *endings, *folder;
};
// What somebody has chosen: paths, each with a zero byte at its end.
struct paths {
  char *bytes;
  size_t size;
};
bool gt_add_bytes(struct paths *all, const char *more, size_t size);

// Shows GTK's own panel and waits until it has closed. `line` says how to end it before that, and whoever asks closes it at the end.
void gt_choose(const struct choice *c, atomic_int *line, const atomic_bool *is_over, struct paths *out);
void gt_end_choice(const atomic_int *line);
