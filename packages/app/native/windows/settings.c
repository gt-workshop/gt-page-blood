// The contrast theme that somebody has chosen in the settings of Windows, how large they want all text, what they can point with,
// and what the system's own windows look like. Chromium asks for these in the same way: see os_settings_provider_win.cc,
// native_color_mixers_win.cc, uwp_text_scale_factor.cc, pointer_device_win.cc and system_fonts_win.cc there.
#define UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <powrprof.h>
#include <stdbool.h>
#include <stdint.h>

void gt_app_wake(void);

#define COUNT(array) (sizeof(array) / sizeof *(array))
#include <stdio.h>
#include <stdlib.h>
static double try_ms(void) { LARGE_INTEGER n, f; QueryPerformanceCounter(&n); QueryPerformanceFrequency(&f); return n.QuadPart * 1e3 / f.QuadPart; }
static void try_say(const char *what, double since) { if (getenv("GT_TIMES")) { fprintf(stderr, "GT_TIMES %.2f %s %.2f\n", try_ms(), what, try_ms() - since); fflush(stderr); } }

// The colors of the theme as 0xRRGGBBAA, in the order of `Contrast` in packages/styles, or nothing but 0 without one. All of
// it is only looked up again when Windows says that it may have changed.
static const int names[] = {
    COLOR_WINDOW, COLOR_WINDOWTEXT, COLOR_HOTLIGHT, COLOR_BTNFACE, COLOR_BTNTEXT, COLOR_HIGHLIGHT, COLOR_HIGHLIGHTTEXT, COLOR_GRAYTEXT
};
static uint32_t colors[COUNT(names)];
static uint32_t pointers;
static double text_size = 1;
static bool is_dark, is_known;

static bool has_contrast(void) {
    HIGHCONTRASTW theme = {.cbSize = sizeof theme};
    return SystemParametersInfoW(SPI_GETHIGHCONTRAST, sizeof theme, &theme, 0) && theme.dwFlags & HCF_HIGHCONTRASTON;
}
// Whether somebody holds the computer in their hands, without a keyboard.
static bool is_tablet(void) {
    if (!GetSystemMetrics(SM_MAXIMUMTOUCHES) || GetSystemMetrics(SM_SYSTEMDOCKED)) return false;
    AR_STATE turning = AR_ENABLED;
    if (GetAutoRotationState(&turning) && turning & (AR_NOT_SUPPORTED | AR_LAPTOP | AR_NOSENSOR)) return false;
    POWER_PLATFORM_ROLE role = PowerDeterminePlatformRoleEx(POWER_PLATFORM_ROLE_V2);
    return (role == PlatformRoleMobile || role == PlatformRoleSlate) && !GetSystemMetrics(SM_CONVERTIBLESLATEMODE);
}
static uint32_t find_pointers(void) {
    enum { MOUSE = 1, TOUCH = 2 };
    // Windows says that there is a mouse even where there never was one.
    if (is_tablet()) return TOUCH;
    int screen = GetSystemMetrics(SM_DIGITIZER);
    bool is_touched = screen & NID_READY && screen & (NID_INTEGRATED_TOUCH | NID_EXTERNAL_TOUCH);
    return (GetSystemMetrics(SM_MOUSEPRESENT) ? MOUSE : 0) | (is_touched ? TOUCH : 0);
}
// "Text size" in the settings for accessibility: between 100 and 225 percent. Nothing is there before somebody has changed it.
static double find_text_size(void) {
    DWORD percent = 0, size = sizeof percent;
    RegGetValueW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Accessibility", L"TextScaleFactor", RRF_RT_REG_DWORD, NULL, &percent, &size);
    return percent > 100 && percent <= 225 ? percent / 100.0 : 1;
}
// "Choose your default app mode" in the settings for colors.
static bool find_dark(void) {
    DWORD is_light = 1, size = sizeof is_light;
    RegGetValueW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize", L"AppsUseLightTheme", RRF_RT_REG_DWORD, NULL,
                 &is_light, &size);
    return !is_light;
}
static void look(void) {
    if (is_known) return;
    is_known = true;
    double at = try_ms();
    bool is_on = has_contrast();
    for (size_t i = 0; i < COUNT(names); i++) {
        DWORD color = GetSysColor(names[i]);
        uint32_t red = GetRValue(color), green = GetGValue(color), blue = GetBValue(color);
        colors[i] = is_on ? red << 24 | green << 16 | blue << 8 | 0xFF : 0;
    }
    pointers = find_pointers();
    text_size = find_text_size();
    is_dark = find_dark();
    try_say("around:looked", at);
}

// The window has heard that something may be different now.
void gt_app_look_again(void) {
    is_known = false;
    gt_app_wake();
}
uint32_t gt_app_contrast(uint32_t which) { look(); return which < COUNT(colors) ? colors[which] : 0; }
uint32_t gt_app_pointers(void) { look(); return pointers; }
double gt_app_text_size(uint64_t window) { (void)window; look(); return text_size; }
bool gt_app_is_dark(void) { look(); return is_dark; }
// The font of its messages, which Windows has in one size for everybody.
uint64_t gt_app_font(uint8_t *name, size_t room) {
    NONCLIENTMETRICSW fonts = {.cbSize = sizeof fonts};
    if (!SystemParametersInfoW(SPI_GETNONCLIENTMETRICS, sizeof fonts, &fonts, 0)) return 0;
    int size = WideCharToMultiByte(CP_UTF8, 0, fonts.lfMessageFont.lfFaceName, -1, (char *)name, (int)room, NULL, NULL);
    return size > 0 ? size - 1 : 0;
}
// Its windows have no themes with names.
uint64_t gt_app_theme(uint8_t *name, size_t room) { return (void)name, (void)room, 0; }
