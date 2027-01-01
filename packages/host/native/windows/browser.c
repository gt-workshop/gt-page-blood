#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <objbase.h>
#include <shellapi.h>
#include <stdint.h>
#include <stdlib.h>

// Opens an address in the program that the person has chosen for its kind. Returns 0, or the system's error.
int32_t gt_open_page(const uint8_t *address, size_t size) {
  int length = MultiByteToWideChar(CP_UTF8, 0, (const char *)address, (int)size, NULL, 0);
  wchar_t *url = calloc((size_t)length + 1, sizeof *url);
  if (!url) return ERROR_OUTOFMEMORY;
  MultiByteToWideChar(CP_UTF8, 0, (const char *)address, (int)size, url, length);
  // Some programs are started through COM.
  HRESULT com = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
  SHELLEXECUTEINFOW what = { .cbSize = sizeof what, .fMask = SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC, .lpVerb = L"open", .lpFile = url, .nShow = SW_SHOWNORMAL };
  DWORD code = ShellExecuteExW(&what) ? 0 : GetLastError();
  if (SUCCEEDED(com)) CoUninitialize();
  free(url);
  return (int32_t)code;
}
