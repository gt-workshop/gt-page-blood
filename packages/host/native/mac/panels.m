// The panels of a Mac for files. They belong to the main thread, and whoever waits for one is another thread.
#import <AppKit/AppKit.h>
#include <stdatomic.h>

// What `how` adds up, as `system.blood` says.
enum { SAVE = 1, MANY = 2, FOR_FIELD = 4 };

// Nil is for all files. What came after this only knows kinds of files: with `.txt`, it lets somebody choose `.csv` too.
static void take_only(NSSavePanel *panel, NSArray<NSString *> *endings) {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    panel.allowedFileTypes = endings;
#pragma clang diagnostic pop
}

@interface GTPanel : NSObject {
    @public
    NSSavePanel *panel;
    // How the names of the files end that somebody can choose, or nil for all files.
    NSArray<NSString *> *endings;
    dispatch_semaphore_t answered;
    // The paths, each with a zero byte at its end.
    NSMutableData *paths;
    atomic_bool is_done;
}
@end
@implementation GTPanel
// Somebody chooses between these files and all files.
- (void)chooseFormat:(NSPopUpButton *)menu { take_only(panel, menu.indexOfSelectedItem ? nil : endings); }
@end
static GTPanel *panel_of(uint64_t number) { return (__bridge GTPanel *)(void *)number; }

static NSString *text_of(const uint8_t *bytes, size_t size) {
    NSString *text = [[NSString alloc] initWithBytes:bytes length:size encoding:NSUTF8StringEncoding];
    return text ? text : @"";
}
// The line in which Chrome's panel for a field offers all files too.
static NSView *formats_of(GTPanel *own, NSString *name) {
    bool is_new = NSProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 26;
    NSTextField *label = [NSTextField labelWithString:@"Format:"];
    label.textColor = NSColor.secondaryLabelColor;
    label.font = [NSFont systemFontOfSize:is_new ? NSFont.systemFontSize : NSFont.smallSystemFontSize];
    NSPopUpButton *menu = [[NSPopUpButton alloc] initWithFrame:NSZeroRect pullsDown:NO];
    [menu addItemsWithTitles:@[ name, @"All Files" ]];
    menu.target = own;
    menu.action = @selector(chooseFormat:);
    // The panel makes its line as wide as itself, so the two stand in the middle of a view of their own.
    NSView *both = [NSView new], *line = [NSView new];
    both.subviews = @[ label, menu ];
    line.subviews = @[ both ];
    for (NSView *one in @[ label, menu, both, line ]) one.translatesAutoresizingMaskIntoConstraints = NO;
    [NSLayoutConstraint activateConstraints:@[
        [menu.topAnchor constraintEqualToAnchor:both.topAnchor constant:10],
        [both.bottomAnchor constraintEqualToAnchor:menu.bottomAnchor constant:10],
        [label.leadingAnchor constraintEqualToAnchor:both.leadingAnchor constant:10],
        [menu.leadingAnchor constraintEqualToAnchor:label.trailingAnchor constant:8],
        [both.trailingAnchor constraintEqualToAnchor:menu.trailingAnchor constant:10],
        is_new ? [label.centerYAnchor constraintEqualToAnchor:menu.centerYAnchor]
               : [menu.firstBaselineAnchor constraintEqualToAnchor:label.firstBaselineAnchor],
        [both.topAnchor constraintEqualToAnchor:line.topAnchor],
        [line.bottomAnchor constraintEqualToAnchor:both.bottomAnchor],
        [both.centerXAnchor constraintEqualToAnchor:line.centerXAnchor],
    ]];
    return line;
}

static void answer(GTPanel *own, NSModalResponse response) {
    if (atomic_exchange(&own->is_done, true)) return;
    if (response == NSModalResponseOK) {
        bool is_open = [own->panel isKindOfClass:NSOpenPanel.class];
        NSArray<NSURL *> *urls = is_open ? ((NSOpenPanel *)own->panel).URLs : @[ own->panel.URL ];
        for (NSURL *url in urls) [own->paths appendBytes:url.fileSystemRepresentation length:strlen(url.fileSystemRepresentation) + 1];
    }
    dispatch_semaphore_signal(own->answered);
}
// The folder for downloads. Somebody may have removed it.
static NSURL *downloads(bool may_make) {
    NSFileManager *files = NSFileManager.defaultManager;
    NSURL *folder = [files URLForDirectory:NSDownloadsDirectory inDomain:NSUserDomainMask appropriateForURL:nil create:may_make error:nil];
    return [folder checkResourceIsReachableAndReturnError:nil] ? folder : files.homeDirectoryForCurrentUser;
}
static NSSavePanel *panel_for_saving(NSString *name, NSString *folder) {
    NSSavePanel *panel = [NSSavePanel savePanel];
    BOOL is_folder = NO;
    bool is_there = [NSFileManager.defaultManager fileExistsAtPath:folder isDirectory:&is_folder] && is_folder;
    panel.directoryURL = is_there ? [NSURL fileURLWithPath:folder] : downloads(true);
    panel.nameFieldStringValue = name;
    // Otherwise it leaves out the ending.
    panel.extensionHidden = NO;
    panel.allowsOtherFileTypes = YES;
    return panel;
}
static NSSavePanel *panel_for_opening(GTPanel *own, uint32_t how, NSString *name) {
    NSOpenPanel *panel = [NSOpenPanel openPanel];
    panel.allowsMultipleSelection = (how & MANY) != 0;
    take_only(panel, own->endings);
    if (!(how & FOR_FIELD)) panel.directoryURL = downloads(false);
    else if (own->endings) panel.accessoryView = formats_of(own, name);
    return panel;
}
static void show(GTPanel *own, uint32_t how, NSString *title, NSString *name, NSString *folder) {
    if (own->is_done) return;
    own->panel = how & SAVE ? panel_for_saving(name, folder) : panel_for_opening(own, how, name);
    if (title.length) own->panel.title = title;
    NSWindow *window = NSApp.mainWindow ? NSApp.mainWindow : NSApp.keyWindow;
    void (^then)(NSModalResponse) = ^(NSModalResponse response) {
        answer(own, response);
        // When the panel has gone, the system leaves the keys to no window, and what somebody types arrives nowhere.
        dispatch_async(dispatch_get_main_queue(), ^{ if (NSApp.isActive && !NSApp.keyWindow) [window makeKeyWindow]; });
    };
    if (window && !window.attachedSheet) [own->panel beginSheetModalForWindow:window completionHandler:then];
    else [own->panel beginWithCompletionHandler:then];
}

uint64_t gt_panel_open(uint32_t how, const uint8_t *title, size_t title_size, const uint8_t *name, size_t name_size,
                       const uint8_t *endings, size_t endings_size, const uint8_t *folder, size_t folder_size) {
    @autoreleasepool {
        GTPanel *own = [GTPanel new];
        own->answered = dispatch_semaphore_create(0);
        own->paths = [NSMutableData new];
        if (endings_size) own->endings = [text_of(endings, endings_size) componentsSeparatedByString:@"\n"];
        NSString *title_text = text_of(title, title_size), *name_text = text_of(name, name_size), *folder_text = text_of(folder, folder_size);
        dispatch_async(dispatch_get_main_queue(), ^{ show(own, how, title_text, name_text, folder_text); });
        return (uint64_t)CFBridgingRetain(own);
    }
}
void gt_panel_wait(uint64_t panel) { dispatch_semaphore_wait(panel_of(panel)->answered, DISPATCH_TIME_FOREVER); }
bool gt_panel_is_done(uint64_t panel) { return panel_of(panel)->is_done; }
// Takes it away without an answer.
void gt_panel_close(uint64_t panel) {
    GTPanel *own = panel_of(panel);
    if (atomic_exchange(&own->is_done, true)) return;
    dispatch_semaphore_signal(own->answered);
    dispatch_async(dispatch_get_main_queue(), ^{ [own->panel cancel:nil]; });
}
uint64_t gt_panel_size(uint64_t panel) { return panel_of(panel)->paths.length; }
void gt_panel_read(uint64_t panel, uint8_t *out, size_t size) { [panel_of(panel)->paths getBytes:out length:size]; }
void gt_panel_free(uint64_t panel) { CFBridgingRelease((void *)panel); }
