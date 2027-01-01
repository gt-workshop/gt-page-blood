// The Credential Manager of Windows. Each secret is a generic credential of this computer, named after the app and the
// secret. It takes at most 2560 bytes, so that longer ones come here in parts, and it never asks the person.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <wincred.h>
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

// The names of the secret and of its credential, such as "token" and "GT Page/token".
struct names { wchar_t name[256], target[512]; };
static void widen(wchar_t *out, size_t room, const uint8_t *text, size_t size) {
  int length = size ? MultiByteToWideChar(CP_UTF8, 0, (const char *)text, (int)size, out, (int)room - 1) : 0;
  out[length] = 0;
}
static struct names names_of(const uint8_t *app, size_t app_size, const uint8_t *name, size_t name_size) {
  struct names n;
  widen(n.name, 256, name, name_size);
  widen(n.target, 255, app, app_size);
  lstrcatW(n.target, L"/");
  lstrcatW(n.target, n.name);
  return n;
}
static int32_t last_error(void) {
  DWORD code = GetLastError();
  return code == ERROR_NOT_FOUND ? 1 : (int32_t)code;
}

// Each returns 0 when it worked, 1 when there is no such secret, and otherwise a code for gt_secret_problem. `size` is
// how long the secret is, and it is only copied when there is room for all of it.

int32_t gt_secret_get(const uint8_t *app, size_t app_size, const uint8_t *name, size_t name_size, bool may_ask, uint8_t *out, size_t room, uint64_t *size) {
  (void)may_ask;
  struct names n = names_of(app, app_size, name, name_size);
  PCREDENTIALW found;
  *size = 0;
  if (!CredReadW(n.target, CRED_TYPE_GENERIC, 0, &found)) return last_error();
  *size = found->CredentialBlobSize;
  if (*size && *size <= room) memcpy(out, found->CredentialBlob, *size);
  CredFree(found);
  return 0;
}

int32_t gt_secret_set(const uint8_t *app, size_t app_size, const uint8_t *name, size_t name_size, bool may_ask, const uint8_t *secret, size_t size) {
  (void)may_ask;
  struct names n = names_of(app, app_size, name, name_size);
  CREDENTIALW kept = {
    .Type = CRED_TYPE_GENERIC, .Persist = CRED_PERSIST_LOCAL_MACHINE, .TargetName = n.target, .UserName = n.name,
    .CredentialBlob = (BYTE *)secret, .CredentialBlobSize = (DWORD)size
  };
  return CredWriteW(&kept, 0) ? 0 : last_error();
}

int32_t gt_secret_remove(const uint8_t *app, size_t app_size, const uint8_t *name, size_t name_size, bool may_ask) {
  (void)may_ask;
  struct names n = names_of(app, app_size, name, name_size);
  return CredDeleteW(n.target, CRED_TYPE_GENERIC, 0) ? 0 : last_error();
}

// The system's words for a code.
void gt_secret_problem(int32_t code, uint8_t *out, size_t room, uint64_t *size) {
  wchar_t words[512];
  DWORD length = FormatMessageW(FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS, NULL, (DWORD)code, 0, words, 512, NULL);
  while (length && words[length - 1] <= ' ') length--;
  *size = length ? (uint64_t)WideCharToMultiByte(CP_UTF8, 0, words, (int)length, (char *)out, (int)room, NULL, NULL) : 0;
}
