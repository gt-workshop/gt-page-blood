// The app around its window on Windows: the menu bar with its keys, the frame of the window, and questions. All of it belongs
// to the main thread, apart from gt_app_wake.
#define UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <commctrl.h>
#include <shobjidl.h>
#include <wininet.h>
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
// In again.c: an input method wants to make another word of a finished one.
LRESULT gt_app_convert(uint64_t window, WPARAM what, LPARAM with);

#define COUNT(array) (sizeof(array) / sizeof *(array))

// A text for the system, which whoever asks for it has to free.
static wchar_t *wide(const void *bytes, size_t size) {
    int count = size ? MultiByteToWideChar(CP_UTF8, 0, bytes, (int)size, NULL, 0) : 0;
    wchar_t *text = calloc((size_t)count + 1, sizeof *text);
    if (text && count) MultiByteToWideChar(CP_UTF8, 0, bytes, (int)size, text, count);
    return text;
}

// The name of the app in the taskbar, which its shortcut in the Start menu has too. Nothing for one that isn't installed.
void gt_app_begin(const uint8_t *id, size_t size, bool is_hidden) {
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

// What somebody has chosen, by its line in the menus, until the program asks for it.

static int64_t chosen[32];
static size_t chosen_count;
// A byte for each line: whether it can be chosen now.
static uint8_t allowed[256];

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
int64_t gt_app_next(void) {
    if (!chosen_count) return -1;
    int64_t line = chosen[0];
    memmove(chosen, chosen + 1, --chosen_count * sizeof *chosen);
    return line;
}
void gt_app_allow(const uint8_t *lines, size_t count) {
    memset(allowed, 0, sizeof allowed);
    memcpy(allowed, lines, count < sizeof allowed ? count : sizeof allowed);
}

// The menus. A line has the command FIRST + its number.

enum { FIRST = 0x100 };
// The keys of the menus.
static HACCEL keys;
static ACCEL listed[64];
static int listed_count;
// The window's own procedure, its number in `ui`, and its least size in points.
static WNDPROC original;
static uint64_t own_number;
static double least_width, least_height;

// Another key does the same as a line.
static void listen_to(WORD key, BYTE mods, int64_t line) {
    if (listed_count < (int)COUNT(listed)) listed[listed_count++] = (ACCEL){.fVirt = mods | FVIRTKEY, .key = key, .cmd = (WORD)(FIRST + line)};
}
// The keys of a line, with the marks for Control, Shift and Alt. A Mac's Control key has none here.
static void add_keys(const char *marks, unsigned key, int64_t line) {
    BYTE mods = (marks[0] == '1' ? FCONTROL : 0) | (marks[1] == '1' ? FSHIFT : 0) | (marks[2] == '1' ? FALT : 0);
    switch (key) {
    case 0xF70E: listen_to(VK_F11, mods, line); break;
    case '+':
        listen_to(VK_OEM_PLUS, mods, line);
        listen_to(VK_OEM_PLUS, mods | FSHIFT, line);
        listen_to(VK_ADD, mods, line);
        break;
    case '-':
        listen_to(VK_OEM_MINUS, mods, line);
        listen_to(VK_SUBTRACT, mods, line);
        break;
    case '0':
        listen_to('0', mods, line);
        listen_to(VK_NUMPAD0, mods, line);
        break;
    default: listen_to((WORD)(key >= 'a' && key <= 'z' ? key - 'a' + 'A' : key), mods, line);
    }
}
// What a line says, with its keys on the right.
static void describe(char *out, size_t room, const char *label, const char *marks, unsigned key) {
    char last[2] = {(char)(key >= 'a' && key <= 'z' ? key - 'a' + 'A' : key), 0};
    if (!key) snprintf(out, room, "%s", label);
    else snprintf(out, room, "%s\t%s%s%s%s", label, marks[0] == '1' ? "Ctrl+" : "", marks[2] == '1' ? "Alt+" : "",
                  marks[1] == '1' ? "Shift+" : "", key == 0xF70E ? "F11" : last);
}
// Takes what comes before the next mark, and goes on behind it.
static char *take(char **rest, char mark) {
    char *own = *rest, *end = strchr(own, mark);
    *rest = end ? end + 1 : own + strlen(own);
    if (end) *end = 0;
    return own;
}
static HMENU menus_of(char *rows) {
    HMENU bar = CreateMenu(), last = NULL;
    for (int64_t line = 0; *rows; line++) {
        char *row = take(&rows, '\n');
        char *depth = take(&row, '\t'), *marks = take(&row, '\t'), *key = take(&row, '\t'), *own = take(&row, '\t'), text[256];
        unsigned number = (unsigned)strtoul(key, NULL, 10);
        describe(text, sizeof text, row, strlen(marks) == 4 ? marks : "0000", number);
        wchar_t *label = wide(text, strlen(text));
        if (!strcmp(depth, "0")) {
            last = CreatePopupMenu();
            AppendMenuW(bar, MF_POPUP, (UINT_PTR)last, label);
        } else if (!*row) {
            AppendMenuW(last, MF_SEPARATOR, 0, NULL);
        } else {
            AppendMenuW(last, MF_STRING, (UINT_PTR)(FIRST + line), label);
            // Whatever has the focus hears the others by itself.
            if (number && strcmp(own, "focus")) add_keys(marks, number, line);
        }
        free(label);
    }
    return bar;
}

// The menu bar goes away while the window fills the screen, as in the original. Its keys stay.
static HMENU menus;
static bool fills_screen(HWND window) { return window && !(GetWindowLongPtrW(window, GWL_STYLE) & WS_THICKFRAME); }
static void show_menus(HWND window) {
    HMENU wanted = fills_screen(window) ? NULL : menus;
    if (GetMenu(window) != wanted) SetMenu(window, wanted);
}

static LRESULT CALLBACK hear(HWND window, UINT message, WPARAM one, LPARAM two) {
    switch (message) {
    case WM_STYLECHANGED: if ((int)one == GWL_STYLE) show_menus(window); break;
    case WM_COMMAND:
        if (two || LOWORD(one) < FIRST) break;
        if (chosen_count < COUNT(chosen)) chosen[chosen_count++] = LOWORD(one) - FIRST;
        gt_app_wake();
        return 0;
    case WM_INITMENUPOPUP:
        for (int i = 0; i < GetMenuItemCount((HMENU)one); i++) {
            UINT line = GetMenuItemID((HMENU)one, i) - FIRST;
            if (line < sizeof allowed) EnableMenuItem((HMENU)one, (UINT)i, MF_BYPOSITION | (allowed[line] ? MF_ENABLED : MF_GRAYED));
        }
        break;
    case WM_KEYDOWN:
    case WM_SYSKEYDOWN: {
        MSG pressed = {.hwnd = window, .message = message, .wParam = one, .lParam = two};
        if (keys && TranslateAcceleratorW(window, keys, &pressed)) return 0;
        break;
    }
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
    }
    return CallWindowProcW(original, window, message, one, two);
}
void gt_app_menus(uint64_t number, const uint8_t *rows, size_t size, int64_t show, int64_t quit) {
    // The system has nothing of its own for these two.
    (void)show, (void)quit;
    HWND window = blood_win_hwnd_for_host(number);
    char *text = calloc(size + 1, 1);
    if (!window || !text) return free(text);
    memcpy(text, rows, size);
    if (keys) DestroyAcceleratorTable(keys);
    listed_count = 0;
    HMENU before = menus;
    menus = menus_of(text);
    show_menus(window);
    if (before) DestroyMenu(before);
    keys = CreateAcceleratorTableW(listed, listed_count);
    free(text);
}

// Opens a menu with such rows at a place of the window, and waits until somebody has chosen one of them or gone elsewhere. Gives
// its number, or -1.
int64_t gt_app_open_menu(uint64_t number, const uint8_t *rows, size_t size, double x, double y) {
    HWND window = blood_win_hwnd_for_host(number);
    char *text = calloc(size + 1, 1), *rest = text;
    if (!window || !text) return free(text), -1;
    memcpy(text, rows, size);
    HMENU menu = CreatePopupMenu();
    for (UINT_PTR line = 1; *rest; line++) {
        char *row = take(&rest, '\n');
        // What it says comes after four other things.
        for (int i = 0; i < 4; i++) take(&row, '\t');
        wchar_t *label = wide(row, strlen(row));
        AppendMenuW(menu, *row ? MF_STRING : MF_SEPARATOR, line, label);
        free(label);
    }
    free(text);
    double scale = GetDpiForWindow(window) / 96.0;
    POINT at = {(LONG)(x * scale), (LONG)(y * scale)};
    ClientToScreen(window, &at);
    // The window hears nothing of it, because it would take the lines for those of its menu bar.
    int line = TrackPopupMenuEx(menu, TPM_RETURNCMD | TPM_NONOTIFY | TPM_RIGHTBUTTON, at.x, at.y, window, NULL);
    DestroyMenu(menu);
    return line - 1;
}

// The window.

void gt_app_wait(uint32_t ms) { blood_ui_wait(ms); }
// What the borders, the title and the menus leave of a window, all in points.
static RECT borders(void) {
    RECT around = {0};
    AdjustWindowRectExForDpi(&around, WS_OVERLAPPEDWINDOW, TRUE, 0, 96);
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
    SetForegroundWindow(window);
}
// Nobody does while it is in the taskbar.
bool gt_app_is_seen(uint64_t number) { return !IsIconic(blood_win_hwnd_for_host(number)); }
bool gt_app_fills_screen(uint64_t number) { return fills_screen(blood_win_hwnd_for_host(number)); }
// Whether the computer has a connection.
bool gt_app_is_online(void) {
    DWORD kind;
    return InternetGetConnectedState(&kind, 0);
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
    TASKDIALOG_BUTTON buttons[] = {{FIRST, texts[2]}, {FIRST + 1, texts[3]}};
    gt_app_front(number);
    int button = show_dialog(window, TD_WARNING_ICON, texts[0], texts[1], buttons, COUNT(buttons));
    for (size_t i = 0; i < COUNT(texts); i++) free(texts[i]);
    return button == FIRST + 1;
}
void gt_app_tell(const uint8_t *message, size_t message_size, const uint8_t *detail, size_t detail_size) {
    wchar_t *texts[] = {wide(message, message_size), wide(detail, detail_size)};
    show_dialog(NULL, TD_ERROR_ICON, texts[0], texts[1], NULL, 0);
    for (size_t i = 0; i < COUNT(texts); i++) free(texts[i]);
}
