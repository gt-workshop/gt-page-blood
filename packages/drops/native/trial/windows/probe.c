// Drags something over a window by the methods that the system calls. Kinds go by their names on a Mac, and what becomes of a
// thing by the numbers there, so that the tests are the same.
#define COBJMACROS
#define UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <ole2.h>
#include <shlobj.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

extern void *blood_win_hwnd_for_host(uint64_t host);

static IDataObject *dragged;

void gt_probe_stay_out(void) {}

// A memory with zeros after the text.
static HGLOBAL memory_of(const void *data, size_t size) {
  HGLOBAL memory = GlobalAlloc(GMEM_MOVEABLE | GMEM_ZEROINIT, size + 2);
  if (!memory) return NULL;
  memcpy(GlobalLock(memory), data, size);
  GlobalUnlock(memory);
  return memory;
}
static HGLOBAL wide_of(const char *text, size_t size) {
  wchar_t out[1024];
  int length = MultiByteToWideChar(CP_UTF8, 0, text, (int)size, out, 1024);
  return memory_of(out, (size_t)length * sizeof *out);
}
// Says first where the piece begins and ends, as everybody has to.
static HGLOBAL html_of(const char *text, size_t size) {
  const char *head = "Version:0.9\r\nStartHTML:%08d\r\nEndHTML:%08d\r\nStartFragment:%08d\r\nEndFragment:%08d\r\n", *begin = "<html><body>", *end = "</body></html>";
  char out[2048];
  int from = snprintf(NULL, 0, head, 0, 0, 0, 0), at = from + (int)strlen(begin);
  int length = snprintf(out, sizeof out, head, from, at + (int)size + (int)strlen(end), at, at + (int)size);
  length += snprintf(out + length, sizeof out - (size_t)length, "%s%.*s%s", begin, (int)size, text, end);
  return memory_of(out, (size_t)length);
}
static HGLOBAL files_of(const char *path, size_t size) {
  struct { DROPFILES head; char path[MAX_PATH + 2]; } out = { .head = { .pFiles = sizeof(DROPFILES) } };
  memcpy(out.path, path, size < MAX_PATH ? size : MAX_PATH);
  return memory_of(&out, sizeof out);
}
// Lets another program drag something by the system's name for its kind. Without a kind, it has nothing after this.
void gt_probe_put(const uint8_t *board, size_t board_size, const uint8_t *kind, size_t kind_size, const uint8_t *text, size_t size) {
  (void)board, (void)board_size;
  if (!kind_size) {
    if (dragged) IDataObject_Release(dragged);
    dragged = NULL;
    SHCreateDataObject(NULL, 0, NULL, NULL, &IID_IDataObject, (void **)&dragged);
    return;
  }
  char name[64];
  snprintf(name, sizeof name, "%.*s", (int)kind_size, (const char *)kind);
  const char *what = (const char *)text;
  UINT format;
  HGLOBAL memory;
  if (strcmp(name, "public.utf8-plain-text") == 0) format = CF_UNICODETEXT, memory = wide_of(what, size);
  else if (strcmp(name, "public.html") == 0) format = RegisterClipboardFormatA("HTML Format"), memory = html_of(what, size);
  else if (strcmp(name, "public.file-url") == 0) format = CF_HDROP, memory = files_of(what, size);
  else if (strcmp(name, "CF_TEXT") == 0) format = CF_TEXT, memory = memory_of(what, size);
  else if (strcmp(name, "UniformResourceLocator") == 0) format = RegisterClipboardFormatA(name), memory = memory_of(what, size);
  else format = RegisterClipboardFormatA(name), memory = wide_of(what, size);
  FORMATETC kept = { (CLIPFORMAT)format, NULL, DVASPECT_CONTENT, -1, TYMED_HGLOBAL };
  STGMEDIUM medium = { .tymed = TYMED_HGLOBAL, .hGlobal = memory };
  if (!dragged || FAILED(IDataObject_SetData(dragged, &kept, &medium, TRUE))) GlobalFree(memory);
}

// What the system calls for a window. It isn't there at once, because that waits for a quiet moment.
static IDropTarget *target_of(HWND window) {
  static HWND known;
  IDropTarget *found = GetPropW(window, L"OleDropTargetInterface");
  for (int i = 0; !found && window != known && i < 300; i++) {
    for (MSG message; PeekMessageW(&message, window, 0, 0, PM_REMOVE);) DispatchMessageW(&message);
    Sleep(10);
    found = GetPropW(window, L"OleDropTargetInterface");
  }
  known = window;
  return found;
}
enum { MAC_COPY = 1, MAC_LINK = 2, MAC_MOVE = 16 };
// What happens to it, as `Step` in probe.blood has it.
enum { ENTER, MOVE_ON, LEAVE, FALL };
// Gives what the window says about it. The place is in points from the top left corner of the window.
uint64_t gt_probe_drag(uint64_t host, uint32_t step, double x, double y, uint64_t can, const uint8_t *board, size_t size, bool is_own) {
  (void)board, (void)size, (void)is_own;
  HWND window = blood_win_hwnd_for_host(host);
  IDropTarget *target = window ? target_of(window) : NULL;
  if (!dragged) gt_probe_put(NULL, 0, NULL, 0, NULL, 0);
  if (!target || !dragged) return 0;
  double scale = GetDpiForWindow(window) / 96.0;
  POINT place = { (LONG)(x * scale), (LONG)(y * scale) };
  ClientToScreen(window, &place);
  POINTL at = { place.x, place.y };
  DWORD effect = (can & MAC_COPY ? DROPEFFECT_COPY : 0) | (can & MAC_LINK ? DROPEFFECT_LINK : 0) | (can & MAC_MOVE ? DROPEFFECT_MOVE : 0);
  switch (step) {
    case ENTER: IDropTarget_DragEnter(target, dragged, MK_LBUTTON, at, &effect); break;
    case MOVE_ON: IDropTarget_DragOver(target, MK_LBUTTON, at, &effect); break;
    case LEAVE: IDropTarget_DragLeave(target); return 0;
    case FALL: IDropTarget_Drop(target, dragged, 0, at, &effect); break;
  }
  return effect == DROPEFFECT_MOVE ? MAC_MOVE : effect == DROPEFFECT_COPY ? MAC_COPY : effect == DROPEFFECT_LINK ? MAC_LINK : 0;
}
