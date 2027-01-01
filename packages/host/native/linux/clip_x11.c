// The clipboard over X11. Nothing is kept there: whoever has copied last owns it, and gives it to everybody who asks, for as
// long as that program runs. So this has two connections to the server, besides those of the windows. One gives away what was
// copied here, with a thread that waits for questions, and the other one asks for what this program or another one has. The
// library is loaded when it is first needed, so that a program can be built without its headers, and runs where it is missing.
#include "clipboard.h"
#include <dlfcn.h>
#include <errno.h>
#include <poll.h>
#include <pthread.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

// What is used of xcb.h and xproto.h, as they have been since libxcb 1.0. Windows, and names that the server knows, are
// numbers there.
struct connection;
struct cookie { unsigned number; };
struct screens { const uint32_t *first; int rest, index; };
struct event {
  uint8_t kind, more;
  uint16_t number;
  union {
    struct { uint32_t window, name, time; uint8_t is_gone; } property;
    struct { uint32_t time, owner, board; } lost;
    struct { uint32_t time, owner, asker, board, target, property; } question;
    struct { uint32_t time, asker, board, target, property; } answer;
    struct { uint32_t around, window; } destroyed;
    uint32_t size[7];
  };
};
_Static_assert(sizeof(struct event) == 32, "every event has 32 bytes");
struct number_reply { uint8_t kind, more; uint16_t number; uint32_t length, value; };
struct property_reply { uint8_t kind, format; uint16_t number; uint32_t length, type; };
enum { PROPERTY_CHANGED = 28, CLIPBOARD_LOST = 29, QUESTION = 30, ANSWER = 31, WINDOW_DESTROYED = 17 };
enum { TELL_OF_PROPERTIES = 1 << 22, TELL_OF_END = 1 << 17, EVENTS = 1 << 11, ONLY_INPUT = 2, REPLACE = 0, APPEND = 2, LISTED = 4, COUNTED = 19 };

#define EACH_FUNCTION(f) \
  f(xcb_connect, struct connection *, (const char *, int *)) f(xcb_disconnect, void, (struct connection *)) \
  f(xcb_connection_has_error, int, (struct connection *)) f(xcb_get_file_descriptor, int, (struct connection *)) \
  f(xcb_flush, int, (struct connection *)) f(xcb_generate_id, uint32_t, (struct connection *)) \
  f(xcb_get_setup, const void *, (struct connection *)) f(xcb_setup_roots_iterator, struct screens, (const void *)) \
  f(xcb_poll_for_event, struct event *, (struct connection *)) f(xcb_wait_for_event, struct event *, (struct connection *)) \
  f(xcb_create_window, struct cookie, (struct connection *, uint8_t, uint32_t, uint32_t, int16_t, int16_t, uint16_t, uint16_t, uint16_t, uint16_t, uint32_t, uint32_t, const void *)) \
  f(xcb_change_window_attributes, struct cookie, (struct connection *, uint32_t, uint32_t, const void *)) \
  f(xcb_intern_atom, struct cookie, (struct connection *, uint8_t, uint16_t, const char *)) \
  f(xcb_intern_atom_reply, struct number_reply *, (struct connection *, struct cookie, void **)) \
  f(xcb_set_selection_owner, struct cookie, (struct connection *, uint32_t, uint32_t, uint32_t)) \
  f(xcb_get_selection_owner, struct cookie, (struct connection *, uint32_t)) \
  f(xcb_get_selection_owner_reply, struct number_reply *, (struct connection *, struct cookie, void **)) \
  f(xcb_convert_selection, struct cookie, (struct connection *, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t)) \
  f(xcb_send_event, struct cookie, (struct connection *, uint8_t, uint32_t, uint32_t, const char *)) \
  f(xcb_change_property, struct cookie, (struct connection *, uint8_t, uint32_t, uint32_t, uint32_t, uint8_t, uint32_t, const void *)) \
  f(xcb_get_property, struct cookie, (struct connection *, uint8_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t)) \
  f(xcb_get_property_reply, struct property_reply *, (struct connection *, struct cookie, void **)) \
  f(xcb_get_property_value, void *, (const struct property_reply *)) f(xcb_get_property_value_length, int, (const struct property_reply *))
#define DECLARE(name, result, arguments) static result (*name) arguments;
EACH_FUNCTION(DECLARE)

static bool is_loaded;
static void load(void) {
  void *library = dlopen("libxcb.so.1", RTLD_NOW);
  if (!library) return;
#define LOAD(name, result, arguments) if (!(*(void **)&name = dlsym(library, #name))) return;
  EACH_FUNCTION(LOAD)
  is_loaded = true;
}

// One of the two connections, with a window that is never shown, and what the server calls the names that every program has.
enum { CLIPBOARD, TARGETS, TIMESTAMP, MULTIPLE, INCR, ATOM_PAIR, CLIPBOARD_MANAGER, SAVE_TARGETS, GT_PAGE_CLIPBOARD, ALL_NAMES };
static const char *const NAMES[ALL_NAMES] = {
  "CLIPBOARD", "TARGETS", "TIMESTAMP", "MULTIPLE", "INCR", "ATOM_PAIR", "CLIPBOARD_MANAGER", "SAVE_TARGETS", "GT_PAGE_CLIPBOARD"
};
struct end { struct connection *c; uint32_t window, names[ALL_NAMES]; };
static struct end giving, asking;
static pthread_mutex_t gives = PTHREAD_MUTEX_INITIALIZER, asks = PTHREAD_MUTEX_INITIALIZER;

// The numbers of several names, with only one way to the server and back.
static void numbers_of(struct connection *c, const char *const *names, int count, uint32_t *out) {
  struct cookie asked[ALL_NAMES];
  for (int i = 0; i < count; i++) asked[i] = xcb_intern_atom(c, false, (uint16_t)strlen(names[i]), names[i]);
  for (int i = 0; i < count; i++) {
    struct number_reply *r = xcb_intern_atom_reply(c, asked[i], NULL);
    out[i] = r ? r->value : 0;
    free(r);
  }
}
static uint32_t number_of(struct connection *c, const char *name) {
  uint32_t out;
  numbers_of(c, &name, 1, &out);
  return out;
}
static uint32_t board_of(const struct end *e, const char *name) { return *name ? number_of(e->c, name) : e->names[CLIPBOARD]; }
static uint32_t owner_of(struct connection *c, uint32_t board) {
  struct number_reply *r = xcb_get_selection_owner_reply(c, xcb_get_selection_owner(c, board), NULL);
  uint32_t out = r ? r->value : 0;
  free(r);
  return out;
}
static bool open_end(struct end *e) {
  static pthread_once_t once = PTHREAD_ONCE_INIT;
  pthread_once(&once, load);
  if (!is_loaded) return false;
  if (e->c) return !xcb_connection_has_error(e->c);
  struct connection *c = xcb_connect(NULL, NULL);
  if (xcb_connection_has_error(c)) {
    xcb_disconnect(c);
    return false;
  }
  uint32_t tells = TELL_OF_PROPERTIES;
  e->window = xcb_generate_id(c);
  xcb_create_window(c, 0, e->window, *xcb_setup_roots_iterator(xcb_get_setup(c)).first, 0, 0, 1, 1, 0, ONLY_INPUT, 0, EVENTS, &tells);
  numbers_of(c, NAMES, ALL_NAMES, e->names);
  e->c = c;
  return true;
}
static void close_end(struct end *e) {
  xcb_disconnect(e->c);
  e->c = NULL;
}

// Asking, by whoever has locked `asks`.

// The next thing that the server says, or NULL when it says nothing in time.
static struct event *next_event(uint64_t until) {
  for (;;) {
    struct event *e = xcb_poll_for_event(asking.c);
    uint64_t now = gt_now();
    if (e || now >= until || xcb_connection_has_error(asking.c)) return e;
    struct pollfd server = { .fd = xcb_get_file_descriptor(asking.c), .events = POLLIN };
    if (poll(&server, 1, (int)(until - now)) < 0 && errno != EINTR) return NULL;
  }
}
// Takes what is in the property where answers come, and says which type it has. Nobody has written one when there is no data.
static struct bytes take_answer(uint32_t *type) {
  struct bytes out = { 0 };
  struct cookie asked = xcb_get_property(asking.c, true, asking.window, asking.names[GT_PAGE_CLIPBOARD], 0, 0, UINT32_MAX / 4);
  struct property_reply *r = xcb_get_property_reply(asking.c, asked, NULL);
  *type = r ? r->type : 0;
  if (*type) out = gt_bytes_of(xcb_get_property_value(r), (size_t)xcb_get_property_value_length(r));
  free(r);
  return out;
}
// Waits until something is written there. Returns false when that takes too long.
static bool wait_for_part(void) {
  uint64_t until = gt_now() + PATIENCE;
  for (struct event *e; (e = next_event(until));) {
    bool is_there = (e->kind & 127) == PROPERTY_CHANGED && e->property.name == asking.names[GT_PAGE_CLIPBOARD] && !e->property.is_gone;
    free(e);
    if (is_there) return true;
  }
  return false;
}
// What is long comes in parts, each of them when the one before has been taken. An empty one ends it.
static struct bytes take_parts(void) {
  struct bytes all = gt_bytes_of(NULL, 0);
  uint32_t type;
  while (all.data && wait_for_part()) {
    struct bytes part = take_answer(&type);
    bool is_over = !part.size, is_kept = gt_bytes_add(&all, part.data, part.size);
    free(part.data);
    if (is_over) return all;
    if (!is_kept) break;
  }
  free(all.data);
  close_end(&asking);
  return (struct bytes){ 0 };
}
// Asks whoever owns a board for one format of it. There is no data when they don't have that, or don't answer. `time` is when
// it was dropped, and 0 for a clipboard.
static struct bytes ask(uint32_t board, uint32_t target, uint32_t time) {
  if (!asking.c) return (struct bytes){ 0 };
  xcb_convert_selection(asking.c, asking.window, board, target, asking.names[GT_PAGE_CLIPBOARD], time);
  xcb_flush(asking.c);
  bool is_answered = false, is_there = false;
  uint64_t until = gt_now() + PATIENCE;
  for (struct event *e; !is_answered && (e = next_event(until)); free(e)) {
    is_answered = (e->kind & 127) == ANSWER && e->answer.board == board && e->answer.target == target;
    is_there = is_answered && e->answer.property;
  }
  // An answer that comes later must not be taken for the one to another question.
  if (!is_answered) close_end(&asking);
  if (!is_there) return (struct bytes){ 0 };
  uint32_t type;
  struct bytes out = take_answer(&type);
  if (type != asking.names[INCR]) return out;
  free(out.data);
  return take_parts();
}
// A text by the name STRING has one byte for each letter.
static struct bytes from_latin(struct bytes old) {
  struct bytes out = { old.data ? malloc(old.size * 2 + 1) : NULL, 0 };
  for (size_t i = 0; out.data && i < old.size; i++) {
    if (old.data[i] >= 128) out.data[out.size++] = (uint8_t)(192 | old.data[i] >> 6);
    out.data[out.size++] = old.data[i] < 128 ? old.data[i] : (uint8_t)(128 | (old.data[i] & 63));
  }
  free(old.data);
  return out;
}
static struct bytes ask_for(uint32_t board, uint32_t time, struct bytes offered, const struct format *format) {
  uint32_t numbers[MOST_NAMES];
  int count = 0;
  while (count < MOST_NAMES && format->names[count]) count++;
  numbers_of(asking.c, format->names, count, numbers);
  for (int n = 0; n < count; n++) {
    for (size_t at = 0; at + 4 <= offered.size; at += 4) {
      if (memcmp(offered.data + at, &numbers[n], 4) != 0) continue;
      struct bytes found = ask(board, numbers[n], time);
      return strcmp(format->names[n], "STRING") == 0 ? from_latin(found) : found;
    }
  }
  return (struct bytes){ 0 };
}
static bool read_board(const char *name, const struct format *const *formats, int count, struct bytes *out) {
  pthread_mutex_lock(&asks);
  bool is_there = open_end(&asking);
  if (is_there) {
    uint32_t board = board_of(&asking, name);
    struct bytes offered = ask(board, asking.names[TARGETS], 0);
    for (int i = 0; i < count && asking.c; i++) out[i] = ask_for(board, 0, offered, formats[i]);
    free(offered.data);
    // Somebody who doesn't answer isn't the same as an empty clipboard.
    is_there = asking.c;
  }
  pthread_mutex_unlock(&asks);
  return is_there;
}

bool gt_x11_read_dropped(const void *from, const struct format *const *formats, int count, struct bytes *out) {
  const struct dropped *what = from;
  struct bytes offered = { (uint8_t *)what->types, what->count * sizeof *what->types };
  pthread_mutex_lock(&asks);
  bool is_there = open_end(&asking);
  uint32_t board = is_there ? number_of(asking.c, "XdndSelection") : 0;
  for (int i = 0; i < count && asking.c; i++) out[i] = ask_for(board, what->time, offered, formats[i]);
  is_there = is_there && asking.c;
  pthread_mutex_unlock(&asks);
  return is_there;
}

// Giving, by the thread that waits for questions, and by whoever has locked `gives`.

// A board that somebody has copied something to, until another program does.
struct board { uint32_t name, time; struct copied *now, *next_one; struct board *next; };
static struct board *boards;
static pthread_cond_t is_taken = PTHREAD_COND_INITIALIZER;
// What another program is getting in parts.
struct parcel { uint32_t asker, property, type; struct copied *from; const struct bytes *all; size_t sent; struct parcel *next; };
static struct parcel *parcels;
// How much goes with one request. Every server takes that.
enum { PART = 1 << 17 };

static struct board *find_board(uint32_t name) {
  struct board *b = boards;
  while (b && b->name != name) b = b->next;
  return b;
}
static void write_property(uint32_t window, uint32_t name, uint32_t type, uint8_t bits, const void *data, size_t count) {
  xcb_change_property(giving.c, REPLACE, window, name, type, bits, (uint32_t)count, data);
}
static void listen_to(uint32_t window, uint32_t events) { xcb_change_window_attributes(giving.c, window, EVENTS, &events); }

static void free_parcel(struct parcel **at) {
  struct parcel *old = *at;
  *at = old->next;
  gt_copied_free(old->from);
  free(old);
}
// Sends the next part to a window, which has taken the one before. An empty one says that this was all.
static void send_part(uint32_t window, uint32_t property) {
  struct parcel **at = &parcels;
  while (*at && ((*at)->asker != window || (*at)->property != property)) at = &(*at)->next;
  struct parcel *p = *at;
  if (!p) return;
  size_t rest = p->all->size - p->sent, size = rest < PART ? rest : PART;
  write_property(window, property, p->type, 8, p->all->data + p->sent, size);
  p->sent += size;
  if (size) return;
  free_parcel(at);
  for (p = parcels; p; p = p->next) if (p->asker == window) return;
  listen_to(window, 0);
}
// Forgets what goes to a window that is gone, or to one of its properties when that is asked for something else.
static void drop_parcels(uint32_t window, uint32_t property) {
  for (struct parcel **at = &parcels; *at;)
    if ((*at)->asker == window && (!property || (*at)->property == property)) free_parcel(at); else at = &(*at)->next;
}
static bool give_bytes(struct copied *what, const struct bytes *all, uint32_t asker, uint32_t type, uint32_t property) {
  drop_parcels(asker, property);
  if (all->size <= PART) {
    write_property(asker, property, type, 8, all->data, all->size);
    return true;
  }
  struct parcel *p = calloc(1, sizeof *p);
  if (!p) return false;
  *p = (struct parcel){ asker, property, type, gt_copied_keep(what), all, 0, parcels };
  parcels = p;
  uint32_t size = (uint32_t)all->size;
  listen_to(asker, TELL_OF_PROPERTIES | TELL_OF_END);
  write_property(asker, property, giving.names[INCR], 32, &size, 1);
  return true;
}
// Writes one format into a property of the window that has asked. Returns false when there is none.
static bool give(const struct board *b, uint32_t asker, uint32_t target, uint32_t property) {
  const uint32_t *names = giving.names;
  uint32_t offered[4 + MOST_COPIED * MOST_NAMES] = { names[TARGETS], names[TIMESTAMP], names[MULTIPLE], names[SAVE_TARGETS] };
  size_t count = 4;
  if (target == names[TIMESTAMP]) write_property(asker, property, COUNTED, 32, &b->time, 1);
  for (int i = 0; i < b->now->count; i++) {
    for (int n = 0; n < MOST_NAMES && b->now->numbers[i][n]; n++) {
      if (target == b->now->numbers[i][n]) return give_bytes(b->now, &b->now->bytes[i], asker, target, property);
      offered[count++] = b->now->numbers[i][n];
    }
  }
  if (target == names[TARGETS]) write_property(asker, property, LISTED, 32, offered, count);
  return target == names[TARGETS] || target == names[TIMESTAMP] || target == names[SAVE_TARGETS];
}
// Somebody who wants several formats at once has listed them in a property, each with another one that it goes to. Those that
// aren't there lose their place.
static bool give_several(const struct board *b, uint32_t asker, uint32_t property) {
  struct property_reply *r = xcb_get_property_reply(giving.c, xcb_get_property(giving.c, false, asker, property, 0, 0, 1024), NULL);
  if (!r) return false;
  uint32_t *pairs = xcb_get_property_value(r);
  size_t count = r->format == 32 ? (size_t)xcb_get_property_value_length(r) / 4 : 0;
  for (size_t i = 0; i + 1 < count; i += 2) if (!give(b, asker, pairs[i], pairs[i + 1])) pairs[i + 1] = 0;
  if (count) write_property(asker, property, giving.names[ATOM_PAIR], 32, pairs, count);
  free(r);
  return count > 0;
}
static void answer(const struct event *e) {
  const struct board *b = find_board(e->question.board);
  // Very old programs don't say where they want it.
  uint32_t asker = e->question.asker, target = e->question.target, property = e->question.property ? e->question.property : target;
  bool is_given = b && b->now && (target == giving.names[MULTIPLE] ? give_several(b, asker, property) : give(b, asker, target, property));
  struct event back = { .kind = ANSWER, .answer = { e->question.time, asker, e->question.board, target, is_given ? property : 0 } };
  xcb_send_event(giving.c, false, asker, 0, (const char *)&back);
}
// Owns the boards that somebody has copied to since. The server only believes somebody who says since when, by its own clock.
static void take_boards(uint32_t time) {
  for (struct board *b = boards; b; b = b->next) {
    if (!b->next_one) continue;
    xcb_set_selection_owner(giving.c, giving.window, b->name, time);
    // Another program may have copied something a moment later, and that counts.
    bool is_ours = owner_of(giving.c, b->name) == giving.window;
    struct copied *old = is_ours ? b->now : b->next_one;
    if (is_ours) *b = (struct board){ b->name, time, b->next_one, NULL, b->next };
    b->next_one = NULL;
    if (old) gt_copied_free(old);
  }
  pthread_cond_broadcast(&is_taken);
}
// Another program has copied something. This can be about the time before the last copy here.
static void lose_board(uint32_t name) {
  struct board *b = find_board(name);
  if (!b || !b->now || owner_of(giving.c, name) == giving.window) return;
  gt_copied_free(b->now);
  b->now = NULL;
}
static void *hear(void *nothing) {
  for (struct event *e; (e = xcb_wait_for_event(giving.c)); free(e)) {
    pthread_mutex_lock(&gives);
    switch (e->kind & 127) {
      case PROPERTY_CHANGED:
        if (e->property.window == giving.window) take_boards(e->property.time);
        else if (e->property.is_gone) send_part(e->property.window, e->property.name);
        break;
      case CLIPBOARD_LOST: lose_board(e->lost.board); break;
      case QUESTION: answer(e); break;
      case WINDOW_DESTROYED: drop_parcels(e->destroyed.window, 0); break;
    }
    xcb_flush(giving.c);
    pthread_mutex_unlock(&gives);
  }
  return nothing;
}
static bool start_giving(void) {
  bool has_thread = giving.c;
  pthread_t thread;
  if (!open_end(&giving)) return false;
  if (has_thread) return true;
  if (pthread_create(&thread, NULL, hear, NULL) != 0) {
    close_end(&giving);
    return false;
  }
  pthread_detach(thread);
  return true;
}
static struct board *add_board(uint32_t name) {
  struct board *b = find_board(name);
  if (b || !(b = calloc(1, sizeof *b))) return b;
  *b = (struct board){ .name = name, .next = boards };
  return boards = b;
}
static bool write_board(const char *name, struct copied *what) {
  pthread_mutex_lock(&gives);
  struct board *b = start_giving() ? add_board(board_of(&giving, name)) : NULL;
  bool is_there = false;
  if (b) {
    for (int i = 0; i < what->count; i++) {
      int count = 0;
      while (count < MOST_NAMES && what->formats[i]->names[count]) count++;
      numbers_of(giving.c, what->formats[i]->names, count, what->numbers[i]);
    }
    if (b->next_one) gt_copied_free(b->next_one);
    b->next_one = what;
    // This changes nothing, but the server says at what time it has done that, and the thread goes on from there.
    xcb_change_property(giving.c, APPEND, giving.window, giving.names[GT_PAGE_CLIPBOARD], COUNTED, 32, 0, NULL);
    xcb_flush(giving.c);
    struct timespec until;
    clock_gettime(CLOCK_REALTIME, &until);
    until.tv_sec += PATIENCE / 1000;
    while (b->next_one == what && pthread_cond_timedwait(&is_taken, &gives, &until) == 0) {}
    is_there = b->next_one != what;
    if (!is_there) b->next_one = NULL;
  }
  pthread_mutex_unlock(&gives);
  return is_there;
}

// Before the program ends, the desktop may have another one that keeps what was copied here. It asks for that meanwhile.
static void hand_over(void) {
  pthread_mutex_lock(&gives);
  const struct board *b = giving.c ? find_board(giving.names[CLIPBOARD]) : NULL;
  bool has_copied = b && b->now;
  pthread_mutex_unlock(&gives);
  pthread_mutex_lock(&asks);
  if (has_copied && open_end(&asking) && owner_of(asking.c, asking.names[CLIPBOARD_MANAGER]))
    free(ask(asking.names[CLIPBOARD_MANAGER], asking.names[SAVE_TARGETS], 0).data);
  pthread_mutex_unlock(&asks);
}
// Gives up a board of a test.
static void forget_board(const char *name) {
  pthread_mutex_lock(&gives);
  struct board *b = giving.c ? find_board(number_of(giving.c, name)) : NULL;
  if (b && b->now) {
    xcb_set_selection_owner(giving.c, 0, b->name, b->time);
    xcb_flush(giving.c);
    gt_copied_free(b->now);
    b->now = NULL;
  }
  pthread_mutex_unlock(&gives);
}
static void leave_board(const char *name) { if (*name) forget_board(name); else hand_over(); }

const struct way GT_X11 = { read_board, write_board, leave_board };
