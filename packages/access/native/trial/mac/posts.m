// Writes down what a program tells screen readers by itself. Nobody is listening to a window that nobody sees, so the calls to
// the system are led through here first.
#import <dlfcn.h>
#import <mach-o/dyld.h>
#import <mach/mach.h>
#import "probe.h"

static NSMutableArray *posted;
static void (*post)(id, NSString *);
static void (*post_more)(id, NSString *, NSDictionary *);

static NSString *word(id element, NSString *name) {
    id value = [element accessibilityAttributeValue:name];
    return [value isKindOfClass:NSString.class] ? value : @"";
}
// A thing by its id in the page, or else by its role and by what it says.
static NSString *name_of(id element) {
    NSString *name = word(element, @"AXDOMIdentifier");
    if (name.length) return name;
    for (NSString *one in @[ @"AXTitle", @"AXDescription", @"AXValue" ]) if (!name.length) name = word(element, one);
    return name.length ? [NSString stringWithFormat:@"%@ %@", word(element, @"AXRole"), name] : word(element, @"AXRole");
}

// Where a marker is: its thing, and how many characters of the whole page are before it.
static NSString *place(id of, id marker) {
    id element = [of accessibilityAttributeValue:@"AXUIElementForTextMarker" forParameter:marker];
    id start = [of accessibilityAttributeValue:@"AXTextMarkerRangeForUIElement" forParameter:element];
    if (!start) return @"nowhere";
    id from = CFBridgingRelease(AXTextMarkerRangeCopyStartMarker((__bridge AXTextMarkerRangeRef)start));
    id before = CFBridgingRelease(AXTextMarkerRangeCreate(NULL, (__bridge AXTextMarkerRef)from, (__bridge AXTextMarkerRef)marker));
    return [NSString stringWithFormat:@"%@ %@", name_of(element), [of accessibilityAttributeValue:@"AXLengthForTextMarkerRange" forParameter:before]];
}
static id shown(id of, id value) {
    if ([value isKindOfClass:NSArray.class]) {
        NSMutableArray *all = [NSMutableArray array];
        for (id one in value) [all addObject:shown(of, one)];
        return all;
    }
    if ([value isKindOfClass:NSDictionary.class]) {
        NSMutableDictionary *all = [NSMutableDictionary dictionary];
        for (NSString *key in value) all[key] = shown(of, value[key]);
        return all;
    }
    if ([value isKindOfClass:NSString.class] || [value isKindOfClass:NSNumber.class]) return value;
    CFTypeID type = CFGetTypeID((__bridge CFTypeRef)value);
    if (type == AXTextMarkerGetTypeID()) return place(of, value);
    if (type == AXTextMarkerRangeGetTypeID()) {
        AXTextMarkerRangeRef range = (__bridge AXTextMarkerRangeRef)value;
        return @[ place(of, CFBridgingRelease(AXTextMarkerRangeCopyStartMarker(range))),
                  place(of, CFBridgingRelease(AXTextMarkerRangeCopyEndMarker(range))) ];
    }
    return [value respondsToSelector:@selector(accessibilityAttributeValue:)] ? name_of(value) : [value description];
}

static void note(id element, NSString *name, NSDictionary *more) {
    NSMutableDictionary *one = [@{ @"name": name ?: @"", @"of": name_of(element) } mutableCopy];
    if (more) one[@"more"] = shown(element, more);
    [posted addObject:one];
}
static void heard(id element, NSString *name) {
    note(element, name, nil);
    post(element, name);
}
static void heard_more(id element, NSString *name, NSDictionary *more) {
    note(element, name, more);
    post_more(element, name, more);
}

// Every part of a program has tables with the addresses of what it calls in the system.
static void lead(const struct mach_header_64 *image, intptr_t slide, void *from, void *to) {
    const struct load_command *c = (const void *)(image + 1);
    for (uint32_t i = 0; i < image->ncmds; i++, c = (const void *)((const char *)c + c->cmdsize)) {
        if (c->cmd != LC_SEGMENT_64) continue;
        const struct segment_command_64 *segment = (const void *)c;
        const struct section_64 *s = (const void *)(segment + 1);
        for (uint32_t k = 0; k < segment->nsects; k++, s++) {
            uint32_t type = s->flags & SECTION_TYPE;
            if (type != S_NON_LAZY_SYMBOL_POINTERS && type != S_LAZY_SYMBOL_POINTERS) continue;
            void **table = (void **)(s->addr + (uint64_t)slide);
            for (size_t n = 0; n < s->size / sizeof *table; n++) {
                if (table[n] != from) continue;
                vm_protect(mach_task_self(), trunc_page((vm_address_t)&table[n]), vm_page_size, false,
                           VM_PROT_READ | VM_PROT_WRITE | VM_PROT_COPY);
                table[n] = to;
            }
        }
    }
}

// Begins to write down what the part of the program says whose file is called so, or the program itself.
void gt_probe_listen(const char *file) {
    if (posted) return;
    posted = [NSMutableArray array];
    post = dlsym(RTLD_DEFAULT, "NSAccessibilityPostNotification");
    post_more = dlsym(RTLD_DEFAULT, "NSAccessibilityPostNotificationWithUserInfo");
    for (uint32_t i = 0; i < _dyld_image_count(); i++) {
        if (file ? !strstr(_dyld_get_image_name(i), file) : i > 0) continue;
        const struct mach_header_64 *image = (const void *)_dyld_get_image_header(i);
        lead(image, _dyld_get_image_vmaddr_slide(i), (void *)post, (void *)heard);
        lead(image, _dyld_get_image_vmaddr_slide(i), (void *)post_more, (void *)heard_more);
    }
}
// What was said since the last time.
NSArray *gt_probe_heard(void) {
    NSArray *all = [posted copy] ?: @[];
    [posted removeAllObjects];
    return all;
}
