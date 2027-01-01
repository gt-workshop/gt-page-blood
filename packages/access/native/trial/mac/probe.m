// Asks a view what it tells screen readers, by the same methods that their questions reach, but from inside of the program.
// So nobody has to let it control the computer. The answers are JSON.
#import "probe.h"

extern void *blood_mac_nswindow(uint64_t host);

@interface Probe : NSObject
// A number for each element that was seen.
@property NSMapTable *numbers;
@end

static BOOL is_element(id v) {
    return [v isKindOfClass:NSAccessibilityElement.class] || [v isKindOfClass:NSWindow.class] || [v isKindOfClass:NSView.class];
}

// A text that was cut in the middle of a character has half of it left, which JSON doesn't take.
static NSString *whole(NSString *text) {
    NSData *data = [text dataUsingEncoding:NSUTF8StringEncoding allowLossyConversion:YES];
    return [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
}

@implementation Probe

- (instancetype)init {
    self = [super init];
    NSPointerFunctionsOptions by_address = NSPointerFunctionsObjectPointerPersonality | NSPointerFunctionsStrongMemory;
    self.numbers = [NSMapTable mapTableWithKeyOptions:by_address valueOptions:NSPointerFunctionsStrongMemory];
    return self;
}
- (NSNumber *)number:(id)element {
    NSNumber *n = [self.numbers objectForKey:element];
    if (!n) [self.numbers setObject:n = @(self.numbers.count) forKey:element];
    return n;
}

static NSArray *numbers_of(const CGFloat *all, int count) {
    NSMutableArray *out = [NSMutableArray array];
    for (int i = 0; i < count; i++) [out addObject:@(all[i])];
    return out;
}
- (id)json:(id)v {
    if (!v) return NSNull.null;
    if ([v isKindOfClass:NSString.class]) return whole(v);
    if ([v isKindOfClass:NSNumber.class]) return v;
    if ([v isKindOfClass:NSURL.class]) return [@"url " stringByAppendingString:[v absoluteString]];
    if ([v isKindOfClass:NSValue.class]) {
        const char *type = [v objCType];
        if (!strcmp(type, @encode(NSRange))) return @{ @"range": @[ @([v rangeValue].location), @([v rangeValue].length) ] };
        if (!strcmp(type, @encode(NSPoint))) { NSPoint p = [v pointValue]; return @{ @"point": numbers_of(&p.x, 2) }; }
        if (!strcmp(type, @encode(NSSize))) { NSSize s = [v sizeValue]; return @{ @"size": numbers_of(&s.width, 2) }; }
        if (!strcmp(type, @encode(NSRect))) { NSRect r = [v rectValue]; return @{ @"rect": numbers_of(&r.origin.x, 4) }; }
    }
    if ([v isKindOfClass:NSArray.class]) {
        NSMutableArray *out = [NSMutableArray array];
        for (id one in v) [out addObject:[self json:one]];
        return out;
    }
    if ([v isKindOfClass:NSDictionary.class]) {
        NSMutableDictionary *out = [NSMutableDictionary dictionary];
        for (NSString *key in v) out[key] = [self json:v[key]];
        return out;
    }
    if ([v isKindOfClass:NSAttributedString.class]) {
        NSMutableArray *parts = [NSMutableArray array];
        [v enumerateAttributesInRange:NSMakeRange(0, [v length]) options:0 usingBlock:^(NSDictionary *with, NSRange at, BOOL *stop) {
            (void)stop;
            [parts addObject:@{ @"text": whole([[v string] substringWithRange:at]), @"with": [self json:with] }];
        }];
        return @{ @"attributed": parts };
    }
    CFTypeID type = CFGetTypeID((__bridge CFTypeRef)v);
    if (type == AXTextMarkerGetTypeID()) return @"<marker>";
    if (type == AXTextMarkerRangeGetTypeID()) return @"<marker range>";
    if (type == CGColorGetTypeID()) {
        CGColorRef c = (__bridge CGColorRef)v;
        return @{ @"color": numbers_of(CGColorGetComponents(c), (int)CGColorGetNumberOfComponents(c)) };
    }
    return is_element(v) ? @{ @"el": [self number:v] } : [v description];
}

- (NSDictionary *)walk:(id)element {
    NSMutableDictionary *values = [NSMutableDictionary dictionary];
    NSMutableArray *settable = [NSMutableArray array], *children = [NSMutableArray array];
    NSNumber *number = [self number:element];
    for (NSString *name in [element accessibilityAttributeNames]) {
        if ([name isEqual:NSAccessibilityChildrenAttribute] || [name isEqual:NSAccessibilityVisibleChildrenAttribute]) continue;
        values[name] = [self json:[element accessibilityAttributeValue:name]];
        if ([element accessibilityIsAttributeSettable:name]) [settable addObject:name];
    }
    NSArray *actions = [element accessibilityActionNames], *questions = [element accessibilityParameterizedAttributeNames];
    for (id child in [element accessibilityAttributeValue:NSAccessibilityChildrenAttribute]) [children addObject:[self walk:child]];
    return @{ @"id": number, @"attributes": values, @"settable": [settable sortedArrayUsingSelector:@selector(compare:)],
              @"actions": actions, @"parameterized": [questions sortedArrayUsingSelector:@selector(compare:)], @"children": children };
}

@end

id gt_probe_json(id value) { return [[Probe new] json:value]; }

// The view that `ui` draws into, which is the one with an answer.
static NSView *asked_view(NSView *in) {
    if ([in respondsToSelector:NSSelectorFromString(@"accessSource")]) return in;
    for (NSView *one in in.subviews) { NSView *found = asked_view(one); if (found) return found; }
    return nil;
}
static NSView *view_of(uint64_t host) { return asked_view([(__bridge NSWindow *)blood_mac_nswindow(host) contentView]); }

static NSData *answer;
static size_t answered(id json) {
    answer = [NSJSONSerialization dataWithJSONObject:json options:NSJSONWritingSortedKeys | NSJSONWritingWithoutEscapingSlashes error:nil];
    return answer.length;
}
void gt_probe_take(uint8_t *out, size_t size) { [answer getBytes:out length:size]; }

// Keeps the program out of the Dock, and its windows away from what people do.
void gt_probe_stay_out(void) {
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
}

// What the program tells by itself from now on, and then what it has told since the last time. Some of it comes a moment later.
// People would have to allow that here.
size_t gt_probe_other(const uint8_t *title, size_t size, bool wants_texts, uint64_t seed) {
    return (void)title, (void)size, (void)wants_texts, (void)seed, 0;
}
void gt_probe_listen_here(void) { gt_probe_listen(NULL); }
size_t gt_probe_heard_here(void) {
    @autoreleasepool {
        [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.04]];
        return answered(gt_probe_heard());
    }
}

// All that is in a window. Gives the size of the answer, which [[take]] hands out.
size_t gt_probe_tree(uint64_t host) {
    @autoreleasepool {
        Probe *probe = [Probe new];
        NSMutableArray *out = [NSMutableArray array];
        for (id root in view_of(host).accessibilityChildren) [out addObject:[probe walk:root]];
        return answered(out);
    }
}

// All that a window says about its texts.
size_t gt_probe_asked_texts(uint64_t host, uint64_t every) {
    @autoreleasepool { return answered(gt_probe_texts(view_of(host).accessibilityChildren.firstObject, every)); }
}

// What came with a question: {"range": [a, n]}, {"point": [x, y]}, {"kept": "name"} for an earlier answer, or a value. A name of
// digits only stands for a number, since other programs can send that too.
static id real(id json, NSDictionary *kept) {
    if ([json isKindOfClass:NSArray.class]) {
        NSMutableArray *out = [NSMutableArray array];
        for (id one in json) [out addObject:real(one, kept) ?: NSNull.null];
        return out;
    }
    if (![json isKindOfClass:NSDictionary.class]) return json;
    NSArray<NSNumber *> *n;
    if ((n = json[@"range"])) return [NSValue valueWithRange:NSMakeRange(n[0].unsignedIntegerValue, n[1].unsignedIntegerValue)];
    if ((n = json[@"point"])) return [NSValue valueWithPoint:NSMakePoint(n[0].doubleValue, n[1].doubleValue)];
    if (json[@"kept"]) return kept[json[@"kept"]];
    NSMutableDictionary *out = [NSMutableDictionary dictionary];
    for (NSString *key in json) {
        NSNumber *number = @(key.integerValue);
        out[[key isEqual:number.stringValue] ? (id)number : key] = real(json[key], kept);
    }
    return out;
}

// Asks a list of questions: {"at": the way through the children from the root, or {"kept": ..}, "name": .., "with": ..,
// "set": a new value, "act": an action, "may": a method that newer parts of the system call if they may, "keep": a name for the
// answer}.
size_t gt_probe_ask(uint64_t host, const uint8_t *questions, size_t size) {
    @autoreleasepool {
        NSData *data = [NSData dataWithBytes:questions length:size];
        NSMutableDictionary *kept = [NSMutableDictionary dictionary];
        NSMutableArray *out = [NSMutableArray array];
        Probe *probe = [Probe new];
        NSArray *roots = view_of(host).accessibilityChildren;
        for (NSDictionary *q in [NSJSONSerialization JSONObjectWithData:data options:0 error:nil]) {
            id at = q[@"at"], element = nil, value = nil;
            if ([at isKindOfClass:NSDictionary.class]) element = real(at, kept);
            else {
                element = roots.firstObject;
                for (NSNumber *n in at) {
                    NSArray *children = [element accessibilityAttributeValue:NSAccessibilityChildrenAttribute];
                    element = n.unsignedIntegerValue < children.count ? children[n.unsignedIntegerValue] : nil;
                }
            }
            if (q[@"act"]) [element accessibilityPerformAction:q[@"act"]];
            else if (q[@"may"]) value = @([element isAccessibilitySelectorAllowed:NSSelectorFromString(q[@"may"])]);
            else if (q[@"set"]) [element accessibilitySetValue:real(q[@"set"], kept) forAttribute:q[@"name"]];
            else if (q[@"with"]) value = [element accessibilityAttributeValue:q[@"name"] forParameter:real(q[@"with"], kept)];
            else value = [element accessibilityAttributeValue:q[@"name"]];
            if (q[@"keep"]) kept[q[@"keep"]] = value;
            [out addObject:[probe json:value]];
        }
        return answered(out);
    }
}
