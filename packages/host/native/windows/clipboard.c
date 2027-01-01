// The clipboard of Windows. It has only one, so a name is left out.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

enum { HTML, TEXT, MADE_UP, FORMATS };
struct clip { uint8_t *data[FORMATS]; size_t size[FORMATS]; };

// Another program may be using it for a moment.
static bool open_clipboard(HWND window) {
  for (int tries = 0; tries < 10; tries++) {
    if (OpenClipboard(window)) return true;
    Sleep(5);
  }
  return false;
}
static UINT html_format(void) { return RegisterClipboardFormatW(L"HTML Format"); }

static void keep(struct clip *clip, int format, const void *data, size_t size) {
  clip->data[format] = malloc(size ? size : 1);
  if (!clip->data[format]) return;
  memcpy(clip->data[format], data, size);
  clip->size[format] = size;
}
static void keep_text(struct clip *clip, const wchar_t *text, size_t length) {
  // A text ends at its first zero, and the memory behind it can be longer.
  int count = (int)wcsnlen(text, length);
  int size = count ? WideCharToMultiByte(CP_UTF8, 0, text, count, NULL, 0, NULL, NULL) : 0;
  clip->data[TEXT] = malloc(size ? (size_t)size : 1);
  if (!clip->data[TEXT]) return;
  clip->size[TEXT] = size ? (size_t)WideCharToMultiByte(CP_UTF8, 0, text, count, (char *)clip->data[TEXT], size, NULL, NULL) : 0;
}

// Keeps what is on the clipboard now. Returns 0 when it can't be had.
uint64_t gt_clip_take(const uint8_t *name, size_t name_size) {
  (void)name; (void)name_size;
  struct clip *clip = calloc(1, sizeof *clip);
  if (!clip) return 0;
  if (!open_clipboard(NULL)) { free(clip); return 0; }
  const UINT formats[FORMATS] = { html_format(), CF_UNICODETEXT, RegisterClipboardFormatW(L"Chromium Web Custom MIME Data Format") };
  for (int i = 0; i < FORMATS; i++) {
    HGLOBAL found = IsClipboardFormatAvailable(formats[i]) ? GetClipboardData(formats[i]) : NULL;
    const void *data = found ? GlobalLock(found) : NULL;
    if (!data) continue;
    size_t size = GlobalSize(found);
    if (i == TEXT) keep_text(clip, data, size / sizeof(wchar_t));
    else keep(clip, i, data, i == HTML ? strnlen(data, size) : size);
    GlobalUnlock(found);
  }
  CloseClipboard();
  return (uint64_t)(uintptr_t)clip;
}
// Whether somebody has copied files. Programs say that in one of these ways.
bool gt_clip_has_files(const uint8_t *name, size_t size) {
  (void)name; (void)size;
  return IsClipboardFormatAvailable(CF_HDROP) || IsClipboardFormatAvailable(RegisterClipboardFormatW(L"FileNameW")) ||
         IsClipboardFormatAvailable(RegisterClipboardFormatW(L"FileName"));
}
// The same for a picture, which is the only format then: a PNG, or a bitmap when nobody has copied one. Returns 0 when there is
// neither.
uint64_t gt_clip_take_picture(const uint8_t *name, size_t name_size) {
  (void)name; (void)name_size;
  UINT png = RegisterClipboardFormatW(L"PNG");
  UINT format = IsClipboardFormatAvailable(png) ? png : CF_DIB;
  if (!IsClipboardFormatAvailable(format) || !open_clipboard(NULL)) return 0;
  struct clip *clip = calloc(1, sizeof *clip);
  HGLOBAL found = clip ? GetClipboardData(format) : NULL;
  const void *data = found ? GlobalLock(found) : NULL;
  if (data) {
    keep(clip, 0, data, GlobalSize(found));
    GlobalUnlock(found);
  }
  CloseClipboard();
  return (uint64_t)(uintptr_t)clip;
}
// How long a format is: 0 is HTML, 1 plain text, and 2 what a page has made up.
uint64_t gt_clip_size(uint64_t clip, int32_t format) { return ((struct clip *)(uintptr_t)clip)->size[format]; }
void gt_clip_copy(uint64_t clip, int32_t format, uint8_t *out, size_t room) {
  struct clip *from = (struct clip *)(uintptr_t)clip;
  if (from->size[format] && from->size[format] <= room) memcpy(out, from->data[format], from->size[format]);
}
void gt_clip_free(uint64_t clip) {
  struct clip *old = (struct clip *)(uintptr_t)clip;
  for (int i = 0; i < FORMATS; i++) free(old->data[i]);
  free(old);
}

// Memory that the clipboard takes over, with a zero at the end.
static bool give(UINT format, HGLOBAL memory) {
  if (!memory) return false;
  if (SetClipboardData(format, memory)) return true;
  GlobalFree(memory);
  return false;
}
static HGLOBAL wide_memory(const uint8_t *text, size_t size) {
  int count = size ? MultiByteToWideChar(CP_UTF8, 0, (const char *)text, (int)size, NULL, 0) : 0;
  HGLOBAL memory = GlobalAlloc(GMEM_MOVEABLE, ((size_t)count + 1) * sizeof(wchar_t));
  wchar_t *out = memory ? GlobalLock(memory) : NULL;
  if (!out) return memory;
  if (count) MultiByteToWideChar(CP_UTF8, 0, (const char *)text, (int)size, out, count);
  out[count] = 0;
  GlobalUnlock(memory);
  return memory;
}
static HGLOBAL plain_memory(const uint8_t *text, size_t size) {
  HGLOBAL memory = GlobalAlloc(GMEM_MOVEABLE, size + 1);
  uint8_t *out = memory ? GlobalLock(memory) : NULL;
  if (!out) return memory;
  memcpy(out, text, size);
  out[size] = 0;
  GlobalUnlock(memory);
  return memory;
}
// Puts a text on the clipboard in both formats, or only as plain text when there is no HTML. Returns whether it is there.
bool gt_clip_put(const uint8_t *name, size_t name_size, const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size) {
  (void)name; (void)name_size;
  // What is copied has to belong to a window, even to one that nobody sees.
  HWND window = CreateWindowExW(0, L"STATIC", NULL, 0, 0, 0, 0, 0, HWND_MESSAGE, NULL, NULL, NULL);
  bool is_there = window && open_clipboard(window);
  if (is_there) {
    is_there = EmptyClipboard() && give(CF_UNICODETEXT, wide_memory(text, text_size));
    if (html_size) is_there = give(html_format(), plain_memory(html, html_size)) && is_there;
    CloseClipboard();
  }
  if (window) DestroyWindow(window);
  return is_there;
}
void gt_clip_drop(const uint8_t *name, size_t size) { (void)name; (void)size; }
