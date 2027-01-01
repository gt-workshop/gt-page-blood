// Requests through WinHTTP, the client that Windows has. It works in threads of its own and calls back when a step is
// done. Each next step is started by the one thread that works in `gt_net_turn`, so that they never run into each other.
#define WIN32_LEAN_AND_MEAN
#define _WIN32_WINNT 0x0A00
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <winhttp.h>
#include "../net.h"

// Connections that are kept together, and the servers that they go to. The last one who uses them closes them, because
// WinHTTP ends the requests of a session that is closed.
struct session { HINTERNET handle; size_t users; struct server *servers; };
struct server { struct server *next; uint64_t idle_since; INTERNET_PORT port; wchar_t host[256]; };
// Everything that one `Net` layer has open.
struct net {
  SRWLOCK lock;
  CONDITION_VARIABLE rouse;
  struct session *session;
  struct request *requests;
  bool is_direct;  // without the person's proxies
  uint64_t idle_ms, idle_since;  // how long connections are kept when nobody asks, and when the last request ended
  uint64_t fresh_ms;  // how long one may have been idle for a request that is sent only once
  bool has_news, is_over;
};
// What WinHTTP says of a request.
enum event { NOTHING, SENT, WRITTEN, ANSWERED, COMING, READ, FAILED };
struct request {
  struct net *net;
  struct request *next;
  struct text asked, sent, only;  // the method, the address and the headers; the body; the addresses it may connect to
  uint64_t most;
  uint32_t flags;
  bool is_begun, is_ended;
  bool is_busy, is_closing;  // whether WinHTTP still knows it, and whether it was told to forget it
  bool has_connected, is_second;  // whether it has a connection of its own, and whether it is asked again
  bool has_body_left;
  wchar_t host[256];
  struct session *session;
  struct server *server;  // unless its connection isn't kept
  HINTERNET connection, handle;
  enum event event;
  DWORD number;  // how many bytes there are, or what went wrong
  enum step step;
  struct text parts[3];
  char came[65536];
};

static wchar_t *widen(const char *text) {
  int size = MultiByteToWideChar(CP_UTF8, 0, text, -1, NULL, 0);
  wchar_t *out = kept(calloc((size_t)size + 1, sizeof *out));
  MultiByteToWideChar(CP_UTF8, 0, text, -1, out, size);
  return out;
}
static void add_wide(struct text *t, const wchar_t *text) {
  int size = WideCharToMultiByte(CP_UTF8, 0, text, -1, NULL, 0, NULL, NULL);
  char *bytes = kept(calloc((size_t)size + 1, 1));
  WideCharToMultiByte(CP_UTF8, 0, text, -1, bytes, size, NULL, NULL);
  add(t, bytes, strlen(bytes));
  free(bytes);
}

// The lock is held here.
static void finish(struct request *r, enum step step) {
  if (r->step == WAITING) r->step = step;
  r->net->has_news = true;
  WakeAllConditionVariable(&r->net->rouse);
}
static void end(struct request *r, enum step step, const char *problem) {
  AcquireSRWLockExclusive(&r->net->lock);
  if (r->step == WAITING) add(&r->parts[PROBLEM], problem, strlen(problem));
  finish(r, step);
  ReleaseSRWLockExclusive(&r->net->lock);
}
// Ends it with the system's words for an error.
static void fail(struct request *r, DWORD code) {
  wchar_t words[512] = L"";
  DWORD from = code >= WINHTTP_ERROR_BASE && code <= WINHTTP_ERROR_LAST ? FORMAT_MESSAGE_FROM_HMODULE : FORMAT_MESSAGE_FROM_SYSTEM;
  DWORD size = FormatMessageW(from | FORMAT_MESSAGE_IGNORE_INSERTS, GetModuleHandleW(L"winhttp.dll"), code, 0, words, 512, NULL);
  while (size && words[size - 1] <= ' ') words[--size] = 0;
  struct text problem = { 0 };
  add(&problem, "", 0);
  add_wide(&problem, size ? words : L"The request failed");
  end(r, BROKEN, problem.bytes);
  free(problem.bytes);
}

// What other threads call.

static void CALLBACK take_news(HINTERNET handle, DWORD_PTR context, DWORD status, void *info, DWORD size) {
  // Only requests have one.
  struct request *r = (struct request *)context;
  if (!r) return;
  struct net *net = r->net;
  bool is_wrong = false;
  AcquireSRWLockExclusive(&net->lock);
  switch (status) {
    // Only when it doesn't take one that was kept.
    case WINHTTP_CALLBACK_STATUS_CONNECTING_TO_SERVER: {
      r->has_connected = true;
      if (!(r->flags & STRAIGHT) || r->is_closing) break;
      struct text address = { 0 };
      add_wide(&address, info);
      if (!is_among(address.bytes, r->only.bytes)) {
        if (r->step == WAITING) add(&r->parts[PROBLEM], address.bytes, address.size);
        finish(r, STRANGER);
        is_wrong = r->is_closing = true;
      }
      free(address.bytes);
      break;
    }
    case WINHTTP_CALLBACK_STATUS_SENDREQUEST_COMPLETE: r->event = SENT; break;
    case WINHTTP_CALLBACK_STATUS_WRITE_COMPLETE: r->event = WRITTEN; break;
    case WINHTTP_CALLBACK_STATUS_HEADERS_AVAILABLE: r->event = ANSWERED; break;
    case WINHTTP_CALLBACK_STATUS_DATA_AVAILABLE: r->event = COMING, r->number = *(DWORD *)info; break;
    case WINHTTP_CALLBACK_STATUS_READ_COMPLETE: r->event = READ, r->number = size; break;
    case WINHTTP_CALLBACK_STATUS_REQUEST_ERROR: r->event = FAILED, r->number = ((WINHTTP_ASYNC_RESULT *)info)->dwError; break;
    // The last thing that it says.
    case WINHTTP_CALLBACK_STATUS_HANDLE_CLOSING: r->is_busy = false; break;
  }
  WakeAllConditionVariable(&net->rouse);
  ReleaseSRWLockExclusive(&net->lock);
  if (is_wrong) WinHttpCloseHandle(handle);
}
// Finds out where a server is, before anything connects to it.
static void CALLBACK look_up(PTP_CALLBACK_INSTANCE instance, void *request) {
  (void)instance;
  struct request *r = request;
  struct net *net = r->net;
  WSADATA data;
  WSAStartup(MAKEWORD(2, 2), &data);
  ADDRINFOW wanted = { .ai_family = AF_INET, .ai_socktype = SOCK_STREAM }, *found = NULL;
  int code = GetAddrInfoW(r->host, NULL, &wanted, &found);
  char address[INET_ADDRSTRLEN] = "";
  if (!code) inet_ntop(AF_INET, &((struct sockaddr_in *)found->ai_addr)->sin_addr, address, sizeof address);
  if (!code) FreeAddrInfoW(found);
  WSACleanup();
  if (code) fail(r, (DWORD)code);
  else end(r, STRANGER, address);
  AcquireSRWLockExclusive(&net->lock);
  r->is_busy = false;
  WakeAllConditionVariable(&net->rouse);
  ReleaseSRWLockExclusive(&net->lock);
}

// What the thread does.

static struct session *open_session(bool is_straight) {
  HINTERNET session = WinHttpOpen(NULL, is_straight ? WINHTTP_ACCESS_TYPE_NO_PROXY : WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, WINHTTP_FLAG_ASYNC);
  if (!session) return NULL;
  DWORD tls = WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2, newer = tls | WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_3;
  // Older ones don't know 1.3, and take neither then.
  if (!WinHttpSetOption(session, WINHTTP_OPTION_SECURE_PROTOCOLS, &newer, sizeof newer)) WinHttpSetOption(session, WINHTTP_OPTION_SECURE_PROTOCOLS, &tls, sizeof tls);
  // Sessions without a limit of their own share their connections, which then outlive them.
  DWORD many = 256;
  WinHttpSetOption(session, WINHTTP_OPTION_MAX_CONNS_PER_SERVER, &many, sizeof many);
  // A server with several addresses is tried at the next one soon when the first doesn't answer. Windows 10 knows this
  // since 2019.
  BOOL yes = TRUE;
  WinHttpSetOption(session, WINHTTP_OPTION_IPV6_FAST_FALLBACK, &yes, sizeof yes);
  // A request has one time limit for everything, which Blood keeps.
  WinHttpSetTimeouts(session, 0, 60000, 0, 0);
  DWORD weeks = 0x7FFFFFFF;
  WinHttpSetOption(session, WINHTTP_OPTION_RECEIVE_RESPONSE_TIMEOUT, &weeks, sizeof weeks);
  WinHttpSetStatusCallback(session, take_news, WINHTTP_CALLBACK_FLAG_ALL_COMPLETIONS | WINHTTP_CALLBACK_FLAG_HANDLES | WINHTTP_CALLBACK_FLAG_CONNECT_TO_SERVER, 0);
  struct session *s = kept(calloc(1, sizeof *s));
  s->handle = session, s->users = 1;
  return s;
}
static void leave(struct session *s) {
  if (!s || --s->users) return;
  WinHttpCloseHandle(s->handle);
  for (struct server *at = s->servers, *next; at; at = next) next = at->next, free(at);
  free(s);
}
static struct server *server_in(struct session *s, const wchar_t *host, INTERNET_PORT port) {
  struct server *at = s->servers;
  while (at && (at->port != port || wcscmp(at->host, host))) at = at->next;
  if (at) return at;
  at = kept(calloc(1, sizeof *at));
  at->next = s->servers, at->port = port;
  wcscpy(at->host, host);
  return s->servers = at;
}
// Finds the connections for a request. What mustn't be asked twice gives its body only once, after the head, or is on a
// new one. It doesn't take one that was idle for long either, because the server may be closing it just then. What is
// straight is on its own too.
static void find_session(struct net *net, struct request *r, const char *method, INTERNET_PORT port) {
  bool is_straight = r->flags & STRAIGHT;
  if (is_straight || (is_once(method) && !r->sent.size)) {
    r->session = open_session(is_straight || net->is_direct);
    return;
  }
  uint64_t idle_since = net->session ? server_in(net->session, r->host, port)->idle_since : 0;
  if (idle_since && is_once(method) && GetTickCount64() - idle_since >= net->fresh_ms) leave(net->session), net->session = NULL;
  if (!net->session) net->session = open_session(net->is_direct);
  if (!net->session) return;
  r->session = net->session;
  r->session->users++;
  r->server = server_in(r->session, r->host, port);
}

static void begin(struct net *net, struct request *r) {
  struct text asked = { 0 };
  add(&asked, r->asked.bytes, r->asked.size);
  char *rest = asked.bytes, *method = cut(&rest, ' '), *address = cut(&rest, '\n');
  wchar_t *url = widen(address), *verb = widen(method), *headers = NULL;
  URL_COMPONENTSW parts = { .dwStructSize = sizeof parts, .lpszHostName = r->host, .dwHostNameLength = 256, .dwUrlPathLength = (DWORD)-1, .dwExtraInfoLength = (DWORD)-1 };
  bool is_straight = r->flags & STRAIGHT, is_fine = WinHttpCrackUrl(url, 0, 0, &parts);
  if (is_fine && is_straight && !r->only.size) {
    r->is_busy = true;
    if (TrySubmitThreadpoolCallback(look_up, r, NULL)) goto done;
    r->is_busy = is_fine = false;
  }
  if (is_fine) find_session(net, r, method, parts.nPort);
  if (is_fine) is_fine = r->session && (r->connection = WinHttpConnect(r->session->handle, r->host, parts.nPort, 0));
  DWORD flags = WINHTTP_FLAG_ESCAPE_DISABLE | WINHTTP_FLAG_ESCAPE_DISABLE_QUERY | (parts.nScheme == INTERNET_SCHEME_HTTPS ? WINHTTP_FLAG_SECURE : 0);
  if (is_fine) is_fine = r->handle = WinHttpOpenRequest(r->connection, verb, parts.lpszUrlPath, NULL, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags);
  if (!is_fine) goto done;
  DWORD_PTR context = (DWORD_PTR)r;
  r->is_busy = is_fine = WinHttpSetOption(r->handle, WINHTTP_OPTION_CONTEXT_VALUE, &context, sizeof context);
  if (!is_fine) goto done;

  // It neither follows redirects, nor keeps cookies, nor sends the person's name and password anywhere.
  DWORD off = WINHTTP_DISABLE_REDIRECTS | WINHTTP_DISABLE_COOKIES | WINHTTP_DISABLE_AUTHENTICATION | (is_straight ? WINHTTP_DISABLE_KEEP_ALIVE : 0);
  is_fine = WinHttpSetOption(r->handle, WINHTTP_OPTION_DISABLE_FEATURE, &off, sizeof off);
  if (is_straight) {
    // It goes to the address that was checked last. Older systems don't know this, and then take_news stops it elsewhere.
    const char *last = strrchr(r->only.bytes, ' ');
    wchar_t checked[64] = L"";
    MultiByteToWideChar(CP_UTF8, 0, last ? last + 1 : r->only.bytes, -1, checked, 32);
    WinHttpSetOption(r->handle, WINHTTP_OPTION_RESOLUTION_HOSTNAME, checked, (DWORD)(wcslen(checked) * sizeof *checked));
  } else {
    // What it takes for `deflate` isn't what servers mean by it, so they don't hear that word.
    DWORD newest = WINHTTP_PROTOCOL_FLAG_HTTP2, packed = WINHTTP_DECOMPRESSION_FLAG_GZIP;
    WinHttpSetOption(r->handle, WINHTTP_OPTION_ENABLE_HTTP_PROTOCOL, &newest, sizeof newest);
    WinHttpSetOption(r->handle, WINHTTP_OPTION_DECOMPRESSION, &packed, sizeof packed);
  }
  struct text lines = { 0 };
  while (*rest) {
    char *line = cut(&rest, '\n');
    // It writes this one itself.
    if (!_strnicmp(line, "connection:", 11)) continue;
    add(&lines, line, strlen(line));
    add(&lines, "\r\n", 2);
  }
  if (is_fine && lines.size) is_fine = WinHttpAddRequestHeaders(r->handle, headers = widen(lines.bytes), (DWORD)-1, WINHTTP_ADDREQ_FLAG_ADD);
  free(lines.bytes);
  r->has_body_left = r->sent.size && is_once(method);
  void *body = r->sent.size && !r->has_body_left ? r->sent.bytes : WINHTTP_NO_REQUEST_DATA;
  if (is_fine) is_fine = WinHttpSendRequest(r->handle, WINHTTP_NO_ADDITIONAL_HEADERS, 0, body, body ? (DWORD)r->sent.size : 0, (DWORD)r->sent.size, context);
done:
  if (!is_fine) fail(r, GetLastError());
  free(asked.bytes);
  free(url);
  free(verb);
  free(headers);
}

static void take_head(struct request *r) {
  DWORD size = 0;
  WinHttpQueryHeaders(r->handle, WINHTTP_QUERY_RAW_HEADERS_CRLF, WINHTTP_HEADER_NAME_BY_INDEX, NULL, &size, WINHTTP_NO_HEADER_INDEX);
  wchar_t *head = kept(calloc(size + 2, 1));
  WinHttpQueryHeaders(r->handle, WINHTTP_QUERY_RAW_HEADERS_CRLF, WINHTTP_HEADER_NAME_BY_INDEX, head, &size, WINHTTP_NO_HEADER_INDEX);
  AcquireSRWLockExclusive(&r->net->lock);
  add_wide(&r->parts[HEAD], head);
  ReleaseSRWLockExclusive(&r->net->lock);
  free(head);
}
static bool has_header(struct request *r, DWORD header) {
  DWORD size = 0;
  return !WinHttpQueryHeaders(r->handle, header, WINHTTP_HEADER_NAME_BY_INDEX, NULL, &size, WINHTTP_NO_HEADER_INDEX) && GetLastError() == ERROR_INSUFFICIENT_BUFFER;
}
// WinHTTP says nothing when a server hangs up in the middle of a body.
static bool is_whole(struct request *r) {
  uint64_t length = 0;
  DWORD size = sizeof length;
  bool has_length = WinHttpQueryHeaders(r->handle, WINHTTP_QUERY_CONTENT_LENGTH | WINHTTP_QUERY_FLAG_NUMBER64, WINHTTP_HEADER_NAME_BY_INDEX, &length, &size, WINHTTP_NO_HEADER_INDEX);
  // These have no body, whatever they say, or had another length before they were unpacked.
  bool is_bare = !strncmp(r->asked.bytes, "HEAD ", 5) || strstr(r->parts[HEAD].bytes, " 304 ") || has_header(r, WINHTTP_QUERY_CONTENT_ENCODING);
  return !has_length || is_bare || r->parts[BODY].size >= length;
}
static bool take_body(struct request *r) {
  AcquireSRWLockExclusive(&r->net->lock);
  bool has_room = r->number <= r->most - r->parts[BODY].size;
  if (has_room) add(&r->parts[BODY], r->came, r->number);
  if (!has_room) finish(r, TOO_LONG);
  else if (r->flags & EAGER) r->net->has_news = true;
  ReleaseSRWLockExclusive(&r->net->lock);
  return has_room;
}
// Starts what follows on a step.
static void go_on(struct request *r, enum event event) {
  bool is_fine = true;
  if (event == FAILED) return fail(r, r->number);
  if (event == SENT && r->has_body_left) {
    r->has_body_left = false;
    is_fine = WinHttpWriteData(r->handle, r->sent.bytes, (DWORD)r->sent.size, NULL);
  } else if (event == SENT || event == WRITTEN) {
    is_fine = WinHttpReceiveResponse(r->handle, NULL);
  } else if (event == COMING) {
    if (!r->number) return end(r, is_whole(r) ? WHOLE : BROKEN, is_whole(r) ? "" : "The answer broke off");
    // It would wait until it has as much as it is asked for.
    is_fine = WinHttpReadData(r->handle, r->came, r->number < sizeof r->came ? r->number : sizeof r->came, NULL);
  } else {
    if (event == ANSWERED) take_head(r);
    else if (!take_body(r)) return;
    is_fine = WinHttpQueryDataAvailable(r->handle, NULL);
  }
  if (!is_fine) fail(r, GetLastError());
}

// Whether the server hung up without an answer, which may happen just when a request comes over a kept connection. Then
// it can be asked again, unless it would matter that it is asked twice.
static bool can_ask_again(struct request *r) {
  bool hung_up = r->number == ERROR_WINHTTP_INVALID_SERVER_RESPONSE || r->number == ERROR_WINHTTP_CONNECTION_ERROR;
  bool matters = !strncmp(r->asked.bytes, "POST ", 5) || !strncmp(r->asked.bytes, "PATCH ", 6);
  return hung_up && !matters && !r->has_connected && !r->is_second && !r->parts[HEAD].size;
}
// Only after WinHTTP has forgotten the first one. The connections that are kept may all be closed.
static void ask_again(struct net *net, struct request *r) {
  WinHttpCloseHandle(r->connection);
  if (net->session == r->session) leave(net->session), net->session = NULL;
  leave(r->session);
  r->connection = r->handle = NULL, r->session = NULL, r->server = NULL;
  r->is_closing = false;
  begin(net, r);
}

static void put_away(struct request *r) {
  if (r->handle && !r->is_closing) WinHttpCloseHandle(r->handle);
  if (r->connection) WinHttpCloseHandle(r->connection);
  if (r->server) r->server->idle_since = GetTickCount64();
  leave(r->session);
  free(r->asked.bytes);
  free(r->sent.bytes);
  free(r->only.bytes);
  for (int i = 0; i < 3; i++) free(r->parts[i].bytes);
  free(r);
}
static bool is_due(struct request *r) {
  if (r->is_ended) return !r->is_busy || (r->handle && !r->is_closing);
  if (r->is_closing) return r->is_second && !r->is_busy;
  return !r->is_begun || r->event;
}
// Does one thing, or waits for one, but not longer than this. The lock is held before and after, and never while WinHTTP
// is called, because it may call back at once.
static void work(struct net *net, DWORD wait) {
  struct request **at = &net->requests;
  while (*at && !is_due(*at)) at = &(*at)->next;
  struct request *r = *at;
  struct session *idle = NULL;
  if (!r) {
    if (!net->requests && net->session) {
      uint64_t idle_ms = GetTickCount64() - net->idle_since;
      if (idle_ms >= net->idle_ms) idle = net->session, net->session = NULL;
      else if (net->idle_ms - idle_ms < wait) wait = (DWORD)(net->idle_ms - idle_ms);
    }
    if (!idle) SleepConditionVariableSRW(&net->rouse, &net->lock, wait, 0);
    if (!idle) return;
  }
  enum event event = r ? r->event : NOTHING;
  bool is_gone = r && r->is_ended && !r->is_busy, begins = r && !r->is_begun, goes_again = r && r->is_closing;
  bool starts_over = event == FAILED && !r->is_ended && can_ask_again(r), closes = starts_over || (r && r->is_ended && !is_gone);
  if (is_gone) *at = r->next, net->idle_since = GetTickCount64();
  else if (r) r->is_begun = true, r->event = NOTHING;
  if (closes) r->is_closing = true, r->is_second = starts_over;
  ReleaseSRWLockExclusive(&net->lock);
  if (idle) leave(idle);
  else if (is_gone) put_away(r);
  else if (closes) WinHttpCloseHandle(r->handle);
  else if (goes_again) ask_again(net, r);
  else if (begins) begin(net, r);
  else if (r) go_on(r, event);
  AcquireSRWLockExclusive(&net->lock);
}

// What Blood calls. Numbers stand for what was made here, and nobody else has them.

uint64_t gt_net_new(const uint8_t *proxies, size_t proxies_size, const uint8_t *trusted, size_t trusted_size, uint32_t idle_ms, uint32_t fresh_ms) {
  // Both are for tests on other systems.
  (void)proxies, (void)trusted, (void)trusted_size;
  struct net *net = kept(calloc(1, sizeof *net));
  InitializeSRWLock(&net->lock);
  InitializeConditionVariable(&net->rouse);
  net->is_direct = proxies_size;
  net->idle_ms = idle_ms, net->fresh_ms = fresh_ms;
  return (uintptr_t)net;
}
// Works until there is news of some request, or returns false when `gt_net_stop` was called.
bool gt_net_turn(uint64_t handle) {
  struct net *net = (struct net *)(uintptr_t)handle;
  AcquireSRWLockExclusive(&net->lock);
  while (!net->is_over && !net->has_news) work(net, INFINITE);
  net->has_news = false;
  bool goes_on = !net->is_over;
  ReleaseSRWLockExclusive(&net->lock);
  return goes_on;
}
void gt_net_stop(uint64_t handle) {
  struct net *net = (struct net *)(uintptr_t)handle;
  AcquireSRWLockExclusive(&net->lock);
  net->is_over = true;
  WakeAllConditionVariable(&net->rouse);
  ReleaseSRWLockExclusive(&net->lock);
}
// Only after the last turn. What doesn't end within two seconds, such as the lookup of a name, keeps what it uses: nobody
// wants to wait for it, and the program is about to end.
void gt_net_free(uint64_t handle) {
  struct net *net = (struct net *)(uintptr_t)handle;
  uint64_t start = GetTickCount64(), ms = 0;
  AcquireSRWLockExclusive(&net->lock);
  for (struct request *r = net->requests; r; r = r->next) r->is_ended = true;
  for (; net->requests && ms < 2000; ms = GetTickCount64() - start) work(net, (DWORD)(2000 - ms));
  bool is_done = !net->requests;
  ReleaseSRWLockExclusive(&net->lock);
  if (!is_done) return;
  leave(net->session);
  free(net);
}

uint64_t gt_net_ask(uint64_t handle, const uint8_t *asked, size_t asked_size, const uint8_t *sent, size_t sent_size, const uint8_t *only, size_t only_size, uint64_t most, uint32_t flags) {
  struct net *net = (struct net *)(uintptr_t)handle;
  struct request *r = kept(calloc(1, sizeof *r));
  r->net = net, r->most = most, r->flags = flags;
  add(&r->asked, asked, asked_size);
  add(&r->sent, sent, sent_size);
  add(&r->only, only, only_size);
  AcquireSRWLockExclusive(&net->lock);
  if (net->is_over) r->step = BROKEN;  // nobody works on it
  struct request **last = &net->requests;
  while (*last) last = &(*last)->next;
  *last = r;
  WakeAllConditionVariable(&net->rouse);
  ReleaseSRWLockExclusive(&net->lock);
  return (uintptr_t)r;
}
// How far it is, and how much of the body has come.
int32_t gt_net_look(uint64_t request, uint64_t *size) {
  struct request *r = (struct request *)(uintptr_t)request;
  AcquireSRWLockExclusive(&r->net->lock);
  int32_t step = (int32_t)r->step;
  *size = r->parts[BODY].size;
  ReleaseSRWLockExclusive(&r->net->lock);
  return step;
}
// Copies as much of a part as there is room for, and returns how long the whole part is.
uint64_t gt_net_read(uint64_t request, int32_t part, uint64_t from, uint8_t *out, size_t room) {
  struct request *r = (struct request *)(uintptr_t)request;
  AcquireSRWLockExclusive(&r->net->lock);
  struct text *t = &r->parts[part];
  size_t size = t->size, more = from < size ? size - (size_t)from : 0;
  if (more) memcpy(out, t->bytes + from, more < room ? more : room);
  ReleaseSRWLockExclusive(&r->net->lock);
  return size;
}
// The request ends here, whether it has an answer or not, and its number means nothing any more.
void gt_net_end(uint64_t request) {
  struct request *r = (struct request *)(uintptr_t)request;
  struct net *net = r->net;
  AcquireSRWLockExclusive(&net->lock);
  r->is_ended = true;
  WakeAllConditionVariable(&net->rouse);
  ReleaseSRWLockExclusive(&net->lock);
}
