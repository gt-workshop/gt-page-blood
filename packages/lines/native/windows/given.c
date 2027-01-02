#include "given.h"
#include "faces.h"
#include <stdlib.h>
#include <string.h>

// Nobody owns these objects: they live as long as the call that they are for.

static HRESULT answer(void *self, const GUID *wanted, const GUID *own, void **out) {
  static const GUID unknown = { 0, 0, 0, { 0xc0, 0, 0, 0, 0, 0, 0, 0x46 } };
  bool is_it = !memcmp(wanted, own, sizeof *own) || !memcmp(wanted, &unknown, sizeof unknown);
  *out = is_it ? self : NULL;
  return is_it ? S_OK : E_NOINTERFACE;
}

static HRESULT __stdcall ask_source(Source *self, const GUID *wanted, void **out) {
  static const GUID own = { 0x688e1a58, 0x5094, 0x47c8, { 0xad, 0xc8, 0xfb, 0xce, 0xa6, 0x0a, 0xe9, 0x2b } };
  return answer(self, wanted, &own, out);
}
static ULONG __stdcall hold_source(Source *self) { (void)self; return 1; }
static HRESULT __stdcall text_at(Source *self, UINT32 at, const WCHAR **out, UINT32 *count) {
  const Given *g = (const Given *)self;
  *out = at < g->count ? g->units + at : NULL;
  *count = at < g->count ? g->count - at : 0;
  return S_OK;
}
static HRESULT __stdcall text_before(Source *self, UINT32 at, const WCHAR **out, UINT32 *count) {
  const Given *g = (const Given *)self;
  *out = at > 0 && at <= g->count ? g->units : NULL;
  *count = *out ? at : 0;
  return S_OK;
}
static UINT32 __stdcall direction(Source *self) { (void)self; return 0; }
static HRESULT __stdcall language(Source *self, UINT32 at, UINT32 *count, const WCHAR **out) {
  *count = ((const Given *)self)->count - at;
  *out = L"en";
  return S_OK;
}
static HRESULT __stdcall digits(Source *self, UINT32 at, UINT32 *count, void **out) {
  *count = ((const Given *)self)->count - at;
  *out = NULL;
  return S_OK;
}
Given give(const WCHAR *units, uint32_t count) {
  static const struct SourceTable ways = { ask_source, hold_source, hold_source, text_at, text_before, direction, language, digits };
  return (Given){ { &ways }, units, count };
}

// `level` is that of the last letter, which is odd if it is written from the right.
typedef struct { Sink sink; Part *parts; size_t count, room; uint8_t level; } Parts;

static HRESULT __stdcall ask_sink(Sink *self, const GUID *wanted, void **out) {
  static const GUID own = { 0x5810cd44, 0x0ca0, 0x4701, { 0xb3, 0xfa, 0xbe, 0xc5, 0x18, 0x2a, 0xe4, 0xf6 } };
  return answer(self, wanted, &own, out);
}
static ULONG __stdcall hold_sink(Sink *self) { (void)self; return 1; }
static HRESULT __stdcall add_part(Sink *self, UINT32 from, UINT32 count, const Script *script) {
  Parts *p = (Parts *)self;
  // Chrome shows signs that control something as the font has them, and DirectWrite would hide them.
  const Script shown = { script->script, 0 };
  Part *last = p->count ? &p->parts[p->count - 1] : NULL;
  if (last && last->script.script == shown.script && last->to == from) return last->to += count, S_OK;
  if (p->count == p->room) {
    size_t room = p->room ? p->room * 2 : 16;
    Part *more = realloc(p->parts, room * sizeof(Part));
    if (!more) return E_OUTOFMEMORY;
    p->parts = more;
    p->room = room;
  }
  p->parts[p->count++] = (Part){ from, from + count, shown };
  return S_OK;
}

static HRESULT __stdcall note_level(Sink *self, UINT32 from, UINT32 count, UINT8 asked, UINT8 level) {
  (void)from, (void)count, (void)asked;
  ((Parts *)self)->level = level;
  return S_OK;
}

static const struct SinkTable PARTS = { ask_sink, hold_sink, hold_sink, add_part, { 0 }, note_level, { 0 } };
static size_t find_parts(const WCHAR *units, uint32_t count, Parts *out) {
  Analyzer *a = analyzer();
  Given text = give(units, count);
  out->count = 0;
  return a && SUCCEEDED(a->table->AnalyzeScript(a, &text.source, 0, count, &out->sink)) ? out->count : 0;
}
size_t parts_of(const WCHAR *units, uint32_t count, const Part **out) {
  static _Thread_local Parts parts = { { &PARTS }, NULL, 0, 0, 0 };
  find_parts(units, count, &parts);
  *out = parts.parts;
  return parts.count;
}

uint32_t name_of_script(Script script) {
  ScriptFacts facts = { 0 };
  Analyzer *a = analyzer();
  return a && SUCCEEDED(a->table->GetScriptProperties(a, script, &facts)) ? facts.code : 0;
}

static Script script_of_letter(WCHAR letter) {
  Parts parts = { { &PARTS }, NULL, 0, 0, 0 };
  Script out = find_parts(&letter, 1, &parts) ? parts.parts->script : (Script){ 0 };
  free(parts.parts);
  return out;
}
Script rules_for(Script script) {
  static _Thread_local Script none, latin;
  static _Thread_local bool is_known;
  if (!is_known) none = script_of_letter(L'1'), latin = script_of_letter(L'a'), is_known = true;
  return script.script == none.script ? latin : script;
}

bool is_leftward(uint32_t c) {
  // Scripts that are written from the right are only here.
  bool can_be = (c >= 0x590 && c < 0x900) || c == 0x200f || (c >= 0xfb1d && c < 0xff00) || (c >= 0x10800 && c < 0x11000) || (c >= 0x1e800 && c < 0x1f000);
  if (!can_be) return false;
  WCHAR units[2];
  Parts parts = { { &PARTS }, NULL, 0, 0, 0 };
  Given text = give(units, write_character(c, units));
  Analyzer *a = analyzer();
  // Arabic digits have level 2, because they go from the left in there.
  return a && SUCCEEDED(a->table->AnalyzeBidi(a, &text.source, 0, text.count, &parts.sink)) && parts.level == 1;
}
