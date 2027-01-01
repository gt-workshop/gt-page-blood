#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <objbase.h>
#include <shellapi.h>
#include <softpub.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <wincrypt.h>
#include <wintrust.h>

static wchar_t *widen(const uint8_t *text, size_t size) {
  int length = size ? MultiByteToWideChar(CP_UTF8, 0, (const char *)text, (int)size, NULL, 0) : 0;
  wchar_t *out = calloc((size_t)length + 1, sizeof *out);
  if (out && size) MultiByteToWideChar(CP_UTF8, 0, (const char *)text, (int)size, out, length);
  return out;
}

// The same for a path, in the form that the shell wants.
static wchar_t *widen_path(const uint8_t *path, size_t size) {
  wchar_t *out = widen(path, size);
  for (wchar_t *c = out; c && *c; c++) if (*c == L'/') *c = L'\\';
  return out;
}

// Writes the version of the system, and gives its length.
uint64_t gt_update_kernel(uint8_t *out, size_t room) {
  // The usual functions say an older version to programs that don't name this one in their manifest.
  typedef LONG(WINAPI * get_version)(OSVERSIONINFOW *);
  get_version get = (get_version)(void (*)(void))GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "RtlGetVersion");
  OSVERSIONINFOW version = { .dwOSVersionInfoSize = sizeof version };
  char text[64];
  if (!get || get(&version)) return 0;
  int size = wsprintfA(text, "%lu.%lu.%lu", version.dwMajorVersion, version.dwMinorVersion, version.dwBuildNumber);
  if ((size_t)size > room) return 0;
  memcpy(out, text, (size_t)size);
  return (uint64_t)size;
}

// Whether the first certificate of a file that was checked belongs to this name.
static bool is_signed_by(HANDLE state, const wchar_t *signer) {
  CRYPT_PROVIDER_DATA *data = WTHelperProvDataFromStateData(state);
  CRYPT_PROVIDER_SGNR *who = data ? WTHelperGetProvSignerFromChain(data, 0, FALSE, 0) : NULL;
  CRYPT_PROVIDER_CERT *own = who ? WTHelperGetProvCertFromChain(who, 0) : NULL;
  wchar_t name[256] = L"";
  if (own) CertGetNameStringW(own->pCert, CERT_NAME_ATTR_TYPE, 0, (void *)szOID_COMMON_NAME, name, 256);
  return *name && !wcscmp(name, signer);
}
// Whether a file has a valid signature with this name in its certificate. Returns 0, or the system's error.
int32_t gt_update_check(const uint8_t *path, size_t size, const uint8_t *signer, size_t signer_size) {
  wchar_t *file = widen_path(path, size), *name = widen(signer, signer_size);
  if (!file || !name) return free(file), free(name), ERROR_OUTOFMEMORY;
  WINTRUST_FILE_INFO what = { .cbStruct = sizeof what, .pcwszFilePath = file };
  WINTRUST_DATA how = { .cbStruct = sizeof how, .dwUIChoice = WTD_UI_NONE, .fdwRevocationChecks = WTD_REVOKE_NONE, .dwUnionChoice = WTD_CHOICE_FILE, .pFile = &what, .dwStateAction = WTD_STATEACTION_VERIFY };
  GUID action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
  LONG status = WinVerifyTrust(INVALID_HANDLE_VALUE, &action, &how);
  if (!status && !is_signed_by(how.hWVTStateData, name)) status = TRUST_E_SUBJECT_NOT_TRUSTED;
  how.dwStateAction = WTD_STATEACTION_CLOSE;
  WinVerifyTrust(INVALID_HANDLE_VALUE, &action, &how);
  free(file);
  free(name);
  return status;
}

// Only a Mac needs this.
uint64_t gt_update_folder_beside(const uint8_t *path, size_t size, uint8_t *out, size_t room) {
  (void)path, (void)size, (void)out, (void)room;
  return 0;
}

// Starts a program that goes on without this one. Returns 0, or the system's error.
int32_t gt_update_start(const uint8_t *path, size_t size, const uint8_t *arguments, size_t arguments_size) {
  wchar_t *file = widen_path(path, size), *words = widen(arguments, arguments_size);
  if (!file || !words) return free(file), free(words), ERROR_OUTOFMEMORY;
  HRESULT com = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
  // An installer that needs more rights than this program asks for them by itself in this way.
  SHELLEXECUTEINFOW what = { .cbSize = sizeof what, .fMask = SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC, .lpVerb = L"open", .lpFile = file, .lpParameters = words, .nShow = SW_SHOWNORMAL };
  DWORD code = ShellExecuteExW(&what) ? 0 : GetLastError();
  if (SUCCEEDED(com)) CoUninitialize();
  free(file);
  free(words);
  return (int32_t)code;
}
