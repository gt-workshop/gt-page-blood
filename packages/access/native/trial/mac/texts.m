// Asks a page about its texts as VoiceOver does: with markers, which it only gets from other answers. What comes out says a
// place as the number of its element and how many characters of that are before it, so that two pages can be compared.
#import "probe.h"

static NSString *const PLACES[] = { @"AXNextTextMarkerForTextMarker", @"AXPreviousTextMarkerForTextMarker",
    @"AXNextWordEndTextMarkerForTextMarker", @"AXPreviousWordStartTextMarkerForTextMarker", @"AXNextLineEndTextMarkerForTextMarker",
    @"AXPreviousLineStartTextMarkerForTextMarker", @"AXNextParagraphEndTextMarkerForTextMarker",
    @"AXPreviousParagraphStartTextMarkerForTextMarker" };
static NSString *const RANGES[] = { @"AXLeftWordTextMarkerRangeForTextMarker", @"AXRightWordTextMarkerRangeForTextMarker",
    @"AXLineTextMarkerRangeForTextMarker", @"AXLeftLineTextMarkerRangeForTextMarker", @"AXRightLineTextMarkerRangeForTextMarker",
    @"AXSentenceTextMarkerRangeForTextMarker", @"AXParagraphTextMarkerRangeForTextMarker", @"AXStyleTextMarkerRangeForTextMarker" };
static const size_t MOST_LETTERS = 400;

@interface Texts : NSObject
@property id page;
@property NSMutableArray *elements;
@property NSMapTable *numbers;
// How often a place is asked about.
@property uint64_t every;
@property NSMutableDictionary *out;
@end

static id between(id from, id to) {
    return CFBridgingRelease(AXTextMarkerRangeCreate(NULL, (__bridge AXTextMarkerRef)from, (__bridge AXTextMarkerRef)to));
}
static id start_of(id range) { return range ? CFBridgingRelease(AXTextMarkerRangeCopyStartMarker((__bridge AXTextMarkerRangeRef)range)) : nil; }
static id end_of(id range) { return range ? CFBridgingRelease(AXTextMarkerRangeCopyEndMarker((__bridge AXTextMarkerRangeRef)range)) : nil; }

// The same for the same place in two pages, but without an order.
static uint64_t mixed(uint64_t a, uint64_t b) {
    uint64_t x = (a * 1000003 + b + 1) * 0x9E3779B97F4A7C15;
    return (x ^ x >> 29) >> 7;
}

@implementation Texts

- (id)ask:(NSString *)name with:(id)value { return value ? [self.page accessibilityAttributeValue:name forParameter:value] : nil; }
- (void)find:(id)element {
    if ([self.numbers objectForKey:element]) return;
    [self.numbers setObject:@(self.elements.count) forKey:element];
    [self.elements addObject:element];
    for (id child in [element accessibilityAttributeValue:@"AXChildren"]) [self find:child];
}

- (id)where:(id)marker {
    if (!marker) return NSNull.null;
    id element = [self ask:@"AXUIElementForTextMarker" with:marker];
    while (element && ![self.numbers objectForKey:element]) element = [element accessibilityAttributeValue:@"AXParent"];
    if (!element) return @"nowhere";
    id before = between(start_of([self ask:@"AXTextMarkerRangeForUIElement" with:element]), marker);
    return @[ [self.numbers objectForKey:element], [self ask:@"AXLengthForTextMarkerRange" with:before] ?: NSNull.null ];
}
- (id)ends:(id)range { return range ? @[ [self where:start_of(range)], [self where:end_of(range)] ] : NSNull.null; }

// A rectangle from the top left corner of the page.
- (id)rect:(id)value {
    if (!value) return NSNull.null;
    NSRect r = [value rectValue], page = [self.page accessibilityFrame];
    if (!isfinite(r.origin.x) || !isfinite(r.size.width)) return @"endless";
    return @[ @(r.origin.x - page.origin.x), @(NSMaxY(page) - NSMaxY(r)), @(r.size.width), @(r.size.height) ];
}
- (NSDictionary *)told:(id)range {
    NSString *text = [self ask:@"AXStringForTextMarkerRange" with:range];
    BOOL is_long = text.length > MOST_LETTERS;
    return @{
        @"string": gt_probe_json(is_long ? [text substringToIndex:MOST_LETTERS] : text),
        @"length": [self ask:@"AXLengthForTextMarkerRange" with:range] ?: NSNull.null,
        @"bounds": [self rect:[self ask:@"AXBoundsForTextMarkerRange" with:range]],
        @"attributed": is_long ? NSNull.null : gt_probe_json([self ask:@"AXAttributedStringForTextMarkerRange" with:range]),
    };
}

// Everything about one place.
- (NSDictionary *)about:(id)marker of:(id)element {
    NSMutableDictionary *out = [NSMutableDictionary dictionary];
    for (size_t i = 0; i < sizeof PLACES / sizeof *PLACES; i++) out[PLACES[i]] = [self where:[self ask:PLACES[i] with:marker]];
    for (size_t i = 0; i < sizeof RANGES / sizeof *RANGES; i++) out[RANGES[i]] = [self ends:[self ask:RANGES[i] with:marker]];
    for (NSString *name in @[ @"AXIndexForTextMarker", @"AXTextMarkerIsValid" ]) out[name] = [self ask:name with:marker] ?: NSNull.null;
    out[@"AXLineForTextMarker"] = [element accessibilityAttributeValue:@"AXLineForTextMarker" forParameter:marker] ?: NSNull.null;
    return out;
}

// What a field, or a text, answers about places in itself.
- (NSDictionary *)inside:(id)element length:(NSUInteger)length {
    NSMutableDictionary *out = [NSMutableDictionary dictionary];
    NSArray *names = [element accessibilityParameterizedAttributeNames];
    void (^ask)(NSString *, id, NSString *) = ^(NSString *name, id with, NSString *at) {
        if (![names containsObject:name]) return;
        id value = [element accessibilityAttributeValue:name forParameter:with];
        BOOL is_rect = [value isKindOfClass:NSValue.class] && !strcmp([value objCType], @encode(NSRect));
        out[[NSString stringWithFormat:@"%@ %@", name, at]] = is_rect ? [self rect:value] : gt_probe_json(value);
    };
    for (int i = 0; i < 4; i++) {
        NSUInteger from = mixed(length, i) % (length + 1), count = mixed(from, i) % (length - from + 1);
        NSValue *range = [NSValue valueWithRange:NSMakeRange(from, count)];
        NSString *at = [NSString stringWithFormat:@"%lu+%lu", from, count], *place = [NSString stringWithFormat:@"%lu", from];
        for (NSString *name in @[ @"AXStringForRange", @"AXBoundsForRange", @"AXAttributedStringForRange" ]) ask(name, range, at);
        for (NSString *name in @[ @"AXLineForIndex", @"AXRangeForIndex", @"AXStyleRangeForIndex" ]) ask(name, @(from), place);
        ask(@"AXRangeForLine", @(i), @(i).stringValue);
    }
    return out;
}

- (void)askAbout:(NSUInteger)number {
    id element = self.elements[number], range = [self ask:@"AXTextMarkerRangeForUIElement" with:element];
    NSNumber *length = [self ask:@"AXLengthForTextMarkerRange" with:range];
    NSMutableDictionary *out = [[self told:range] mutableCopy];
    out[@"role"] = [element accessibilityAttributeValue:@"AXRole"] ?: NSNull.null;
    out[@"ends"] = [self ends:range];
    id value = [element accessibilityAttributeValue:@"AXValue"];
    BOOL is_leaf = [[element accessibilityAttributeValue:@"AXChildren"] count] == 0;
    if ([value isKindOfClass:NSString.class] && (is_leaf || [out[@"role"] isEqual:@"AXTextArea"]))
        out[@"inside"] = [self inside:element length:[value length]];
    if (is_leaf) {
        NSMutableDictionary *places = [NSMutableDictionary dictionary];
        id marker = start_of(range), last = nil;
        // What each answer leaves behind is given back at once. A long page would fill the memory with it otherwise.
        for (NSUInteger i = 0; marker && i <= length.unsignedIntegerValue; i++) @autoreleasepool {
            if (mixed(number, i) % self.every == 0) {
                NSMutableDictionary *about = [[self about:marker of:element] mutableCopy];
                about[@"where"] = [self where:marker];
                if (last) about[@"since last"] = [self told:between(last, marker)];
                places[@(i).stringValue] = about;
                last = marker;
            }
            marker = [self ask:@"AXNextTextMarkerForTextMarker" with:marker];
        }
        out[@"places"] = places;
    }
    self.out[@(number).stringValue] = out;
}

// What something finds for VoiceOver, with how many it says there are. Elements that aren't among the children have no number.
- (NSArray *)search:(id)in with:(NSDictionary *)asked {
    NSMutableArray *found = [NSMutableArray array];
    for (id one in [in accessibilityAttributeValue:@"AXUIElementsForSearchPredicate" forParameter:asked])
        [found addObject:[self.numbers objectForKey:one] ?: [one accessibilityAttributeValue:@"AXRole"] ?: @"unknown"];
    return @[ [in accessibilityAttributeValue:@"AXUIElementCountForSearchPredicate" forParameter:asked] ?: NSNull.null, found ];
}
- (NSDictionary *)searches {
    NSMutableDictionary *out = [NSMutableDictionary dictionary];
    NSArray *kinds = [@"AnyType Article BlockquoteSameLevel Blockquote BoldFont Button CheckBox Control DifferentType FontChange FontColorChange "
        "Frame Graphic HeadingLevel1 HeadingLevel2 HeadingLevel3 HeadingLevel4 HeadingLevel5 HeadingLevel6 HeadingSameLevel Heading "
        "Highlighted ItalicFont Landmark Link List LiveRegion MisspelledWord Outline PlainText RadioGroup SameType StaticText "
        "StyleChange TableSameLevel Table TextField Underline UnvisitedLink VisitedLink" componentsSeparatedByString:@" "];
    for (NSString *kind in kinds) {
        NSString *key = [NSString stringWithFormat:@"AX%@SearchKey", kind];
        out[key] = [self search:self.page with:@{ @"AXSearchKey": key, @"AXDirection": @"AXDirectionNext", @"AXResultsLimit": @-1 }];
    }
    out[@"in sight"] = [self search:self.page with:@{ @"AXSearchKey": @"AXAnyTypeSearchKey", @"AXVisibleOnly": @YES }];
    out[@"text"] = [self search:self.page with:@{ @"AXSearchKey": @"AXAnyTypeSearchKey", @"AXSearchText": @"E" }];
    NSUInteger count = self.elements.count;
    for (NSUInteger i = 1; i < count; i++) @autoreleasepool {
        if (mixed(i, 7) % (count / 12 + 1)) continue;
        id start = self.elements[i], up = [start accessibilityAttributeValue:@"AXParent"];
        for (NSString *way in @[ @"Next", @"Previous" ]) {
            NSString *direction = [@"AXDirection" stringByAppendingString:way];
            NSString *(^name)(NSString *) = ^(NSString *what) { return [NSString stringWithFormat:@"%lu %@ %@", i, way, what]; };
            NSMutableDictionary *asked = [@{ @"AXStartElement": start, @"AXDirection": direction, @"AXResultsLimit": @1 } mutableCopy];
            asked[@"AXSearchKey"] = @"AXAnyTypeSearchKey";
            out[name(@"one")] = [self search:self.page with:asked];
            out[name(@"beside")] = [self search:up with:asked];
            asked[@"AXImmediateDescendantsOnly"] = @YES;
            out[name(@"child")] = [self search:up with:asked];
            asked[@"AXResultsLimit"] = @-1;
            out[name(@"children")] = [self search:up with:asked];
            asked[@"AXImmediateDescendantsOnly"] = @NO;
            for (NSString *kind in @[ @"SameType", @"DifferentType", @"HeadingSameLevel" ]) {
                asked[@"AXResultsLimit"] = @2;
                asked[@"AXSearchKey"] = [NSString stringWithFormat:@"AX%@SearchKey", kind];
                out[name(kind)] = [self search:self.page with:asked];
            }
            asked[@"AXSearchKey"] = @[ @"AXButtonSearchKey", @"AXLinkSearchKey", @"AXFontChangeSearchKey" ];
            out[name(@"several")] = [self search:self.page with:asked];
        }
    }
    return out;
}

@end

NSDictionary *gt_probe_texts(id page, uint64_t every) {
    Texts *texts = [Texts new];
    texts.page = page;
    texts.every = every;
    texts.elements = [NSMutableArray array];
    texts.numbers = [NSMapTable mapTableWithKeyOptions:NSPointerFunctionsObjectPointerPersonality | NSPointerFunctionsStrongMemory
                                          valueOptions:NSPointerFunctionsStrongMemory];
    texts.out = [NSMutableDictionary dictionary];
    [texts find:page];
    for (NSUInteger i = 0; i < texts.elements.count; i++) @autoreleasepool { [texts askAbout:i]; }
    NSMutableDictionary *own = [NSMutableDictionary dictionary];
    for (NSString *name in @[ @"AXStartTextMarker", @"AXEndTextMarker" ]) own[name] = [texts where:[page accessibilityAttributeValue:name]];
    own[@"AXSelectedTextMarkerRange"] = [texts ends:[page accessibilityAttributeValue:@"AXSelectedTextMarkerRange"]];
    return @{ @"page": own, @"texts": texts.out, @"searches": texts.searches };
}
