// The menu that a Mac shows for a text which somebody can edit, such as the one that corrects a word.
#import "app.h"

// Notes which line somebody has chosen. The system has signs for lines with its own actions.
@interface GTOwnMenu : NSObject
@property (nonatomic) NSInteger line;
@end
@implementation GTOwnMenu
- (void)choose:(NSMenuItem *)item { self.line = item.tag; }
- (void)cut:(NSMenuItem *)item { [self choose:item]; }
- (void)copy:(NSMenuItem *)item { [self choose:item]; }
- (void)paste:(NSMenuItem *)item { [self choose:item]; }
- (void)selectAll:(NSMenuItem *)item { [self choose:item]; }
@end

// The rows are those of the menu bar, see gt_app_menus.
static NSMenu *menu_of(NSString *rows, GTOwnMenu *chooser) {
    NSMenu *menu = [NSMenu new];
    // Electron lets people choose all of them, whatever is selected.
    menu.autoenablesItems = NO;
    for (NSString *text in [rows componentsSeparatedByString:@"\n"]) {
        NSArray<NSString *> *row = [text componentsSeparatedByString:@"\t"];
        if (row.count != 5 || !row[4].length) {
            [menu addItem:NSMenuItem.separatorItem];
            continue;
        }
        SEL action = row[3].length ? NSSelectorFromString(row[3]) : @selector(choose:);
        NSMenuItem *item = [menu addItemWithTitle:row[4] action:action keyEquivalent:@""];
        item.target = chooser;
        item.tag = menu.numberOfItems - 1;
    }
    return menu;
}
// Where the menu opens when somebody has pressed here: higher, or on the left, when there isn't enough room on the screen. That is
// as in Electron's electron_api_menu_mac.mm.
static NSPoint place_for(NSSize size, NSWindow *window, NSPoint at) {
    NSRect screen = window.screen.visibleFrame;
    CGFloat below = NSMinY(window.frame) + at.y - size.height - NSMinY(screen);
    if (below < 0) at.y += 4 - below;
    if (NSMinX(window.frame) + at.x + size.width > NSMaxX(screen)) at.x -= size.width;
    return at;
}

// Opens the menu, and waits until somebody has chosen a line or gone elsewhere. Gives the line, or -1.
int64_t gt_app_open_menu(uint64_t number, const uint8_t *rows, size_t size, double x, double y) {
    @autoreleasepool {
        NSWindow *window = gt_app_window(number);
        NSView *view = window.contentView;
        if (!view) return -1;
        GTOwnMenu *chooser = [GTOwnMenu new];
        chooser.line = -1;
        NSMenu *menu = menu_of(gt_app_text(rows, size), chooser);
        NSPoint at = place_for(menu.size, window, NSMakePoint(x, NSHeight(view.frame) - y));
        [menu popUpMenuPositioningItem:nil atLocation:[view convertPoint:at fromView:nil] inView:view];
        return chooser.line;
    }
}
