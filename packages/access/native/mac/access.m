// What a screen reader meets in a window. Every question goes to Blood, which answers with JSON, so that there is only a
// number for each thing here. All of it belongs to the main thread.
#import <Accessibility/Accessibility.h>
#import <AppKit/AppKit.h>

// What is asked, as `Ask` in asked.blood has it.
typedef NS_ENUM(uint32_t, Ask) { Names, Get, Questions, Answer, CanSet, Set, Acts, Act, Focus, Hit, Remark };
void gt_access_asked(uint64_t box, uint32_t ask, uint64_t item, const uint8_t *name, size_t name_size, const double *numbers,
                     size_t count, const uint8_t *words, size_t words_size);

// The window of one of `ui`, which knows it by a number.
extern void *blood_mac_nswindow(uint64_t host);

@class GTWindow;
@interface GTElement : NSAccessibilityElement
// Nothing once the thing is gone.
@property (weak) GTWindow *of;
@property uint64_t item;
@end

// Who answers for the view of a window, see tools/ui/access.patch.
@interface GTWindow : NSObject
// Where Blood keeps what it knows about the window.
@property uint64_t box;
@property (weak) NSView *view;
@property BOOL isAsked;
@property NSMutableDictionary<NSNumber *, GTElement *> *elements;
@end

static NSString *text_of(const uint8_t *bytes, size_t size) {
    return [[NSString alloc] initWithBytes:bytes length:size encoding:NSUTF8StringEncoding] ?: @"";
}

// What Blood has said last.
static id said;
void gt_access_say(const uint8_t *json, size_t size) {
    NSData *data = [NSData dataWithBytesNoCopy:(void *)json length:size freeWhenDone:NO];
    said = [NSJSONSerialization JSONObjectWithData:data options:NSJSONReadingFragmentsAllowed error:nil];
}

@implementation GTWindow

- (GTElement *)element:(NSNumber *)item {
    GTElement *element = self.elements[item];
    if (element) return element;
    element = [GTElement new];
    element.of = self;
    element.item = item.unsignedLongLongValue;
    return self.elements[item] = element;
}

// Places in Blood count from the top left corner of the window, and those of the system from the bottom of the screen.
- (NSRect)onScreen:(NSArray<NSNumber *> *)r {
    NSRect at = NSMakeRect(r[0].doubleValue, r[1].doubleValue, r[2].doubleValue, r[3].doubleValue);
    if (!self.view.isFlipped) at.origin.y = self.view.bounds.size.height - NSMaxY(at);
    return [self.view.window convertRectToScreen:[self.view convertRect:at toView:nil]];
}
- (NSPoint)inWindow:(NSPoint)p {
    p = [self.view convertPoint:[self.view.window convertPointFromScreen:p] fromView:nil];
    return self.view.isFlipped ? p : NSMakePoint(p.x, self.view.bounds.size.height - p.y);
}

// A marker stands for a place in a text: the number of its thing, how far it is from the start, and which side it is on. Only
// the window that made it knows what that means.
typedef struct { uint64_t box; double spot[3]; } GTMarker;
- (id)marker:(NSArray<NSNumber *> *)n from:(NSUInteger)i {
    GTMarker m = { self.box, { n[i].doubleValue, n[i + 1].doubleValue, n[i + 2].doubleValue } };
    return CFBridgingRelease(AXTextMarkerCreate(NULL, (const UInt8 *)&m, sizeof m));
}
static id range_between(id from, id to) {
    return CFBridgingRelease(AXTextMarkerRangeCreate(NULL, (__bridge AXTextMarkerRef)from, (__bridge AXTextMarkerRef)to));
}
// The numbers of a marker, or none if it isn't one of this window.
- (size_t)read:(AXTextMarkerRef)marker to:(double *)out {
    if (!marker || AXTextMarkerGetLength(marker) != sizeof(GTMarker)) return 0;
    GTMarker m;
    memcpy(&m, AXTextMarkerGetBytePtr(marker), sizeof m);
    if (m.box != self.box) return 0;
    memcpy(out, m.spot, sizeof m.spot);
    return 3;
}

// Texts with how they look, by the system's names for that.
static NSAttributedString *styled(NSArray *texts) {
    NSMutableAttributedString *all = [NSMutableAttributedString new];
    for (NSArray *one in texts) {
        NSMutableDictionary *looks = [one[1] mutableCopy];
        for (NSString *name in @[ NSAccessibilityForegroundColorTextAttribute, NSAccessibilityBackgroundColorTextAttribute ]) {
            NSArray<NSNumber *> *c = looks[name];
            if (c) looks[name] = (__bridge id)[NSColor colorWithSRGBRed:c[0].doubleValue green:c[1].doubleValue
                                                                   blue:c[2].doubleValue alpha:c[3].doubleValue].CGColor;
        }
        [all appendAttributedString:[[NSAttributedString alloc] initWithString:one[0] attributes:looks]];
    }
    return all;
}

// What the system wants for something that Blood has said.
- (id)real:(id)value {
    if (!value || value == NSNull.null) return nil;
    if ([value isKindOfClass:NSArray.class]) {
        NSMutableArray *all = [NSMutableArray array];
        for (id one in value) [all addObject:[self real:one] ?: @""];
        return all;
    }
    if (![value isKindOfClass:NSDictionary.class]) return value;
    NSDictionary *d = value;
    NSArray *n;
    if ((value = d[@"el"])) return [self element:value];
    if ((n = d[@"els"])) {
        NSMutableArray *all = [NSMutableArray array];
        for (NSNumber *item in n) [all addObject:[self element:item]];
        return all;
    }
    if ((n = d[@"range"])) return [NSValue valueWithRange:NSMakeRange([n[0] unsignedLongValue], [n[1] unsignedLongValue])];
    if ((value = d[@"url"])) return [NSURL URLWithString:value];
    if (d[@"window"]) return self.view.window;
    if ((n = d[@"corner"])) return [NSValue valueWithPoint:[self onScreen:n].origin];
    if ((n = d[@"size"])) return [NSValue valueWithSize:NSMakeSize([n[0] doubleValue], [n[1] doubleValue])];
    if ((n = d[@"rect"])) return [NSValue valueWithRect:[self onScreen:n]];
    if ((n = d[@"marker"])) return [self marker:n from:0];
    if ((n = d[@"markers"])) return range_between([self marker:n from:0], [self marker:n from:3]);
    if ((n = d[@"styled"])) return styled(n);
    // Several things by their names.
    NSMutableDictionary *all = [NSMutableDictionary dictionary];
    for (NSString *key in d) all[key] = [self real:d[key]];
    return all;
}

// What is looked for, as JSON with the numbers of things. It comes from another program, so its keys can be anything, and JSON only
// takes texts.
static NSString *search_of(NSDictionary *asked) {
    NSMutableDictionary *all = [NSMutableDictionary dictionary];
    for (NSString *key in asked) {
        if (![key isKindOfClass:NSString.class]) continue;
        id value = asked[key];
        if ([value isKindOfClass:GTElement.class]) value = @(((GTElement *)value).item);
        if ([NSJSONSerialization isValidJSONObject:@[ value ]]) all[key] = value;
    }
    return [[NSString alloc] initWithData:[NSJSONSerialization dataWithJSONObject:all options:0 error:nil] encoding:NSUTF8StringEncoding];
}

// Something that came with a question, as numbers and words, which is all that Blood needs of it.
- (void)take:(id)value numbers:(NSMutableData *)numbers words:(NSMutableString *)words {
    double n[6];
    size_t count = 0;
    CFTypeID type = value ? CFGetTypeID((__bridge CFTypeRef)value) : 0;
    if (type == AXTextMarkerGetTypeID()) count = [self read:(__bridge AXTextMarkerRef)value to:n];
    else if (type == AXTextMarkerRangeGetTypeID()) {
        AXTextMarkerRef from = AXTextMarkerRangeCopyStartMarker((__bridge AXTextMarkerRangeRef)value);
        AXTextMarkerRef to = AXTextMarkerRangeCopyEndMarker((__bridge AXTextMarkerRangeRef)value);
        count = [self read:from to:n];
        count += [self read:to to:n + count];
        if (from) CFRelease(from);
        if (to) CFRelease(to);
    } else if ([value isKindOfClass:NSDictionary.class]) [words appendString:search_of(value)];
    else if ([value isKindOfClass:GTElement.class]) n[count++] = (double)((GTElement *)value).item;
    else if ([value isKindOfClass:NSNumber.class]) n[count++] = [value doubleValue];
    else if ([value isKindOfClass:NSString.class]) [words appendString:value];
    else if ([value isKindOfClass:NSArray.class]) for (id one in value) [self take:one numbers:numbers words:words];
    else if ([value isKindOfClass:NSValue.class]) {
        const char *type = [value objCType];
        if (!strcmp(type, @encode(NSRange))) {
            n[count++] = (double)[value rangeValue].location;
            n[count++] = (double)[value rangeValue].length;
        } else if (!strcmp(type, @encode(NSPoint))) {
            NSPoint p = [self inWindow:[value pointValue]];
            n[count++] = p.x;
            n[count++] = p.y;
        } else if (!strcmp(type, @encode(NSRect))) {
            NSRect r = [value rectValue];
            NSPoint a = [self inWindow:r.origin], b = [self inWindow:NSMakePoint(NSMaxX(r), NSMaxY(r))];
            n[count++] = fmin(a.x, b.x);
            n[count++] = fmin(a.y, b.y);
            n[count++] = r.size.width;
            n[count++] = r.size.height;
        }
    }
    [numbers appendBytes:n length:count * sizeof *n];
}

- (id)ask:(Ask)ask item:(uint64_t)item name:(NSString *)name with:(id)value {
    if (!self.box) return nil;
    NSMutableData *numbers = [NSMutableData data];
    NSMutableString *text = [NSMutableString string];
    [self take:value numbers:numbers words:text];
    NSData *of = [name ?: @"" dataUsingEncoding:NSUTF8StringEncoding], *words = [text dataUsingEncoding:NSUTF8StringEncoding];
    said = nil;
    gt_access_asked(self.box, ask, item, of.bytes, of.length, numbers.bytes, numbers.length / sizeof(double), words.bytes, words.length);
    id answer = [self real:said];
    said = nil;
    return answer;
}

// Lets the program look around, because there is something to do for it.
static void wake(void) {
    NSEvent *nothing = [NSEvent otherEventWithType:NSEventTypeApplicationDefined location:NSZeroPoint modifierFlags:0 timestamp:0
                                      windowNumber:0 context:nil subtype:0 data1:0 data2:0];
    [NSApp postEvent:nothing atStart:NO];
}
// Until somebody asks for the first time, nobody knows what is in the window.
- (void)hear {
    if (self.isAsked) return;
    self.isAsked = YES;
    wake();
}

- (NSArray *)accessibilityChildren { [self hear]; return @[[self element:@0]]; }
- (id)accessibilityFocusedUIElement { [self hear]; return [self ask:Focus item:0 name:nil with:nil]; }
- (id)accessibilityHitTest:(NSPoint)point {
    [self hear];
    return [self ask:Hit item:0 name:nil with:[NSValue valueWithPoint:point]];
}

@end

@implementation GTElement

- (id)ask:(Ask)ask name:(NSString *)name with:(id)value { return [self.of ask:ask item:self.item name:name with:value]; }

- (NSArray *)accessibilityAttributeNames { return [self ask:Names name:nil with:nil] ?: @[]; }
- (id)accessibilityAttributeValue:(NSString *)name {
    id value = [self ask:Get name:name with:nil];
    if (value || !self.of) return value;
    // The system has words of its own for most kinds of things.
    if ([name isEqual:NSAccessibilityRoleDescriptionAttribute])
        return NSAccessibilityRoleDescription(self.accessibilityRole, self.accessibilitySubrole);
    if ([name isEqual:NSAccessibilityParentAttribute]) return NSAccessibilityUnignoredAncestor(self.of.view);
    return nil;
}
- (NSArray *)accessibilityParameterizedAttributeNames { return [self ask:Questions name:nil with:nil] ?: @[]; }
- (id)accessibilityAttributeValue:(NSString *)name forParameter:(id)parameter { return [self ask:Answer name:name with:parameter]; }
- (BOOL)accessibilityIsAttributeSettable:(NSString *)name { return [[self ask:CanSet name:name with:nil] boolValue]; }
- (void)accessibilitySetValue:(id)value forAttribute:(NSString *)name {
    [self ask:Set name:name with:value];
    wake();
}
- (NSArray *)accessibilityActionNames { return [self ask:Acts name:nil with:nil] ?: @[]; }
- (NSString *)accessibilityActionDescription:(NSString *)name { return NSAccessibilityActionDescription(name); }
- (void)accessibilityPerformAction:(NSString *)name {
    [self ask:Act name:name with:nil];
    wake();
}

- (BOOL)isAccessibilityElement { return YES; }
- (BOOL)accessibilityIsIgnored { return NO; }
- (BOOL)accessibilityNotifiesWhenDestroyed { return YES; }
- (id)accessibilityFocusedUIElement { return self.of.accessibilityFocusedUIElement; }
- (id)accessibilityHitTest:(NSPoint)point { return [self.of accessibilityHitTest:point]; }
- (NSArray<AXCustomContent *> *)accessibilityCustomContent {
    NSString *remark = [self ask:Remark name:nil with:nil];
    if (!remark.length) return nil;
    AXCustomContent *content = [AXCustomContent customContentWithLabel:@"description" value:remark];
    content.importance = AXCustomContentImportanceHigh;
    return @[content];
}

- (BOOL)canPress { return [self.accessibilityActionNames containsObject:NSAccessibilityPressAction]; }

// Newer parts of the system ask and change things in this way.
- (BOOL)isAccessibilitySelectorAllowed:(SEL)selector {
    // Every element has this method. Without an answer here, VoiceOver would say “clickable” after each text.
    if (selector == @selector(accessibilityPerformPress)) return self.canPress;
    if (selector == @selector(setAccessibilityFocused:)) return [self accessibilityIsAttributeSettable:NSAccessibilityFocusedAttribute];
    if (selector == @selector(setAccessibilityValue:)) return [self accessibilityIsAttributeSettable:NSStringFromSelector(selector)];
    if (selector == @selector(setAccessibilitySelectedTextRange:))
        return [self accessibilityIsAttributeSettable:NSAccessibilitySelectedTextRangeAttribute];
    return [super isAccessibilitySelectorAllowed:selector];
}
- (void)setAccessibilityFocused:(BOOL)focused { [self accessibilitySetValue:@(focused) forAttribute:NSAccessibilityFocusedAttribute]; }
- (void)setAccessibilityValue:(id)value { [self accessibilitySetValue:value forAttribute:NSAccessibilityValueAttribute]; }
- (void)setAccessibilitySelectedTextRange:(NSRange)range {
    [self accessibilitySetValue:[NSValue valueWithRange:range] forAttribute:NSAccessibilitySelectedTextRangeAttribute];
}
- (NSRect)accessibilityFrame { return [[self ask:Get name:@"AXFrame" with:nil] rectValue]; }
- (NSAccessibilityRole)accessibilityRole { return [self ask:Get name:NSAccessibilityRoleAttribute with:nil]; }
- (NSAccessibilitySubrole)accessibilitySubrole { return [self ask:Get name:NSAccessibilitySubroleAttribute with:nil]; }
- (NSArray *)accessibilityChildren { return [self ask:Get name:NSAccessibilityChildrenAttribute with:nil]; }
- (id)accessibilityParent { return [self accessibilityAttributeValue:NSAccessibilityParentAttribute]; }
- (id)accessibilityWindow { return self.of.view.window; }
- (id)accessibilityTopLevelUIElement { return self.of.view.window; }
- (BOOL)accessibilityPerformPress {
    if (!self.canPress) return NO;
    [self accessibilityPerformAction:NSAccessibilityPressAction];
    return YES;
}

@end

// What Blood asks for.

static GTWindow *window_of(uint64_t window) { return (__bridge GTWindow *)(void *)window; }

@protocol GTAsked
@property (strong) id accessSource;
@end
static NSView<GTAsked> *asked_view(NSView *in) {
    if ([in respondsToSelector:@selector(setAccessSource:)]) return (NSView<GTAsked> *)in;
    for (NSView *one in in.subviews) {
        NSView<GTAsked> *found = asked_view(one);
        if (found) return found;
    }
    return nil;
}

// Answers for a window from now on. 0 where nobody can be asked, such as for a window that is never on a screen.
uint64_t gt_access_open(uint64_t host, uint64_t box) {
    @autoreleasepool {
        NSView<GTAsked> *view = asked_view([(__bridge NSWindow *)blood_mac_nswindow(host) contentView]);
        if (!view) return 0;
        GTWindow *window = [GTWindow new];
        window.box = box;
        window.view = view;
        window.elements = [NSMutableDictionary dictionary];
        view.accessSource = window;
        return (uint64_t)CFBridgingRetain(window);
    }
}

static void forget(GTWindow *window, NSNumber *item) {
    GTElement *element = window.elements[item];
    if (!element) return;
    [window.elements removeObjectForKey:item];
    NSAccessibilityPostNotification(element, NSAccessibilityUIElementDestroyedNotification);
    element.of = nil;
}

void gt_access_close(uint64_t number) {
    @autoreleasepool {
        GTWindow *window = CFBridgingRelease((void *)number);
        window.box = 0;
        ((NSView<GTAsked> *)window.view).accessSource = nil;
        for (NSNumber *item in window.elements.allKeys) forget(window, item);
    }
}

// Has the system's Zoom show where somebody writes, or what has got the focus. Zoom counts from the top of the first screen, where
// windows count from its bottom.
void gt_access_guide_zoom(uint64_t window, double x, double y, double w, double h, bool is_cursor) {
    if (!UAZoomEnabled()) return;
    @autoreleasepool {
        CGRect at = [window_of(window) onScreen:@[ @(x), @(y), @(w), @(h) ]];
        at.origin.y = NSMaxY(NSScreen.screens.firstObject.frame) - CGRectGetMaxY(at);
        UAZoomChangeFocus(&at, is_cursor ? &at : NULL, is_cursor ? kUAZoomFocusTypeInsertionPoint : kUAZoomFocusTypeOther);
    }
}

bool gt_access_is_asked(uint64_t window) { return window_of(window).isAsked; }

// These things aren't there any more.
void gt_access_drop(uint64_t window, const uint64_t *items, size_t count) {
    @autoreleasepool {
        for (size_t i = 0; i < count; i++) forget(window_of(window), @(items[i]));
    }
}

static void post(GTElement *element, NSString *name, NSDictionary *more) {
    if (!element.of) return;
    if (more) NSAccessibilityPostNotificationWithUserInfo(element, name, more);
    else NSAccessibilityPostNotification(element, name);
}

// How long something late waits. Chrome takes the same time.
static const int64_t LATE = 20 * NSEC_PER_MSEC;

// Something has happened to a thing. `with` is JSON that says more about it, or empty.
void gt_access_post(uint64_t number, uint64_t item, const uint8_t *name, size_t size, const uint8_t *with, size_t with_size,
                    bool is_late) {
    @autoreleasepool {
        GTWindow *window = window_of(number);
        GTElement *element = [window element:@(item)];
        NSString *what = text_of(name, size);
        NSData *data = [NSData dataWithBytesNoCopy:(void *)with length:with_size freeWhenDone:NO];
        NSDictionary *more = with_size ? [window real:[NSJSONSerialization JSONObjectWithData:data options:0 error:nil]] : nil;
        if (is_late) dispatch_after(dispatch_time(DISPATCH_TIME_NOW, LATE), dispatch_get_main_queue(), ^{ post(element, what, more); });
        else post(element, what, more);
    }
}
