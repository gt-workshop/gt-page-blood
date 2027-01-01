// Plays films with the engine that Windows has for the `<video>` of a page, which is a part of Media Foundation. It reads,
// decodes and sounds in threads of its own. Only the main thread asks here, and all times are in seconds.
#define COBJMACROS
#define WIN32_LEAN_AND_MEAN
#define _WIN32_WINNT 0x0A00
#include <initguid.h>
#include <windows.h>
// The engine has a function of this name.
#undef GetCurrentTime
#include <math.h>
#include <mfapi.h>
#include <mfmediaengine.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <wincodec.h>

#define DROP(one) do { if (one) { IUnknown_Release((IUnknown *)(one)); (one) = NULL; } } while (0)

struct film {
  // What the engine calls, from any thread. It can go on for a moment after the film is closed.
  IMFMediaEngineNotify hearer;
  LONG uses;
  volatile LONG is_broken, has_come;
  struct film *next;
  uint64_t number;
  IMFMediaEngineEx *engine;
  // The picture that it gave last.
  IWICBitmap *picture;
  UINT width, height;
  double speed, time;
  bool runs, is_told, is_waiting, has_failed;
  // Where it goes next, and when to say that it is there, or 0. On the way it can show other parts.
  double goal, there_at, ready_at;
  bool is_on_the_way, has_shown_some;
};
static struct film *films;
static uint64_t last_film;
static IWICImagingFactory *painter;

// How long the first picture and the one after a movement can take. Then it goes on without them.
static const double FIRST_PATIENCE = 2, PATIENCE = 0.5;

static double now(void) {
  LARGE_INTEGER count, second;
  QueryPerformanceCounter(&count);
  QueryPerformanceFrequency(&second);
  return (double)count.QuadPart / (double)second.QuadPart;
}
static struct film *film_of(uint64_t number) {
  for (struct film *f = films; f; f = f->next) if (f->number == number) return f;
  return NULL;
}

// What the engine calls.

static ULONG STDMETHODCALLTYPE take(IMFMediaEngineNotify *own) {
  return (ULONG)InterlockedIncrement(&((struct film *)own)->uses);
}
static ULONG STDMETHODCALLTYPE leave(IMFMediaEngineNotify *own) {
  LONG left = InterlockedDecrement(&((struct film *)own)->uses);
  if (!left) free(own);
  return (ULONG)left;
}
static HRESULT STDMETHODCALLTYPE ask(IMFMediaEngineNotify *own, REFIID kind, void **out) {
  bool is_known = IsEqualIID(kind, &IID_IUnknown) || IsEqualIID(kind, &IID_IMFMediaEngineNotify);
  *out = is_known ? own : NULL;
  if (is_known) take(own);
  return is_known ? S_OK : E_NOINTERFACE;
}
static HRESULT STDMETHODCALLTYPE hear(IMFMediaEngineNotify *own, DWORD event, DWORD_PTR first, DWORD second) {
  (void)second;
  struct film *f = (struct film *)own;
  // It waits for this one until somebody has heard it.
  if (event == MF_MEDIA_ENGINE_EVENT_NOTIFYSTABLESTATE) SetEvent((HANDLE)first);
  if (event == MF_MEDIA_ENGINE_EVENT_ERROR) InterlockedExchange(&f->is_broken, 1);
  if (event == MF_MEDIA_ENGINE_EVENT_SEEKED) InterlockedExchange(&f->has_come, 1);
  return S_OK;
}
static IMFMediaEngineNotifyVtbl calls = { ask, take, leave, hear };

// What the system has for films, as soon as somebody wants to see the first one. An N edition of Windows has none of it.
static IMFMediaEngineClassFactory *maker(HRESULT (WINAPI **new_attributes)(IMFAttributes **, UINT32)) {
  static IMFMediaEngineClassFactory *made;
  static HRESULT (WINAPI *attributes)(IMFAttributes **, UINT32);
  static bool has_tried;
  if (!has_tried) {
    has_tried = true;
    HMODULE library = LoadLibraryExW(L"mfplat.dll", NULL, LOAD_LIBRARY_SEARCH_SYSTEM32);
    HRESULT (WINAPI *start)(ULONG, DWORD) = library ? (void *)GetProcAddress(library, "MFStartup") : NULL;
    attributes = library ? (void *)GetProcAddress(library, "MFCreateAttributes") : NULL;
    // The thread of a window is one of these already, and then this changes nothing.
    CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
    const DWORD here = CLSCTX_INPROC_SERVER;
    if (start && attributes && SUCCEEDED(start(MF_VERSION, MFSTARTUP_FULL)) &&
        SUCCEEDED(CoCreateInstance(&CLSID_WICImagingFactory, NULL, here, &IID_IWICImagingFactory, (void **)&painter)))
      CoCreateInstance(&CLSID_MFMediaEngineClassFactory, NULL, here, &IID_IMFMediaEngineClassFactory, (void **)&made);
  }
  *new_attributes = attributes;
  return made;
}
static IMFMediaEngineEx *new_engine(struct film *f, bool is_silent) {
  HRESULT (WINAPI *new_attributes)(IMFAttributes **, UINT32);
  IMFMediaEngineClassFactory *all = maker(&new_attributes);
  IMFAttributes *wanted = NULL;
  IMFMediaEngine *engine = NULL;
  IMFMediaEngineEx *more = NULL;
  if (!all || FAILED(new_attributes(&wanted, 2))) return NULL;
  IMFAttributes_SetUnknown(wanted, &MF_MEDIA_ENGINE_CALLBACK, (IUnknown *)&f->hearer);
  // It gives its pictures to whoever asks, and has no window for them.
  IMFAttributes_SetUINT32(wanted, &MF_MEDIA_ENGINE_VIDEO_OUTPUT_FORMAT, DXGI_FORMAT_B8G8R8A8_UNORM);
  IMFMediaEngineClassFactory_CreateInstance(all, is_silent ? MF_MEDIA_ENGINE_FORCEMUTE : 0, wanted, &engine);
  if (engine) IMFMediaEngine_QueryInterface(engine, &IID_IMFMediaEngineEx, (void **)&more);
  DROP(engine);
  DROP(wanted);
  return more;
}

static void forget(struct film *f) {
  if (f->engine) IMFMediaEngineEx_Shutdown(f->engine);
  DROP(f->engine);
  DROP(f->picture);
  leave(&f->hearer);
}

uint64_t gt_videos_open(const uint8_t *address, size_t size, uint32_t is_silent) {
  int length = MultiByteToWideChar(CP_UTF8, 0, (const char *)address, (int)size, NULL, 0);
  struct film *f = length ? calloc(1, sizeof *f) : NULL;
  if (!f) return 0;
  f->hearer.lpVtbl = &calls;
  f->uses = 1;
  f->speed = 1;
  f->goal = NAN;
  BSTR source = SysAllocStringLen(NULL, (UINT)length);
  if (source) MultiByteToWideChar(CP_UTF8, 0, (const char *)address, (int)size, source, length);
  f->engine = source ? new_engine(f, is_silent != 0) : NULL;
  bool can_play = f->engine && SUCCEEDED(IMFMediaEngineEx_SetSource(f->engine, source));
  SysFreeString(source);
  if (!can_play) {
    forget(f);
    return 0;
  }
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

// Goes to one place after the other. Somebody who pulls the line of a film wants more of them than it can show.
static void go_on(struct film *f) {
  if (f->is_on_the_way || isnan(f->goal)) return;
  double to = f->goal;
  f->goal = NAN;
  f->has_shown_some = false;
  InterlockedExchange(&f->has_come, 0);
  f->is_on_the_way = SUCCEEDED(IMFMediaEngineEx_SetCurrentTimeEx(f->engine, to, MF_MEDIA_ENGINE_SEEK_MODE_NORMAL));
  if (!f->is_on_the_way) f->there_at = now();
}
enum { PLAY, PAUSE, SEEK, VOLUME, SPEED, LAND };
void gt_videos_tell(uint64_t number, uint32_t wish, double amount) {
  struct film *f = film_of(number);
  if (!f) return;
  switch (wish) {
    case PLAY:
      f->runs = true;
      IMFMediaEngineEx_Play(f->engine);
      // That takes the speed which is usual for it.
      IMFMediaEngineEx_SetPlaybackRate(f->engine, f->speed);
      break;
    case PAUSE: f->runs = false; IMFMediaEngineEx_Pause(f->engine); break;
    case SEEK: f->goal = amount; go_on(f); break;
    case VOLUME: IMFMediaEngineEx_SetVolume(f->engine, amount); break;
    case SPEED:
      f->speed = amount;
      IMFMediaEngineEx_SetDefaultPlaybackRate(f->engine, amount);
      IMFMediaEngineEx_SetPlaybackRate(f->engine, amount);
      break;
    case LAND: break;
  }
}
// Nobody can let one float here yet.
void gt_videos_float(uint64_t film, double x, double y, double width, double height) {
  (void)film, (void)x, (void)y, (void)width, (void)height;
}

enum { NOTHING, READY, AT, THERE, OVER, WAITING, FAILED_TO, AFLOAT, RUNNING };
uint64_t gt_videos_news(uint64_t number, double *out, size_t room) {
  struct film *f = film_of(number);
  if (!f || room < 4) return NOTHING;
  if (f->is_broken) {
    if (f->has_failed) return NOTHING;
    f->has_failed = true;
    return FAILED_TO;
  }
  USHORT state = IMFMediaEngineEx_GetReadyState(f->engine);
  double time_now = now();
  if (!f->is_told) {
    if (state < MF_MEDIA_ENGINE_READY_HAVE_CURRENT_DATA) return NOTHING;
    if (!f->ready_at) f->ready_at = time_now;
    LONGLONG at;
    bool has_video = IMFMediaEngineEx_HasVideo(f->engine);
    if (has_video && IMFMediaEngineEx_OnVideoStreamTick(f->engine, &at) != S_OK && time_now < f->ready_at + FIRST_PATIENCE)
      return NOTHING;
    DWORD width = 0, height = 0, across = 0, down = 0;
    if (has_video) {
      IMFMediaEngineEx_GetNativeVideoSize(f->engine, &width, &height);
      IMFMediaEngineEx_GetVideoAspectRatio(f->engine, &across, &down);
    }
    out[0] = IMFMediaEngineEx_GetDuration(f->engine);
    // One without an end is live.
    if (!isfinite(out[0])) { f->is_broken = 1; return NOTHING; }
    f->width = width;
    f->height = height;
    // The pixels of some films are no squares. Chromium makes such a film larger in one direction, never smaller.
    double wider = across && down && width && height ? (double)across / down * height / width : 1;
    out[1] = wider > 1 ? round(width * wider) : width;
    out[2] = wider < 1 ? round(height / wider) : height;
    out[3] = IMFMediaEngineEx_HasAudio(f->engine);
    f->is_told = true;
    return READY;
  }
  if (f->is_on_the_way && f->has_come) {
    f->is_on_the_way = false;
    f->there_at = f->has_shown_some ? time_now : time_now + PATIENCE;
    go_on(f);
  }
  if (f->there_at && !f->is_on_the_way && time_now >= f->there_at) { f->there_at = 0; return THERE; }
  bool is_over = IMFMediaEngineEx_IsEnded(f->engine);
  bool is_waiting = f->runs && !is_over && !f->is_on_the_way && state < MF_MEDIA_ENGINE_READY_HAVE_FUTURE_DATA;
  if (is_waiting != f->is_waiting) { f->is_waiting = is_waiting; out[0] = is_waiting; return WAITING; }
  if (is_over && f->runs) {
    f->runs = false;
    // Otherwise it would go on as soon as somebody goes to another part.
    IMFMediaEngineEx_Pause(f->engine);
    return OVER;
  }
  double time = IMFMediaEngineEx_GetCurrentTime(f->engine);
  if (time == f->time || f->is_on_the_way) return NOTHING;
  f->time = out[0] = time;
  return AT;
}

// Says how large the next picture is, if there is one. `gt_videos_read` has to fetch it then.
uint64_t gt_videos_picture(uint64_t number, uint32_t *size, size_t room) {
  struct film *f = film_of(number);
  LONGLONG at;
  if (!f || room < 2 || !f->is_told || !f->width || IMFMediaEngineEx_OnVideoStreamTick(f->engine, &at) != S_OK) return 0;
  if (!f->picture && FAILED(IWICImagingFactory_CreateBitmap(painter, f->width, f->height, &GUID_WICPixelFormat32bppBGRA,
                                                            WICBitmapCacheOnLoad, &f->picture))) return 0;
  RECT all = { 0, 0, (LONG)f->width, (LONG)f->height };
  if (FAILED(IMFMediaEngineEx_TransferVideoFrame(f->engine, (IUnknown *)f->picture, NULL, &all, NULL))) return 0;
  f->has_shown_some = true;
  if (f->there_at) f->there_at = now();
  size[0] = f->width;
  size[1] = f->height;
  return 1;
}
// Red, green, blue and alpha for each pixel. The engine has them the other way around, and nobody sees through its pictures.
void gt_videos_read(uint64_t number, uint8_t *out, size_t room) {
  struct film *f = film_of(number);
  if (!f || !f->picture || room < (size_t)f->width * f->height * 4) return;
  WICRect all = { 0, 0, (INT)f->width, (INT)f->height };
  IWICBitmapLock *held = NULL;
  UINT stride = 0, size = 0;
  BYTE *from = NULL;
  if (FAILED(IWICBitmap_Lock(f->picture, &all, WICBitmapLockRead, &held))) return;
  if (SUCCEEDED(IWICBitmapLock_GetStride(held, &stride)) && SUCCEEDED(IWICBitmapLock_GetDataPointer(held, &size, &from)))
    for (UINT y = 0; y < f->height; y++) {
      const uint32_t *row = (const uint32_t *)(const void *)(from + (size_t)y * stride);
      uint32_t *to = (uint32_t *)(void *)(out + (size_t)y * f->width * 4);
      for (UINT x = 0; x < f->width; x++) {
        uint32_t own = row[x];
        to[x] = 0xff000000u | (own & 0xff00u) | (own >> 16 & 0xffu) | (own & 0xffu) << 16;
      }
    }
  DROP(held);
}
