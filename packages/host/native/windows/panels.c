#define WIN32_LEAN_AND_MEAN
#define COBJMACROS
#include <windows.h>
#include <shlobj.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <wchar.h>

// What `how` adds up, as `system.blood` says.
enum { SAVE = 1, MANY = 2, FOR_FIELD = 4 };

// A panel for files. The thread that waits for the answer also shows it, because Windows keeps it busy until then.
struct panel {
  uint32_t how;
  wchar_t *title, *name, *endings, *folder;
  // The paths, each with a zero byte at its end.
  char *paths;
  size_t size;
  volatile LONG is_done;
};

static wchar_t *wide(const uint8_t *text, size_t size) {
  int length = MultiByteToWideChar(CP_UTF8, 0, (const char *)text, (int)size, NULL, 0);
  wchar_t *out = calloc((size_t)length + 1, sizeof *out);
  if (out) MultiByteToWideChar(CP_UTF8, 0, (const char *)text, (int)size, out, length);
  return out;
}
static void add_path(struct panel *p, IShellItem *item) {
  wchar_t *path = NULL;
  if (FAILED(IShellItem_GetDisplayName(item, SIGDN_FILESYSPATH, &path))) return;
  int length = WideCharToMultiByte(CP_UTF8, 0, path, -1, NULL, 0, NULL, NULL);
  char *more = realloc(p->paths, p->size + (size_t)length);
  if (more) {
    WideCharToMultiByte(CP_UTF8, 0, path, -1, more + p->size, length, NULL, NULL);
    p->paths = more;
    p->size += (size_t)length;
  }
  CoTaskMemFree(path);
}

// The window of the app, which the panel belongs to.
static BOOL CALLBACK find_window(HWND window, LPARAM out) {
  DWORD process = 0;
  GetWindowThreadProcessId(window, &process);
  if (process != GetCurrentProcessId() || !IsWindowVisible(window) || GetWindow(window, GW_OWNER)) return TRUE;
  *(HWND *)out = window;
  return FALSE;
}

// The endings as the panel wants them: `*.md;*.txt`.
static wchar_t *pattern_of(const wchar_t *endings) {
  size_t count = 1;
  for (const wchar_t *c = endings; *c; c++) count += *c == L'\n' ? 4 : 1;
  wchar_t *out = calloc(count + 3, sizeof *out), *to = out;
  if (!out) return NULL;
  *to++ = L'*', *to++ = L'.';
  for (const wchar_t *c = endings; *c; c++) {
    if (*c == L'\n') *to++ = L';', *to++ = L'*', *to++ = L'.';
    else *to++ = *c;
  }
  return out;
}

// What Windows calls files with this ending, or “MD File” if it doesn't know them.
static void describe(const wchar_t *ending, wchar_t *out, DWORD length) {
  wchar_t kind[256] = L"";
  DWORD size = sizeof kind, room = length * sizeof *out;
  bool is_known = !RegGetValueW(HKEY_CLASSES_ROOT, ending, NULL, RRF_RT_REG_SZ, NULL, kind, &size) && kind[0] &&
                  !RegGetValueW(HKEY_CLASSES_ROOT, kind, NULL, RRF_RT_REG_SZ, NULL, out, &room);
  if (is_known && out[0]) return;
  _snwprintf(out, length - 1, is_known ? L"*.%ls" : L"%ls File", ending + 1);
  out[length - 1] = 0;
  if (!is_known) CharUpperBuffW(out, (DWORD)wcslen(ending + 1));
}

// The folder that comes first: the last one in which somebody kept a file, or the one for downloads.
static void set_folder(IFileDialog *dialog, const struct panel *p) {
  IShellItem *item = NULL;
  const KNOWNFOLDERID *places[] = { &FOLDERID_Downloads, &FOLDERID_Profile };
  if (p->folder[0]) SHCreateItemFromParsingName(p->folder, NULL, &IID_IShellItem, (void **)&item);
  for (int i = 0; i < 2 && !item; i++) SHGetKnownFolderItem(places[i], p->how & SAVE ? KF_FLAG_CREATE : 0, NULL, &IID_IShellItem, (void **)&item);
  if (!item) return;
  IFileDialog_SetFolder(dialog, item);
  IShellItem_Release(item);
}

static void show(struct panel *p) {
  IFileDialog *dialog = NULL;
  const CLSID *kind = p->how & SAVE ? &CLSID_FileSaveDialog : &CLSID_FileOpenDialog;
  if (FAILED(CoCreateInstance(kind, NULL, CLSCTX_INPROC_SERVER, &IID_IFileDialog, (void **)&dialog))) return;
  FILEOPENDIALOGOPTIONS options = 0;
  IFileDialog_GetOptions(dialog, &options);
  options |= FOS_FORCEFILESYSTEM | (p->how & SAVE ? FOS_OVERWRITEPROMPT : FOS_FILEMUSTEXIST) | (p->how & MANY ? FOS_ALLOWMULTISELECT : 0);
  IFileDialog_SetOptions(dialog, options);
  if (p->title[0]) IFileDialog_SetTitle(dialog, p->title);
  if (p->how & SAVE) IFileDialog_SetFileName(dialog, p->name);
  if (!(p->how & FOR_FIELD)) set_folder(dialog, p);
  // A new file has the kind that its ending says.
  const wchar_t *ending = p->how & SAVE ? wcsrchr(p->name, L'.') : NULL, *endings = ending ? ending + 1 : p->endings;
  wchar_t own[256] = L"", first[32] = L"";
  if (ending) describe(ending, own, 256);
  wchar_t *pattern = endings[0] ? pattern_of(endings) : NULL;
  COMDLG_FILTERSPEC kinds[] = { { ending ? own : p->name, pattern }, { L"All Files", L"*.*" } };
  if (pattern) IFileDialog_SetFileTypes(dialog, p->how & (SAVE | FOR_FIELD) ? 2 : 1, kinds);
  // What a name gets that somebody writes without an ending.
  for (int i = 0; i < 31 && endings[i] && endings[i] != L'\n'; i++) first[i] = endings[i];
  if (pattern && !(p->how & FOR_FIELD)) IFileDialog_SetDefaultExtension(dialog, first);
  HWND owner = NULL;
  EnumWindows(find_window, (LPARAM)&owner);
  if (SUCCEEDED(IFileDialog_Show(dialog, owner))) {
    IShellItem *item = NULL;
    IFileOpenDialog *open = NULL;
    IShellItemArray *items = NULL;
    DWORD count = 0;
    if (!(p->how & SAVE) && SUCCEEDED(IFileDialog_QueryInterface(dialog, &IID_IFileOpenDialog, (void **)&open))) {
      if (SUCCEEDED(IFileOpenDialog_GetResults(open, &items))) {
        IShellItemArray_GetCount(items, &count);
        for (DWORD i = 0; i < count; i++) if (SUCCEEDED(IShellItemArray_GetItemAt(items, i, &item))) {
          add_path(p, item);
          IShellItem_Release(item);
        }
        IShellItemArray_Release(items);
      }
      IFileOpenDialog_Release(open);
    } else if (SUCCEEDED(IFileDialog_GetResult(dialog, &item))) {
      add_path(p, item);
      IShellItem_Release(item);
    }
  }
  free(pattern);
  IFileDialog_Release(dialog);
}

uint64_t gt_panel_open(uint32_t how, const uint8_t *title, size_t title_size, const uint8_t *name, size_t name_size,
                       const uint8_t *endings, size_t endings_size, const uint8_t *folder, size_t folder_size) {
  struct panel *p = calloc(1, sizeof *p);
  if (!p) return 0;
  *p = (struct panel){ .how = how, .title = wide(title, title_size), .name = wide(name, name_size),
                       .endings = wide(endings, endings_size), .folder = wide(folder, folder_size) };
  // The shell doesn't know folders by the slashes that other systems have.
  for (wchar_t *c = p->folder; c && *c; c++) if (*c == L'/') *c = L'\\';
  return (uint64_t)(uintptr_t)p;
}
void gt_panel_wait(uint64_t panel) {
  struct panel *p = (struct panel *)(uintptr_t)panel;
  HRESULT com = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
  if (!p->is_done && p->title && p->name && p->endings && p->folder) show(p);
  if (SUCCEEDED(com)) CoUninitialize();
  InterlockedExchange(&p->is_done, 1);
}
bool gt_panel_is_done(uint64_t panel) { return ((struct panel *)(uintptr_t)panel)->is_done != 0; }

// Closes the panels that this program shows. Only a new window takes the place of one, so there is never another.
static BOOL CALLBACK close_panel(HWND window, LPARAM unused) {
  (void)unused;
  DWORD process = 0;
  wchar_t kind[16];
  GetWindowThreadProcessId(window, &process);
  if (process == GetCurrentProcessId() && GetClassNameW(window, kind, 16) && !wcscmp(kind, L"#32770")) PostMessageW(window, WM_CLOSE, 0, 0);
  return TRUE;
}
void gt_panel_close(uint64_t panel) {
  struct panel *p = (struct panel *)(uintptr_t)panel;
  if (!InterlockedExchange(&p->is_done, 1)) EnumWindows(close_panel, 0);
}
uint64_t gt_panel_size(uint64_t panel) { return ((struct panel *)(uintptr_t)panel)->size; }
void gt_panel_read(uint64_t panel, uint8_t *out, size_t size) { if (size) memcpy(out, ((struct panel *)(uintptr_t)panel)->paths, size); }
void gt_panel_free(uint64_t panel) {
  struct panel *p = (struct panel *)(uintptr_t)panel;
  free(p->title), free(p->name), free(p->endings), free(p->folder), free(p->paths), free(p);
}
