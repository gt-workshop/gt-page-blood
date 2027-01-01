// What the clients of all systems share.
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

struct text { char *bytes; size_t size, room; };
static void *kept(void *memory) { return memory ? memory : (abort(), NULL); }
static void add(struct text *t, const void *bytes, size_t size) {
  // One byte more is always 0, for those who read it as a string.
  if (t->size + size >= t->room) t->bytes = kept(realloc(t->bytes, t->room = (t->size + size + 1) * 2));
  if (size) memcpy(t->bytes + t->size, bytes, size);
  t->bytes[t->size += size] = 0;
}
// Cuts off what comes before this character, and moves on behind it.
static char *cut(char **rest, char end) {
  char *start = *rest, *at = strchr(start, end);
  *rest = at ? at + 1 : start + strlen(start);
  if (at) *at = 0;
  return start;
}

// These numbers are in `line.blood` too: how far a request is, the parts of its answer, and how it is asked.
enum step { WAITING, WHOLE, TOO_LONG, STRANGER, BROKEN };
enum part { HEAD, BODY, PROBLEM };
enum { EAGER = 1, STRAIGHT = 2 };
enum { MOST_HEAD = 256 << 10 };

// Whether an address is in a list with spaces between.
static bool is_among(const char *address, const char *list) {
  size_t size = strlen(address);
  for (const char *at = list; size && (at = strstr(at, address)); at += size)
    if ((at == list || at[-1] == ' ') && (at[size] == ' ' || !at[size])) return true;
  return false;
}
// What could happen twice is never sent twice.
static bool is_once(const char *method) { return !strcmp(method, "POST") || !strcmp(method, "PATCH"); }
