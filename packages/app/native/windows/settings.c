// The contrast theme that somebody has chosen in the settings of Windows, how large they want all text, and what they can point
// with. Chromium asks for these in the same way: see os_settings_provider_win.cc, native_color_mixers_win.cc,
// uwp_text_scale_factor.cc and pointer_device_win.cc there.
#define UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <powrprof.h>
#include <stdbool.h>
#include <stdint.h>

void gt_app_wake(void);

#define COUNT(array) (sizeof(array) / sizeof *(array))

// The colors of the theme as 0xRRGGBBAA, in the order of `Contrast` in packages/styles, or nothing but 0 without one. All of
// it is only looked up again when Windows says that it may have changed.
static const int names[] = {
    COLOR_WINDOW, COLOR_WINDOWTEXT, COLOR_HOTLIGHT, COLOR_BTNFACE, COLOR_BTNTEXT, COLOR_HIGHLIGHT, COLOR_HIGHLIGHTTEXT, COLOR_GRAYTEXT
};
static uint32_t colors[COUNT(names)];
static uint32_t pointers;
static double text_size = 1;
static bool is_known;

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
static void look(void) {
    if (is_known) return;
    is_known = true;
    bool is_on = has_contrast();
    for (size_t i = 0; i < COUNT(names); i++) {
        DWORD color = GetSysColor(names[i]);
        uint32_t red = GetRValue(color), green = GetGValue(color), blue = GetBValue(color);
        colors[i] = is_on ? red << 24 | green << 16 | blue << 8 | 0xFF : 0;
    }
    pointers = find_pointers();
    text_size = find_text_size();
}

// The window has heard that something may be different now.
void gt_app_look_again(void) {
    is_known = false;
    gt_app_wake();
}
uint32_t gt_app_contrast(uint32_t which) { look(); return which < COUNT(colors) ? colors[which] : 0; }
uint32_t gt_app_pointers(void) { look(); return pointers; }
double gt_app_text_size(uint64_t window) { (void)window; look(); return text_size; }
