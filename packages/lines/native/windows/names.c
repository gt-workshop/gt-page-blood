// How a font of a window is called, such as `C:/a.ttf#index=0,wght=550`: `name_of` writes that for the Blood side, which gives it
// to `ui`, and drawn.c opens the same letters by it.
#include "faces.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// Writes the path of a font's file. Gives false for one that isn't a file of this computer.
static bool find_path(Letters *letters, char *out, size_t room) {
  File *file = NULL;
  UINT32 count = 1, size = 0;
  const void *key = NULL;
  IUnknown *loader = NULL;
  WCHAR path[1024];
  if (FAILED(letters->table->GetFiles(letters, &count, &file)) || !file) return false;
  bool is_known = SUCCEEDED(file->table->GetReferenceKey(file, &key, &size)) && SUCCEEDED(file->table->GetLoader(file, &loader));
  Loader *local = is_known ? as(loader, &LOCAL_LOADER) : NULL;
  is_known = local && SUCCEEDED(local->table->GetFilePathFromKey(local, key, size, path, 1024));
  RELEASE(local);
  RELEASE(file);
  return is_known && WideCharToMultiByte(CP_UTF8, 0, path, -1, out, (int)room, NULL, NULL) > 0;
}
char *name_of(Letters *letters) {
  char name[2048];
  if (!find_path(letters, name, 1600)) return NULL;
  size_t at = strlen(name);
  at += (size_t)snprintf(name + at, sizeof name - at, "#index=%u", letters->table->GetIndex(letters));
  uint32_t made_up = letters->table->GetSimulations(letters);
  if (made_up) at += (size_t)snprintf(name + at, sizeof name - at, ",made=%u", made_up);
  Axis axes[MOST_AXES];
  UINT32 count = letters->table->HasVariations(letters) ? letters->table->GetFontAxisValueCount(letters) : 0;
  if (count > MOST_AXES || FAILED(letters->table->GetFontAxisValues(letters, axes, count))) count = 0;
  for (UINT32 i = 0; i < count && at < sizeof name - 32; i++)
    at += (size_t)snprintf(name + at, sizeof name - at, ",%.4s=%g", (const char *)&axes[i].name, axes[i].value);
  return _strdup(name);
}

static void read_word(Wanted *out, const char *word, size_t size, float value) {
#define IS(name) (size == sizeof name - 1 && !memcmp(word, name, size))
  if (IS("index")) out->index = (uint32_t)value, out->is_of_system = true;
  else if (IS("made")) out->made_up = (uint32_t)value;
  else if (IS("track")) out->spacing = value;
  else if (IS("bold")) out->is_thickened = true;
  else if (IS("slant")) out->is_leaned = true;
  else if (IS("grey")) out->is_grey = true;
  else if (size == 4 && out->axis_count < MOST_AXES) out->axes[out->axis_count++] = (Axis){ NAME(word[0], word[1], word[2], word[3]), value };
#undef IS
}
bool read_name(const char *name, size_t size, Wanted *out) {
  *out = (Wanted){ 0 };
  if (size >= sizeof out->path) return false;
  memcpy(out->path, name, size);
  // A folder may have this sign in its name too.
  char *words = strrchr(out->path, '#');
  if (!words || strpbrk(words, "/\\")) return false;
  *words++ = 0;
  for (char *word = words; *word;) {
    size_t end = strcspn(word, ","), stop = strcspn(word, "=,");
    read_word(out, word, stop, word[stop] == '=' ? strtof(word + stop + 1, NULL) : 0);
    word += end + (word[end] == ',');
  }
  return true;
}
