// The panels of a Mac for files. They belong to the main thread, and whoever waits for one is another thread.
#import <AppKit/AppKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <stdatomic.h>

@interface GTPanel : NSObject {
    @public
    NSSavePanel *panel;
    dispatch_semaphore_t answered;
    // The paths, each with a zero byte at its end.
    NSMutableData *paths;
    atomic_bool is_done;
}
@end
@implementation GTPanel
@end
static GTPanel *panel_of(uint64_t number) { return (__bridge GTPanel *)(void *)number; }

static NSString *text_of(const uint8_t *bytes, size_t size) {
    NSString *text = [[NSString alloc] initWithBytes:bytes length:size encoding:NSUTF8StringEncoding];
    return text ? text : @"";
}
static NSArray<UTType *> *types_of(NSString *endings) {
    NSMutableArray<UTType *> *types = [NSMutableArray new];
    for (NSString *ending in [endings componentsSeparatedByString:@"\n"]) {
        UTType *type = ending.length ? [UTType typeWithFilenameExtension:ending] : nil;
        if (type) [types addObject:type];
    }
    return types;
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
static void show(GTPanel *own, bool is_save, NSString *title, NSString *name, NSArray<UTType *> *types, bool is_many) {
    if (own->is_done) return;
    if (is_save) {
        own->panel = [NSSavePanel savePanel];
        own->panel.nameFieldStringValue = name;
        // Where browsers put them, until somebody has chosen another folder.
        if (![NSUserDefaults.standardUserDefaults stringForKey:@"NSNavLastRootDirectory"])
            own->panel.directoryURL = [NSFileManager.defaultManager URLsForDirectory:NSDownloadsDirectory inDomains:NSUserDomainMask].firstObject;
    } else {
        NSOpenPanel *open = [NSOpenPanel openPanel];
        open.allowsMultipleSelection = is_many;
        open.allowedContentTypes = types;
        own->panel = open;
    }
    own->panel.title = title;
    NSWindow *window = NSApp.mainWindow ? NSApp.mainWindow : NSApp.keyWindow;
    void (^then)(NSModalResponse) = ^(NSModalResponse response) { answer(own, response); };
    if (window && !window.attachedSheet) [own->panel beginSheetModalForWindow:window completionHandler:then];
    else [own->panel beginWithCompletionHandler:then];
}

uint64_t gt_panel_open(bool is_save, const uint8_t *title, size_t title_size, const uint8_t *name, size_t name_size,
                       const uint8_t *endings, size_t endings_size, bool is_many) {
    @autoreleasepool {
        GTPanel *own = [GTPanel new];
        own->answered = dispatch_semaphore_create(0);
        own->paths = [NSMutableData new];
        NSString *title_text = text_of(title, title_size), *name_text = text_of(name, name_size);
        NSArray<UTType *> *types = types_of(text_of(endings, endings_size));
        dispatch_async(dispatch_get_main_queue(), ^{ show(own, is_save, title_text, name_text, types, is_many); });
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
