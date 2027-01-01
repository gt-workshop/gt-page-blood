#import <Foundation/Foundation.h>
#import <Security/Security.h>

static NSString *text_of(const uint8_t *text, size_t size) {
  return [[[NSString alloc] initWithBytes:text length:size encoding:NSUTF8StringEncoding] autorelease];
}

// Whether the app in this folder is whole, with everything inside it and for every processor, and fulfils a requirement.
// Without one it is the requirement of this program: the same name, from the same people. Returns 0, or the system's error.
int32_t gt_update_check(const uint8_t *path, size_t size, const uint8_t *signer, size_t signer_size) {
  @autoreleasepool {
    SecCodeRef own = NULL;
    SecStaticCodeRef app = NULL;
    SecRequirementRef requirement = NULL;
    OSStatus status;
    if (signer_size) {
      status = SecRequirementCreateWithString((CFStringRef)text_of(signer, signer_size), kSecCSDefaultFlags, &requirement);
    } else {
      status = SecCodeCopySelf(kSecCSDefaultFlags, &own);
      if (!status) status = SecCodeCopyDesignatedRequirement(own, kSecCSDefaultFlags, &requirement);
    }
    NSURL *place = [NSURL fileURLWithPath:text_of(path, size) isDirectory:YES];
    if (!status) status = SecStaticCodeCreateWithPath((CFURLRef)place, kSecCSDefaultFlags, &app);
    SecCSFlags all = kSecCSCheckAllArchitectures | kSecCSCheckNestedCode | kSecCSStrictValidate;
    if (!status) status = SecStaticCodeCheckValidity(app, all, requirement);
    if (app) CFRelease(app);
    if (requirement) CFRelease(requirement);
    if (own) CFRelease(own);
    return status;
  }
}

// Makes a folder for something that is about to take the place of this file, on the same disk. Writes its path, and gives
// the length of that, or 0.
uint64_t gt_update_folder_beside(const uint8_t *path, size_t size, uint8_t *out, size_t room) {
  @autoreleasepool {
    NSURL *place = [NSURL fileURLWithPath:text_of(path, size)];
    NSURL *folder = [NSFileManager.defaultManager URLForDirectory:NSItemReplacementDirectory inDomain:NSUserDomainMask appropriateForURL:place create:YES error:nil];
    const char *name = folder.fileSystemRepresentation;
    size_t length = name ? strlen(name) : 0;
    if (!length || length > room) return 0;
    memcpy(out, name, length);
    return length;
  }
}

// Only Windows needs this.
int32_t gt_update_start(const uint8_t *path, size_t size, const uint8_t *arguments, size_t arguments_size) {
  (void)path, (void)size, (void)arguments, (void)arguments_size;
  return -1;
}
