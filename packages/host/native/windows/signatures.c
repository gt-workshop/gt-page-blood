#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <bcrypt.h>
#include <wincrypt.h>
#include <stdbool.h>
#include <stdint.h>

// Whether the owner of an RSA key, which is written as PKCS #1 has it, signed a message: with SHA-256 and the padding of
// PKCS #1 v1.5.
bool gt_rsa_is_signed(const uint8_t *key, size_t key_size, const uint8_t *message, size_t message_size, const uint8_t *signature, size_t signature_size) {
  BYTE *blob = NULL;
  DWORD blob_size = 0;
  if (!CryptDecodeObjectEx(X509_ASN_ENCODING, CNG_RSA_PUBLIC_KEY_BLOB, key, (DWORD)key_size, CRYPT_DECODE_ALLOC_FLAG, NULL, &blob, &blob_size)) return false;
  BCRYPT_KEY_HANDLE owner = NULL;
  UCHAR digest[32];
  BCRYPT_PKCS1_PADDING_INFO padding = { BCRYPT_SHA256_ALGORITHM };
  bool is_signed = BCRYPT_SUCCESS(BCryptImportKeyPair(BCRYPT_RSA_ALG_HANDLE, NULL, BCRYPT_RSAPUBLIC_BLOB, &owner, blob, blob_size, 0))
    && BCRYPT_SUCCESS(BCryptHash(BCRYPT_SHA256_ALG_HANDLE, NULL, 0, (PUCHAR)message, (ULONG)message_size, digest, sizeof digest))
    && BCRYPT_SUCCESS(BCryptVerifySignature(owner, &padding, digest, sizeof digest, (PUCHAR)signature, (ULONG)signature_size, BCRYPT_PAD_PKCS1));
  if (owner) BCryptDestroyKey(owner);
  LocalFree(blob);
  return is_signed;
}
