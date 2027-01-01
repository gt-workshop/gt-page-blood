// What the app says to the standard error output, such as the mistake that ends it. Nobody reads that after a click, so it goes
// into a file then. All of this belongs to the main thread.
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <io.h>
#include <share.h>
#else
#include <unistd.h>
#endif
#include <fcntl.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>

// The number of that output. At the start, a file with more than MOST bytes only keeps the last ones, which are its REST. While the
// app runs it gets MORE at most, because some libraries say the same thing for each frame.
enum { ERRORS = 2, MOST = 64 << 10, REST = 16 << 10, MORE = 64 << 10 };
// How long the file was after the line about this start. 0 without a file.
static int64_t began;

#ifdef _WIN32

// Whether somebody reads it. After a click Windows has nothing there, and what is like a console without being one is NUL.
static bool is_read(void) {
  HANDLE out = GetStdHandle(STD_ERROR_HANDLE);
  DWORD kind = out && out != INVALID_HANDLE_VALUE ? GetFileType(out) : FILE_TYPE_UNKNOWN, mode;
  return kind == FILE_TYPE_CHAR ? GetConsoleMode(out, &mode) : kind != FILE_TYPE_UNKNOWN;
}
static int open_file(const char *path) {
  int count = MultiByteToWideChar(CP_UTF8, 0, path, -1, NULL, 0), file = -1;
  wchar_t *name = calloc((size_t)count + 1, sizeof *name);
  if (!name) return -1;
  MultiByteToWideChar(CP_UTF8, 0, path, -1, name, count);
  _wsopen_s(&file, name, _O_RDWR | _O_CREAT | _O_APPEND | _O_BINARY | _O_NOINHERIT, _SH_DENYNO, _S_IREAD | _S_IWRITE);
  return free(name), file;
}
// Blood asks the system for the output, and C has a stream for it, which leads nowhere until it is opened.
static void lead_to(int file) {
  FILE *stream;
  if (!_wfreopen_s(&stream, L"NUL", L"w", stderr)) {
    setvbuf(stream, NULL, _IONBF, 0);
    _dup2(file, _fileno(stream));
  }
  _dup2(file, ERRORS);
  _close(file);
  SetStdHandle(STD_ERROR_HANDLE, (HANDLE)_get_osfhandle(ERRORS));
}
static int64_t length_of(int file) { return _filelengthi64(file); }
static size_t read_from(int file, int64_t place, char *out, size_t size) {
  int got = _lseeki64(file, place, SEEK_SET) < 0 ? 0 : _read(file, out, (unsigned)size);
  return got < 0 ? 0 : (size_t)got;
}
static void cut(int file, int64_t length) {
  _chsize_s(file, length);
  // What Blood says goes where the last one has stopped.
  _lseeki64(file, 0, SEEK_END);
}
static void put(int file, const char *text, size_t size) { _write(file, text, (unsigned)size); }

#else

// Whether somebody reads it: a terminal, another program, a file, or the system's journal.
static bool is_read(void) {
  struct stat out, nowhere;
  if (fstat(ERRORS, &out)) return false;
  return stat("/dev/null", &nowhere) || !S_ISCHR(out.st_mode) || out.st_rdev != nowhere.st_rdev;
}
static int open_file(const char *path) { return open(path, O_RDWR | O_CREAT | O_APPEND | O_CLOEXEC, 0600); }
static void lead_to(int file) {
  if (file == ERRORS) return;
  dup2(file, ERRORS);
  close(file);
}
static int64_t length_of(int file) {
  struct stat now;
  return fstat(file, &now) ? 0 : now.st_size;
}
static size_t read_from(int file, int64_t place, char *out, size_t size) {
  ssize_t got = pread(file, out, size, place);
  return got < 0 ? 0 : (size_t)got;
}
static void cut(int file, int64_t length) { (void)!ftruncate(file, length); }
static void put(int file, const char *text, size_t size) { (void)!write(file, text, size); }

#endif

// What has ended the app comes last, so that stays.
static void shorten(int file) {
  static char rest[REST];
  size_t size = read_from(file, length_of(file) - REST, rest, sizeof rest);
  cut(file, 0);
  put(file, rest, size);
}
// From now on all of it goes into this file, below a line about this start, unless somebody reads it. Only the person can open it.
void gt_app_keep_errors(const uint8_t *path, size_t path_size, const uint8_t *start, size_t start_size) {
  char *name = is_read() ? NULL : calloc(1, path_size + 1);
  int file = name ? open_file(memcpy(name, path, path_size)) : -1;
  free(name);
  if (file < 0) return;
  if (length_of(file) > MOST) shorten(file);
  put(file, (const char *)start, start_size);
  began = length_of(file);
  lead_to(file);
}
// Takes away what came since then once it is too much. Whatever says something again and again will say it again.
void gt_app_trim_errors(void) {
  if (began && length_of(ERRORS) > began + MORE) cut(ERRORS, began);
}
