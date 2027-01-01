// What the files of the probe share.
#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>

// A value as JSON can have it.
id gt_probe_json(id value);
// What a page answers to questions about its texts. One of `every` places in them is asked about.
NSDictionary *gt_probe_texts(id page, uint64_t every);
