// The clipboard of Windows, and what somebody drops. There is only one clipboard, so a name is left out.
#define COBJMACROS
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <objidl.h>
#include <ole2.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// Only something dropped has addresses.
enum { HTML, TEXT, MADE_UP, ADDRESSES, FORMATS };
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
static void keep_wide(struct clip *clip, int format, const wchar_t *text, size_t length) {
  // A text ends at its first zero, and the memory behind it can be longer.
  int count = (int)wcsnlen(text, length);
  int size = count ? WideCharToMultiByte(CP_UTF8, 0, text, count, NULL, 0, NULL, NULL) : 0;
  clip->data[format] = malloc(size ? (size_t)size : 1);
  if (!clip->data[format]) return;
  clip->size[format] = size ? (size_t)WideCharToMultiByte(CP_UTF8, 0, text, count, (char *)clip->data[format], size, NULL, NULL) : 0;
}
// What another program gives in one of these formats.
static void keep_memory(struct clip *clip, int format, HGLOBAL found, bool is_wide) {
  const void *data = found ? GlobalLock(found) : NULL;
  if (!data) return;
  size_t size = GlobalSize(found);
  if (is_wide) keep_wide(clip, format, data, size / sizeof(wchar_t));
  else keep(clip, format, data, format == MADE_UP ? size : strnlen(data, size));
  GlobalUnlock(found);
}
static UINT made_up_format(void) { return RegisterClipboardFormatW(L"Chromium Web Custom MIME Data Format"); }

// Keeps what is on the clipboard now. Returns 0 when it can't be had.
uint64_t gt_clip_take(const uint8_t *name, size_t name_size) {
  (void)name; (void)name_size;
  struct clip *clip = calloc(1, sizeof *clip);
  if (!clip) return 0;
  if (!open_clipboard(NULL)) { free(clip); return 0; }
  const UINT formats[] = { html_format(), CF_UNICODETEXT, made_up_format() };
  for (int i = 0; i < ADDRESSES; i++)
    if (IsClipboardFormatAvailable(formats[i])) keep_memory(clip, i, GetClipboardData(formats[i]), i == TEXT);
  CloseClipboard();
  return (uint64_t)(uintptr_t)clip;
}
// The same for what another program drops, which comes in one of these formats, and the address that it stands for. Browsers
// say where a link or a picture leads to, and never where a file is.
uint64_t gt_clip_take_dropped(IDataObject *from) {
  struct clip *clip = calloc(1, sizeof *clip);
  if (!clip) return 0;
  const struct { int format; UINT name; bool is_wide; } ways[] = {
    { HTML, html_format(), false }, { TEXT, CF_UNICODETEXT, true }, { TEXT, CF_TEXT, false }, { MADE_UP, made_up_format(), false },
    { ADDRESSES, RegisterClipboardFormatW(L"text/x-moz-url"), true }, { ADDRESSES, RegisterClipboardFormatW(L"UniformResourceLocatorW"), true },
    { ADDRESSES, RegisterClipboardFormatW(L"UniformResourceLocator"), false },
  };
  for (size_t i = 0; i < sizeof ways / sizeof *ways; i++) {
    FORMATETC format = { (CLIPFORMAT)ways[i].name, NULL, DVASPECT_CONTENT, -1, TYMED_HGLOBAL };
    STGMEDIUM found;
    if (clip->data[ways[i].format] || FAILED(IDataObject_GetData(from, &format, &found))) continue;
    keep_memory(clip, ways[i].format, found.hGlobal, ways[i].is_wide);
    ReleaseStgMedium(&found);
  }
  // The title of a link follows in the next line.
  const uint8_t *end = clip->size[ADDRESSES] ? memchr(clip->data[ADDRESSES], '\n', clip->size[ADDRESSES]) : NULL;
  if (end) clip->size[ADDRESSES] = (size_t)(end - clip->data[ADDRESSES]);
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
// How long a format is: 0 is HTML, 1 plain text, 2 what a page has made up, and 3 an address.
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
// A text in the formats that other programs get of it, as plain text and as HTML if there is any. Returns how many these are.
size_t gt_clip_pack(const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size, UINT formats[2], HGLOBAL memory[2]) {
  formats[0] = CF_UNICODETEXT;
  memory[0] = wide_memory(text, text_size);
  if (!html_size) return 1;
  formats[1] = html_format();
  memory[1] = plain_memory(html, html_size);
  return 2;
}
// Puts a text on the clipboard. Returns whether it is there.
bool gt_clip_put(const uint8_t *name, size_t name_size, const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size) {
  (void)name; (void)name_size;
  // What is copied has to belong to a window, even to one that nobody sees.
  HWND window = CreateWindowExW(0, L"STATIC", NULL, 0, 0, 0, 0, 0, HWND_MESSAGE, NULL, NULL, NULL);
  bool is_there = window && open_clipboard(window);
  if (is_there) {
    UINT formats[2];
    HGLOBAL memory[2];
    size_t count = gt_clip_pack(html, html_size, text, text_size, formats, memory);
    is_there = EmptyClipboard();
    for (size_t i = 0; i < count; i++) is_there = give(formats[i], memory[i]) && is_there;
    CloseClipboard();
  }
  if (window) DestroyWindow(window);
  return is_there;
}
void gt_clip_drop(const uint8_t *name, size_t size) { (void)name; (void)size; }
