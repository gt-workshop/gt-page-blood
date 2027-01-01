// Plays films with GStreamer, which most desktops have for their own programs. It is loaded when somebody plays the first
// film, and without it nobody can. It reads, decodes and sounds in threads of its own. Only the main thread asks here, and all
// times are in seconds.
#include <dlfcn.h>
#include <math.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

// What is used of GStreamer 1 and of GObject, as their headers have it.
enum { IS_NOTHING = 1, IS_PAUSED = 3, IS_PLAYING = 4 };
enum { IN_TIME = 3, FLUSH_AND_ACCURATE = 1 | 2, TO_THE_END = 0, FROM_HERE = 1, TO_READ = 1 };
enum { HAS_VIDEO = 1, HAS_SOUND = 2, MAKES_WHOLE_PICTURES = 0x200, AS_IT_WAS_FILMED = 8 };
enum { ENDS = 1, FAILS = 2, SAYS = 1 << 4, FILLS = 1 << 5, LOST_ITS_CLOCK = 1 << 10, OF_A_PART = 1 << 15, IS_THERE = 1 << 21 };
// The programs that were compiled for it read these by themselves, so they stay as they are.
struct own { size_t kind; int uses, lock; unsigned flags; void *calls[3]; unsigned count; void *more; };
struct message { struct own own; unsigned kind; uint64_t time; void *from; };
struct bytes { void *memory; int flags; uint8_t *data; size_t size, room; void *own[4], *later[4]; };
#define EACH_FUNCTION(f) \
  f(gst_init_check, int, (int *, char ***, void **)) f(g_set_application_name, void, (const char *)) \
  f(gst_element_factory_make, void *, (const char *, const char *)) \
  f(gst_parse_bin_from_description, void *, (const char *, int, void **)) f(gst_bin_get_by_name, void *, (void *, const char *)) \
  f(gst_element_set_state, int, (void *, int)) f(gst_element_get_bus, void *, (void *)) f(gst_object_unref, void, (void *)) \
  f(gst_element_seek, int, (void *, double, int, int, int, int64_t, int, int64_t)) \
  f(gst_element_query_position, int, (void *, int, int64_t *)) f(gst_element_query_duration, int, (void *, int, int64_t *)) \
  f(gst_bus_pop, struct message *, (void *)) f(gst_message_parse_buffering, void, (struct message *, int *)) \
  f(gst_message_parse_tag, void, (struct message *, void **)) f(gst_tag_list_get_tag_size, unsigned, (void *, const char *)) \
  f(gst_message_get_structure, const void *, (struct message *)) f(gst_structure_has_name, int, (const void *, const char *)) \
  f(gst_structure_to_string, char *, (const void *)) f(gst_structure_get_int, int, (const void *, const char *, int *)) \
  f(gst_caps_from_string, void *, (const char *)) f(gst_caps_get_structure, const void *, (void *, unsigned)) \
  f(gst_sample_get_caps, void *, (void *)) f(gst_sample_get_buffer, void *, (void *)) f(gst_mini_object_unref, void, (void *)) \
  f(gst_buffer_map, int, (void *, struct bytes *, int)) f(gst_buffer_unmap, void, (void *, struct bytes *)) \
  f(gst_filename_to_uri, char *, (const char *, void **)) f(g_free, void, (void *)) \
  f(g_object_set, void, (void *, const char *, ...)) f(g_object_get, void, (void *, const char *, ...)) \
  f(g_signal_emit_by_name, void, (void *, const char *, ...))
#define DECLARE(name, result, arguments) static result (*name) arguments;
EACH_FUNCTION(DECLARE)

// The first time on a computer it looks through all its parts, which can take seconds.
static atomic_int stage;
enum { NOT_ASKED, BEGINS, IS_HERE, IS_NOT_HERE };
static void *begin(void *nothing) {
  // The desktop shows that beside how loud it is.
  g_set_application_name("GT Page");
  atomic_store(&stage, gst_init_check(NULL, NULL, NULL) ? IS_HERE : IS_NOT_HERE);
  return nothing;
}
static bool is_loaded(void) {
  if (atomic_load(&stage)) return atomic_load(&stage) != IS_NOT_HERE;
  atomic_store(&stage, IS_NOT_HERE);
  // GStreamer can bring `libunwind` along, which has the same functions for exceptions in C++ as this library. The program ends when
  // a part of it throws one with the first and goes on with the second, so all of them find this one before.
  dlopen("libgcc_s.so.1", RTLD_NOW | RTLD_GLOBAL);
  void *library = dlopen("libgstreamer-1.0.so.0", RTLD_NOW);
  if (!library) return false;
#define LOAD(name, result, arguments) if (!(*(void **)&name = dlsym(library, #name))) return false;
  EACH_FUNCTION(LOAD)
  atomic_store(&stage, BEGINS);
  pthread_t thread;
  if (pthread_create(&thread, NULL, begin, NULL)) begin(NULL);
  else pthread_detach(thread);
  return true;
}

struct film {
  struct film *next;
  uint64_t number;
  char *address;
  // All of it, its messages, the part that gives the pictures and the one that makes it louder.
  void *player, *bus, *pictures, *loudness;
  // The picture that it gave last, and whether somebody has taken it.
  void *picture;
  bool is_taken, is_silent;
  int width, height;
  double speed, time, duration;
  bool runs, is_first_there, is_turned, has_begun_again, is_told, is_empty, is_waiting, is_over, is_broken, has_failed;
  // Where it goes next, and when to say that it is there, or 0. On the way it can show other parts.
  double goal, there_at, ready_at;
  bool is_on_the_way, has_shown_some;
};
static struct film *films;
static uint64_t last_film;

// How long its length may be unknown, and how long the picture after a movement can take. Then it goes on without.
static const double FIRST_PATIENCE = 2, PATIENCE = 0.5;
static const double SECOND = 1e9;

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return (double)t.tv_sec + (double)t.tv_nsec / 1e9;
}
static struct film *film_of(uint64_t number) {
  for (struct film *f = films; f; f = f->next) if (f->number == number) return f;
  return NULL;
}

// Puts a player together as soon as GStreamer is there. It makes each picture from what the film has, and keeps the newest.
static void make(struct film *f) {
  char *own = f->address[0] == '/' ? gst_filename_to_uri(f->address, NULL) : NULL;
  f->player = gst_element_factory_make("playbin", NULL);
  f->pictures = gst_element_factory_make("appsink", NULL);
  // The voices in a film that runs faster stay as high as they are, if there is a part for that.
  void *sound = gst_parse_bin_from_description("scaletempo ! audioconvert ! volume name=loudness", 1, NULL);
  if (!sound) sound = gst_parse_bin_from_description("volume name=loudness", 1, NULL);
  if (!f->player || !f->pictures || !sound) {
    // GStreamer is there without some of its parts.
    if (f->pictures) gst_object_unref(f->pictures);
    if (sound) gst_object_unref(sound);
    g_free(own);
    f->pictures = NULL;
    f->is_broken = true;
    return;
  }
  f->loudness = gst_bin_get_by_name(sound, "loudness");
  f->bus = gst_element_get_bus(f->player);
  void *kind = gst_caps_from_string("video/x-raw,format=RGBA,pixel-aspect-ratio=1/1");
  g_object_set(f->pictures, "caps", kind, "max-buffers", 1u, "drop", 1, "enable-last-sample", 0, NULL);
  gst_mini_object_unref(kind);
  g_object_set(f->player, "uri", own ? own : f->address, "video-sink", f->pictures, "audio-filter", sound, NULL);
  g_object_set(f->player, "flags", HAS_VIDEO | HAS_SOUND | MAKES_WHOLE_PICTURES, NULL);
  g_free(own);
  // Many telephones film on their side, and only say so.
  void *turned = gst_element_factory_make("videoflip", NULL);
  if (turned) g_object_set(turned, "video-direction", AS_IT_WAS_FILMED, NULL);
  if (turned) g_object_set(f->player, "video-filter", turned, NULL);
  void *nobody = f->is_silent ? gst_element_factory_make("fakesink", NULL) : NULL;
  if (nobody) g_object_set(nobody, "sync", 1, NULL);
  if (nobody) g_object_set(f->player, "audio-sink", nobody, NULL);
  if (!gst_element_set_state(f->player, IS_PAUSED)) f->is_broken = true;
}
static void forget(struct film *f) {
  if (f->player) gst_element_set_state(f->player, IS_NOTHING);
  if (f->picture) gst_mini_object_unref(f->picture);
  if (f->loudness) gst_object_unref(f->loudness);
  if (f->bus) gst_object_unref(f->bus);
  if (f->player) gst_object_unref(f->player);
  free(f->address);
  free(f);
}

uint64_t gt_videos_open(const uint8_t *address, size_t size, uint32_t is_silent) {
  struct film *f = size && is_loaded() ? calloc(1, sizeof *f) : NULL;
  if (!f) return 0;
  f->address = strndup((const char *)address, size);
  if (!f->address) return free(f), 0;
  f->is_silent = is_silent;
  f->speed = 1;
  f->goal = NAN;
  f->number = ++last_film;
  f->next = films;
  films = f;
  return f->number;
}
void gt_videos_close(uint64_t number) {
  for (struct film **at = &films; *at; at = &(*at)->next) {
    struct film *f = *at;
    if (f->number != number) continue;
    *at = f->next;
    return forget(f);
  }
}

// While it waits for more of the film, somebody else has to stop it.
static void run(struct film *f) { gst_element_set_state(f->player, f->runs && !f->is_empty ? IS_PLAYING : IS_PAUSED); }
static double time_of(struct film *f) {
  int64_t at = 0;
  return f->is_over ? f->duration : gst_element_query_position(f->player, IN_TIME, &at) ? (double)at / SECOND : f->time;
}
// Goes to one place after the other. Somebody who pulls the line of a film wants more of them than it can show.
static void go_on(struct film *f) {
  if (f->is_on_the_way || isnan(f->goal)) return;
  // Nothing is shown at the very end, and the last picture ends there.
  double to = fmax(0, fmin(f->goal, f->duration - 0.001));
  f->goal = NAN;
  f->has_shown_some = f->is_over = false;
  int64_t from = (int64_t)(to * SECOND);
  f->is_on_the_way = gst_element_seek(f->player, f->speed, IN_TIME, FLUSH_AND_ACCURATE, FROM_HERE, from, TO_THE_END, -1);
  if (!f->is_on_the_way) f->there_at = now();
}
enum { PLAY, PAUSE, SEEK, VOLUME, SPEED, LAND };
void gt_videos_tell(uint64_t number, uint32_t wish, double amount) {
  struct film *f = film_of(number);
  if (!f || !f->is_told) return;
  switch (wish) {
    case PLAY: f->runs = true; run(f); break;
    case PAUSE: f->runs = false; run(f); break;
    case SEEK: f->goal = amount; go_on(f); break;
    case VOLUME: g_object_set(f->loudness, "volume", amount, NULL); break;
    case SPEED:
      // It has one from each place to the end.
      if (isnan(f->goal)) f->goal = time_of(f);
      f->speed = amount;
      go_on(f);
      break;
    case LAND: break;
  }
}
// Only a Mac has a window in which one floats.
void gt_videos_float(uint64_t film, double x, double y, double width, double height) {
  (void)film, (void)x, (void)y, (void)width, (void)height;
}

// Whether it says that nobody can decode the pictures or the sound. It would go on without them, which the original never does.
static bool lacks(struct message *m) {
  const void *said = gst_message_get_structure(m);
  if (!said || !gst_structure_has_name(said, "missing-plugin")) return false;
  char *text = gst_structure_to_string(said);
  bool is_needed = text && (strstr(text, "video/") || strstr(text, "audio/"));
  g_free(text);
  return is_needed;
}
// Whether it says how somebody held the camera.
static bool is_about_its_side(struct message *m) {
  void *said = NULL;
  gst_message_parse_tag(m, &said);
  bool is = said && gst_tag_list_get_tag_size(said, "image-orientation");
  if (said) gst_mini_object_unref(said);
  return is;
}
static void hear(struct film *f) {
  for (struct message *m; (m = gst_bus_pop(f->bus)); gst_mini_object_unref(m)) {
    int part = 100;
    switch (m->kind) {
      case ENDS: f->is_over = true; break;
      case FAILS: f->is_broken = true; break;
      case OF_A_PART: if (lacks(m)) f->is_broken = true; break;
      case SAYS: if (is_about_its_side(m)) f->is_turned = true; break;
      case IS_THERE:
        if (f->is_on_the_way) f->there_at = f->has_shown_some ? now() : now() + PATIENCE;
        f->is_first_there = true;
        f->is_on_the_way = false;
        break;
      case FILLS:
        gst_message_parse_buffering(m, &part);
        f->is_empty = part < 100;
        if (f->is_told) run(f);
        break;
      case LOST_ITS_CLOCK:
        if (f->runs) { gst_element_set_state(f->player, IS_PAUSED); run(f); }
        break;
      default: break;
    }
  }
}

// The next picture, if there is one. While it stands still there is one for each place, and while it runs they come in time.
// Whoever asks for the second kind takes away the first.
static bool has_next(struct film *f) {
  void *next = NULL;
  g_signal_emit_by_name(f->pictures, "try-pull-preroll", (uint64_t)0, &next);
  if (!next) g_signal_emit_by_name(f->pictures, "try-pull-sample", (uint64_t)0, &next);
  if (!next) return false;
  if (f->picture) gst_mini_object_unref(f->picture);
  f->picture = next;
  f->is_taken = false;
  const void *about = gst_caps_get_structure(gst_sample_get_caps(next), 0);
  gst_structure_get_int(about, "width", &f->width);
  gst_structure_get_int(about, "height", &f->height);
  return true;
}
// Whether everything is known that somebody has to know before a film can run.
static bool is_ready(struct film *f) {
  if (!f->is_first_there) return false;
  // The first picture came before anybody knew how to turn it.
  if (f->is_turned && !f->has_begun_again) {
    f->has_begun_again = true;
    f->is_first_there = !gst_element_seek(f->player, 1, IN_TIME, FLUSH_AND_ACCURATE, FROM_HERE, 0, TO_THE_END, -1);
    return false;
  }
  if (!f->ready_at) f->ready_at = now();
  // One that has none has only a sound.
  if (!f->picture) has_next(f);
  int64_t length = 0;
  f->duration = gst_element_query_duration(f->player, IN_TIME, &length) ? (double)length / SECOND : 0;
  if (f->duration > 0) return true;
  // One without an end is live.
  if (now() > f->ready_at + FIRST_PATIENCE) f->is_broken = true;
  return false;
}

enum { NOTHING, READY, AT, THERE, OVER, WAITING, FAILED, AFLOAT, RUNNING };
uint64_t gt_videos_news(uint64_t number, double *out, size_t room) {
  struct film *f = film_of(number);
  if (!f || room < 4) return NOTHING;
  int now_at = atomic_load(&stage);
  if (!f->player && !f->is_broken && now_at == IS_HERE) make(f);
  if (f->bus) hear(f);
  if (f->is_broken || now_at == IS_NOT_HERE) {
    if (f->has_failed) return NOTHING;
    f->has_failed = true;
    return FAILED;
  }
  if (!f->is_told) {
    if (!f->player || !is_ready(f)) return NOTHING;
    int sounds = 0;
    g_object_get(f->player, "n-audio", &sounds, NULL);
    out[0] = f->duration;
    out[1] = f->width;
    out[2] = f->height;
    out[3] = sounds > 0;
    f->is_told = true;
    return READY;
  }
  go_on(f);
  if (f->there_at && !f->is_on_the_way && now() >= f->there_at) { f->there_at = 0; return THERE; }
  bool is_waiting = f->runs && f->is_empty && !f->is_over;
  if (is_waiting != f->is_waiting) { f->is_waiting = is_waiting; out[0] = is_waiting; return WAITING; }
  if (f->is_over && f->runs) { f->runs = false; run(f); return OVER; }
  double time = time_of(f);
  if (time == f->time || f->is_on_the_way) return NOTHING;
  f->time = out[0] = time;
  return AT;
}

// Says how large the next picture is, if there is one. `gt_videos_read` has to fetch it then.
uint64_t gt_videos_picture(uint64_t number, uint32_t *size, size_t room) {
  struct film *f = film_of(number);
  if (!f || room < 2 || !f->is_told || (!has_next(f) && (!f->picture || f->is_taken))) return 0;
  f->is_taken = f->has_shown_some = true;
  if (f->there_at) f->there_at = now();
  size[0] = (uint32_t)f->width;
  size[1] = (uint32_t)f->height;
  return 1;
}
// Red, green, blue and alpha for each pixel, as they are in it.
void gt_videos_read(uint64_t number, uint8_t *out, size_t room) {
  struct film *f = film_of(number);
  struct bytes b;
  void *from = f && f->picture ? gst_sample_get_buffer(f->picture) : NULL;
  if (!from || !gst_buffer_map(from, &b, TO_READ)) return;
  memcpy(out, b.data, b.size < room ? b.size : room);
  gst_buffer_unmap(from, &b);
}
