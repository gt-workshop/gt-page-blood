// What the files of the probe share.
#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>

// A value as JSON can have it.
id gt_probe_json(id value);
// What a page answers to questions about its texts. One of `every` places in them is asked about.
NSDictionary *gt_probe_texts(id page, uint64_t every);
// Begins to note what the part of the program tells by itself whose file is called so, or the program for NULL. Then what it
// has told since the last time.
void gt_probe_listen(const char *file);
NSArray *gt_probe_heard(void);
