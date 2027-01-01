#include <CoreServices/CoreServices.h>

// Opens an address in the program that the person has chosen for its kind. Returns 0, or the system's error.
int32_t gt_open_page(const uint8_t *address, size_t size) {
  CFURLRef url = CFURLCreateWithBytes(NULL, address, (CFIndex)size, kCFStringEncodingUTF8, NULL);
  if (!url) return kLSDataUnavailableErr;
  OSStatus status = LSOpenCFURLRef(url, NULL);
  CFRelease(url);
  return status;
}
