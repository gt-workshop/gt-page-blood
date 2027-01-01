// What somebody drags over a window or out of it on Windows, where programs use OLE for that. `ui` knows nothing of it.
#define COBJMACROS
#define UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <ole2.h>
#include <shlobj.h>
#include <stdlib.h>
#include "../shared/news.h"
#include "../shared/picture.h"

// What `ui` has for a window of its own, which it knows by a number.
extern void *blood_win_hwnd_for_host(uint64_t host);
// In packages/host/native/windows/clipboard.c.
extern size_t gt_clip_pack(const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size, UINT formats[2], HGLOBAL memory[2]);
extern uint64_t gt_clip_take_dropped(IDataObject *from);

struct window {
  struct drops drops;
  // What the system calls for everything that is dragged over the window, once that is open for it.
  IDropTarget target;
  bool is_open;
  HWND handle;
  // Shows the picture that another program gives to what it drags. Only there once something has been dragged.
  IDropTargetHelper *picture;
  // The program, and a thread that lets the system move something from this window.
  LONG users;
};
// The window that something comes from, as long as the system moves it.
static struct window *_Atomic source;

static void leave(struct window *w) {
  if (InterlockedDecrement(&w->users)) return;
  gt_drops_forget(&w->drops);
  free(w);
}

// What is dragged over the window.

// Without the system's `CONTAINING_RECORD`, which looks for the place of `target` in a window at NULL. C doesn't allow that.
static struct window *of(IDropTarget *target) { return (struct window *)((char *)target - offsetof(struct window, target)); }
static HRESULT STDMETHODCALLTYPE target_query(IDropTarget *this, REFIID id, void **out) {
  bool is_it = IsEqualIID(id, &IID_IUnknown) || IsEqualIID(id, &IID_IDropTarget);
  *out = is_it ? this : NULL;
  return is_it ? S_OK : E_NOINTERFACE;
}
// It is there as long as the window.
static ULONG STDMETHODCALLTYPE target_hold(IDropTarget *this) { return (void)this, 1; }

static uint64_t keys_of(DWORD keys) {
  return (keys & MK_SHIFT ? HELD_SHIFT : 0) | (keys & MK_CONTROL ? HELD_CONTROL : 0) | (keys & MK_ALT ? HELD_ALT : 0);
}
// What becomes of something that is dropped, as browsers decide it when a page doesn't.
static DWORD effect_of(DWORD can) {
  return can & DROPEFFECT_MOVE ? DROPEFFECT_MOVE : can & DROPEFFECT_COPY ? DROPEFFECT_COPY : can & DROPEFFECT_LINK;
}
static DWORD over(struct window *w, POINT at, DWORD keys, DWORD can) {
  double scale = GetDpiForWindow(w->handle) / 96.0;
  ScreenToClient(w->handle, &at);
  gt_drops_over(&w->drops, at.x / scale, at.y / scale, keys_of(keys));
  return gt_drops_can_fall(&w->drops) ? effect_of(can) : DROPEFFECT_NONE;
}
static HRESULT STDMETHODCALLTYPE target_enter(IDropTarget *this, IDataObject *data, DWORD keys, POINTL at, DWORD *effect) {
  struct window *w = of(this);
  POINT place = { at.x, at.y };
  *effect = over(w, place, keys, *effect);
  if (!w->picture) CoCreateInstance(&CLSID_DragDropHelper, NULL, CLSCTX_INPROC_SERVER, &IID_IDropTargetHelper, (void **)&w->picture);
  if (w->picture) IDropTargetHelper_DragEnter(w->picture, w->handle, data, &place, *effect);
  return S_OK;
}
static HRESULT STDMETHODCALLTYPE target_over(IDropTarget *this, DWORD keys, POINTL at, DWORD *effect) {
  struct window *w = of(this);
  POINT place = { at.x, at.y };
  *effect = over(w, place, keys, *effect);
  if (w->picture) IDropTargetHelper_DragOver(w->picture, &place, *effect);
  return S_OK;
}
static HRESULT STDMETHODCALLTYPE target_leave(IDropTarget *this) {
  struct window *w = of(this);
  if (w->picture) IDropTargetHelper_DragLeave(w->picture);
  gt_drops_away(&w->drops);
  return S_OK;
}
static HRESULT STDMETHODCALLTYPE target_drop(IDropTarget *this, IDataObject *data, DWORD keys, POINTL at, DWORD *effect) {
  struct window *w = of(this);
  POINT place = { at.x, at.y };
  *effect = over(w, place, keys, *effect);
  if (w->picture) IDropTargetHelper_Drop(w->picture, data, &place, *effect);
  bool is_own = source == w;
  // The other program takes it back as soon as this has answered.
  uint64_t clip = is_own || !*effect ? 0 : gt_clip_take_dropped(data);
  if (!*effect || (!is_own && !clip)) {
    *effect = DROPEFFECT_NONE;
    gt_drops_away(&w->drops);
    return S_OK;
  }
  gt_drops_fell(&w->drops, w->drops.last.x, w->drops.last.y, keys_of(keys), clip);
  return S_OK;
}
static IDropTargetVtbl TARGET = { target_query, target_hold, target_hold, target_enter, target_over, target_leave, target_drop };

// What is dragged out of the window: every format with its memory. The system keeps things of its own here too, such as the
// picture that follows the pointer.

struct kept { FORMATETC format; STGMEDIUM medium; };
struct load { IDataObject object; LONG users; struct kept *kept; size_t count; };

// Gives another program one of its own.
static HRESULT give(const struct kept *one, STGMEDIUM *out) {
  *out = (STGMEDIUM){ .tymed = one->medium.tymed };
  if (one->medium.tymed == TYMED_ISTREAM) {
    out->pstm = one->medium.pstm;
    IStream_AddRef(out->pstm);
    return S_OK;
  }
  out->hGlobal = OleDuplicateData(one->medium.hGlobal, one->format.cfFormat, 0);
  return out->hGlobal ? S_OK : E_OUTOFMEMORY;
}
static struct kept *find(struct load *load, const FORMATETC *wanted) {
  for (size_t i = 0; i < load->count; i++) {
    struct kept *one = &load->kept[i];
    if (one->format.cfFormat == wanted->cfFormat && one->format.dwAspect == wanted->dwAspect && one->format.tymed & wanted->tymed) return one;
  }
  return NULL;
}
// Takes the medium over.
static bool keep(struct load *load, FORMATETC format, STGMEDIUM medium) {
  struct kept *old = find(load, &format);
  if (old) {
    ReleaseStgMedium(&old->medium);
  } else {
    struct kept *more = realloc(load->kept, (load->count + 1) * sizeof *more);
    if (!more) return false;
    load->kept = more;
    old = &more[load->count++];
  }
  *old = (struct kept){ format, medium };
  return true;
}

static HRESULT STDMETHODCALLTYPE load_query(IDataObject *this, REFIID id, void **out) {
  bool is_it = IsEqualIID(id, &IID_IUnknown) || IsEqualIID(id, &IID_IDataObject);
  *out = is_it ? this : NULL;
  if (is_it) IDataObject_AddRef(this);
  return is_it ? S_OK : E_NOINTERFACE;
}
static ULONG STDMETHODCALLTYPE load_hold(IDataObject *this) { return InterlockedIncrement(&((struct load *)this)->users); }
static ULONG STDMETHODCALLTYPE load_leave(IDataObject *this) {
  struct load *load = (struct load *)this;
  LONG users = InterlockedDecrement(&load->users);
  if (users) return users;
  for (size_t i = 0; i < load->count; i++) ReleaseStgMedium(&load->kept[i].medium);
  free(load->kept);
  free(load);
  return 0;
}
static HRESULT STDMETHODCALLTYPE load_get(IDataObject *this, FORMATETC *format, STGMEDIUM *out) {
  struct kept *one = find((struct load *)this, format);
  return one ? give(one, out) : DV_E_FORMATETC;
}
static HRESULT STDMETHODCALLTYPE load_get_here(IDataObject *this, FORMATETC *format, STGMEDIUM *out) { return (void)this, (void)format, (void)out, E_NOTIMPL; }
static HRESULT STDMETHODCALLTYPE load_has(IDataObject *this, FORMATETC *format) { return find((struct load *)this, format) ? S_OK : DV_E_FORMATETC; }
static HRESULT STDMETHODCALLTYPE load_same(IDataObject *this, FORMATETC *in, FORMATETC *out) {
  (void)this;
  *out = *in;
  out->ptd = NULL;
  return DATA_S_SAMEFORMATETC;
}
static HRESULT STDMETHODCALLTYPE load_set(IDataObject *this, FORMATETC *format, STGMEDIUM *medium, BOOL is_ours) {
  if (medium->tymed != TYMED_HGLOBAL && medium->tymed != TYMED_ISTREAM) return DV_E_TYMED;
  STGMEDIUM own = *medium;
  if (!is_ours) {
    HRESULT done = give(&(struct kept){ *format, *medium }, &own);
    if (FAILED(done)) return done;
  }
  return keep((struct load *)this, *format, own) ? S_OK : E_OUTOFMEMORY;
}
static HRESULT STDMETHODCALLTYPE load_list(IDataObject *this, DWORD direction, IEnumFORMATETC **out) {
  struct load *load = (struct load *)this;
  *out = NULL;
  if (direction != DATADIR_GET) return E_NOTIMPL;
  FORMATETC *all = malloc((load->count + 1) * sizeof *all);
  if (!all) return E_OUTOFMEMORY;
  for (size_t i = 0; i < load->count; i++) all[i] = load->kept[i].format;
  HRESULT done = SHCreateStdEnumFmtEtc((UINT)load->count, all, out);
  free(all);
  return done;
}
static HRESULT STDMETHODCALLTYPE load_advise(IDataObject *this, FORMATETC *format, DWORD flags, IAdviseSink *sink, DWORD *out) {
  return (void)this, (void)format, (void)flags, (void)sink, (void)out, OLE_E_ADVISENOTSUPPORTED;
}
static HRESULT STDMETHODCALLTYPE load_unadvise(IDataObject *this, DWORD number) { return (void)this, (void)number, OLE_E_ADVISENOTSUPPORTED; }
static HRESULT STDMETHODCALLTYPE load_advises(IDataObject *this, IEnumSTATDATA **out) { return (void)this, (void)out, OLE_E_ADVISENOTSUPPORTED; }
static IDataObjectVtbl LOAD = {
  load_query, load_hold, load_leave, load_get, load_get_here, load_has, load_same, load_set, load_list, load_advise, load_unadvise, load_advises
};
static struct load *load_of(const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size) {
  struct load *load = calloc(1, sizeof *load);
  if (!load) return NULL;
  load->object.lpVtbl = &LOAD;
  load->users = 1;
  UINT formats[2];
  HGLOBAL memory[2];
  size_t count = gt_clip_pack(html, html_size, text, text_size, formats, memory);
  for (size_t i = 0; i < count; i++) {
    FORMATETC format = { (CLIPFORMAT)formats[i], NULL, DVASPECT_CONTENT, -1, TYMED_HGLOBAL };
    if (!keep(load, format, (STGMEDIUM){ .tymed = TYMED_HGLOBAL, .hGlobal = memory[i] })) GlobalFree(memory[i]);
  }
  return load;
}

// How it is dragged, and when that ends.

static HRESULT STDMETHODCALLTYPE mouse_query(IDropSource *this, REFIID id, void **out) {
  bool is_it = IsEqualIID(id, &IID_IUnknown) || IsEqualIID(id, &IID_IDropSource);
  *out = is_it ? this : NULL;
  return is_it ? S_OK : E_NOINTERFACE;
}
static ULONG STDMETHODCALLTYPE mouse_hold(IDropSource *this) { return (void)this, 1; }
static HRESULT STDMETHODCALLTYPE mouse_goes_on(IDropSource *this, BOOL is_escape, DWORD keys) {
  (void)this;
  // The window has the keyboard, and the system only looks at keys that its own thread gets.
  if (is_escape || GetAsyncKeyState(VK_ESCAPE) < 0) return DRAGDROP_S_CANCEL;
  return keys & (MK_LBUTTON | MK_RBUTTON) ? S_OK : DRAGDROP_S_DROP;
}
static HRESULT STDMETHODCALLTYPE mouse_looks(IDropSource *this, DWORD effect) { return (void)this, (void)effect, DRAGDROP_S_USEDEFAULTCURSORS; }
static IDropSourceVtbl MOUSE = { mouse_query, mouse_hold, mouse_hold, mouse_goes_on, mouse_looks };

// Lets a picture follow the pointer, in every window that wants to show one. The system puts that into what is dragged. It wants
// a bitmap of its own, in which colors aren't darker for what they let through, as in Chromium (`SetDragImage` in
// os_exchange_data_provider_win.cc).
static void show(struct load *load, const struct picture *p) {
  BITMAPINFO kind = { .bmiHeader = { .biSize = sizeof kind.bmiHeader, .biWidth = p->across, .biHeight = -p->down, .biPlanes = 1, .biBitCount = 32 } };
  uint32_t *to = NULL;
  IDragSourceHelper *helper;
  if (!p->pixels || FAILED(CoCreateInstance(&CLSID_DragDropHelper, NULL, CLSCTX_INPROC_SERVER, &IID_IDragSourceHelper, (void **)&helper))) return;
  HBITMAP bitmap = CreateDIBSection(NULL, &kind, DIB_RGB_COLORS, (void **)&to, NULL, 0);
  for (int i = 0; bitmap && i < p->across * p->down; i++) {
    uint32_t from = p->pixels[i], solid = from >> 24;
    to[i] = solid << 24;
    for (int bit = 0; solid && bit < 24; bit += 8) to[i] |= min((from >> bit & 255) * 255 / solid, 255) << bit;
  }
  SHDRAGIMAGE shown = { { p->across, p->down }, { p->x, p->y }, bitmap, CLR_NONE };
  if (bitmap && FAILED(IDragSourceHelper_InitializeFromBitmap(helper, &shown, &load->object))) DeleteObject(bitmap);
  IDragSourceHelper_Release(helper);
}

struct moving { struct window *window; struct load *load; DWORD thread; struct picture picture; };
// The system only comes back when nobody holds it any more. The page has to go on until then: it shows where the thing would
// fall, and scrolls. So this is a thread of its own, which has the mouse together with that of the window.
static DWORD WINAPI move(void *with) {
  struct moving m = *(struct moving *)with;
  free(with);
  HRESULT begun = OleInitialize(NULL);
  AttachThreadInput(GetCurrentThreadId(), m.thread, TRUE);
  IDropSource mouse = { &MOUSE };
  DWORD effect = 0;
  if (SUCCEEDED(begun)) {
    show(m.load, &m.picture);
    DoDragDrop(&m.load->object, &mouse, DROPEFFECT_COPY | DROPEFFECT_MOVE, &effect);
  }
  free((void *)m.picture.pixels);
  AttachThreadInput(GetCurrentThreadId(), m.thread, FALSE);
  IDataObject_Release(&m.load->object);
  source = NULL;
  gt_drops_ended(&m.window->drops);
  leave(m.window);
  if (SUCCEEDED(begun)) OleUninitialize();
  return 0;
}

// Lets things be dropped on a window. The system needs some milliseconds to get ready for that, and the first picture of the
// window shouldn't wait for them, so this happens a moment later.
enum { LATER = 500 };
static void CALLBACK take_part(HWND handle, UINT message, UINT_PTR number, DWORD now) {
  (void)message, (void)now;
  struct window *w = (struct window *)number;
  KillTimer(handle, number);
  if (FAILED(OleInitialize(NULL))) return;
  w->is_open = SUCCEEDED(RegisterDragDrop(handle, &w->target));
  if (!w->is_open) OleUninitialize();
}
// 0 when there is no such window.
uint64_t gt_drops_open(uint64_t host) {
  HWND handle = blood_win_hwnd_for_host(host);
  struct window *w = handle ? calloc(1, sizeof *w) : NULL;
  if (!w) return 0;
  w->target.lpVtbl = &TARGET;
  w->handle = handle;
  w->users = 1;
  SetTimer(handle, (UINT_PTR)w, LATER, take_part);
  return (uint64_t)(uintptr_t)w;
}
void gt_drops_close(uint64_t window) {
  struct window *w = (struct window *)(uintptr_t)window;
  KillTimer(w->handle, (UINT_PTR)w);
  if (w->is_open) {
    RevokeDragDrop(w->handle);
    if (w->picture) IDropTargetHelper_Release(w->picture);
    OleUninitialize();
  }
  leave(w);
}
// Lets the system move something from now on. False when it doesn't, because nobody holds the button any more.
bool gt_drops_start(uint64_t window, const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size, const uint8_t *picture,
                    size_t picture_size, uint32_t across, double x, double y, double width, double height, double held_x, double held_y) {
  struct window *w = (struct window *)(uintptr_t)window;
  if (source || !w->is_open || GetKeyState(VK_LBUTTON) >= 0) return false;
  struct load *load = load_of(html, html_size, text, text_size);
  struct moving *m = load ? malloc(sizeof *m) : NULL;
  if (!m) {
    if (load) IDataObject_Release(&load->object);
    return false;
  }
  double scale = GetDpiForWindow(w->handle) / 96.0;
  *m = (struct moving){ w, load, GetCurrentThreadId(), gt_drops_picture(picture, picture_size, across, width, height, held_x - x, held_y - y, scale) };
  InterlockedIncrement(&w->users);
  source = w;
  HANDLE thread = CreateThread(NULL, 0, move, m, 0, NULL);
  if (thread) return CloseHandle(thread), true;
  source = NULL;
  InterlockedDecrement(&w->users);
  IDataObject_Release(&load->object);
  free((void *)m->picture.pixels);
  free(m);
  return false;
}
