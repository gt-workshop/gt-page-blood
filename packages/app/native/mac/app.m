// The app around its window on a Mac: the menu bar, the Dock, the frame of the window, and questions. All of it belongs to
// the main thread, apart from gt_app_wake.
#import "app.h"

NSString *gt_app_text(const uint8_t *bytes, size_t size) {
    NSString *text = [[NSString alloc] initWithBytes:bytes length:size encoding:NSUTF8StringEncoding];
    return text ? text : @"";
}

// What somebody has chosen, by its line in the menus, until the program asks for it.

static int64_t chosen[32];
static size_t chosen_count;
// A byte for each line: whether it can be chosen now.
static NSData *allowed;
// What the Dock and the system stand for.
static int64_t show_line, quit_line;

// Lets whoever waits for events look around, from any thread.
void gt_app_wake(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSEvent *nothing = [NSEvent otherEventWithType:NSEventTypeApplicationDefined location:NSZeroPoint modifierFlags:0
                                             timestamp:0 windowNumber:0 context:nil subtype:0 data1:0 data2:0];
        [NSApp postEvent:nothing atStart:NO];
    });
}
static void choose(int64_t line) {
    if (chosen_count < sizeof chosen / sizeof *chosen) chosen[chosen_count++] = line;
    gt_app_wake();
}
int64_t gt_app_next(void) {
    if (!chosen_count) return -1;
    int64_t line = chosen[0];
    memmove(chosen, chosen + 1, --chosen_count * sizeof *chosen);
    return line;
}

// Hears what nobody else in the app wants, before the one that `ui` has for its windows.
@interface GTApp : NSObject <NSApplicationDelegate>
@property (strong) id<NSApplicationDelegate> next;
@end
static GTApp *app;

static void show_allowed(NSMenu *menu) {
    for (NSMenuItem *item in menu.itemArray) {
        if (item.submenu) show_allowed(item.submenu);
        else if (item.target == app) item.enabled = (NSUInteger)item.tag < allowed.length && ((const uint8_t *)allowed.bytes)[item.tag];
    }
}
void gt_app_allow(const uint8_t *lines, size_t count) {
    allowed = [NSData dataWithBytes:lines length:count];
    if (app) show_allowed(NSApp.mainMenu);
}

// A panel or a question on the window comes first.
static void choose_item(NSMenuItem *item) {
    if (!NSApp.mainWindow.attachedSheet || item.tag == show_line || item.tag == quit_line) choose(item.tag);
}

// When a window with the keys goes away, the system gives them to another one, but only in a loop of its own. `ui` does that for
// its windows, and this for the system's: a panel for files, what such a panel asks, a question, and “About GT Page”. At any
// other time they can be with a field of another program, such as the one for emoji.
static void give_keys(NSWindow *to) {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (!NSApp.isActive || NSApp.keyWindow) return;
        NSWindow *next = to.isVisible ? to : NSApp.mainWindow;
        while (next.attachedSheet) next = next.attachedSheet;
        [next makeKeyWindow];
    });
}

@implementation GTApp
- (void)sheetHasGone:(NSNotification *)news { give_keys(news.object); }
- (void)windowGoes:(NSNotification *)news {
    (void)news;
    give_keys(nil);
}
- (void)choose:(NSMenuItem *)item { choose_item(item); }
// A field in one of the system's panels does these by itself. The window gets them as a choice.
- (void)pasteAsPlainText:(NSMenuItem *)item { choose_item(item); }
- (void)delete:(NSMenuItem *)item { choose_item(item); }
- (void)orderFrontSubstitutionsPanel:(NSMenuItem *)item { choose_item(item); }
- (void)toggleAutomaticQuoteSubstitution:(NSMenuItem *)item { choose_item(item); }
- (void)toggleAutomaticDashSubstitution:(NSMenuItem *)item { choose_item(item); }
- (void)toggleAutomaticTextReplacement:(NSMenuItem *)item { choose_item(item); }
- (void)startSpeaking:(NSMenuItem *)item { choose_item(item); }
// The system adds a line of its own for full screen unless it finds one whose action is called like this. The window hears of
// it as a choice too, because the program has to know.
- (void)toggleFullScreenMode:(NSMenuItem *)item { choose_item(item); }

- (BOOL)applicationShouldHandleReopen:(NSApplication *)sender hasVisibleWindows:(BOOL)any {
    (void)sender, (void)any;
    choose(show_line);
    return NO;
}
- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)sender {
    (void)sender;
    choose(quit_line);
    return NSTerminateCancel;
}
- (void)quit:(NSAppleEventDescriptor *)event answer:(NSAppleEventDescriptor *)answer {
    (void)event, (void)answer;
    choose(quit_line);
}
- (BOOL)applicationSupportsSecureRestorableState:(NSApplication *)sender {
    (void)sender;
    return YES;
}
- (BOOL)respondsToSelector:(SEL)name { return [super respondsToSelector:name] || [self.next respondsToSelector:name]; }
- (id)forwardingTargetForSelector:(SEL)name {
    (void)name;
    return self.next;
}
@end

// Comes before the first window. An app that nobody should notice isn't in the Dock and never gets the focus.
void gt_app_begin(const uint8_t *id, size_t size, bool is_hidden) {
    // A Mac reads the name of the app from the app.
    (void)id, (void)size;
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:is_hidden ? NSApplicationActivationPolicyAccessory : NSApplicationActivationPolicyRegular];
    // `ui` makes no menus of its own then. The system takes a while for some, so ours come once somebody sees the window.
    NSApp.mainMenu = [NSMenu new];
}
// Squirrel waits until the Electron app has ended, and starts this one.
void gt_app_follow(void) {}
// Every Mac can draw the window.
bool gt_app_bring_driver(const uint8_t *folder, size_t size) { return (void)folder, (void)size, false; }
void gt_app_forget_driver(void) {}
// Pages hear nothing of a Mac's settings for contrast, and there is always something to point with.
uint32_t gt_app_contrast(uint32_t which) { return (void)which, 0; }
uint32_t gt_app_pointers(void) { return 1; }
// Nobody touches a Mac's screen.
void gt_app_keyboard(uint64_t window, bool comes) { (void)window, (void)comes; }
double gt_app_covered(uint64_t window) { return (void)window, 0; }
// Nothing in our window looks like one of the system's own.
uint64_t gt_app_font(uint8_t *name, size_t room) { return (void)name, (void)room, 0; }
uint64_t gt_app_theme(uint8_t *name, size_t room) { return (void)name, (void)room, 0; }
bool gt_app_is_dark(void) { return false; }
// A Mac lets every app come to the front.
void gt_app_let_front(void) {}
void gt_app_take_token(const uint8_t *token, size_t size) { (void)token, (void)size; }

// The menu bar. Each row has its depth, its keys, the Mac's own action and its label.

static NSEventModifierFlags mods_of(NSString *marks) {
    static const NSEventModifierFlags all[] = {
        NSEventModifierFlagCommand, NSEventModifierFlagShift, NSEventModifierFlagOption, NSEventModifierFlagControl
    };
    NSEventModifierFlags mods = 0;
    for (NSUInteger i = 0; i < 4 && i < marks.length; i++) if ([marks characterAtIndex:i] == '1') mods |= all[i];
    return mods;
}
static NSMenu *add_menu(NSMenu *to, NSString *label, NSString *own) {
    NSMenuItem *item = [to addItemWithTitle:label action:nil keyEquivalent:@""];
    item.submenu = [[NSMenu alloc] initWithTitle:label];
    // As in Electron, nothing is grey but what `gt_app_allow` says. The system's own menu sees to itself.
    if ([own isEqual:@"services"]) NSApp.servicesMenu = item.submenu; else item.submenu.autoenablesItems = NO;
    if ([own isEqual:@"window"]) NSApp.windowsMenu = item.submenu;
    return item.submenu;
}
static void add_line(NSMenu *to, NSArray<NSString *> *row, NSInteger line) {
    NSString *own = row[3], *label = row[4];
    if (!label.length) return [to addItem:NSMenuItem.separatorItem];
    unichar key = (unichar)row[2].integerValue;
    SEL action = own.length ? NSSelectorFromString(own) : @selector(choose:);
    NSMenuItem *item = [to addItemWithTitle:label action:action keyEquivalent:key ? [NSString stringWithCharacters:&key length:1] : @""];
    item.keyEquivalentModifierMask = mods_of(row[1]);
    item.target = own.length ? nil : app;
    item.tag = line;
    if (key != '+') return;
    // The key for + only gives it with Shift on most keyboards, and does the same without.
    NSMenuItem *twin = [item copy];
    twin.keyEquivalent = @"=";
    twin.hidden = YES;
    twin.allowsKeyEquivalentWhenHidden = YES;
    [to addItem:twin];
}
// There is one bar for all windows. It comes after the first one, because `ui` begins to hear the system with that.
void gt_app_menus(const uint8_t *rows, size_t size, int64_t show, int64_t quit) {
    @autoreleasepool {
        show_line = show;
        quit_line = quit;
        app = [GTApp new];
        app.next = NSApp.delegate;
        NSApp.delegate = app;
        [NSAppleEventManager.sharedAppleEventManager setEventHandler:app andSelector:@selector(quit:answer:)
                                                       forEventClass:kCoreEventClass andEventID:kAEQuitApplication];
        NSNotificationCenter *news = NSNotificationCenter.defaultCenter;
        [news addObserver:app selector:@selector(sheetHasGone:) name:NSWindowDidEndSheetNotification object:nil];
        [news addObserver:app selector:@selector(windowGoes:) name:NSWindowWillCloseNotification object:nil];
        // The menu that a line of each depth goes into now.
        NSMutableArray<NSMenu *> *into = [NSMutableArray arrayWithObject:[[NSMenu alloc] initWithTitle:@""]];
        NSMenu *bar = into[0];
        NSInteger line = 0;
        for (NSString *text in [gt_app_text(rows, size) componentsSeparatedByString:@"\n"]) {
            NSArray<NSString *> *row = [text componentsSeparatedByString:@"\t"];
            NSUInteger depth = row.count == 5 ? (NSUInteger)row[0].integerValue : NSNotFound;
            if (depth < into.count) {
                [into removeObjectsInRange:NSMakeRange(depth + 1, into.count - depth - 1)];
                bool is_menu = !depth || (row[3].length && ![row[3] hasSuffix:@":"]);
                if (is_menu) [into addObject:add_menu(into[depth], row[4], row[3])]; else add_line(into[depth], row, line);
            }
            line++;
        }
        NSApp.mainMenu = bar;
        show_allowed(bar);
        // The system gives the Window menu a line for each window that comes later.
        for (NSWindow *one in NSApp.windows) {
            if (one.visible && !one.excludedFromWindowsMenu) [NSApp changeWindowsItem:one title:one.title filename:NO];
        }
    }
}

// Waits for somebody to do something while there is no window.
void gt_app_wait(uint32_t ms) {
    @autoreleasepool {
        NSDate *until = [NSDate dateWithTimeIntervalSinceNow:ms / 1000.0];
        NSEvent *event;
        while ((event = [NSApp nextEventMatchingMask:NSEventMaskAny untilDate:until inMode:NSDefaultRunLoopMode dequeue:YES])) {
            if (event.type != NSEventTypeApplicationDefined) [NSApp sendEvent:event];
            until = NSDate.distantPast;
        }
        [NSApp updateWindows];
    }
}

// The window. `ui` knows it by a number.

@protocol GTNumbered
@property (readonly) uint64_t shellHandle;
@end
NSWindow *gt_app_window(uint64_t number) {
    for (NSWindow *window in NSApp.windows) {
        id owner = window.delegate;
        if ([owner respondsToSelector:@selector(shellHandle)] && ((id<GTNumbered>)owner).shellHandle == number) return window;
    }
    return nil;
}
NSView *gt_app_page(uint64_t number) {
    for (NSView *one in gt_app_window(number).contentView.subviews) if ([one respondsToSelector:@selector(shellHandle)]) return one;
    return nil;
}
// Gives it the usual frame with its title, in the middle of the screen. The sizes are those of the whole window.
static NSSize inside(double width, double height) {
    NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable;
    return [NSWindow contentRectForFrameRect:NSMakeRect(0, 0, width, height) styleMask:style].size;
}
double gt_app_width_inside(double width) { return inside(width, 200).width; }
double gt_app_height_inside(double height) { return inside(200, height).height; }
void gt_app_frame(uint64_t number, double width, double height, double least_width, double least_height) {
    NSWindow *window = gt_app_window(number);
    if (!window) return;
    window.styleMask &= ~NSWindowStyleMaskFullSizeContentView;
    window.titlebarAppearsTransparent = NO;
    window.titleVisibility = NSWindowTitleVisible;
    // The system decides between light and dark here.
    window.appearance = nil;
    window.minSize = NSMakeSize(least_width, least_height);
    // It hears the menus and the system's services before the first click too.
    [window makeFirstResponder:gt_app_page(number)];
    NSScreen *screen = window.screen ? window.screen : NSScreen.mainScreen;
    NSRect all = screen.frame, room = screen.visibleFrame;
    // On a small screen it only takes the room that there is. The system sees to that too, but goes back to the whole size after
    // full screen. What nobody sees doesn't need any room.
    bool is_unseen = NSApp.activationPolicy == NSApplicationActivationPolicyAccessory;
    double w = is_unseen ? width : MIN(width, NSWidth(room)), h = is_unseen ? height : MIN(height, NSHeight(room));
    double x = MAX(NSMinX(room), MIN(NSMidX(all) - w / 2, NSMaxX(room) - w));
    double y = h < height ? NSMinY(room) : NSMidY(all) - h / 2;
    [window setFrame:NSMakeRect(x, y, w, h) display:NO];
}
void gt_app_icon(uint64_t number, const uint8_t *icon, size_t size) { (void)number, (void)icon, (void)size; }
void gt_app_front(uint64_t number) {
    NSWindow *window = gt_app_window(number);
    if (NSApp.hidden) [NSApp unhide:nil];
    if (window.miniaturized) [window deminiaturize:nil];
    [window makeKeyAndOrderFront:nil];
    [NSApp activateIgnoringOtherApps:YES];
}
// Nobody does while it is in the Dock, hidden, on another desktop or behind other windows.
bool gt_app_is_seen(uint64_t number) { return (gt_app_window(number).occlusionState & NSWindowOcclusionStateVisible) != 0; }
bool gt_app_fills_screen(uint64_t number) { return (gt_app_window(number).styleMask & NSWindowStyleMaskFullScreen) != 0; }
// Only a Mac's own menus do these.
void gt_app_minimize(uint64_t number) { [gt_app_window(number) miniaturize:nil]; }
void gt_app_maximize(uint64_t number) { [gt_app_window(number) zoom:nil]; }
// The system asks the window before a session ends.
bool gt_app_should_end(void) { return false; }
bool gt_app_is_lost(uint64_t number) { return (void)number, false; }
void gt_app_hold(bool is_held, const uint8_t *reason, size_t size) { (void)is_held, (void)reason, (void)size; }
// Takes away a panel or a question that is still on the window, before that closes.
void gt_app_clear(uint64_t number) {
    NSWindow *window = gt_app_window(number);
    gt_app_withdraw(number);
    if (window.attachedSheet) [window endSheet:window.attachedSheet returnCode:NSModalResponseCancel];
}

static NSAlert *alert(NSString *message, NSString *detail) {
    NSAlert *alert = [NSAlert new];
    alert.alertStyle = NSAlertStyleCritical;
    alert.messageText = message;
    alert.informativeText = detail;
    return alert;
}
// Asks on the window and waits for the answer: whether somebody chose `go` and not `stay`.
bool gt_app_ask(uint64_t number, const uint8_t *message, size_t message_size, const uint8_t *detail, size_t detail_size,
                const uint8_t *stay, size_t stay_size, const uint8_t *go, size_t go_size) {
    @autoreleasepool {
        NSWindow *window = gt_app_window(number);
        if (!window) return true;
        NSAlert *question = alert(gt_app_text(message, message_size), gt_app_text(detail, detail_size));
        NSButton *safe = [question addButtonWithTitle:gt_app_text(stay, stay_size)];
        [question addButtonWithTitle:gt_app_text(go, go_size)];
        gt_app_front(number);
        __block NSModalResponse answer = NSAlertFirstButtonReturn;
        [question beginSheetModalForWindow:window completionHandler:^(NSModalResponse given) {
            answer = given;
            [NSApp stopModal];
        }];
        // Both Return and Escape stay. A button only has one key, and the system has given it Return.
        id escape = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^NSEvent *(NSEvent *event) {
            if (![event.characters isEqual:@"\e"]) return event;
            [safe performClick:nil];
            return nil;
        }];
        [NSApp runModalForWindow:window];
        [NSEvent removeMonitor:escape];
        return answer == NSAlertSecondButtonReturn;
    }
}
// Says what went wrong, and waits until somebody has read it.
void gt_app_tell(const uint8_t *message, size_t message_size, const uint8_t *detail, size_t detail_size) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        [NSApp activateIgnoringOtherApps:YES];
        [alert(gt_app_text(message, message_size), gt_app_text(detail, detail_size)) runModal];
    }
}
