// Tells Windows what is in a window when somebody asks with UI Automation, as Narrator and NVDA do. What there is to say comes from
// Blood (access.windows). This gives the system the objects that it wants to ask, and turns the answers into its own kinds of
// values. Until somebody looks into the window nothing of it is there, not even the system's library for it.
//
// The system asks all of this in the thread of the window, because of `UseComThreading`.

// Only the core of Windows, and with names for its methods.
#define WIN32_LEAN_AND_MEAN
#define COBJMACROS
#include <windows.h>
#include <objbase.h>
#include <oleauto.h>
// Without this the header declares numbers that are variables in another library. Ours are in access.windows.
#define __UIA_OtherConstants_MODULE_DEFINED__
#include <uiautomationcore.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

extern void *blood_win_hwnd_for_host(uint64_t host);
extern void blood_win_wake_ui(void);

// What is asked, in the order of access.windows.Ask.
typedef enum {
    Has, Property, Can, Go, Place, Focus, Hit, Cell, Container, Act, Selected, InSight, All, Child, Near, Widen, Move, MoveEnd, MoveTo,
    Compare, CompareEnds, Read, Rects, Look, FindLook, Search, Around, Inside, Select, Reveal, Life
} Ask;
// What people do, in the order of access.windows.Act.
typedef enum { Invoke, Toggle, Expand, Collapse, Choose, Add, Remove, Write, Turn, TakeFocus, Show, ShowMenu } Deed;
// The kinds of answers, as access.windows.Answer.write numbers them.
typedef enum {
    Nothing, Flag, Whole, Number, Words, Language, Item, Items, Wholes, Numbers, Range, Mixed, Unknown, Refused, Ranges
} Kind;

// Where the answer comes from, in packages/access/native/windows.blood.
extern void gt_access_question(uint64_t box, uint32_t ask, uint64_t item, const double *numbers, size_t count, const uint8_t *words,
                               size_t size);

// A window that can be asked about. It is there until nobody has anything of it any more.
typedef struct Window Window;
struct Window {
    HWND window;
    // 0 once the program has closed the window.
    uint64_t box;
    WNDPROC original;
    LONG uses;
    bool is_asked;
    Window *next;
};
static Window *windows;

static void leave(Window *in) { if (!InterlockedDecrement(&in->uses)) free(in); }

// The system's library, and what we need of it.
static struct {
    bool is_open;
    LRESULT(WINAPI *answer)(HWND, WPARAM, LPARAM, IRawElementProviderSimple *);
    HRESULT(WINAPI *host)(HWND, IRawElementProviderSimple **);
    HRESULT(WINAPI *raise)(IRawElementProviderSimple *, EVENTID);
    HRESULT(WINAPI *raise_property)(IRawElementProviderSimple *, PROPERTYID, VARIANT, VARIANT);
    HRESULT(WINAPI *raise_structure)(IRawElementProviderSimple *, enum StructureChangeType, int *, int);
    BOOL(WINAPI *is_heard)(void);
    HRESULT(WINAPI *mixed)(IUnknown **);
    HRESULT(WINAPI *unknown)(IUnknown **);
} uia;
static bool open_library(void) {
    if (uia.is_open) return true;
    HMODULE library = LoadLibraryExW(L"uiautomationcore.dll", NULL, LOAD_LIBRARY_SEARCH_SYSTEM32);
    if (!library) return false;
    uia.answer = (void *)GetProcAddress(library, "UiaReturnRawElementProvider");
    uia.host = (void *)GetProcAddress(library, "UiaHostProviderFromHwnd");
    uia.raise = (void *)GetProcAddress(library, "UiaRaiseAutomationEvent");
    uia.raise_property = (void *)GetProcAddress(library, "UiaRaiseAutomationPropertyChangedEvent");
    uia.raise_structure = (void *)GetProcAddress(library, "UiaRaiseStructureChangedEvent");
    uia.is_heard = (void *)GetProcAddress(library, "UiaClientsAreListening");
    uia.mixed = (void *)GetProcAddress(library, "UiaGetReservedMixedAttributeValue");
    uia.unknown = (void *)GetProcAddress(library, "UiaGetReservedNotSupportedValue");
    uia.is_open = uia.answer && uia.host && uia.raise && uia.raise_property && uia.raise_structure && uia.is_heard && uia.mixed && uia.unknown;
    return uia.is_open;
}

// Questions.

// The answer to the last one: its kind, how many numbers it has, these, and words.
static struct { uint8_t *bytes; size_t size, room; } said;
enum { HEAD = 5 };

// Blood says an answer.
void gt_access_say(const uint8_t *bytes, size_t size) {
    if (size > said.room) {
        uint8_t *more = realloc(said.bytes, size);
        if (!more) return;
        said.bytes = more;
        said.room = size;
    }
    memcpy(said.bytes, bytes, size);
    said.size = size;
}
static Kind kind(void) { return said.size >= HEAD ? (Kind)said.bytes[0] : Nothing; }
static uint32_t count(void) {
    uint32_t n = 0;
    if (said.size >= HEAD) memcpy(&n, said.bytes + 1, sizeof n);
    return n;
}
static double number(uint32_t i) {
    double n = 0;
    if (i < count()) memcpy(&n, said.bytes + HEAD + i * sizeof n, sizeof n);
    return n;
}
// The words of an answer, which whoever gets them has to free.
static BSTR words(void) {
    size_t from = HEAD + count() * sizeof(double);
    int size = said.size > from ? (int)(said.size - from) : 0;
    const char *text = (const char *)said.bytes + from;
    int length = size ? MultiByteToWideChar(CP_UTF8, 0, text, size, NULL, 0) : 0;
    BSTR out = SysAllocStringLen(NULL, (UINT)length);
    if (out && length) MultiByteToWideChar(CP_UTF8, 0, text, size, out, length);
    return out;
}

// Why somebody gets no answer, in the order of access.windows.Refusal.
static HRESULT refusal(void) {
    static const uint32_t WHY[] = {
        0x80040201,  // UIA_E_ELEMENTNOTAVAILABLE
        0x80040200,  // UIA_E_ELEMENTNOTENABLED
        0x80131509,  // UIA_E_INVALIDOPERATION
        0x80070057,  // E_INVALIDARG
        0x80004005,  // E_FAIL
    };
    uint32_t i = (uint32_t)number(0);
    return (HRESULT)WHY[i < ARRAYSIZE(WHY) ? i : ARRAYSIZE(WHY) - 1];
}
static const HRESULT GONE = (HRESULT)0x80040201, SENSELESS = (HRESULT)0x80131509, UNSUPPORTED = (HRESULT)0x80040204;

// Asks Blood something. `said` has the answer until the next question.
static HRESULT ask(const Window *in, Ask what, uint64_t item, const double *numbers, size_t count, LPCWSTR text) {
    said.size = 0;
    if (!in->box) return GONE;
    const double none = 0;
    char *bytes = NULL;
    int size = 0;
    if (text && *text) {
        size = WideCharToMultiByte(CP_UTF8, 0, text, -1, NULL, 0, NULL, NULL);
        bytes = size > 0 ? malloc((size_t)size) : NULL;
        if (!bytes) return E_OUTOFMEMORY;
        WideCharToMultiByte(CP_UTF8, 0, text, -1, bytes, size, NULL, NULL);
        size--;
    }
    gt_access_question(in->box, what, item, numbers ? numbers : &none, count, (const uint8_t *)(bytes ? bytes : ""), (size_t)size);
    free(bytes);
    return kind() == Refused ? refusal() : S_OK;
}

// The objects.

typedef struct Element Element;
// What the system can ask one for: each of its interfaces.
typedef struct { const void *table; Element *of; } Face;
enum {
    SIMPLE, FRAGMENT, ROOT, INVOKE, TOGGLE, EXPAND_COLLAPSE, VALUE, RANGE_VALUE, SELECTION, SELECTION_ITEM, GRID, GRID_ITEM, TABLE,
    TABLE_ITEM, SCROLL_ITEM, DIALOG, TEXT, TEXT_CHILD, FACES
};
// Stands for something in a window, see access.windows.Item. The system tells two of them apart by the number of that, so there
// can be several for the same thing.
struct Element { Face faces[FACES]; LONG uses; Window *in; uint64_t item; };
enum { FRAME = 0, PAGE = 2 };

static Element *element(Window *in, uint64_t item);
static Element *of(void *self) { return ((Face *)self)->of; }

static ULONG STDMETHODCALLTYPE add(void *self) { return (ULONG)InterlockedIncrement(&of(self)->uses); }
static ULONG STDMETHODCALLTYPE release(void *self) {
    Element *e = of(self);
    LONG left = InterlockedDecrement(&e->uses);
    if (left) return (ULONG)left;
    leave(e->in);
    free(e);
    return 0;
}

// Numbers that only this program knows, to find out whether something is ours.
static const GUID OUR_ELEMENT = {0x5B1E2C7A, 0x91D4, 0x4E0B, {0xA3, 0x6F, 0x2D, 0x80, 0x17, 0xC4, 0x5E, 0x91}};
static const GUID OUR_RANGE = {0x0F6D83B2, 0x4C17, 0x4A59, {0x8E, 0x21, 0xB7, 0x5A, 0x90, 0x3C, 0xD8, 0x46}};

// Which face has which interface, and by which number the system asks whether something has that ability.
static const struct { int face, ability; GUID id; } INTERFACES[] = {
    {SIMPLE, 0, {0x00000000, 0x0000, 0x0000, {0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46}}},  // IUnknown
    {SIMPLE, 0, {0xD6DD68D1, 0x86FD, 0x4332, {0x86, 0x66, 0x9A, 0xBE, 0xDE, 0xA2, 0xD2, 0x4C}}},  // IRawElementProviderSimple
    {SIMPLE, 0, {0xA0A839A9, 0x8DA1, 0x4A82, {0x80, 0x6A, 0x8E, 0x0D, 0x44, 0xE7, 0x9F, 0x56}}},  // IRawElementProviderSimple2
    {FRAGMENT, 0, {0xF7063DA8, 0x8359, 0x439C, {0x92, 0x97, 0xBB, 0xC5, 0x29, 0x9A, 0x7D, 0x87}}},  // IRawElementProviderFragment
    {ROOT, 0, {0x620CE2A5, 0xAB8F, 0x40A9, {0x86, 0xCB, 0xDE, 0x3C, 0x75, 0x59, 0x9B, 0x58}}},  // IRawElementProviderFragmentRoot
    {INVOKE, 10000, {0x54FCB24B, 0xE18E, 0x47A2, {0xB4, 0xD3, 0xEC, 0xCB, 0xE7, 0x75, 0x99, 0xA2}}},  // IInvokeProvider
    {SELECTION, 10001, {0xFB8B03AF, 0x3BDF, 0x48D4, {0xBD, 0x36, 0x1A, 0x65, 0x79, 0x3B, 0xE1, 0x68}}},  // ISelectionProvider
    {VALUE, 10002, {0xC7935180, 0x6FB3, 0x4201, {0xB1, 0x74, 0x7D, 0xF7, 0x3A, 0xDB, 0xF6, 0x4A}}},  // IValueProvider
    {RANGE_VALUE, 10003, {0x36DC7AEF, 0x33E6, 0x4691, {0xAF, 0xE1, 0x2B, 0xE7, 0x27, 0x4B, 0x3D, 0x33}}},  // IRangeValueProvider
    {EXPAND_COLLAPSE, 10005, {0xD847D3A5, 0xCAB0, 0x4A98, {0x8C, 0x32, 0xEC, 0xB4, 0x5C, 0x59, 0xAD, 0x24}}},  // IExpandCollapseProvider
    {GRID, 10006, {0xB17D6187, 0x0907, 0x464B, {0xA1, 0x68, 0x0E, 0xF1, 0x7A, 0x15, 0x72, 0xB1}}},  // IGridProvider
    {GRID_ITEM, 10007, {0xD02541F1, 0xFB81, 0x4D64, {0xAE, 0x32, 0xF5, 0x20, 0xF8, 0xA6, 0xDB, 0xD1}}},  // IGridItemProvider
    {DIALOG, 10009, {0x987DF77B, 0xDB06, 0x4D77, {0x8F, 0x8A, 0x86, 0xA9, 0xC3, 0xBB, 0x90, 0xB9}}},  // IWindowProvider
    {SELECTION_ITEM, 10010, {0x2ACAD808, 0xB2D4, 0x452D, {0xA4, 0x07, 0x91, 0xFF, 0x1A, 0xD1, 0x67, 0xB2}}},  // ISelectionItemProvider
    {TABLE, 10012, {0x9C860395, 0x97B3, 0x490A, {0xB5, 0x2A, 0x85, 0x8C, 0xC2, 0x2A, 0xF1, 0x66}}},  // ITableProvider
    {TABLE_ITEM, 10013, {0xB9734FA6, 0x771F, 0x4D78, {0x9C, 0x90, 0x25, 0x17, 0x99, 0x93, 0x49, 0xCD}}},  // ITableItemProvider
    {TEXT, 10014, {0x3589C92C, 0x63F3, 0x4367, {0x99, 0xBB, 0xAD, 0xA6, 0x53, 0xB7, 0x7C, 0xF2}}},  // ITextProvider
    {TOGGLE, 10015, {0x56D00BD0, 0xC4F4, 0x433C, {0xA8, 0x36, 0x1A, 0x52, 0xA5, 0x7E, 0x08, 0x92}}},  // IToggleProvider
    {SCROLL_ITEM, 10017, {0x2360C714, 0x4BF1, 0x4B26, {0xBA, 0x65, 0x9B, 0x21, 0x31, 0x61, 0x27, 0xEB}}},  // IScrollItemProvider
    {TEXT_CHILD, 10029, {0x4C2DE2B9, 0xC88F, 0x4F88, {0xA1, 0x11, 0xF1, 0xD3, 0x36, 0xB7, 0xD1, 0xA9}}},  // ITextChildProvider
    {TEXT, 10032, {0xEA3605B4, 0x3A05, 0x400E, {0xB5, 0xF9, 0x4E, 0x91, 0xB4, 0x0F, 0x61, 0x76}}},  // ITextEditProvider
};

static HRESULT STDMETHODCALLTYPE query(void *self, REFIID id, void **out) {
    if (!out) return E_POINTER;
    Element *e = of(self);
    *out = NULL;
    if (IsEqualIID(id, &OUR_ELEMENT)) *out = e;
    for (size_t i = 0; i < ARRAYSIZE(INTERFACES) && !*out; i++) {
        // Only the window itself is the root of all that is in it.
        if (IsEqualIID(id, &INTERFACES[i].id) && (INTERFACES[i].face != ROOT || e->item == FRAME)) *out = &e->faces[INTERFACES[i].face];
    }
    if (!*out) return E_NOINTERFACE;
    InterlockedIncrement(&e->uses);
    return S_OK;
}

// One of the faces of the thing with a number.
static void *face_of(Window *in, uint64_t item, int face) {
    Element *e = element(in, item);
    return e ? &e->faces[face] : NULL;
}

// A part of a text. Blood finds its ends again by six numbers.
enum { ENDS = 6 };
typedef struct { const ITextRangeProviderVtbl *table; LONG uses; Window *in; double at[ENDS]; } Part;
static const ITextRangeProviderVtbl PART;

// The part of a text that the last answer tells of from its number `i` on.
static ITextRangeProvider *part(Window *in, uint32_t i) {
    Part *p = calloc(1, sizeof *p);
    if (!p) return NULL;
    p->table = &PART;
    p->uses = 1;
    p->in = in;
    InterlockedIncrement(&in->uses);
    for (uint32_t k = 0; k < ENDS; k++) p->at[k] = number(i + k);
    return (ITextRangeProvider *)p;
}

// Answers as the system wants them.

static POINT corner(const Window *in) {
    POINT at = {0};
    ClientToScreen(in->window, &at);
    return at;
}
static SAFEARRAY *numbers(VARTYPE type, uint32_t size, double (*one)(uint32_t, void *), void *with) {
    SAFEARRAY *out = SafeArrayCreateVector(type, 0, size);
    for (LONG i = 0; out && i < (LONG)size; i++) {
        double n = one((uint32_t)i, with);
        int whole = (int)n;
        SafeArrayPutElement(out, &i, type == VT_I4 ? (void *)&whole : &n);
    }
    return out;
}
static double as_said(uint32_t i, void *with) { return (void)with, number(i); }
// Blood counts from the corner of the inside of the window, and the system from that of the screen.
static double on_screen(uint32_t i, void *with) {
    const POINT *from = with;
    return number(i) + (i % 4 == 0 ? from->x : i % 4 == 1 ? from->y : 0);
}
static SAFEARRAY *places(const Window *in) {
    POINT from = corner(in);
    return numbers(VT_R8, count(), on_screen, &from);
}
// The things of the last answer, or the parts of texts, each of which takes six numbers.
static SAFEARRAY *things(Window *in) {
    bool is_parts = kind() == Ranges;
    uint32_t size = is_parts ? count() / ENDS : count();
    SAFEARRAY *out = SafeArrayCreateVector(VT_UNKNOWN, 0, size);
    for (LONG i = 0; out && i < (LONG)size; i++) {
        IUnknown *one = is_parts ? (IUnknown *)part(in, (uint32_t)i * ENDS) : face_of(in, (uint64_t)number((uint32_t)i), SIMPLE);
        if (!one) continue;
        SafeArrayPutElement(out, &i, one);
        one->lpVtbl->Release(one);
    }
    return out;
}
// Any answer. `is_place` says that its numbers are a place in the window.
static HRESULT give(Window *in, bool is_place, VARIANT *out) {
    VariantInit(out);
    switch (kind()) {
    case Flag:
        out->vt = VT_BOOL;
        out->boolVal = number(0) ? VARIANT_TRUE : VARIANT_FALSE;
        break;
    case Whole:
        out->vt = VT_I4;
        out->lVal = (LONG)number(0);
        break;
    case Number:
        out->vt = VT_R8;
        out->dblVal = number(0);
        break;
    case Words:
        out->vt = VT_BSTR;
        out->bstrVal = words();
        break;
    case Language: {
        BSTR name = words();
        LCID id = name ? LocaleNameToLCID(name, LOCALE_ALLOW_NEUTRAL_NAMES) : 0;
        SysFreeString(name);
        if (!id) break;
        out->vt = VT_I4;
        out->lVal = (LONG)id;
        break;
    }
    case Item:
        out->vt = VT_UNKNOWN;
        out->punkVal = face_of(in, (uint64_t)number(0), SIMPLE);
        break;
    case Items:
        out->vt = VT_ARRAY | VT_UNKNOWN;
        out->parray = things(in);
        break;
    case Wholes:
        out->vt = VT_ARRAY | VT_I4;
        out->parray = numbers(VT_I4, count(), as_said, NULL);
        break;
    case Numbers:
        out->vt = VT_ARRAY | VT_R8;
        out->parray = is_place ? places(in) : numbers(VT_R8, count(), as_said, NULL);
        break;
    case Mixed:
    case Unknown:
        out->vt = VT_UNKNOWN;
        return kind() == Mixed ? uia.mixed(&out->punkVal) : uia.unknown(&out->punkVal);
    default: break;
    }
    return S_OK;
}

// Single values of something, by the system's numbers for them. What nobody can say is an error, but for things and words.

static HRESULT know(void *self, int id) {
    Element *e = of(self);
    return ask(e->in, Property, e->item, &(double){id}, 1, NULL);
}
static HRESULT get_number(void *self, int id, double *out) {
    if (!out) return E_INVALIDARG;
    HRESULT how = know(self, id);
    if (FAILED(how)) return how;
    *out = number(0);
    return kind() == Number || kind() == Whole ? S_OK : E_FAIL;
}
static HRESULT get_whole(void *self, int id, int *out) {
    double n = 0;
    HRESULT how = out ? get_number(self, id, &n) : E_INVALIDARG;
    if (SUCCEEDED(how)) *out = (int)n;
    return how;
}
static HRESULT get_flag(void *self, int id, BOOL *out) {
    if (!out) return E_INVALIDARG;
    HRESULT how = know(self, id);
    if (FAILED(how)) return how;
    *out = number(0) != 0;
    return kind() == Flag ? S_OK : E_FAIL;
}
static HRESULT get_words(void *self, int id, BSTR *out) {
    if (!out) return E_INVALIDARG;
    HRESULT how = know(self, id);
    if (SUCCEEDED(how)) *out = words();
    return how;
}
static HRESULT get_things(void *self, int id, SAFEARRAY **out) {
    if (!out) return E_INVALIDARG;
    *out = NULL;
    HRESULT how = know(self, id);
    if (SUCCEEDED(how)) *out = things(of(self)->in);
    return how;
}
static HRESULT get_thing(void *self, int id, IRawElementProviderSimple **out) {
    if (!out) return E_INVALIDARG;
    *out = NULL;
    HRESULT how = know(self, id);
    if (FAILED(how)) return how;
    if (kind() != Item) return E_FAIL;
    *out = face_of(of(self)->in, (uint64_t)number(0), SIMPLE);
    return S_OK;
}
// A question whose answer is one thing, or nothing.
static HRESULT find(void *self, Ask what, const double *with, size_t size, int face, void **out) {
    if (!out) return E_INVALIDARG;
    *out = NULL;
    Element *e = of(self);
    HRESULT how = ask(e->in, what, e->item, with, size, NULL);
    if (SUCCEEDED(how) && kind() == Item) *out = face_of(e->in, (uint64_t)number(0), face);
    return how;
}
// Somebody does something. The program has to do its part of that.
static HRESULT act(void *self, Deed deed, double to, LPCWSTR text) {
    Element *e = of(self);
    HRESULT how = ask(e->in, Act, e->item, (double[]){deed, to}, 2, text);
    if (SUCCEEDED(how)) blood_win_wake_ui();
    return how;
}

// From now on the program tells us what is in the window.
static void hear(Window *in) {
    if (in->is_asked) return;
    in->is_asked = true;
    blood_win_wake_ui();
}

// IRawElementProviderSimple2

static HRESULT STDMETHODCALLTYPE get_options(IRawElementProviderSimple2 *self, enum ProviderOptions *out) {
    (void)self;
    // Chrome also says that there is nothing to tell of the frame of the window, because it draws that itself. Ours is the system's.
    *out = ProviderOptions_ServerSideProvider | ProviderOptions_UseComThreading;
    return S_OK;
}
static HRESULT STDMETHODCALLTYPE get_ability(IRawElementProviderSimple2 *self, PATTERNID id, IUnknown **out) {
    *out = NULL;
    Element *e = of(self);
    HRESULT how = ask(e->in, Can, e->item, &(double){id}, 1, NULL);
    if (FAILED(how) || !number(0)) return how;
    for (size_t i = 0; i < ARRAYSIZE(INTERFACES); i++) {
        if (INTERFACES[i].ability == id) *out = (IUnknown *)&e->faces[INTERFACES[i].face];
    }
    if (*out) add(self);
    return S_OK;
}
enum { CLICKABLE_POINT = 30014 };
static HRESULT STDMETHODCALLTYPE get_property(IRawElementProviderSimple2 *self, PROPERTYID id, VARIANT *out) {
    VariantInit(out);
    HRESULT how = know(self, id);
    return FAILED(how) ? how : give(of(self)->in, id == CLICKABLE_POINT, out);
}
// What the system knows by itself about the window.
static HRESULT STDMETHODCALLTYPE get_host(IRawElementProviderSimple2 *self, IRawElementProviderSimple **out) {
    *out = NULL;
    return of(self)->item == FRAME ? uia.host(of(self)->in->window, out) : S_OK;
}
static HRESULT STDMETHODCALLTYPE show_menu(IRawElementProviderSimple2 *self) { return act(self, ShowMenu, 0, NULL); }

static const IRawElementProviderSimple2Vtbl SIMPLE_TABLE = {
    (void *)query, (void *)add, (void *)release, get_options, get_ability, get_property, get_host, show_menu,
};

// IRawElementProviderFragment

static HRESULT STDMETHODCALLTYPE navigate(IRawElementProviderFragment *self, enum NavigateDirection way, IRawElementProviderFragment **out) {
    if (of(self)->item == FRAME) hear(of(self)->in);
    return find(self, Go, &(double){way}, 1, FRAGMENT, (void **)out);
}
static HRESULT STDMETHODCALLTYPE get_id(IRawElementProviderFragment *self, SAFEARRAY **out) {
    *out = NULL;
    Element *e = of(self);
    // The system has a number of its own for the window.
    if (e->item == FRAME) return S_OK;
    HRESULT how = ask(e->in, Life, e->item, NULL, 0, NULL);
    if (FAILED(how)) return how;
    // The first number says that the one of the window comes before the others. Two things never have the same ones, not even one
    // after the other.
    const int id[] = {3, (int)e->item, (int)number(0)};
    *out = SafeArrayCreateVector(VT_I4, 0, ARRAYSIZE(id));
    for (LONG i = 0; *out && i < (LONG)ARRAYSIZE(id); i++) SafeArrayPutElement(*out, &i, (void *)&id[i]);
    return *out ? S_OK : E_OUTOFMEMORY;
}
static HRESULT STDMETHODCALLTYPE get_place(IRawElementProviderFragment *self, struct UiaRect *out) {
    *out = (struct UiaRect){0};
    Element *e = of(self);
    // The system knows where the window is.
    if (e->item == FRAME) return S_OK;
    HRESULT how = ask(e->in, Place, e->item, NULL, 0, NULL);
    if (FAILED(how)) return how;
    POINT from = corner(e->in);
    *out = (struct UiaRect){number(0) + from.x, number(1) + from.y, number(2), number(3)};
    return S_OK;
}
static HRESULT STDMETHODCALLTYPE get_others(IRawElementProviderFragment *self, SAFEARRAY **out) { return (void)self, *out = NULL, S_OK; }
static HRESULT STDMETHODCALLTYPE take_focus(IRawElementProviderFragment *self) { return act(self, TakeFocus, 0, NULL); }
static HRESULT STDMETHODCALLTYPE get_root(IRawElementProviderFragment *self, IRawElementProviderFragmentRoot **out) {
    *out = face_of(of(self)->in, FRAME, ROOT);
    return *out ? S_OK : E_OUTOFMEMORY;
}

static const IRawElementProviderFragmentVtbl FRAGMENT_TABLE = {
    (void *)query, (void *)add, (void *)release, navigate, get_id, get_place, get_others, take_focus, get_root,
};

// IRawElementProviderFragmentRoot

static HRESULT STDMETHODCALLTYPE at_point(IRawElementProviderFragmentRoot *self, double x, double y, IRawElementProviderFragment **out) {
    hear(of(self)->in);
    POINT from = corner(of(self)->in);
    return find(self, Hit, (double[]){x - from.x, y - from.y}, 2, FRAGMENT, (void **)out);
}
static HRESULT STDMETHODCALLTYPE get_focus(IRawElementProviderFragmentRoot *self, IRawElementProviderFragment **out) {
    hear(of(self)->in);
    return find(self, Focus, NULL, 0, FRAGMENT, (void **)out);
}

static const IRawElementProviderFragmentRootVtbl ROOT_TABLE = {(void *)query, (void *)add, (void *)release, at_point, get_focus};

// What things can do. Each of these methods does one thing, or asks for one value by its number.

#define DO(Type, name, deed) \
    static HRESULT STDMETHODCALLTYPE Type##_##name(Type *self) { return act(self, deed, 0, NULL); }
#define GET(Type, name, Out, how, id) \
    static HRESULT STDMETHODCALLTYPE Type##_##name(Type *self, Out *out) { return how(self, id, (void *)out); }

DO(IInvokeProvider, invoke, Invoke)
static const IInvokeProviderVtbl INVOKE_TABLE = {(void *)query, (void *)add, (void *)release, IInvokeProvider_invoke};

DO(IToggleProvider, toggle, Toggle)
GET(IToggleProvider, state, enum ToggleState, get_whole, 30086)
static const IToggleProviderVtbl TOGGLE_TABLE = {(void *)query, (void *)add, (void *)release, IToggleProvider_toggle, IToggleProvider_state};

DO(IExpandCollapseProvider, expand, Expand)
DO(IExpandCollapseProvider, collapse, Collapse)
GET(IExpandCollapseProvider, state, enum ExpandCollapseState, get_whole, 30070)
static const IExpandCollapseProviderVtbl EXPAND_COLLAPSE_TABLE = {
    (void *)query, (void *)add, (void *)release, IExpandCollapseProvider_expand, IExpandCollapseProvider_collapse,
    IExpandCollapseProvider_state,
};

static HRESULT STDMETHODCALLTYPE set_words(IValueProvider *self, LPCWSTR text) {
    return text ? act(self, Write, 0, text) : E_INVALIDARG;
}
GET(IValueProvider, value, BSTR, get_words, 30045)
GET(IValueProvider, is_fixed, BOOL, get_flag, 30046)
static const IValueProviderVtbl VALUE_TABLE = {
    (void *)query, (void *)add, (void *)release, set_words, IValueProvider_value, IValueProvider_is_fixed,
};

static HRESULT STDMETHODCALLTYPE set_number(IRangeValueProvider *self, double to) { return act(self, Turn, to, NULL); }
GET(IRangeValueProvider, value, double, get_number, 30047)
GET(IRangeValueProvider, is_fixed, BOOL, get_flag, 30048)
GET(IRangeValueProvider, least, double, get_number, 30049)
GET(IRangeValueProvider, most, double, get_number, 30050)
GET(IRangeValueProvider, large_step, double, get_number, 30051)
GET(IRangeValueProvider, small_step, double, get_number, 30052)
static const IRangeValueProviderVtbl RANGE_VALUE_TABLE = {
    (void *)query, (void *)add, (void *)release, set_number, IRangeValueProvider_value, IRangeValueProvider_is_fixed,
    IRangeValueProvider_most, IRangeValueProvider_least, IRangeValueProvider_large_step, IRangeValueProvider_small_step,
};

GET(ISelectionProvider, chosen, SAFEARRAY *, get_things, 30059)
GET(ISelectionProvider, allows_several, BOOL, get_flag, 30060)
GET(ISelectionProvider, needs_one, BOOL, get_flag, 30061)
static const ISelectionProviderVtbl SELECTION_TABLE = {
    (void *)query, (void *)add, (void *)release, ISelectionProvider_chosen, ISelectionProvider_allows_several,
    ISelectionProvider_needs_one,
};

DO(ISelectionItemProvider, choose, Choose)
DO(ISelectionItemProvider, add, Add)
DO(ISelectionItemProvider, remove, Remove)
GET(ISelectionItemProvider, is_chosen, BOOL, get_flag, 30079)
GET(ISelectionItemProvider, from, IRawElementProviderSimple *, get_thing, 30080)
static const ISelectionItemProviderVtbl SELECTION_ITEM_TABLE = {
    (void *)query, (void *)add, (void *)release, ISelectionItemProvider_choose, ISelectionItemProvider_add,
    ISelectionItemProvider_remove, ISelectionItemProvider_is_chosen, ISelectionItemProvider_from,
};

static HRESULT STDMETHODCALLTYPE cell_at(IGridProvider *self, int row, int column, IRawElementProviderSimple **out) {
    return find(self, Cell, (double[]){row, column}, 2, SIMPLE, (void **)out);
}
GET(IGridProvider, rows, int, get_whole, 30062)
GET(IGridProvider, columns, int, get_whole, 30063)
static const IGridProviderVtbl GRID_TABLE = {
    (void *)query, (void *)add, (void *)release, cell_at, IGridProvider_rows, IGridProvider_columns,
};

GET(IGridItemProvider, row, int, get_whole, 30064)
GET(IGridItemProvider, column, int, get_whole, 30065)
GET(IGridItemProvider, rows, int, get_whole, 30066)
GET(IGridItemProvider, columns, int, get_whole, 30067)
GET(IGridItemProvider, grid, IRawElementProviderSimple *, get_thing, 30068)
static const IGridItemProviderVtbl GRID_ITEM_TABLE = {
    (void *)query, (void *)add, (void *)release, IGridItemProvider_row, IGridItemProvider_column, IGridItemProvider_rows,
    IGridItemProvider_columns, IGridItemProvider_grid,
};

GET(ITableProvider, row_headings, SAFEARRAY *, get_things, 30081)
GET(ITableProvider, column_headings, SAFEARRAY *, get_things, 30082)
static HRESULT STDMETHODCALLTYPE get_major(ITableProvider *self, enum RowOrColumnMajor *out) {
    return (void)self, *out = RowOrColumnMajor_RowMajor, S_OK;
}
static const ITableProviderVtbl TABLE_TABLE = {
    (void *)query, (void *)add, (void *)release, ITableProvider_row_headings, ITableProvider_column_headings, get_major,
};

GET(ITableItemProvider, row_headings, SAFEARRAY *, get_things, 30084)
GET(ITableItemProvider, column_headings, SAFEARRAY *, get_things, 30085)
static const ITableItemProviderVtbl TABLE_ITEM_TABLE = {
    (void *)query, (void *)add, (void *)release, ITableItemProvider_row_headings, ITableItemProvider_column_headings,
};

DO(IScrollItemProvider, show, Show)
static const IScrollItemProviderVtbl SCROLL_ITEM_TABLE = {(void *)query, (void *)add, (void *)release, IScrollItemProvider_show};

// A dialog in the page is a window too, but all that anybody can say is that it's in front of everything else.
static HRESULT STDMETHODCALLTYPE set_look(IWindowProvider *self, enum WindowVisualState to) { return (void)self, (void)to, UNSUPPORTED; }
static HRESULT STDMETHODCALLTYPE close_dialog(IWindowProvider *self) { return (void)self, UNSUPPORTED; }
static HRESULT STDMETHODCALLTYPE wait_for(IWindowProvider *self, int ms, BOOL *out) { return (void)self, (void)ms, (void)out, UNSUPPORTED; }
static HRESULT STDMETHODCALLTYPE no_flag(IWindowProvider *self, BOOL *out) { return (void)self, (void)out, UNSUPPORTED; }
static HRESULT STDMETHODCALLTYPE no_look(IWindowProvider *self, enum WindowVisualState *out) { return (void)self, (void)out, UNSUPPORTED; }
static HRESULT STDMETHODCALLTYPE no_state(IWindowProvider *self, enum WindowInteractionState *out) {
    return (void)self, (void)out, UNSUPPORTED;
}
GET(IWindowProvider, is_modal, BOOL, get_flag, 30077)
static const IWindowProviderVtbl DIALOG_TABLE = {
    (void *)query, (void *)add, (void *)release, set_look, close_dialog, wait_for, no_flag, no_flag, IWindowProvider_is_modal, no_look,
    no_state, no_flag,
};

// Says that something has happened. From VALUES on, a number means that this value is another one now.
enum { PARTS_CHANGED = 20002, TEXT_SELECTION_CHANGED = 20014, VALUES = 30000 };
static void tell(Window *in, uint64_t item, int event, bool is_long) {
    if (!uia.is_open || !uia.is_heard()) return;
    IRawElementProviderSimple *it = face_of(in, item, SIMPLE);
    if (!it) return;
    if (event >= VALUES) {
        VARIANT before, now;
        VariantInit(&before);
        if (is_long || FAILED(it->lpVtbl->GetPropertyValue(it, event, &now))) VariantInit(&now);
        uia.raise_property(it, event, before, now);
        VariantClear(&now);
    } else if (event == PARTS_CHANGED) uia.raise_structure(it, StructureChangeType_ChildrenReordered, NULL, 0);
    else uia.raise(it, event);
    it->lpVtbl->Release(it);
}

// Texts.

// A question whose answer is a part of a text, or nothing.
static HRESULT find_part(Window *in, Ask what, uint64_t item, const double *with, size_t size, LPCWSTR text, ITextRangeProvider **out) {
    if (!out) return E_INVALIDARG;
    *out = NULL;
    HRESULT how = ask(in, what, item, with, size, text);
    if (SUCCEEDED(how) && kind() == Range) *out = part(in, 0);
    return how;
}

static HRESULT STDMETHODCALLTYPE get_selected(ITextEditProvider *self, SAFEARRAY **out) {
    *out = NULL;
    Element *e = of(self);
    HRESULT how = ask(e->in, Selected, e->item, NULL, 0, NULL);
    if (SUCCEEDED(how) && count()) *out = things(e->in);
    return how;
}
static HRESULT STDMETHODCALLTYPE get_in_sight(ITextEditProvider *self, SAFEARRAY **out) {
    *out = NULL;
    Element *e = of(self);
    HRESULT how = ask(e->in, InSight, e->item, NULL, 0, NULL);
    if (SUCCEEDED(how)) *out = things(e->in);
    return how;
}
static HRESULT STDMETHODCALLTYPE part_of(ITextEditProvider *self, IRawElementProviderSimple *child, ITextRangeProvider **out) {
    if (!child || !out) return E_INVALIDARG;
    *out = NULL;
    Element *inside = NULL, *e = of(self);
    if (FAILED(child->lpVtbl->QueryInterface(child, &OUR_ELEMENT, (void **)&inside)) || !inside) return E_INVALIDARG;
    HRESULT how = inside->in == e->in ? find_part(e->in, Child, e->item, &(double){(double)inside->item}, 1, NULL, out) : E_INVALIDARG;
    release(inside->faces);
    return how;
}
static HRESULT STDMETHODCALLTYPE part_near(ITextEditProvider *self, struct UiaPoint at, ITextRangeProvider **out) {
    Element *e = of(self);
    POINT from = corner(e->in);
    return find_part(e->in, Near, e->item, (double[]){at.x - from.x, at.y - from.y}, 2, NULL, out);
}
static HRESULT STDMETHODCALLTYPE get_all(ITextEditProvider *self, ITextRangeProvider **out) {
    return find_part(of(self)->in, All, of(self)->item, NULL, 0, NULL, out);
}
static HRESULT STDMETHODCALLTYPE get_selects(ITextEditProvider *self, enum SupportedTextSelection *out) {
    return (void)self, *out = SupportedTextSelection_Single, S_OK;
}
static HRESULT STDMETHODCALLTYPE no_part(ITextEditProvider *self, ITextRangeProvider **out) { return (void)self, *out = NULL, S_OK; }
static const ITextEditProviderVtbl TEXT_TABLE = {
    (void *)query, (void *)add, (void *)release, get_selected, get_in_sight, part_of, part_near, get_all, get_selects, no_part, no_part,
};

static HRESULT STDMETHODCALLTYPE get_container(ITextChildProvider *self, IRawElementProviderSimple **out) {
    return find(self, Container, NULL, 0, SIMPLE, (void **)out);
}
static HRESULT STDMETHODCALLTYPE get_part(ITextChildProvider *self, ITextRangeProvider **out) {
    *out = NULL;
    Element *e = of(self);
    HRESULT how = ask(e->in, Container, e->item, NULL, 0, NULL);
    if (FAILED(how) || kind() != Item) return how;
    return find_part(e->in, Child, (uint64_t)number(0), &(double){(double)e->item}, 1, NULL, out);
}
static const ITextChildProviderVtbl TEXT_CHILD_TABLE = {(void *)query, (void *)add, (void *)release, get_container, get_part};

static Element *element(Window *in, uint64_t item) {
    static const void *const TABLES[FACES] = {
        [SIMPLE] = &SIMPLE_TABLE, [FRAGMENT] = &FRAGMENT_TABLE, [ROOT] = &ROOT_TABLE, [INVOKE] = &INVOKE_TABLE, [TOGGLE] = &TOGGLE_TABLE,
        [EXPAND_COLLAPSE] = &EXPAND_COLLAPSE_TABLE, [VALUE] = &VALUE_TABLE, [RANGE_VALUE] = &RANGE_VALUE_TABLE,
        [SELECTION] = &SELECTION_TABLE, [SELECTION_ITEM] = &SELECTION_ITEM_TABLE, [GRID] = &GRID_TABLE, [GRID_ITEM] = &GRID_ITEM_TABLE,
        [TABLE] = &TABLE_TABLE, [TABLE_ITEM] = &TABLE_ITEM_TABLE, [SCROLL_ITEM] = &SCROLL_ITEM_TABLE, [DIALOG] = &DIALOG_TABLE,
        [TEXT] = &TEXT_TABLE, [TEXT_CHILD] = &TEXT_CHILD_TABLE,
    };
    Element *e = calloc(1, sizeof *e);
    if (!e) return NULL;
    for (int i = 0; i < FACES; i++) e->faces[i] = (Face){TABLES[i], e};
    e->uses = 1;
    e->in = in;
    e->item = item;
    InterlockedIncrement(&in->uses);
    return e;
}

// ITextRangeProvider

static ULONG STDMETHODCALLTYPE part_add(ITextRangeProvider *self) { return (ULONG)InterlockedIncrement(&((Part *)self)->uses); }
static ULONG STDMETHODCALLTYPE part_release(ITextRangeProvider *self) {
    Part *p = (Part *)self;
    LONG left = InterlockedDecrement(&p->uses);
    if (left) return (ULONG)left;
    leave(p->in);
    free(p);
    return 0;
}
static HRESULT STDMETHODCALLTYPE part_query(ITextRangeProvider *self, REFIID id, void **out) {
    static const GUID RANGE = {0x5347AD7B, 0xC355, 0x46F8, {0xAF, 0xF5, 0x90, 0x90, 0x33, 0x58, 0x2F, 0x63}};
    if (!out) return E_POINTER;
    bool is_known = IsEqualIID(id, &INTERFACES[0].id) || IsEqualIID(id, &RANGE) || IsEqualIID(id, &OUR_RANGE);
    *out = is_known ? self : NULL;
    if (is_known) part_add(self);
    return is_known ? S_OK : E_NOINTERFACE;
}

// Asks something about a part of a text, with up to three numbers, and then the ends of another part.
static HRESULT ask_part(ITextRangeProvider *self, Ask what, const double *more, size_t size, ITextRangeProvider *other, LPCWSTR text) {
    Part *p = (Part *)self, *second = NULL;
    double with[ENDS + 3 + ENDS];
    memcpy(with, p->at, sizeof p->at);
    if (size) memcpy(with + ENDS, more, size * sizeof *with);
    size += ENDS;
    if (other) {
        if (FAILED(other->lpVtbl->QueryInterface(other, &OUR_RANGE, (void **)&second)) || !second) return SENSELESS;
        memcpy(with + size, second->at, sizeof second->at);
        size += ENDS;
        bool is_ours = second->in == p->in;
        part_release((ITextRangeProvider *)second);
        if (!is_ours) return SENSELESS;
    }
    return ask(p->in, what, PAGE, with, size, text);
}
// A question that gives the part other ends. `moved` is how many steps it went.
static HRESULT change(ITextRangeProvider *self, Ask what, const double *more, size_t size, ITextRangeProvider *other, int *moved) {
    HRESULT how = ask_part(self, what, more, size, other, NULL);
    if (FAILED(how)) return how;
    if (kind() != Range) return E_FAIL;
    for (uint32_t i = 0; i < ENDS; i++) ((Part *)self)->at[i] = number(i);
    if (moved) *moved = (int)number(ENDS);
    return S_OK;
}
static bool is_unit(enum TextUnit unit) { return unit >= TextUnit_Character && unit <= TextUnit_Document; }

static HRESULT STDMETHODCALLTYPE part_clone(ITextRangeProvider *self, ITextRangeProvider **out) {
    Part *p = (Part *)self, *other = calloc(1, sizeof *other);
    *out = (ITextRangeProvider *)other;
    if (!other) return E_OUTOFMEMORY;
    *other = *p;
    other->uses = 1;
    InterlockedIncrement(&p->in->uses);
    return S_OK;
}
static HRESULT STDMETHODCALLTYPE part_compare(ITextRangeProvider *self, ITextRangeProvider *other, BOOL *out) {
    if (!other) return E_INVALIDARG;
    HRESULT how = ask_part(self, Compare, NULL, 0, other, NULL);
    *out = SUCCEEDED(how) && number(0);
    return how;
}
static HRESULT STDMETHODCALLTYPE part_compare_ends(ITextRangeProvider *self, enum TextPatternRangeEndpoint end, ITextRangeProvider *other,
                                                   enum TextPatternRangeEndpoint other_end, int *out) {
    if (!other) return E_INVALIDARG;
    HRESULT how = ask_part(self, CompareEnds, (double[]){end, other_end}, 2, other, NULL);
    *out = SUCCEEDED(how) ? (int)number(0) : 0;
    return how;
}
static HRESULT STDMETHODCALLTYPE part_widen(ITextRangeProvider *self, enum TextUnit unit) {
    return is_unit(unit) ? change(self, Widen, &(double){unit}, 1, NULL, NULL) : E_INVALIDARG;
}
// What the last answer found, which can be nothing.
static HRESULT found(ITextRangeProvider *self, HRESULT how, ITextRangeProvider **out) {
    if (SUCCEEDED(how) && kind() == Range) *out = part(((Part *)self)->in, 0);
    return how;
}
static HRESULT STDMETHODCALLTYPE part_find_look(ITextRangeProvider *self, TEXTATTRIBUTEID id, VARIANT wanted, BOOL is_back,
                                                ITextRangeProvider **out) {
    enum { CULTURE = 40004, MOST = 32 };
    *out = NULL;
    Part *p = (Part *)self;
    double with[ENDS + 3 + MOST];
    size_t size = ENDS;
    memcpy(with, p->at, sizeof p->at);
    with[size++] = id;
    with[size++] = is_back != 0;
    WCHAR name[LOCALE_NAME_MAX_LENGTH] = L"";
    LPCWSTR text = NULL;
    switch (wanted.vt) {
    case VT_BOOL:
        with[size++] = Flag;
        with[size++] = wanted.boolVal != VARIANT_FALSE;
        break;
    case VT_I4:
        with[size++] = id == CULTURE ? Language : Whole;
        with[size++] = wanted.lVal;
        if (id == CULTURE && LCIDToLocaleName((LCID)wanted.lVal, name, ARRAYSIZE(name), LOCALE_ALLOW_NEUTRAL_NAMES)) text = name;
        break;
    case VT_R8:
        with[size++] = Number;
        with[size++] = wanted.dblVal;
        break;
    case VT_BSTR:
        with[size++] = Words;
        text = wanted.bstrVal;
        break;
    case VT_ARRAY | VT_I4: {
        LONG last = -1;
        with[size++] = Wholes;
        SafeArrayGetUBound(wanted.parray, 1, &last);
        for (LONG i = 0; i <= last && size < ARRAYSIZE(with); i++) {
            int one = 0;
            SafeArrayGetElement(wanted.parray, &i, &one);
            with[size++] = one;
        }
        break;
    }
    default: return S_OK;
    }
    return found(self, ask(p->in, FindLook, PAGE, with, size, text), out);
}
static HRESULT STDMETHODCALLTYPE part_find_text(ITextRangeProvider *self, BSTR text, BOOL is_back, BOOL any_case, ITextRangeProvider **out) {
    *out = NULL;
    if (!text || !*text) return E_INVALIDARG;
    return found(self, ask_part(self, Search, (double[]){is_back != 0, any_case != 0}, 2, NULL, text), out);
}
static HRESULT STDMETHODCALLTYPE part_look(ITextRangeProvider *self, TEXTATTRIBUTEID id, VARIANT *out) {
    VariantInit(out);
    HRESULT how = ask_part(self, Look, &(double){id}, 1, NULL, NULL);
    return FAILED(how) ? how : give(((Part *)self)->in, false, out);
}
static HRESULT STDMETHODCALLTYPE part_places(ITextRangeProvider *self, SAFEARRAY **out) {
    *out = NULL;
    HRESULT how = ask_part(self, Rects, NULL, 0, NULL, NULL);
    if (SUCCEEDED(how)) *out = places(((Part *)self)->in);
    return how;
}
static HRESULT STDMETHODCALLTYPE part_around(ITextRangeProvider *self, IRawElementProviderSimple **out) {
    *out = NULL;
    HRESULT how = ask_part(self, Around, NULL, 0, NULL, NULL);
    if (SUCCEEDED(how) && kind() == Item) *out = face_of(((Part *)self)->in, (uint64_t)number(0), SIMPLE);
    return how;
}
static HRESULT STDMETHODCALLTYPE part_text(ITextRangeProvider *self, int most, BSTR *out) {
    *out = NULL;
    if (most < -1) return E_INVALIDARG;
    HRESULT how = ask_part(self, Read, &(double){most}, 1, NULL, NULL);
    if (SUCCEEDED(how)) *out = words();
    return how;
}
static HRESULT STDMETHODCALLTYPE part_move(ITextRangeProvider *self, enum TextUnit unit, int steps, int *out) {
    *out = 0;
    return is_unit(unit) ? change(self, Move, (double[]){unit, steps}, 2, NULL, out) : E_INVALIDARG;
}
static HRESULT STDMETHODCALLTYPE part_move_end(ITextRangeProvider *self, enum TextPatternRangeEndpoint end, enum TextUnit unit, int steps,
                                               int *out) {
    *out = 0;
    return is_unit(unit) ? change(self, MoveEnd, (double[]){end, unit, steps}, 3, NULL, out) : E_INVALIDARG;
}
static HRESULT STDMETHODCALLTYPE part_move_to(ITextRangeProvider *self, enum TextPatternRangeEndpoint end, ITextRangeProvider *other,
                                              enum TextPatternRangeEndpoint other_end) {
    return other ? change(self, MoveTo, (double[]){end, other_end}, 2, other, NULL) : E_INVALIDARG;
}
// Where somebody only reads, nothing else changes in the window, so the answer is which things have to say so right away.
static HRESULT STDMETHODCALLTYPE part_select(ITextRangeProvider *self) {
    Window *in = ((Part *)self)->in;
    HRESULT how = ask_part(self, Select, NULL, 0, NULL, NULL);
    if (FAILED(how)) return how;
    uint64_t who[4];
    uint32_t size = kind() == Items ? __min(count(), ARRAYSIZE(who)) : 0;
    for (uint32_t i = 0; i < size; i++) who[i] = (uint64_t)number(i);
    for (uint32_t i = 0; i < size; i++) tell(in, who[i], TEXT_SELECTION_CHANGED, false);
    blood_win_wake_ui();
    return S_OK;
}
static HRESULT STDMETHODCALLTYPE part_only_one(ITextRangeProvider *self) { return (void)self, SENSELESS; }
static HRESULT STDMETHODCALLTYPE part_show(ITextRangeProvider *self, BOOL at_top) {
    (void)at_top;
    HRESULT how = ask_part(self, Reveal, NULL, 0, NULL, NULL);
    if (SUCCEEDED(how)) blood_win_wake_ui();
    return how;
}
static HRESULT STDMETHODCALLTYPE part_inside(ITextRangeProvider *self, SAFEARRAY **out) {
    *out = NULL;
    HRESULT how = ask_part(self, Inside, NULL, 0, NULL, NULL);
    if (SUCCEEDED(how)) *out = things(((Part *)self)->in);
    return how;
}

static const ITextRangeProviderVtbl PART = {
    part_query, part_add, part_release, part_clone, part_compare, part_compare_ends, part_widen, part_find_look, part_find_text,
    part_look, part_places, part_around, part_text, part_move, part_move_end, part_move_to, part_select, part_only_one, part_only_one,
    part_show, part_inside,
};

// What Blood asks for.

static Window *window_of(uint64_t number) { return (Window *)(uintptr_t)number; }

// Hears the first question, which comes as a message to the window.
static LRESULT CALLBACK listen(HWND window, UINT message, WPARAM a, LPARAM b) {
    // The space bar pressed no times is what no keyboard says.
    enum { UI_AUTOMATION = -25, FOR_OTHERS = 0x390000 };
    Window **at = &windows;
    while (*at && (*at)->window != window) at = &(*at)->next;
    Window *in = *at;
    if (!in) return DefWindowProcW(window, message, a, b);
    WNDPROC original = in->original;
    if (message == WM_GETOBJECT && (LONG)b == UI_AUTOMATION && in->box && open_library()) {
        // Only then the system asks everything in this thread. `ui` has done it already if it needed it.
        CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
        IRawElementProviderSimple *frame = face_of(in, FRAME, SIMPLE);
        LRESULT answer = uia.answer(window, a, b, frame);
        if (frame) frame->lpVtbl->Release(frame);
        return answer;
    }
    // `ui` takes a space for a key alone. Screen readers say what somebody types by the letters that come to a window, so there has
    // to be one for it too.
    if (message == WM_CHAR && b == FOR_OTHERS) return 0;
    bool is_space = message == WM_KEYDOWN && a == VK_SPACE && GetKeyState(VK_CONTROL) >= 0 && GetKeyState(VK_MENU) >= 0;
    if (is_space && uia.is_open && uia.is_heard()) PostMessageW(window, WM_CHAR, ' ', FOR_OTHERS);
    if (message == WM_NCDESTROY) {
        *at = in->next;
        leave(in);
    }
    return CallWindowProcW(original, window, message, a, b);
}

// Answers for a window from now on. 0 where nobody can be asked, such as for a window that is never on a screen.
uint64_t gt_access_open(uint64_t host, uint64_t box) {
    HWND window = blood_win_hwnd_for_host(host);
    if (!window) return 0;
    Window *in = windows;
    while (in && in->window != window) in = in->next;
    if (!in) {
        in = calloc(1, sizeof *in);
        if (!in) return 0;
        *in = (Window){.window = window, .uses = 1, .next = windows};
        windows = in;
        in->original = (WNDPROC)SetWindowLongPtrW(window, GWLP_WNDPROC, (LONG_PTR)listen);
    }
    in->box = box;
    in->is_asked = false;
    InterlockedIncrement(&in->uses);
    return (uint64_t)(uintptr_t)in;
}
void gt_access_close(uint64_t number) {
    Window *in = window_of(number);
    in->box = 0;
    // The system lets go of everything that it has of this window.
    if (in->is_asked) uia.answer(in->window, 0, 0, NULL);
    leave(in);
}
bool gt_access_is_asked(uint64_t window) { return window_of(window)->is_asked; }
// Nobody is told what isn't there any more. Questions about it get an error.
void gt_access_drop(uint64_t window, const uint64_t *items, size_t size) { (void)window, (void)items, (void)size; }
// Something has happened, which has a number here. If there is more to say, it's that the new value is too long to be told.
void gt_access_post(uint64_t window, uint64_t item, const uint8_t *name, size_t size, const uint8_t *more, size_t more_size, bool is_late) {
    (void)more, (void)is_late;
    int event = 0;
    for (size_t i = 0; i < size; i++) event = event * 10 + (name[i] - '0');
    tell(window_of(window), item, event, more_size > 0);
}
// The system's Magnifier asks for the focus and hears where the cursor is, in the same way as a screen reader.
void gt_access_guide_zoom(uint64_t window, double x, double y, double w, double h, bool is_cursor) {
    (void)window, (void)x, (void)y, (void)w, (void)h, (void)is_cursor;
}
