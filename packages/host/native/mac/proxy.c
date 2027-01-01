// The proxy that the person's settings want, which may leave it to a script.
#include <CFNetwork/CFNetwork.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

static void take_answer(void *list, CFArrayRef proxies, CFErrorRef error) {
  (void)error;
  if (proxies) *(CFArrayRef *)list = CFRetain(proxies);
  CFRunLoopStop(CFRunLoopGetCurrent());
}
// A process of the system runs the script, and may have to fetch it first. Requests wait for that, so that a script which
// gives no answer is left alone for a minute.
static CFArrayRef ask_script(CFURLRef script, CFURLRef url) {
  static _Atomic time_t rest;
  if (time(NULL) < rest) return NULL;
  CFArrayRef list = NULL;
  CFStreamClientContext context = { .info = &list };
  CFRunLoopSourceRef source = CFNetworkExecuteProxyAutoConfigurationURL(script, url, take_answer, &context);
  CFRunLoopAddSource(CFRunLoopGetCurrent(), source, CFSTR("page.gt.proxy"));
  CFRunLoopRunInMode(CFSTR("page.gt.proxy"), 5, false);
  CFRunLoopSourceInvalidate(source);
  CFRelease(source);
  if (!list) rest = time(NULL) + 60;
  return list;
}
static const void *first(CFArrayRef list, CFStringRef key) {
  return list && CFArrayGetCount(list) ? CFDictionaryGetValue(CFArrayGetValueAtIndex(list, 0), key) : NULL;
}

// An address such as "http://127.0.0.1:3128", or "" for none. `settings` is a property list in place of the system's
// own settings, if it isn't empty. The caller frees the result.
char *gt_proxy_for(const char *address, const char *settings, size_t size) {
  char result[1024] = "";
  // Neither a proxy nor its script has to know which page it is.
  const char *host = strstr(address, "://");
  const char *path = host ? strchr(host + 3, '/') : NULL;
  size_t end = path ? (size_t)(path + 1 - address) : strlen(address);
  CFURLRef url = CFURLCreateWithBytes(NULL, (const UInt8 *)address, (CFIndex)end, kCFStringEncodingUTF8, NULL);
  CFDataRef data = CFDataCreate(NULL, (const UInt8 *)settings, (CFIndex)size);
  CFDictionaryRef wanted = size ? CFPropertyListCreateWithData(NULL, data, kCFPropertyListImmutable, NULL, NULL) : CFNetworkCopySystemProxySettings();
  CFArrayRef list = url && wanted ? CFNetworkCopyProxiesForURL(url, wanted) : NULL;
  CFURLRef script = first(list, kCFProxyAutoConfigurationURLKey);
  if (script) {
    CFArrayRef answer = ask_script(script, url);
    CFRelease(list);
    list = answer;
  }
  CFStringRef type = first(list, kCFProxyTypeKey), name = first(list, kCFProxyHostNameKey);
  CFNumberRef number = first(list, kCFProxyPortNumberKey);
  char server[512] = "";
  int port = 0;
  if (type && name && number && CFStringGetCString(name, server, sizeof server, kCFStringEncodingUTF8) && CFNumberGetValue(number, kCFNumberIntType, &port)) {
    bool is_socks = CFEqual(type, kCFProxyTypeSOCKS);
    // One for HTTPS is asked in plain HTTP too, and passes on what it can't read.
    if (is_socks || CFEqual(type, kCFProxyTypeHTTP) || CFEqual(type, kCFProxyTypeHTTPS))
      snprintf(result, sizeof result, strchr(server, ':') ? "%s://[%s]:%d" : "%s://%s:%d", is_socks ? "socks5h" : "http", server, port);
  }
  if (list) CFRelease(list);
  if (wanted) CFRelease(wanted);
  CFRelease(data);
  if (url) CFRelease(url);
  return strdup(result);
}
