// OpenSSL checks signatures. It is there wherever curl is, and is loaded when it is first needed.
#include <dlfcn.h>
#include <pthread.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// What is used of evp.h, which is the same in OpenSSL 1.1.1 and 3.
enum { EVP_PKEY_RSA = 6 };
#define EACH_FUNCTION(f) \
  f(d2i_PublicKey, void *, (int, void **, const unsigned char **, long)) f(EVP_PKEY_free, void, (void *)) \
  f(EVP_MD_CTX_new, void *, (void)) f(EVP_MD_CTX_free, void, (void *)) f(EVP_sha256, const void *, (void)) \
  f(EVP_DigestVerifyInit, int, (void *, void **, const void *, void *, void *)) \
  f(EVP_DigestVerify, int, (void *, const unsigned char *, size_t, const unsigned char *, size_t)) \
  f(ERR_clear_error, void, (void))
#define DECLARE(name, result, arguments) static result (*name) arguments;
EACH_FUNCTION(DECLARE)

static bool is_loaded;
static void load(void) {
  void *library = dlopen("libcrypto.so.3", RTLD_NOW);
  // Systems from before 2022 have the one before.
  if (!library) library = dlopen("libcrypto.so.1.1", RTLD_NOW);
  if (!library) return;
#define LOAD(name, result, arguments) if (!(*(void **)&name = dlsym(library, #name))) return;
  EACH_FUNCTION(LOAD)
  is_loaded = true;
}

// Whether the owner of an RSA key, which is written as PKCS #1 has it, signed a message: with SHA-256 and the padding of
// PKCS #1 v1.5.
bool gt_rsa_is_signed(const uint8_t *key, size_t key_size, const uint8_t *message, size_t message_size, const uint8_t *signature, size_t signature_size) {
  static pthread_once_t once = PTHREAD_ONCE_INIT;
  pthread_once(&once, load);
  if (!is_loaded) return false;
  void *owner = d2i_PublicKey(EVP_PKEY_RSA, NULL, &key, (long)key_size), *check = EVP_MD_CTX_new();
  bool is_signed = owner && check && EVP_DigestVerifyInit(check, NULL, EVP_sha256(), NULL, owner) == 1
    && EVP_DigestVerify(check, signature, signature_size, message, message_size) == 1;
  EVP_MD_CTX_free(check);
  EVP_PKEY_free(owner);
  // What it says about a signature that is wrong would be taken for a problem of the next request.
  ERR_clear_error();
  return is_signed;
}
