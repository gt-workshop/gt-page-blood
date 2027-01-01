// Requests through libcurl, the client that macOS has and nearly every Linux. It is loaded at the first request, because
// that takes some milliseconds, and so that a program can be built without its headers.
#include <arpa/inet.h>
#include <dlfcn.h>
#include <fcntl.h>
#include <pthread.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

// What is used of curl.h. These numbers never change.
enum {
  CURLOPT_SSLVERSION = 32, CURLOPT_NOBODY = 44, CURLOPT_POST = 47, CURLOPT_FRESH_CONNECT = 74, CURLOPT_FORBID_REUSE = 75,
  CURLOPT_HTTP_VERSION = 84, CURLOPT_BUFFERSIZE = 98, CURLOPT_NOSIGNAL = 99, CURLOPT_IPRESOLVE = 113, CURLOPT_PROTOCOLS = 181,
  CURLOPT_TCP_KEEPALIVE = 213, CURLOPT_PATH_AS_IS = 234, CURLOPT_SUPPRESS_CONNECT_HEADERS = 265, CURLOPT_MAXAGE_CONN = 288,
  CURLOPT_QUICK_EXIT = 322,
  CURLOPT_WRITEDATA = 10001, CURLOPT_URL = 10002, CURLOPT_PROXY = 10004, CURLOPT_READDATA = 10009, CURLOPT_ERRORBUFFER = 10010,
  CURLOPT_POSTFIELDS = 10015, CURLOPT_HTTPHEADER = 10023, CURLOPT_HEADERDATA = 10029, CURLOPT_CUSTOMREQUEST = 10036,
  CURLOPT_ACCEPT_ENCODING = 10102, CURLOPT_PRIVATE = 10103, CURLOPT_OPENSOCKETDATA = 10164, CURLOPT_NOPROXY = 10177,
  CURLOPT_WRITEFUNCTION = 20011, CURLOPT_READFUNCTION = 20012, CURLOPT_HEADERFUNCTION = 20079, CURLOPT_OPENSOCKETFUNCTION = 20163,
  CURLOPT_POSTFIELDSIZE_LARGE = 30120, CURLOPT_CAINFO_BLOB = 40309,
  CURLMOPT_MAXCONNECTS = 6, CURLINFO_PRIVATE = 0x100015, CURLMSG_DONE = 1,
  CURL_ERROR_SIZE = 256, CURL_HTTP_VERSION_1_1 = 2, CURL_IPRESOLVE_V4 = 1, CURL_SSLVERSION_TLSv1_2 = 6, CURLPROTO_HTTP_AND_HTTPS = 3
};
struct curl_sockaddr { int family, socktype, protocol; unsigned int addrlen; struct sockaddr_storage addr; };
struct curl_blob { void *data; size_t len; unsigned int flags; };
struct CURLMsg { int msg; void *easy; union { void *whatever; int result; } data; };
#define EACH_FUNCTION(f) \
  f(global_init, int, (long)) f(slist_append, void *, (void *, const char *)) f(slist_free_all, void, (void *)) \
  f(easy_init, void *, (void)) f(easy_setopt, int, (void *, int, ...)) f(easy_getinfo, int, (void *, int, ...)) \
  f(easy_strerror, const char *, (int)) f(easy_cleanup, void, (void *)) \
  f(multi_init, void *, (void)) f(multi_setopt, int, (void *, int, ...)) f(multi_add_handle, int, (void *, void *)) \
  f(multi_remove_handle, int, (void *, void *)) f(multi_perform, int, (void *, int *)) f(multi_poll, int, (void *, void *, unsigned int, int, int *)) \
  f(multi_wakeup, int, (void *)) f(multi_info_read, struct CURLMsg *, (void *, int *)) f(multi_cleanup, int, (void *))
#define DECLARE(name, result, arguments) static result (*curl_##name) arguments;
EACH_FUNCTION(DECLARE)

static bool is_loaded;
static void load(void) {
#ifdef __APPLE__
  void *library = dlopen("/usr/lib/libcurl.4.dylib", RTLD_NOW);
#else
  void *library = dlopen("libcurl.so.4", RTLD_NOW);
  if (!library) library = dlopen("libcurl-gnutls.so.4", RTLD_NOW);
#endif
  if (!library) return;
#define LOAD(name, result, arguments) if (!(*(void **)&curl_##name = dlsym(library, "curl_" #name))) return;
  EACH_FUNCTION(LOAD)
  is_loaded = curl_global_init(3) == 0;
}

struct text { char *bytes; size_t size, room; };
static void *kept(void *memory) { return memory ? memory : (abort(), NULL); }
static void add(struct text *t, const void *bytes, size_t size) {
  // One byte more is always 0, for those who read it as a string.
  if (t->size + size >= t->room) t->bytes = kept(realloc(t->bytes, t->room = (t->size + size + 1) * 2));
  if (size) memcpy(t->bytes + t->size, bytes, size);
  t->bytes[t->size += size] = 0;
}

// Everything that one `Net` layer has open. One thread works in it, and any other one may ask.
struct net {
  pthread_mutex_t lock;
  pthread_cond_t rouse;  // for the time before there is a multi handle, which has a way of its own
  void *multi;
  struct request *requests;
  struct text proxies, trusted;
  uint64_t idle_ms, idle_since;  // how long connections are kept when nobody asks, and when the last request ended
  bool has_news, is_over;
};
// How far a request is, as [[Step]] has it in Blood.
enum step { WAITING, WHOLE, TOO_LONG, STRANGER, BROKEN };
enum { EAGER = 1, STRAIGHT = 2 };
struct request {
  struct net *net;
  struct request *next;
  struct text asked, sent, only;  // the method, the address and the headers; the body; the address it may connect to
  size_t given;  // how much of the body is on its way
  uint64_t most;
  uint32_t flags;
  bool is_begun, is_ended;
  void *easy, *headers;
  char error[CURL_ERROR_SIZE];
  enum step step;
  struct text parts[3];  // the head and the body of the answer, and what went wrong
  bool is_headed;
};
enum { HEAD, BODY, PROBLEM };
enum { MOST_HEAD = 256 << 10 };

static void rouse(struct net *net) {
  if (net->multi) curl_multi_wakeup(net->multi);
  else pthread_cond_signal(&net->rouse);
}
static void end(struct request *r, enum step step, const char *problem) {
  pthread_mutex_lock(&r->net->lock);
  if (r->step == WAITING) {
    r->step = step;
    add(&r->parts[PROBLEM], problem, strlen(problem));
  }
  r->net->has_news = true;
  pthread_mutex_unlock(&r->net->lock);
}

// What libcurl calls while it works.

static size_t take_head(char *line, size_t one, size_t size, void *request) {
  struct request *r = request;
  if (size > MOST_HEAD - r->parts[HEAD].size) return end(r, BROKEN, "The answer begins with too many headers"), 0;
  pthread_mutex_lock(&r->net->lock);
  // An answer may have several heads, such as one that says to go on. The last one counts, and nothing after the body.
  if (size > 5 && !memcmp(line, "HTTP/", 5)) r->parts[HEAD].size = 0, r->is_headed = false;
  if (!r->is_headed) add(&r->parts[HEAD], line, size);
  if (size <= 2) r->is_headed = true;
  pthread_mutex_unlock(&r->net->lock);
  return one * size;
}
static size_t take_body(char *bytes, size_t one, size_t size, void *request) {
  struct request *r = request;
  if (size > r->most - r->parts[BODY].size) return end(r, TOO_LONG, ""), 0;
  pthread_mutex_lock(&r->net->lock);
  add(&r->parts[BODY], bytes, size);
  if (r->flags & EAGER) r->net->has_news = true;
  pthread_mutex_unlock(&r->net->lock);
  return one * size;
}
static size_t give_body(char *out, size_t one, size_t room, void *request) {
  struct request *r = request;
  size_t left = r->sent.size - r->given, size = left < one * room ? left : one * room;
  memcpy(out, r->sent.bytes + r->given, size);
  r->given += size;
  return size;
}
static int open_socket(void *request, int purpose, struct curl_sockaddr *to) {
  struct request *r = request;
  (void)purpose;
  // libcurl wants to ask again, because the kept connection that it used was closed without an answer.
  if (r->given) return end(r, BROKEN, "The server closed the connection without an answer"), -1;
  if (r->flags & STRAIGHT) {
    char address[INET_ADDRSTRLEN] = "";
    if (to->family == AF_INET) inet_ntop(AF_INET, &((struct sockaddr_in *)&to->addr)->sin_addr, address, sizeof address);
    if (strcmp(address, r->only.bytes)) return end(r, STRANGER, address), -1;
  }
  int fd = socket(to->family, to->socktype, to->protocol);
  // A program that the app starts has no part in this.
  if (fd >= 0) fcntl(fd, F_SETFD, FD_CLOEXEC);
  return fd;
}

// What the thread does.

#ifdef __APPLE__
char *gt_proxy_for(const char *address, const char *settings, size_t size);
#endif

static void begin(struct net *net, struct request *r) {
  static pthread_once_t once = PTHREAD_ONCE_INIT;
  pthread_once(&once, load);
  if (!is_loaded) return end(r, BROKEN, "This system has no libcurl of version 7.68 or later");
  if (!net->multi) {
    void *multi = kept(curl_multi_init());
    curl_multi_setopt(multi, CURLMOPT_MAXCONNECTS, 16L);
    pthread_mutex_lock(&net->lock);
    net->multi = multi;
    pthread_mutex_unlock(&net->lock);
  }
  char *rest = r->asked.bytes, *method = strsep(&rest, " "), *address = strsep(&rest, "\n");
  // These take out what libcurl would add by itself.
  for (const char *own = "Accept:\0Content-Type:\0Expect:\0"; *own; own += strlen(own) + 1) r->headers = kept(curl_slist_append(r->headers, own));
  while (rest && *rest) r->headers = kept(curl_slist_append(r->headers, strsep(&rest, "\n")));

  void *easy = r->easy = kept(curl_easy_init());
  curl_easy_setopt(easy, CURLOPT_URL, address);
  curl_easy_setopt(easy, CURLOPT_CUSTOMREQUEST, method);
  if (!strcmp(method, "HEAD")) curl_easy_setopt(easy, CURLOPT_NOBODY, 1L);
  curl_easy_setopt(easy, CURLOPT_HTTPHEADER, r->headers);
  // libcurl asks again when a kept connection turns out to be closed. What could happen twice by that is either on a new
  // connection or gives its body only once.
  bool is_once = !strcmp(method, "POST") || !strcmp(method, "PATCH");
  if (is_once && !r->sent.size) curl_easy_setopt(easy, CURLOPT_FRESH_CONNECT, 1L);
  if (r->sent.size) {
    curl_easy_setopt(easy, CURLOPT_POST, 1L);
    curl_easy_setopt(easy, CURLOPT_POSTFIELDSIZE_LARGE, (int64_t)r->sent.size);
    if (!is_once) curl_easy_setopt(easy, CURLOPT_POSTFIELDS, r->sent.bytes);
    curl_easy_setopt(easy, CURLOPT_READFUNCTION, give_body);
    curl_easy_setopt(easy, CURLOPT_READDATA, r);
  }
  curl_easy_setopt(easy, CURLOPT_PRIVATE, r);
  curl_easy_setopt(easy, CURLOPT_HEADERFUNCTION, take_head);
  curl_easy_setopt(easy, CURLOPT_HEADERDATA, r);
  curl_easy_setopt(easy, CURLOPT_WRITEFUNCTION, take_body);
  curl_easy_setopt(easy, CURLOPT_WRITEDATA, r);
  curl_easy_setopt(easy, CURLOPT_OPENSOCKETFUNCTION, open_socket);
  curl_easy_setopt(easy, CURLOPT_OPENSOCKETDATA, r);
  curl_easy_setopt(easy, CURLOPT_ERRORBUFFER, r->error);
  curl_easy_setopt(easy, CURLOPT_NOSIGNAL, 1L);
  curl_easy_setopt(easy, CURLOPT_PROTOCOLS, (long)CURLPROTO_HTTP_AND_HTTPS);
  curl_easy_setopt(easy, CURLOPT_PATH_AS_IS, 1L);
  curl_easy_setopt(easy, CURLOPT_SSLVERSION, (long)CURL_SSLVERSION_TLSv1_2);
  curl_easy_setopt(easy, CURLOPT_BUFFERSIZE, 65536L);
  curl_easy_setopt(easy, CURLOPT_TCP_KEEPALIVE, 1L);
  curl_easy_setopt(easy, CURLOPT_MAXAGE_CONN, (long)(net->idle_ms / 1000));
  curl_easy_setopt(easy, CURLOPT_SUPPRESS_CONNECT_HEADERS, 1L);
  // A lookup of a name can't be stopped. It is left to end by itself, so that nobody else waits for it.
  curl_easy_setopt(easy, CURLOPT_QUICK_EXIT, 1L);
  if (net->trusted.size) {
    struct curl_blob blob = { net->trusted.bytes, net->trusted.size, 1 };
    curl_easy_setopt(easy, CURLOPT_CAINFO_BLOB, &blob);
  }
  if (r->flags & STRAIGHT) {
    curl_easy_setopt(easy, CURLOPT_PROXY, "");
    curl_easy_setopt(easy, CURLOPT_IPRESOLVE, (long)CURL_IPRESOLVE_V4);
    curl_easy_setopt(easy, CURLOPT_HTTP_VERSION, (long)CURL_HTTP_VERSION_1_1);
    curl_easy_setopt(easy, CURLOPT_FRESH_CONNECT, 1L);
    curl_easy_setopt(easy, CURLOPT_FORBID_REUSE, 1L);
  } else {
    curl_easy_setopt(easy, CURLOPT_ACCEPT_ENCODING, "gzip, deflate");
#ifdef __APPLE__
    // Elsewhere libcurl finds them in the environment.
    char *proxy = gt_proxy_for(address, net->proxies.bytes, net->proxies.size);
    curl_easy_setopt(easy, CURLOPT_PROXY, proxy);
    curl_easy_setopt(easy, CURLOPT_NOPROXY, "");
    free(proxy);
#else
    if (net->proxies.size) curl_easy_setopt(easy, CURLOPT_PROXY, "");
#endif
  }
  if (curl_multi_add_handle(net->multi, easy)) end(r, BROKEN, "libcurl doesn't take the request");
}
static uint64_t clock_ms(void) {
  struct timespec now;
  clock_gettime(CLOCK_MONOTONIC, &now);
  return (uint64_t)now.tv_sec * 1000 + (uint64_t)now.tv_nsec / 1000000;
}
static void put_away(struct net *net, struct request *r) {
  if (r->easy) {
    curl_multi_remove_handle(net->multi, r->easy);
    curl_easy_cleanup(r->easy);
    curl_slist_free_all(r->headers);
  }
  net->idle_since = clock_ms();
  free(r->asked.bytes);
  free(r->sent.bytes);
  free(r->only.bytes);
  for (int i = 0; i < 3; i++) free(r->parts[i].bytes);
  free(r);
}
static void hang_up(struct net *net) {
  pthread_mutex_lock(&net->lock);
  void *multi = net->multi;
  net->multi = NULL;
  pthread_mutex_unlock(&net->lock);
  if (multi) curl_multi_cleanup(multi);
}
static void work(struct net *net, bool is_idle) {
  uint64_t idle_ms = clock_ms() - net->idle_since;
  if (is_idle && idle_ms >= net->idle_ms) return hang_up(net);
  int count;
  curl_multi_perform(net->multi, &count);
  for (struct CURLMsg *m; (m = curl_multi_info_read(net->multi, &count));) {
    struct request *r = NULL;
    if (m->msg != CURLMSG_DONE || curl_easy_getinfo(m->easy, CURLINFO_PRIVATE, &r)) continue;
    int code = m->data.result;
    if (!code) end(r, r->is_headed ? WHOLE : BROKEN, r->is_headed ? "" : "The answer broke off");
    else end(r, BROKEN, *r->error ? r->error : curl_easy_strerror(code));
  }
  pthread_mutex_lock(&net->lock);
  bool has_news = net->has_news;
  pthread_mutex_unlock(&net->lock);
  // Whoever asks or ends something cuts this short.
  if (!has_news) curl_multi_poll(net->multi, NULL, 0, is_idle ? (int)(net->idle_ms - idle_ms) : 1000000, NULL);
}

// What Blood calls. Numbers stand for what was made here, and nobody else has them.

uint64_t gt_net_new(const uint8_t *proxies, size_t proxies_size, const uint8_t *trusted, size_t trusted_size, uint32_t idle_ms) {
  struct net *net = kept(calloc(1, sizeof *net));
  net->idle_ms = idle_ms;
  pthread_mutex_init(&net->lock, NULL);
  pthread_cond_init(&net->rouse, NULL);
  add(&net->proxies, proxies, proxies_size);
  add(&net->trusted, trusted, trusted_size);
  return (uintptr_t)net;
}
// Works until there is news of some request, or returns false when `gt_net_stop` was called.
bool gt_net_turn(uint64_t handle) {
  struct net *net = (struct net *)(uintptr_t)handle;
  pthread_mutex_lock(&net->lock);
  while (!net->is_over && !net->has_news) {
    struct request **at = &net->requests;
    while (*at && (*at)->is_begun && !(*at)->is_ended) at = &(*at)->next;
    struct request *r = *at;
    bool is_ended = r && r->is_ended, is_idle = !net->requests;
    if (is_ended) *at = r->next;
    else if (r) r->is_begun = true;
    if (!r && !net->multi) {
      pthread_cond_wait(&net->rouse, &net->lock);
      continue;
    }
    pthread_mutex_unlock(&net->lock);
    if (is_ended) put_away(net, r);
    else if (r) begin(net, r);
    else work(net, is_idle);
    pthread_mutex_lock(&net->lock);
  }
  net->has_news = false;
  bool goes_on = !net->is_over;
  pthread_mutex_unlock(&net->lock);
  return goes_on;
}
void gt_net_stop(uint64_t handle) {
  struct net *net = (struct net *)(uintptr_t)handle;
  pthread_mutex_lock(&net->lock);
  net->is_over = true;
  rouse(net);
  pthread_mutex_unlock(&net->lock);
}
// Only after the last turn.
void gt_net_free(uint64_t handle) {
  struct net *net = (struct net *)(uintptr_t)handle;
  for (struct request *r = net->requests, *next; r; r = next) next = r->next, put_away(net, r);
  hang_up(net);
  pthread_cond_destroy(&net->rouse);
  pthread_mutex_destroy(&net->lock);
  free(net->proxies.bytes);
  free(net->trusted.bytes);
  free(net);
}

uint64_t gt_net_ask(uint64_t handle, const uint8_t *asked, size_t asked_size, const uint8_t *sent, size_t sent_size, const uint8_t *only, size_t only_size, uint64_t most, uint32_t flags) {
  struct net *net = (struct net *)(uintptr_t)handle;
  struct request *r = kept(calloc(1, sizeof *r));
  r->net = net, r->most = most, r->flags = flags;
  add(&r->asked, asked, asked_size);
  add(&r->sent, sent, sent_size);
  add(&r->only, only, only_size);
  pthread_mutex_lock(&net->lock);
  if (net->is_over) r->step = BROKEN;  // nobody works on it
  struct request **last = &net->requests;
  while (*last) last = &(*last)->next;
  *last = r;
  rouse(net);
  pthread_mutex_unlock(&net->lock);
  return (uintptr_t)r;
}
// How far it is, and how much of the body has come.
int32_t gt_net_look(uint64_t request, uint64_t *size) {
  struct request *r = (struct request *)(uintptr_t)request;
  pthread_mutex_lock(&r->net->lock);
  int32_t step = r->step;
  *size = r->parts[BODY].size;
  pthread_mutex_unlock(&r->net->lock);
  return step;
}
// Copies as much of a part as there is room for, and returns how long the whole part is.
uint64_t gt_net_read(uint64_t request, int32_t part, uint64_t from, uint8_t *out, size_t room) {
  struct request *r = (struct request *)(uintptr_t)request;
  pthread_mutex_lock(&r->net->lock);
  struct text *t = &r->parts[part];
  size_t size = t->size, more = from < size ? size - from : 0;
  if (more) memcpy(out, t->bytes + from, more < room ? more : room);
  pthread_mutex_unlock(&r->net->lock);
  return size;
}
// The request ends here, whether it has an answer or not, and its number means nothing any more.
void gt_net_end(uint64_t request) {
  struct request *r = (struct request *)(uintptr_t)request;
  struct net *net = r->net;
  pthread_mutex_lock(&net->lock);
  r->is_ended = true;
  rouse(net);
  pthread_mutex_unlock(&net->lock);
}
