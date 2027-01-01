// The keyboard that Windows shows on a screen that somebody touches. It is asked for as in Chromium, see
// ui/base/ime/win/on_screen_keyboard_display_manager_input_pane.cc there: on a thread of its own, because that can take long,
// and once nobody has wanted anything else for a moment. The thread begins with the first finger that goes to a text.
#define UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <roapi.h>
#include <winstring.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stdint.h>

void *blood_win_hwnd_for_host(uint64_t window);
void gt_app_wake(void);

// What windows.ui.viewmanagement.h and inputpaneinterop.h say of it in C++, as far as somebody calls it here. Every list begins
// with what all objects can do.
typedef struct Pane Pane;
typedef struct Switch Switch;
typedef struct Panes Panes;
typedef struct Listener Listener;
typedef struct { float x, y, width, height; } Place;
typedef struct { int64_t value; } Token;
#define OF_ALL(Own)                                       \
    HRESULT(WINAPI *as)(Own *, const IID *, void **);     \
    ULONG(WINAPI *keep)(Own *);                           \
    ULONG(WINAPI *drop)(Own *)
struct Pane {
    const struct {
        OF_ALL(Pane);
        void *about[3];
        HRESULT(WINAPI *tell_showing)(Pane *, Listener *, Token *);
        HRESULT(WINAPI *forget_showing)(Pane *, Token);
        HRESULT(WINAPI *tell_hiding)(Pane *, Listener *, Token *);
        HRESULT(WINAPI *forget_hiding)(Pane *, Token);
        HRESULT(WINAPI *covers)(Pane *, Place *);
    } *can;
};
struct Switch {
    const struct {
        OF_ALL(Switch);
        void *about[3];
        HRESULT(WINAPI *show)(Switch *, boolean *);
        HRESULT(WINAPI *hide)(Switch *, boolean *);
    } *can;
};
struct Panes {
    const struct {
        OF_ALL(Panes);
        void *about[3];
        HRESULT(WINAPI *of_window)(Panes *, HWND, const IID *, void **);
    } *can;
};
typedef struct {
    OF_ALL(Listener);
    HRESULT(WINAPI *hear)(Listener *, Pane *, void *);
} ListenerCan;
struct Listener { const ListenerCan *can; };

static const wchar_t NAME[] = L"Windows.UI.ViewManagement.InputPane";
static const IID PANES = {0x75CF2C57, 0x9195, 0x4931, {0x83, 0x32, 0xF0, 0xB4, 0x09, 0xE9, 0x16, 0xAF}};
static const IID PANE = {0x640ADA70, 0x06F3, 0x4C87, {0xA6, 0x78, 0x98, 0x29, 0xC9, 0x12, 0x7C, 0x28}};
static const IID SWITCH = {0x8A6B3F26, 0x7090, 0x4793, {0x94, 0x4C, 0xC3, 0xF2, 0xCD, 0xE2, 0x62, 0x76}};
static const IID LISTENER = {0xB813D684, 0xD953, 0x5A8A, {0x9B, 0x30, 0x78, 0xB7, 0x9F, 0xB9, 0x14, 0x7B}};
static const IID OBJECT = {0x00000000, 0x0000, 0x0000, {0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46}};
// Something that any thread can call.
static const IID AGILE = {0x94EA2B94, 0xE9CC, 0x49E0, {0xC0, 0xFF, 0xEE, 0x64, 0xCA, 0x8F, 0x5B, 0x90}};

// Whether it is there, or on its way, and how much of the window it covers from below, in points.
static atomic_bool is_there;
static _Atomic float covered;

static HRESULT WINAPI listen_as(Listener *own, const IID *kind, void **out) {
    bool is_own = IsEqualIID(kind, &LISTENER) || IsEqualIID(kind, &OBJECT) || IsEqualIID(kind, &AGILE);
    *out = is_own ? own : NULL;
    return is_own ? S_OK : E_NOINTERFACE;
}
// Both listeners are always there.
static ULONG WINAPI count(Listener *own) { return (void)own, 1; }
// Somebody can also let it come or go by hand. Windows Server never says that it has come, but nobody touches the screen of one.
static HRESULT WINAPI hear_showing(Listener *own, Pane *pane, void *about) {
    (void)own, (void)about;
    Place at = {0};
    pane->can->covers(pane, &at);
    atomic_store(&covered, at.height);
    atomic_store(&is_there, true);
    gt_app_wake();
    return S_OK;
}
static HRESULT WINAPI hear_hiding(Listener *own, Pane *pane, void *about) {
    (void)own, (void)pane, (void)about;
    atomic_store(&covered, 0.0f);
    atomic_store(&is_there, false);
    gt_app_wake();
    return S_OK;
}
static Listener showing = {&(const ListenerCan){listen_as, count, count, hear_showing}};
static Listener hiding = {&(const ListenerCan){listen_as, count, count, hear_hiding}};

// The keyboard of a window, or NULL where Windows has none.
static Switch *find(HWND window) {
    static HWND known;
    static Switch *found;
    if (known == window) return found;
    known = window;
    found = NULL;
    HSTRING_HEADER room;
    HSTRING name;
    Panes *panes = NULL;
    Pane *pane = NULL;
    Token token;
    if (FAILED(WindowsCreateStringReference(NAME, sizeof NAME / sizeof *NAME - 1, &room, &name))) return NULL;
    if (FAILED(RoGetActivationFactory(name, &PANES, (void **)&panes))) return NULL;
    if (SUCCEEDED(panes->can->of_window(panes, window, &PANE, (void **)&pane)) &&
        SUCCEEDED(pane->can->as(pane, &SWITCH, (void **)&found))) {
        pane->can->tell_showing(pane, &showing, &token);
        pane->can->tell_hiding(pane, &hiding, &token);
    }
    panes->can->drop(panes);
    return found;
}

// Sent to the thread: whether it should come, and the window.
enum { WISH = WM_APP };
// So many milliseconds, which Chromium has tried out with people.
enum { MOMENT = 300 };

static DWORD WINAPI follow_wishes(void *begun) {
    MSG m;
    // Nobody can send anything to a thread before it has asked for something.
    PeekMessageW(&m, NULL, WM_USER, WM_USER, PM_NOREMOVE);
    SetEvent(begun);
    if (FAILED(RoInitialize(RO_INIT_SINGLETHREADED))) return 1;
    HWND window = NULL;
    bool comes = false;
    UINT_PTR timer = 0;
    while (GetMessageW(&m, NULL, 0, 0) > 0) {
        if (!m.hwnd && m.message == WISH) {
            comes = m.wParam;
            window = (HWND)m.lParam;
            timer = SetTimer(NULL, timer, MOMENT, NULL);
        } else if (!m.hwnd && m.message == WM_TIMER && m.wParam == timer) {
            KillTimer(NULL, timer);
            timer = 0;
            Switch *own = find(window);
            boolean is_done;
            if (own && comes) own->can->show(own, &is_done);
            else if (own) own->can->hide(own, &is_done);
        } else {
            DispatchMessageW(&m);
        }
    }
    return 0;
}

// Lets it come or go, unless it is there or gone already, or somebody has closed it.
void gt_app_keyboard(uint64_t window, bool comes) {
    static DWORD thread;
    if (atomic_exchange(&is_there, comes) == comes) return;
    if (!thread) {
        HANDLE begun = CreateEventW(NULL, TRUE, FALSE, NULL);
        HANDLE one = begun ? CreateThread(NULL, 0, follow_wishes, begun, 0, &thread) : NULL;
        if (one) WaitForSingleObject(begun, INFINITE);
        if (one) CloseHandle(one);
        if (begun) CloseHandle(begun);
    }
    if (thread) PostThreadMessageW(thread, WISH, comes, (LPARAM)blood_win_hwnd_for_host(window));
}
double gt_app_covered(uint64_t window) { return (void)window, atomic_load(&covered); }
