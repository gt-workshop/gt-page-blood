// A font as CoreText has it: one file or one font of the system, in one weight and one size.
#include <CoreText/CoreText.h>
#include <stdbool.h>
#include <stdint.h>

typedef struct Face {
  CTFontRef font;
  // How text is given to CoreText: as it is, and with every letter from left to right or from right to left.
  CFDictionaryRef plain, rightward, leftward;
  double size;
  uint32_t weight;
  bool is_italic;
  // The fonts that were found for characters that this one doesn't have.
  struct Face *others;
  struct Face *next;
  // The last of them that had a Chinese character.
  struct Face *ideographs;
} Face;

Face *face_of(CTFontRef font, double size, uint32_t weight, bool is_italic);
