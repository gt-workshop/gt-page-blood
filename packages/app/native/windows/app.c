// The app around its window on Windows: the frame of the window with the menu of its title, and questions. The window shows the app's
// menus and the one of a text by itself and hears their keys. All of this belongs to the main thread, apart from gt_app_wake.
#define UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <commctrl.h>
#include <shobjidl.h>
#include <wininet.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// What `ui` has for a window of its own, which it knows by a number.
void *blood_win_hwnd_for_host(uint64_t window);
void blood_win_wake_ui(void);
void blood_ui_wait(uint64_t ms);
uint64_t blood_ui_set_visible(uint64_t window, uint64_t visible);
// In settings.c: colors, devices and the size of text may be different now.
void gt_app_look_again(void);
// Says that the start of the app went well.
void gt_app_settle(void);
// In again.c: an input method wants to make another word of a finished one.
LRESULT gt_app_convert(uint64_t window, WPARAM what, LPARAM with);

#define COUNT(array) (sizeof(array) / sizeof *(array))
#include <stdio.h>
#include <stdlib.h>
static double try_ms(void) { LARGE_INTEGER n, f; QueryPerformanceCounter(&n); QueryPerformanceFrequency(&f); return n.QuadPart * 1e3 / f.QuadPart; }
static void try_say(const char *what, double since) { if (getenv("GT_TIMES")) { fprintf(stderr, "GT_TIMES %.2f %s %.2f\n", try_ms(), what, try_ms() - since); fflush(stderr); } }

// A text for the system, which whoever asks for it has to free.
static wchar_t *wide(const void *bytes, size_t size) {
    int count = size ? MultiByteToWideChar(CP_UTF8, 0, bytes, (int)size, NULL, 0) : 0;
    wchar_t *text = calloc((size_t)count + 1, sizeof *text);
    if (text && count) MultiByteToWideChar(CP_UTF8, 0, bytes, (int)size, text, count);
    return text;
}

// Whether the system can say at once if there is a connection. The first time, it gets a lot ready for that.
static atomic_bool knows_connection;
static DWORD WINAPI ask_for_connection(void *nothing) {
    DWORD kind;
    double at = try_ms();
    InternetGetConnectedState(&kind, 0);
    atomic_store(&knows_connection, true);
    try_say("beside:online", at);
    return (void)nothing, 0;
}
// The name of the app in the taskbar, which its shortcut in the Start menu has too. Nothing for one that isn't installed.
void gt_app_begin(const uint8_t *id, size_t size, bool is_hidden) {
    HANDLE other = getenv("GT_PLAIN") ? NULL : CreateThread(NULL, 0, ask_for_connection, NULL, 0, NULL);
    if (other) CloseHandle(other);
    else atomic_store(&knows_connection, true);
    if (!size || is_hidden) return;
    wchar_t *name = wide(id, size);
    if (name) SetCurrentProcessExplicitAppUserModelID(name);
    free(name);
}
// The installer waits until the Electron app has ended, and starts this one.
void gt_app_follow(void) {}
// Windows draws with the processor by itself where it has to.
bool gt_app_bring_driver(const uint8_t *folder, size_t size) { return (void)folder, (void)size, false; }
void gt_app_forget_driver(void) {}
// Only the program that somebody has just started may say who comes to the front.
void gt_app_let_front(void) { AllowSetForegroundWindow(ASFW_ANY); }
void gt_app_take_token(const uint8_t *token, size_t size) { (void)token, (void)size; }

void gt_app_wake(void) { blood_win_wake_ui(); }
// Our window shows by itself what there is to say about what is below the pointer. See `Screen.show_tips`.
void gt_app_hint(uint64_t window, const uint8_t *text, size_t size) { (void)window, (void)text, (void)size; }

// Only a Mac puts something in the place of a word, and has a bubble for that.
void gt_app_suggest(uint64_t window, const uint8_t *text, size_t size, double x, double y, double width, double height) {
    (void)window, (void)text, (void)size, (void)x, (void)y, (void)width, (void)height;
}
int32_t gt_app_said(uint64_t window) { return (void)window, 0; }
bool gt_app_withdraw(uint64_t window) { return (void)window, true; }

// Only a Mac hands what is selected to other programs, and has a dictionary and a voice for every app.
void gt_app_serve(uint64_t window, bool has_text, bool takes_text) { (void)window, (void)has_text, (void)takes_text; }
void gt_app_give(uint64_t window, const uint8_t *text, size_t size) { (void)window, (void)text, (void)size; }
int64_t gt_app_returned(uint64_t window) { return (void)window, -1; }
void gt_app_take(uint64_t window, uint8_t *out, size_t room) { (void)window, (void)out, (void)room; }
bool gt_app_looked_up(uint64_t window, double *out, size_t room) { return (void)window, (void)out, (void)room, false; }
void gt_app_define(uint64_t window, const uint8_t *text, size_t size, double points, double x, double y) {
    (void)window, (void)text, (void)size, (void)points, (void)x, (void)y;
}
void gt_app_speak(const uint8_t *text, size_t size) { (void)text, (void)size; }

// The window has the menus.
void gt_app_menus(const uint8_t *rows, size_t size, int64_t show, int64_t quit) {
    (void)rows, (void)size, (void)show, (void)quit;
}
void gt_app_allow(const uint8_t *lines, size_t count) { (void)lines, (void)count; }
int64_t gt_app_next(void) { return -1; }
int64_t gt_app_open_menu(uint64_t window, const uint8_t *rows, size_t size, double x, double y) {
    return (void)window, (void)rows, (void)size, (void)x, (void)y, -1;
}

// The window.

// The window's own procedure, its number in `ui`, and its least size in points.
static WNDPROC original;
static uint64_t own_number;
static double least_width, least_height;

static bool fills_screen(HWND window) { return window && !(GetWindowLongPtrW(window, GWL_STYLE) & WS_THICKFRAME); }

// Opens the window's own menu below its title, as Chromium does: what somebody most likely wants stands out, and nothing else
// waits for keys once the menu has gone.
static void open_own_menu(HWND window) {
    HMENU menu = GetSystemMenu(window, FALSE);
    bool is_large = IsZoomed(window);
    UINT only_large = is_large ? MF_ENABLED : MF_GRAYED, only_small = is_large ? MF_GRAYED : MF_ENABLED;
    EnableMenuItem(menu, SC_RESTORE, only_large);
    EnableMenuItem(menu, SC_MOVE, only_small);
    EnableMenuItem(menu, SC_SIZE, only_small);
    EnableMenuItem(menu, SC_MAXIMIZE, only_small);
    SetMenuDefaultItem(menu, is_large ? SC_RESTORE : SC_MAXIMIZE, FALSE);
    POINT at = {0};
    ClientToScreen(window, &at);
    int chosen = TrackPopupMenuEx(menu, TPM_RETURNCMD | TPM_RIGHTBUTTON, at.x, at.y, window, NULL);
    if (chosen) SendMessageW(window, WM_SYSCOMMAND, (WPARAM)chosen, 0);
}

static LRESULT CALLBACK hear(HWND window, UINT message, WPARAM one, LPARAM two) {
    switch (message) {
    // Alt and the space bar. The system would go on as if there were a menu bar after that, and the next letters would be lost.
    case WM_SYSCOMMAND:
        if ((one & 0xFFF0) != SC_KEYMENU || two != ' ' || fills_screen(window)) break;
        open_own_menu(window);
        return 0;
    case WM_GETMINMAXINFO: {
        LRESULT result = CallWindowProcW(original, window, message, one, two);
        double scale = GetDpiForWindow(window) / 96.0;
        ((MINMAXINFO *)two)->ptMinTrackSize = (POINT){(LONG)(least_width * scale), (LONG)(least_height * scale)};
        return result;
    }
    case WM_IME_REQUEST:
        if (one == IMR_RECONVERTSTRING || one == IMR_CONFIRMRECONVERTSTRING) return gt_app_convert(own_number, one, two);
        break;
    // Windows doesn't tell everybody about a new size of text, but whoever chooses one comes back to this window.
    case WM_ACTIVATE:
    case WM_SYSCOLORCHANGE:
    case WM_SETTINGCHANGE:
    case WM_DEVICECHANGE: gt_app_look_again(); break;
    // Windows ends the app after this.
    case WM_ENDSESSION: if (one) gt_app_settle(); break;
    }
    return CallWindowProcW(original, window, message, one, two);
}

void gt_app_wait(uint32_t ms) { blood_ui_wait(ms); }
// What the borders and the title leave of a window, all in points.
static RECT borders(void) {
    RECT around = {0};
    AdjustWindowRectExForDpi(&around, WS_OVERLAPPEDWINDOW, FALSE, 0, 96);
    return around;
}
double gt_app_width_inside(double width) { RECT around = borders(); return width - (around.right - around.left); }
double gt_app_height_inside(double height) { RECT around = borders(); return height - (around.bottom - around.top); }
// In the middle of the space that the taskbar leaves, and not larger than that.
void gt_app_frame(uint64_t number, double width, double height, double lowest_width, double lowest_height) {
    HWND window = blood_win_hwnd_for_host(number);
    if (!window) return;
    least_width = lowest_width;
    least_height = lowest_height;
    WNDPROC now = (WNDPROC)GetWindowLongPtrW(window, GWLP_WNDPROC);
    if (now != hear) {
        original = now;
        own_number = number;
        SetWindowLongPtrW(window, GWLP_WNDPROC, (LONG_PTR)hear);
    }
    MONITORINFO screen = {.cbSize = sizeof screen};
    if (!GetMonitorInfoW(MonitorFromWindow(window, MONITOR_DEFAULTTOPRIMARY), &screen)) return;
    double scale = GetDpiForWindow(window) / 96.0;
    LONG room_width = screen.rcWork.right - screen.rcWork.left, room_height = screen.rcWork.bottom - screen.rcWork.top;
    LONG own_width = min((LONG)(width * scale), room_width), own_height = min((LONG)(height * scale), room_height);
    SetWindowPos(window, NULL, screen.rcWork.left + (room_width - own_width) / 2, screen.rcWork.top + (room_height - own_height) / 2,
                 own_width, own_height, SWP_NOZORDER | SWP_NOACTIVATE);
}
void gt_app_icon(uint64_t number, const uint8_t *icon, size_t size) { (void)number, (void)icon, (void)size; }
void gt_app_front(uint64_t number) {
    HWND window = blood_win_hwnd_for_host(number);
    if (!window) return;
    if (!IsWindowVisible(window)) blood_ui_set_visible(number, 1);
    if (IsIconic(window)) ShowWindow(window, SW_RESTORE);
    double at = try_ms();
    SetForegroundWindow(window);
    try_say("window:foreground", at);
}
// Nobody does while it is in the taskbar.
bool gt_app_is_seen(uint64_t number) { return !IsIconic(blood_win_hwnd_for_host(number)); }
// `ui` takes the frame away for that.
bool gt_app_fills_screen(uint64_t number) { return fills_screen(blood_win_hwnd_for_host(number)); }
// Whether the computer has a connection. Most have one, so nobody waits for the first answer.
bool gt_app_is_online(void) {
    DWORD kind;
    static int asked;
    double at = try_ms();
    bool is_online = !atomic_load(&knows_connection) || InternetGetConnectedState(&kind, 0);
    if (asked++ < 2) try_say("around:online", at);
    return is_online;
}
// Whether somebody has asked for less motion. The window hears when that changes.
bool gt_app_keeps_still(void) {
    BOOL is_moving = TRUE;
    return SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, 0, &is_moving, 0) && !is_moving;
}
// There is only one setting for everything that moves.
bool gt_app_glides(void) { return !gt_app_keeps_still(); }
// Bars for what is scrolled always stay here. A press beside the piece of one goes by a page.
bool gt_app_keeps_bars(void) { return true; }
bool gt_app_bars_jump(void) { return false; }
// How long the cursor in a text can be seen and then can't, in milliseconds, or 0 when it doesn't blink. Windows doesn't say
// when that changes.
double gt_app_blink(void) {
    UINT time = GetCaretBlinkTime();
    return time == INFINITE ? 0 : time ? time : 500;
}
// Chromium has its own colors for what is selected here.
uint32_t gt_app_selected(bool is_dark) { return (void)is_dark, 0; }
uint32_t gt_app_selected_behind(bool is_dark) { return (void)is_dark, 0; }
bool gt_app_wants_contrast(void) { return false; }
void gt_app_minimize(uint64_t number) { ShowWindow(blood_win_hwnd_for_host(number), SW_MINIMIZE); }
void gt_app_maximize(uint64_t number) {
    HWND window = blood_win_hwnd_for_host(number);
    ShowWindow(window, IsZoomed(window) ? SW_RESTORE : SW_MAXIMIZE);
}
// Questions wait for their answer, so none is left.
void gt_app_clear(uint64_t number) { (void)number; }
// The system asks the window before a session ends.
bool gt_app_should_end(void) { return false; }
bool gt_app_is_lost(uint64_t number) { return (void)number, false; }
void gt_app_hold(bool is_held, const uint8_t *reason, size_t size) { (void)is_held, (void)reason, (void)size; }

// Questions.

typedef HRESULT(WINAPI *Ask)(const TASKDIALOGCONFIG *, int *, int *, BOOL *);
// Shows one of the system's dialogs, and gives the number of the button. The manifest of the app says which version of
// them it gets, and an older one only knows plain boxes.
static int show_dialog(HWND window, PCWSTR icon, const wchar_t *message, const wchar_t *detail, const TASKDIALOG_BUTTON *buttons, UINT count) {
    HMODULE controls = LoadLibraryExW(L"comctl32.dll", NULL, LOAD_LIBRARY_SEARCH_SYSTEM32);
    Ask ask = controls ? (Ask)(void *)GetProcAddress(controls, "TaskDialogIndirect") : NULL;
    TASKDIALOGCONFIG config = {
        .cbSize = sizeof config, .hwndParent = window, .hInstance = GetModuleHandleW(NULL), .pszWindowTitle = L"GT Page",
        .dwFlags = TDF_ALLOW_DIALOG_CANCELLATION | TDF_SIZE_TO_CONTENT | (count ? TDF_USE_COMMAND_LINKS : 0), .pszMainIcon = icon,
        .pszMainInstruction = message, .pszContent = detail, .pButtons = buttons, .cButtons = count
    };
    int button = 0;
    if (ask && SUCCEEDED(ask(&config, &button, NULL, NULL))) return button;
    button = MessageBoxW(window, detail, message, (count ? MB_OKCANCEL | MB_DEFBUTTON2 : MB_OK) | MB_ICONWARNING);
    return count && button == IDOK ? buttons[count - 1].nButtonID : 0;
}
bool gt_app_ask(uint64_t number, const uint8_t *message, size_t message_size, const uint8_t *detail, size_t detail_size,
                const uint8_t *stay, size_t stay_size, const uint8_t *go, size_t go_size) {
    HWND window = blood_win_hwnd_for_host(number);
    if (!window) return true;
    wchar_t *texts[] = {wide(message, message_size), wide(detail, detail_size), wide(stay, stay_size), wide(go, go_size)};
    enum { STAY = 0x100, GO };
    TASKDIALOG_BUTTON buttons[] = {{STAY, texts[2]}, {GO, texts[3]}};
    gt_app_front(number);
    int button = show_dialog(window, TD_WARNING_ICON, texts[0], texts[1], buttons, COUNT(buttons));
    for (size_t i = 0; i < COUNT(texts); i++) free(texts[i]);
    return button == GO;
}
void gt_app_tell(const uint8_t *message, size_t message_size, const uint8_t *detail, size_t detail_size) {
    wchar_t *texts[] = {wide(message, message_size), wide(detail, detail_size)};
    show_dialog(NULL, TD_ERROR_ICON, texts[0], texts[1], NULL, 0);
    for (size_t i = 0; i < COUNT(texts); i++) free(texts[i]);
}
