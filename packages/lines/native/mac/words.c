// Finds the words of scripts that have no spaces between them.
#include <CoreFoundation/CoreFoundation.h>
#include <stdint.h>

// Where the words in a text of Thai or a script like it end, as numbers of its bytes. Gives how many there are, and 0 where a
// system can't tell. The dictionaries are those of ICU, which Chrome has too.
uint64_t lines_words(const uint8_t *text, size_t size, uint32_t *ends, size_t room) {
  static CFStringTokenizerRef words = NULL;
  CFStringRef string = CFStringCreateWithBytes(NULL, text, (CFIndex)size, kCFStringEncodingUTF8, false);
  if (!string) return 0;
  CFRange all = CFRangeMake(0, CFStringGetLength(string));
  if (words) CFStringTokenizerSetString(words, string, all);
  else words = CFStringTokenizerCreate(NULL, string, all, kCFStringTokenizerUnitLineBreak, NULL);
  uint64_t count = 0;
  CFIndex unit = 0;
  size_t byte = 0;
  while (words && count < room && CFStringTokenizerAdvanceToNextToken(words) != kCFStringTokenizerTokenNone) {
    CFRange word = CFStringTokenizerGetCurrentTokenRange(words);
    while (byte < size && unit < word.location + word.length) {
      uint8_t first = text[byte];
      unit += first < 0xf0 ? 1 : 2;
      byte += first < 0x80 ? 1 : first < 0xe0 ? 2 : first < 0xf0 ? 3 : 4;
    }
    ends[count++] = (uint32_t)byte;
  }
  CFRelease(string);
  return count;
}
