#include <Security/Security.h>
#include <stdbool.h>

// Whether the owner of an RSA key, which is written as PKCS #1 has it, signed a message: with SHA-256 and the padding of
// PKCS #1 v1.5.
bool gt_rsa_is_signed(const uint8_t *key, size_t key_size, const uint8_t *message, size_t message_size, const uint8_t *signature, size_t signature_size) {
  const void *names[] = { kSecAttrKeyType, kSecAttrKeyClass }, *values[] = { kSecAttrKeyTypeRSA, kSecAttrKeyClassPublic };
  CFDictionaryRef kind = CFDictionaryCreate(NULL, names, values, 2, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  CFDataRef written = CFDataCreate(NULL, key, (CFIndex)key_size);
  CFDataRef said = CFDataCreate(NULL, message, (CFIndex)message_size);
  CFDataRef sign = CFDataCreate(NULL, signature, (CFIndex)signature_size);
  SecKeyRef owner = SecKeyCreateWithData(written, kind, NULL);
  bool is_signed = owner && SecKeyVerifySignature(owner, kSecKeyAlgorithmRSASignatureMessagePKCS1v15SHA256, said, sign, NULL);
  if (owner) CFRelease(owner);
  CFRelease(sign);
  CFRelease(said);
  CFRelease(written);
  CFRelease(kind);
  return is_signed;
}
