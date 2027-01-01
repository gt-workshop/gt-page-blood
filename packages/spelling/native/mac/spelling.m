// Asks a Mac which words of a text are wrong, as Chromium does. Places are in bytes of UTF-8 here. Only the main thread asks, and
// the system answers on a thread of its own.
#import <AppKit/AppKit.h>

// The answers that nobody has taken yet, by window. Each is a list of numbers, as gt_spelling_take gives them.
static NSMutableDictionary<NSNumber *, NSMutableArray<NSData *> *> *answers;
#define ALONE @synchronized(NSSpellChecker.class)

// The system's checker fails where something is wrong with the services of other programs.
static NSSpellChecker *checker(void) {
  @try {
    return NSSpellChecker.sharedSpellChecker;
  } @catch (NSException *problem) {
    return nil;
  }
}
// The system keeps what somebody ignores for each document. Nobody can do that here, so there is only one.
static NSInteger document(void) {
  static NSInteger tag;
  if (!tag) tag = NSSpellChecker.uniqueSpellDocumentTag;
  return tag;
}

typedef struct {
  const uint8_t *text;
  size_t size, byte;
  NSUInteger unit;
} Walk;
// Where a place in UTF-16 is in UTF-8. The words come in their order, so each walk goes on where the last one has ended.
static uint64_t byte_at(Walk *walk, NSUInteger unit) {
  while (walk->unit < unit && walk->byte < walk->size) {
    uint8_t first = walk->text[walk->byte];
    walk->byte += first < 0x80 ? 1 : first < 0xE0 ? 2 : first < 0xF0 ? 3 : 4;
    walk->unit += first < 0xF0 ? 1 : 2;
  }
  return walk->byte;
}
static NSData *answer_of(uint64_t number, NSArray<NSTextCheckingResult *> *results, NSData *text) {
  NSMutableData *answer = [NSMutableData dataWithBytes:&number length:sizeof number];
  Walk walk = { .text = text.bytes, .size = text.length };
  for (NSTextCheckingResult *result in results) {
    // There is a result about the language of the whole text, too.
    if (result.resultType != NSTextCheckingTypeSpelling) continue;
    uint64_t from = byte_at(&walk, result.range.location);
    uint64_t word[2] = { from, byte_at(&walk, NSMaxRange(result.range)) };
    [answer appendBytes:word length:sizeof word];
  }
  return answer;
}
static void keep(uint64_t window, NSData *answer) {
  ALONE {
    if (!answers) answers = [NSMutableDictionary dictionary];
    if (!answers[@(window)]) answers[@(window)] = [NSMutableArray array];
    [answers[@(window)] addObject:answer];
  }
  // The program may be waiting for a key.
  dispatch_async(dispatch_get_main_queue(), ^{
    NSEvent *nothing = [NSEvent otherEventWithType:NSEventTypeApplicationDefined location:NSZeroPoint modifierFlags:0 timestamp:0
                                      windowNumber:0 context:nil subtype:0 data1:0 data2:0];
    [NSApp postEvent:nothing atStart:NO];
  });
}

void gt_spelling_ask(uint64_t window, uint32_t number, const uint8_t *bytes, size_t size) {
  @autoreleasepool {
    @try {
      NSData *text = [NSData dataWithBytes:bytes length:size];
      NSString *words = [[NSString alloc] initWithData:text encoding:NSUTF8StringEncoding];
      [checker() requestCheckingOfString:words range:NSMakeRange(0, words.length) types:NSTextCheckingTypeSpelling options:nil
                  inSpellDocumentWithTag:document()
                       completionHandler:^(__unused NSInteger sequence, NSArray<NSTextCheckingResult *> *results,
                                           __unused NSOrthography *orthography, __unused NSInteger count) {
                         keep(window, answer_of(number, results, text));
                       }];
    } @catch (NSException *problem) {
      // Without an answer, nothing is wrong.
    }
  }
}
uint64_t gt_spelling_size(uint64_t window) {
  ALONE { return answers[@(window)].firstObject.length / sizeof(uint64_t); }
}
void gt_spelling_take(uint64_t window, uint64_t *out, size_t room) {
  ALONE {
    NSMutableArray<NSData *> *all = answers[@(window)];
    [all.firstObject getBytes:out length:room * sizeof(uint64_t)];
    if (all.count) [all removeObjectAtIndex:0];
  }
}

uint64_t gt_spelling_correct(const uint8_t *bytes, size_t size, uint8_t *out, size_t room) {
  size_t used = 0;
  @autoreleasepool {
    @try {
      NSString *word = [[NSString alloc] initWithBytes:bytes length:size encoding:NSUTF8StringEncoding];
      NSSpellChecker *all = checker();
      NSRange wrong = [all checkSpellingOfString:word startingAt:0 language:nil wrap:NO inSpellDocumentWithTag:document() wordCount:NULL];
      if (!wrong.length) return 0;
      for (NSString *guess in [all guessesForWordRange:NSMakeRange(0, word.length) inString:word language:all.language
                                inSpellDocumentWithTag:document()]) {
        NSData *line = [[guess stringByAppendingString:@"\n"] dataUsingEncoding:NSUTF8StringEncoding];
        if (used + line.length > room) break;
        memcpy(out + used, line.bytes, line.length);
        used += line.length;
      }
    } @catch (NSException *problem) {
      // Then there is nothing to choose from.
    }
  }
  return used;
}
