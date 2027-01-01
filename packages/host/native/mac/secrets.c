// The person's login keychain. Each secret is an item with the app's name as its service and the secret's name as its
// account. The system lets only the program that made an item read it, and asks the person about any other.
#include <CoreFoundation/CoreFoundation.h>
#include <Security/Security.h>
#include <pthread.h>
#include <stdbool.h>

// The newer keychain is only for apps with a provisioning profile, and here nothing newer keeps the system from asking.
#pragma clang diagnostic ignored "-Wdeprecated-declarations"

// Whether the system may ask counts for the whole program, so there is one call at a time.
static pthread_mutex_t one_at_a_time = PTHREAD_MUTEX_INITIALIZER;
static void begin(bool may_ask) {
  pthread_mutex_lock(&one_at_a_time);
  if (!may_ask) SecKeychainSetUserInteractionAllowed(false);
}
static OSStatus end(bool may_ask, OSStatus status) {
  if (!may_ask) SecKeychainSetUserInteractionAllowed(true);
  pthread_mutex_unlock(&one_at_a_time);
  // It speaks of a wrong passphrase when it would have had to ask for one.
  return !may_ask && status == errSecAuthFailed ? errSecInteractionNotAllowed : status;
}

static void put_text(CFMutableDictionaryRef item, CFStringRef key, const uint8_t *text, size_t size) {
  CFStringRef value = CFStringCreateWithBytes(NULL, text, (CFIndex)size, kCFStringEncodingUTF8, false);
  if (!value) return;
  CFDictionarySetValue(item, key, value);
  CFRelease(value);
}
static CFMutableDictionaryRef new_item(const uint8_t *app, size_t app_size, const uint8_t *name, size_t name_size) {
  CFMutableDictionaryRef item = CFDictionaryCreateMutable(NULL, 0, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  CFDictionarySetValue(item, kSecClass, kSecClassGenericPassword);
  put_text(item, kSecAttrService, app, app_size);
  put_text(item, kSecAttrAccount, name, name_size);
  return item;
}

// Each returns 0 when it worked, 1 when there is no such secret, and otherwise a code for gt_secret_problem. `size` is
// how long the secret is, and it is only copied when there is room for all of it.

int32_t gt_secret_get(const uint8_t *app, size_t app_size, const uint8_t *name, size_t name_size, bool may_ask, uint8_t *out, size_t room, uint64_t *size) {
  CFMutableDictionaryRef query = new_item(app, app_size, name, name_size);
  CFDictionarySetValue(query, kSecReturnData, kCFBooleanTrue);
  CFTypeRef found = NULL;
  begin(may_ask);
  OSStatus status = end(may_ask, SecItemCopyMatching(query, &found));
  CFRelease(query);
  *size = 0;
  if (status == errSecSuccess && found) {
    CFDataRef secret = found;
    *size = (uint64_t)CFDataGetLength(secret);
    if (*size <= room) CFDataGetBytes(secret, CFRangeMake(0, CFDataGetLength(secret)), out);
  }
  if (found) CFRelease(found);
  return status == errSecItemNotFound ? 1 : status;
}

int32_t gt_secret_set(const uint8_t *app, size_t app_size, const uint8_t *name, size_t name_size, bool may_ask, const uint8_t *secret, size_t size) {
  CFMutableDictionaryRef item = new_item(app, app_size, name, name_size);
  CFMutableDictionaryRef change = CFDictionaryCreateMutable(NULL, 0, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  CFDataRef data = CFDataCreate(NULL, secret, (CFIndex)size);
  CFDictionarySetValue(change, kSecValueData, data);
  begin(may_ask);
  // An update to an empty secret would be taken for none.
  OSStatus status = size ? SecItemUpdate(item, change) : SecItemDelete(item);
  if (status == errSecItemNotFound || (!size && status == errSecSuccess)) {
    CFDictionarySetValue(item, kSecValueData, data);
    status = SecItemAdd(item, NULL);
  }
  status = end(may_ask, status);
  CFRelease(data);
  CFRelease(change);
  CFRelease(item);
  return status;
}

int32_t gt_secret_remove(const uint8_t *app, size_t app_size, const uint8_t *name, size_t name_size, bool may_ask) {
  CFMutableDictionaryRef item = new_item(app, app_size, name, name_size);
  begin(may_ask);
  OSStatus status = end(may_ask, SecItemDelete(item));
  CFRelease(item);
  return status == errSecItemNotFound ? 1 : status;
}

// The system's words for a code.
void gt_secret_problem(int32_t code, uint8_t *out, size_t room, uint64_t *size) {
  CFIndex used = 0;
  CFStringRef words = SecCopyErrorMessageString(code, NULL);
  if (words) {
    CFStringGetBytes(words, CFRangeMake(0, CFStringGetLength(words)), kCFStringEncodingUTF8, '?', false, out, (CFIndex)room, &used);
    CFRelease(words);
  }
  *size = (uint64_t)used;
}
