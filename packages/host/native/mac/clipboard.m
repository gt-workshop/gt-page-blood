// The pasteboards of a Mac: the one that all programs copy to and paste from, and others by a name of their own.
#import <AppKit/AppKit.h>

// Any thread may use one, but only one at a time.
#define ALONE @synchronized(NSPasteboard.class)

static NSString *text_of(const uint8_t *text, size_t size) {
  return [[NSString alloc] initWithBytes:text length:size encoding:NSUTF8StringEncoding];
}
static NSPasteboard *board_of(const uint8_t *name, size_t size) {
  return size ? [NSPasteboard pasteboardWithName:text_of(name, size)] : NSPasteboard.generalPasteboard;
}

// Some programs, such as Safari, copy a page only as RTF. Browsers make HTML of that.
static NSData *html_of_rtf(NSData *rtf) {
  NSAttributedString *text = rtf ? [[NSAttributedString alloc] initWithRTF:rtf documentAttributes:nil] : nil;
  return [text dataFromRange:NSMakeRange(0, text.length) documentAttributes:@{ NSDocumentTypeDocumentAttribute : NSHTMLTextDocumentType } error:nil];
}
static NSData *data_of(NSPasteboard *board, NSPasteboardType type) {
  if ([type isEqual:NSPasteboardTypeRTF]) return html_of_rtf([board dataForType:type]);
  if ([type isEqual:NSPasteboardTypeHTML] || [type isEqual:NSPasteboardTypeString])
    return [[board stringForType:type] dataUsingEncoding:NSUTF8StringEncoding allowLossyConversion:YES];
  return [board dataForType:type];
}
// HTML, plain text and what a page in Chromium has made up, or nil when the system doesn't give them to this program.
static NSArray<NSData *> *formats_of(NSPasteboard *board) {
  NSArray *wanted = @[ @[ NSPasteboardTypeHTML, NSPasteboardTypeRTF ], @[ NSPasteboardTypeString ], @[ @"org.chromium.web-custom-data" ] ];
  NSMutableArray *formats = [NSMutableArray array];
  for (NSArray *types in wanted) {
    NSPasteboardType type = nil;
    for (NSPasteboardType each in types) if (!type && [board.types containsObject:each]) type = each;
    NSData *data = type ? data_of(board, type) : [NSData data];
    if (!data) return nil;
    [formats addObject:data];
  }
  return formats;
}

// Keeps what is on a board now. Returns 0 when this program may not have it.
uint64_t gt_clip_take(const uint8_t *name, size_t size) {
  @autoreleasepool {
    @try {
      ALONE {
        NSPasteboard *board = board_of(name, size);
        NSArray *formats = nil;
        // Somebody may copy in the middle.
        for (int tries = 0; tries < 3; tries++) {
          NSInteger count = board.changeCount;
          formats = formats_of(board);
          if (count == board.changeCount) break;
        }
        return (uint64_t)CFBridgingRetain(formats);
      }
    } @catch (NSException *problem) {
      return 0;
    }
  }
}

// Keeps what somebody drops, as gt_clip_take does, and the addresses of pages and pictures after that, each in a line of its
// own. Browsers don't tell where files are. The code that hears of it calls this, in packages/drops/native.
uint64_t gt_clip_take_dropped(NSPasteboard *board) {
  @autoreleasepool {
    @try {
      ALONE {
        NSMutableArray<NSString *> *addresses = [NSMutableArray array];
        for (NSPasteboardItem *item in board.pasteboardItems) {
          NSString *address = [item stringForType:NSPasteboardTypeURL];
          if (address && ![address hasPrefix:@"file:"]) [addresses addObject:address];
        }
        NSData *lines = [[addresses componentsJoinedByString:@"\n"] dataUsingEncoding:NSUTF8StringEncoding];
        return (uint64_t)CFBridgingRetain([formats_of(board) arrayByAddingObject:lines]);
      }
    } @catch (NSException *problem) {
      return 0;
    }
  }
}

// Whether somebody has copied files.
bool gt_clip_has_files(const uint8_t *name, size_t size) {
  @autoreleasepool {
    ALONE { return [board_of(name, size).types containsObject:NSPasteboardTypeFileURL]; }
  }
}

// A picture as PNG, which most programs copy by itself. Others copy a TIFF or a PDF, and browsers make a PNG of that. Of a
// file they take what the system finds: the icon, which the Finder copies with it, or else the picture that is in it.
static NSData *picture_of(NSPasteboard *board) {
  NSData *png = [board dataForType:NSPasteboardTypePNG];
  if (png.length) return png;
  if (![NSImage canInitWithPasteboard:board]) return nil;
  CGImageRef image = [[[NSImage alloc] initWithPasteboard:board] CGImageForProposedRect:nil context:nil hints:nil];
  return image ? [[[NSBitmapImageRep alloc] initWithCGImage:image] representationUsingType:NSBitmapImageFileTypePNG properties:@{}] : nil;
}
// The same for a picture, which is the only format then. Returns 0 when there is none.
uint64_t gt_clip_take_picture(const uint8_t *name, size_t size) {
  @autoreleasepool {
    @try {
      ALONE {
        NSData *picture = picture_of(board_of(name, size));
        return picture ? (uint64_t)CFBridgingRetain(@[ picture ]) : 0;
      }
    } @catch (NSException *problem) {
      return 0;
    }
  }
}

static NSData *part_of(uint64_t clip, int32_t format) { return ((__bridge NSArray<NSData *> *)(void *)clip)[(NSUInteger)format]; }
// How long a format is: 0 is HTML, 1 plain text, 2 what a page has made up, and 3 the addresses of what was dropped.
uint64_t gt_clip_size(uint64_t clip, int32_t format) { return part_of(clip, format).length; }
void gt_clip_copy(uint64_t clip, int32_t format, uint8_t *out, size_t room) { [part_of(clip, format) getBytes:out length:room]; }
void gt_clip_free(uint64_t clip) { CFBridgingRelease((void *)clip); }

// A text in both formats, or only as plain text when there is no HTML.
NSPasteboardItem *gt_clip_item(const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size) {
  NSPasteboardItem *item = [NSPasteboardItem new];
  if (html_size) [item setString:text_of(html, html_size) forType:NSPasteboardTypeHTML];
  [item setString:text_of(text, text_size) forType:NSPasteboardTypeString];
  return item;
}
// Puts it on a board. Returns whether it is there.
bool gt_clip_put(const uint8_t *name, size_t size, const uint8_t *html, size_t html_size, const uint8_t *text, size_t text_size) {
  @autoreleasepool {
    @try {
      ALONE {
        NSPasteboard *board = board_of(name, size);
        [board clearContents];
        return [board writeObjects:@[ gt_clip_item(html, html_size, text, text_size) ]];
      }
    } @catch (NSException *problem) {
      return false;
    }
  }
}
// Forgets a board that has a name.
void gt_clip_drop(const uint8_t *name, size_t size) {
  @autoreleasepool {
    if (size) [board_of(name, size) releaseGlobally];
  }
}
