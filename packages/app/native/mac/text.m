// What somebody has set on this Mac for the texts in all apps: the color of what is selected, and how the cursor blinks.
#import <Accessibility/Accessibility.h>
#import <AppKit/AppKit.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>

void gt_app_wake(void);

// A light and a dark one, in the window in which people work and in others.
static uint32_t in_front[2], behind[2];
static double blink;

// A color as 0xRRGGBB, as a window that looks like this has it. Chromium makes whole numbers of it in this way.
static uint32_t read_color(NSColor *color, NSAppearanceName look) {
    __block uint32_t out = 0;
    [[NSAppearance appearanceNamed:look] performAsCurrentDrawingAppearance:^{
        NSColor *c = [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
        const CGFloat parts[] = {c.redComponent, c.greenComponent, c.blueComponent};
        for (int i = 0; i < 3; i++) out = out << 8 | (uint32_t)(nextafter(256, 0) * parts[i]);
    }];
    return out;
}
static void read_colors(void) {
    NSAppearanceName looks[] = {NSAppearanceNameAqua, NSAppearanceNameDarkAqua};
    for (int i = 0; i < 2; i++) {
        in_front[i] = read_color(NSColor.selectedTextBackgroundColor, looks[i]);
        behind[i] = read_color(NSColor.unemphasizedSelectedContentBackgroundColor, looks[i]);
    }
}
// Chromium has one time for a cursor that is seen and one that isn't, and takes more than a minute for always.
static void read_blink(void) {
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    NSInteger on = [defaults integerForKey:@"NSTextInsertionPointBlinkPeriodOn"], off = [defaults integerForKey:@"NSTextInsertionPointBlinkPeriodOff"];
    blink = on < 0 || off < 0 || (on == 0 && off == 0) ? 500 : on > 60000 ? 0 : (on + off) / 2;
    if (@available(macOS 15.0, *)) if (AXPrefersNonBlinkingTextInsertionIndicator()) blink = 0;
}
static void hear(NSNotificationName name, void (*read)(void)) {
    [NSNotificationCenter.defaultCenter addObserverForName:name object:nil queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
        (void)note;
        read();
        gt_app_wake();
    }];
}
// The first time, it begins to listen for changes. Nobody says when the times of the cursor change, which somebody does in
// another app.
static void begin(void) {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        read_colors();
        read_blink();
        hear(NSSystemColorsDidChangeNotification, read_colors);
        hear(NSApplicationWillBecomeActiveNotification, read_blink);
        if (@available(macOS 15.0, *)) hear(AXPrefersNonBlinkingTextInsertionIndicatorDidChangeNotification, read_blink);
    });
}

uint32_t gt_app_selected(bool is_dark) {
    begin();
    return in_front[is_dark];
}
uint32_t gt_app_selected_behind(bool is_dark) {
    begin();
    return behind[is_dark];
}
double gt_app_blink(void) {
    begin();
    return blink;
}
// Each app has a size of its own for its text here, and a browser doesn't ask for it.
double gt_app_text_size(uint64_t window) { return (void)window, 1; }
