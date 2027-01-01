// Lets an input method make another word of a finished one, as the key 変換 does in Japanese. It asks for a text, which is what is
// selected, or else what is in front of the cursor. Of that it takes the word at the end, and what it puts together next comes in the
// place of it. Chromium answers the first of these (OnReconvertString in ui/base/ime/win/input_method_win_base.cc) and has all of the
// document for newer input methods.
#define UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <imm.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// What `ui` has for that, see words-windows.patch in tools/ui: the first has the program answer such an event at once, and after the
// second the next unfinished text takes the place of so many letters in front of the cursor.
bool blood_win_ask(uint64_t window, uint32_t kind);
void blood_win_take_before(uint64_t window, uint32_t count);
// The number of that event, as in packages/page/native/resizing.blood.
enum { WANTS_AROUND = 1003 };
enum { MOST_TAKEN = 255 };

// What the program has said, and how many letters that is for Windows.
static wchar_t *text;
static DWORD size;
static bool is_selected;

// The program says what is around the cursor, or around what is selected. Only the line in front of a cursor counts.
void gt_app_surround(uint64_t window, const uint8_t *bytes, size_t count, uint64_t from, uint64_t to) {
    (void)window, (void)count;
    is_selected = from < to;
    while (!is_selected && from > 0 && bytes[from - 1] != '\n') from--;
    const char *first = (const char *)bytes + from;
    const int length = (int)(to - from);
    free(text);
    size = length ? (DWORD)MultiByteToWideChar(CP_UTF8, 0, first, length, NULL, 0) : 0;
    text = calloc((size_t)size + 1, sizeof *text);
    if (text && size) MultiByteToWideChar(CP_UTF8, 0, first, length, text, (int)size);
    else size = 0;
}

// Writes the text for the input method, or says how much room that needs.
static LRESULT tell(uint64_t window, RECONVERTSTRING *out) {
    size = 0;
    if (!blood_win_ask(window, WANTS_AROUND) || !size || (is_selected && size > MOST_TAKEN)) return 0;
    const DWORD needed = sizeof *out + size * sizeof *text;
    if (!out) return needed;
    if (out->dwSize < needed) return 0;
    const DWORD count = is_selected ? size : 0, from = (size - count) * sizeof *text;
    *out = (RECONVERTSTRING){
        .dwSize = out->dwSize, .dwStrLen = size, .dwStrOffset = sizeof *out,
        .dwCompStrLen = count, .dwCompStrOffset = from, .dwTargetStrLen = count, .dwTargetStrOffset = from
    };
    memcpy(out + 1, text, size * sizeof *text);
    return (LRESULT)out;
}
// Whether the word that it has found there can be taken. What is selected goes as a whole when something else is written.
static bool take(uint64_t window, const RECONVERTSTRING *found) {
    const DWORD count = found->dwCompStrLen;
    if (is_selected) return count == size;
    if (!count || count > MOST_TAKEN || found->dwCompStrOffset + count * sizeof *text != size * sizeof *text) return false;
    blood_win_take_before(window, count);
    return true;
}
LRESULT gt_app_convert(uint64_t window, WPARAM what, LPARAM with) {
    if (what == IMR_RECONVERTSTRING) return tell(window, (RECONVERTSTRING *)with);
    return with && take(window, (const RECONVERTSTRING *)with);
}
