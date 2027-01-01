// Asks windows with UI Automation, as a screen reader does: one of this program, or one of another program such as Chrome. All of it
// happens in a thread of its own, while the thread of the window goes on to answer.
//
// What something says is JSON: each value by the system's number for it, `id` for the numbers that stand for it, and `in` for what
// is inside. Values that it has nothing to say about are left out.

// Only the core of Windows, and with names for its methods.
#define WIN32_LEAN_AND_MEAN
#define COBJMACROS
#include <windows.h>
#include <objbase.h>
#include <oleauto.h>
#include <uiautomationclient.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

extern void *blood_win_hwnd_for_host(uint64_t host);

static const GUID MAKER = {0xE22AD333, 0xB25F, 0x460C, {0x83, 0xD0, 0x05, 0x81, 0x10, 0x73, 0x95, 0xC9}};  // CUIAutomation8
static const GUID CLIENT = {0x30CBE57D, 0xD9D0, 0x452A, {0xAB, 0x13, 0x7A, 0xC5, 0xAC, 0x48, 0x25, 0xEE}};  // IUIAutomation
static const GUID ONE = {0xD22108AA, 0x8AC5, 0x49A5, {0x83, 0x7B, 0x37, 0xBB, 0xB3, 0xD7, 0x59, 0x1E}};  // IUIAutomationElement
static const GUID SEVERAL = {0x14314595, 0xB4BC, 0x4055, {0x95, 0xF2, 0x58, 0xF2, 0xE4, 0x2C, 0x98, 0x55}};  // IUIAutomationElementArray
static const GUID TEXTS = {0x32EBA289, 0x3583, 0x42C9, {0x9C, 0x59, 0x3B, 0x6D, 0x9A, 0x1E, 0x9B, 0x6A}};  // IUIAutomationTextPattern

// What was written down last, until somebody takes it.
static struct { char *bytes; size_t size, room; } out;
static void put_bytes(const char *bytes, size_t size) {
    if (out.size + size > out.room) {
        out.room = (out.size + size) * 2;
        out.bytes = realloc(out.bytes, out.room);
        if (!out.bytes) abort();
    }
    memcpy(out.bytes + out.size, bytes, size);
    out.size += size;
}
static void put(const char *text) { put_bytes(text, strlen(text)); }
static void put_number(double n) {
    char text[40];
    snprintf(text, sizeof text, n == (double)(long long)n ? "%.0f" : "%.6g", n);
    put(text);
}
static void put_words(const WCHAR *text, int length) {
    put("\"");
    for (int i = 0; i < length; i++) {
        WCHAR c = text[i];
        char piece[12];
        if (c == '"' || c == '\\') snprintf(piece, sizeof piece, "\\%c", (char)c);
        else if (c < 32 || c > 126) snprintf(piece, sizeof piece, "\\u%04x", (unsigned)c);
        else snprintf(piece, sizeof piece, "%c", (char)c);
        put(piece);
    }
    put("\"");
}

static IUIAutomation *client;
static IUnknown *unknown;

// The numbers that stand for something in the system.
static void put_id(IUIAutomationElement *e) {
    SAFEARRAY *id = NULL;
    put("\"");
    if (e && SUCCEEDED(IUIAutomationElement_GetRuntimeId(e, &id)) && id) {
        LONG last = -1;
        SafeArrayGetUBound(id, 1, &last);
        for (LONG i = 0; i <= last; i++) {
            int n = 0;
            SafeArrayGetElement(id, &i, &n);
            if (i) put(".");
            put_number(n);
        }
        SafeArrayDestroy(id);
    }
    put("\"");
}
static void put_array(SAFEARRAY *all, VARTYPE type) {
    LONG last = -1;
    SafeArrayGetUBound(all, 1, &last);
    put("[");
    for (LONG i = 0; i <= last; i++) {
        double n = 0;
        int whole = 0;
        SafeArrayGetElement(all, &i, type == VT_I4 ? (void *)&whole : &n);
        if (i) put(",");
        put_number(type == VT_I4 ? whole : n);
    }
    put("]");
}
static void put_value(const VARIANT *v) {
    IUIAutomationElement *one = NULL;
    IUIAutomationElementArray *several = NULL;
    if (v->vt == VT_BOOL) put(v->boolVal ? "true" : "false");
    else if (v->vt == VT_I4) put_number(v->lVal);
    else if (v->vt == VT_R8) put_number(v->dblVal);
    else if (v->vt == VT_BSTR) put_words(v->bstrVal, (int)SysStringLen(v->bstrVal));
    else if (v->vt == (VT_ARRAY | VT_I4) || v->vt == (VT_ARRAY | VT_R8)) put_array(v->parray, v->vt & ~VT_ARRAY);
    else if (v->vt == VT_UNKNOWN && v->punkVal == unknown) put("\"unknown\"");
    else if (v->vt == VT_UNKNOWN && v->punkVal && SUCCEEDED(IUnknown_QueryInterface(v->punkVal, &ONE, (void **)&one))) {
        put_id(one);
        IUIAutomationElement_Release(one);
    } else if (v->vt == VT_UNKNOWN && v->punkVal && SUCCEEDED(IUnknown_QueryInterface(v->punkVal, &SEVERAL, (void **)&several))) {
        int size = 0;
        IUIAutomationElementArray_get_Length(several, &size);
        put("[");
        for (int i = 0; i < size; i++) {
            if (i) put(",");
            one = NULL;
            IUIAutomationElementArray_GetElement(several, i, &one);
            put_id(one);
            if (one) IUIAutomationElement_Release(one);
        }
        put("]");
        IUIAutomationElementArray_Release(several);
    } else if (v->vt == VT_UNKNOWN) put("\"mixed\"");
    else put("null");
}

// What is asked about everything, by the system's numbers.
static const PROPERTYID ASKED[] = {
    30001, 30003, 30004, 30005, 30006, 30007, 30008, 30009, 30010, 30011, 30012, 30013, 30015, 30016, 30017, 30018, 30019, 30021, 30022,
    30023, 30024, 30025, 30026, 30028, 30029, 30030, 30031, 30033, 30034, 30035, 30036, 30037, 30038, 30039, 30040, 30041, 30042, 30043,
    30044, 30045, 30046, 30047, 30048, 30049, 30050, 30051, 30052, 30059, 30060, 30061, 30062, 30063, 30064, 30065, 30066, 30067, 30068,
    30070, 30077, 30079, 30080, 30081, 30082, 30084, 30085, 30086, 30101, 30102, 30103, 30104, 30105, 30106, 30135, 30136, 30148, 30149,
    30152, 30153, 30154, 30157, 30158, 30159, 30173, 30174,
};

static void put_element(IUIAutomationElement *e) {
    put("{\"id\":");
    put_id(e);
    for (size_t i = 0; i < ARRAYSIZE(ASKED); i++) {
        VARIANT v;
        VariantInit(&v);
        if (FAILED(IUIAutomationElement_GetCachedPropertyValueEx(e, ASKED[i], TRUE, &v))) continue;
        if (v.vt != VT_EMPTY && !(v.vt == VT_UNKNOWN && v.punkVal == unknown)) {
            char name[16];
            snprintf(name, sizeof name, ",\"%d\":", ASKED[i]);
            put(name);
            put_value(&v);
        }
        VariantClear(&v);
    }
    IUIAutomationElementArray *inside = NULL;
    int size = 0;
    if (SUCCEEDED(IUIAutomationElement_GetCachedChildren(e, &inside)) && inside) IUIAutomationElementArray_get_Length(inside, &size);
    put(",\"in\":[");
    for (int i = 0; i < size; i++) {
        IUIAutomationElement *one = NULL;
        IUIAutomationElementArray_GetElement(inside, i, &one);
        if (!one) continue;
        if (i) put(",");
        put_element(one);
        IUIAutomationElement_Release(one);
    }
    put("]}");
    if (inside) IUIAutomationElementArray_Release(inside);
}

// The page in a window, once there is one. It takes a moment until a program knows that somebody asks.
static IUIAutomationElement *page_in(HWND window) {
    for (int tries = 0; tries < 100; tries++) {
        IUIAutomationElement *all = NULL, *page = NULL;
        IUIAutomationCondition *is_page = NULL;
        VARIANT document = {.vt = VT_I4, .lVal = 50030};
        IUIAutomation_ElementFromHandle(client, (void *)window, &all);
        IUIAutomation_CreatePropertyCondition(client, 30003, document, &is_page);
        if (all && is_page) IUIAutomationElement_FindFirst(all, TreeScope_Subtree, is_page, &page);
        if (is_page) IUIAutomationCondition_Release(is_page);
        if (all) IUIAutomationElement_Release(all);
        if (page) return page;
        Sleep(50);
    }
    return NULL;
}

static void read_tree(HWND window) {
    IUIAutomationElement *page = page_in(window), *known = NULL;
    IUIAutomationCacheRequest *wanted = NULL;
    IUIAutomationCondition *all = NULL;
    IUIAutomation_CreateCacheRequest(client, &wanted);
    IUIAutomation_get_RawViewCondition(client, &all);
    if (!page || !wanted || !all) { put("null"); return; }
    for (size_t i = 0; i < ARRAYSIZE(ASKED); i++) IUIAutomationCacheRequest_AddProperty(wanted, ASKED[i]);
    IUIAutomationCacheRequest_put_TreeScope(wanted, TreeScope_Subtree);
    IUIAutomationCacheRequest_put_TreeFilter(wanted, all);
    HRESULT how = IUIAutomationElement_BuildUpdatedCache(page, wanted, &known);
    if (SUCCEEDED(how) && known) put_element(known);
    else {
        char text[40];
        snprintf(text, sizeof text, "{\"failed\":\"%08lx\"}", (unsigned long)how);
        put(text);
    }
    if (known) IUIAutomationElement_Release(known);
    IUIAutomationCacheRequest_Release(wanted);
    IUIAutomationCondition_Release(all);
    IUIAutomationElement_Release(page);
}

// Texts.

static const TEXTATTRIBUTEID LOOKS[] = {
    40001, 40002, 40004, 40005, 40006, 40007, 40008, 40009, 40013, 40014, 40015, 40016, 40017, 40024, 40026, 40028, 40030, 40031, 40033,
    40034,
};
static void put_text(IUIAutomationTextRange *r, int most) {
    BSTR text = NULL;
    IUIAutomationTextRange_GetText(r, most, &text);
    put_words(text ? text : L"", (int)SysStringLen(text));
    SysFreeString(text);
}
static void put_places(IUIAutomationTextRange *r) {
    SAFEARRAY *all = NULL;
    if (SUCCEEDED(IUIAutomationTextRange_GetBoundingRectangles(r, &all)) && all) {
        put_array(all, VT_R8);
        SafeArrayDestroy(all);
    } else put("null");
}
static void put_looks(IUIAutomationTextRange *r) {
    put("{");
    for (size_t i = 0; i < ARRAYSIZE(LOOKS); i++) {
        VARIANT v;
        VariantInit(&v);
        IUIAutomationTextRange_GetAttributeValue(r, LOOKS[i], &v);
        char name[16];
        snprintf(name, sizeof name, "%s\"%d\":", i ? "," : "", LOOKS[i]);
        put(name);
        put_value(&v);
        VariantClear(&v);
    }
    put("}");
}
static void put_around(IUIAutomationTextRange *r) {
    IUIAutomationElement *around = NULL;
    IUIAutomationTextRange_GetEnclosingElement(r, &around);
    BSTR name = NULL;
    int type = 0;
    if (around) {
        IUIAutomationElement_get_CurrentName(around, &name);
        IUIAutomationElement_get_CurrentControlType(around, &type);
    }
    put_number(type);
    put(",");
    put_words(name ? name : L"", (int)SysStringLen(name));
    SysFreeString(name);
    if (around) IUIAutomationElement_Release(around);
}

enum { MOST_UNITS = 400 };
// Goes through a text by each unit there is, and then through the whole of it at random.
static void read_text(IUIAutomationTextPattern *text, unsigned seed) {
    IUIAutomationTextRange *all = NULL, *r = NULL;
    IUIAutomationTextPattern_get_DocumentRange(text, &all);
    if (all) IUIAutomationTextRange_Clone(all, &r);
    if (!r) { put("null"); return; }
    put("{\"all\":");
    put_text(all, -1);
    put(",\"units\":[");
    for (int unit = TextUnit_Character; unit <= TextUnit_Document; unit++) {
        int moved = 0;
        IUIAutomationTextRange_MoveEndpointByRange(r, TextPatternRangeEndpoint_Start, all, TextPatternRangeEndpoint_Start);
        IUIAutomationTextRange_MoveEndpointByRange(r, TextPatternRangeEndpoint_End, r, TextPatternRangeEndpoint_Start);
        IUIAutomationTextRange_ExpandToEnclosingUnit(r, unit);
        put(unit ? ",[" : "[");
        for (int i = 0; i < MOST_UNITS; i++) {
            put(i ? ",[" : "[");
            put_text(r, -1);
            put(",");
            put_places(r);
            put(",");
            put_around(r);
            if (unit == TextUnit_Format) { put(","); put_looks(r); }
            put("]");
            if (FAILED(IUIAutomationTextRange_Move(r, unit, 1, &moved)) || !moved) break;
        }
        put("]");
    }
    put("],\"walk\":[");
    IUIAutomationTextRange_MoveEndpointByRange(r, TextPatternRangeEndpoint_Start, all, TextPatternRangeEndpoint_Start);
    IUIAutomationTextRange_MoveEndpointByRange(r, TextPatternRangeEndpoint_End, all, TextPatternRangeEndpoint_End);
    for (int i = 0; i < 200; i++) {
        seed = seed * 1103515245 + 12345;
        unsigned dice = seed >> 16;
        // Made-up pages have no lines, and after one of those every other step would end somewhere else.
        int unit = dice % 7 == TextUnit_Line ? TextUnit_Word : (int)(dice % 7), count = (int)(dice / 7 % 7) - 3, moved = 0;
        HRESULT how = S_OK;
        switch (dice / 49 % 4) {
        case 0: how = IUIAutomationTextRange_Move(r, unit, count, &moved); break;
        case 1: how = IUIAutomationTextRange_MoveEndpointByUnit(r, TextPatternRangeEndpoint_Start, unit, count, &moved); break;
        case 2: how = IUIAutomationTextRange_MoveEndpointByUnit(r, TextPatternRangeEndpoint_End, unit, count, &moved); break;
        default: how = IUIAutomationTextRange_ExpandToEnclosingUnit(r, unit); break;
        }
        char step[80];
        snprintf(step, sizeof step, "%s[%u,%d,%d,%d,\"%lx\",", i ? "," : "", dice / 49 % 4, unit, count, moved, (unsigned long)how);
        put(step);
        put_text(r, -1);
        put("]");
    }
    put("]}");
    IUIAutomationTextRange_Release(r);
    IUIAutomationTextRange_Release(all);
}
static void read_texts(HWND window, unsigned seed) {
    IUIAutomationElement *page = page_in(window);
    IUIAutomationTextPattern *text = NULL;
    if (page) IUIAutomationElement_GetCurrentPatternAs(page, 10014, &TEXTS, (void **)&text);
    if (text) read_text(text, seed);
    else put("null");
    if (text) IUIAutomationTextPattern_Release(text);
    if (page) IUIAutomationElement_Release(page);
}

// How somebody asks.

typedef struct { HWND window; enum { TREE, PARTS } what; unsigned seed; } Job;
static DWORD WINAPI work(void *of) {
    const Job *job = of;
    CoInitializeEx(NULL, COINIT_MULTITHREADED);
    if (!client) CoCreateInstance(&MAKER, NULL, CLSCTX_INPROC_SERVER, &CLIENT, (void **)&client);
    if (client && !unknown) IUIAutomation_get_ReservedNotSupportedValue(client, &unknown);
    if (!client) put("null");
    else if (job->what == TREE) read_tree(job->window);
    else read_texts(job->window, job->seed);
    return 0;
}
// Lets somebody ask in another thread, and answers what comes meanwhile.
static size_t run(Job job) {
    out.size = 0;
    HANDLE thread = CreateThread(NULL, 0, work, &job, 0, NULL);
    if (!thread) return 0;
    while (MsgWaitForMultipleObjectsEx(1, &thread, INFINITE, QS_ALLINPUT, MWMO_INPUTAVAILABLE) != WAIT_OBJECT_0) {
        MSG message;
        while (PeekMessageW(&message, NULL, 0, 0, PM_REMOVE)) {
            TranslateMessage(&message);
            DispatchMessageW(&message);
        }
    }
    CloseHandle(thread);
    return out.size;
}

void gt_probe_take(uint8_t *to, size_t size) { memcpy(to, out.bytes, size < out.size ? size : out.size); }
void gt_probe_stay_out(void) {}
void gt_probe_listen_here(void) {}
size_t gt_probe_heard_here(void) { return 0; }
size_t gt_probe_tree(uint64_t host) { return run((Job){blood_win_hwnd_for_host(host), TREE, 0}); }
size_t gt_probe_ask(uint64_t host, const uint8_t *questions, size_t size) { return (void)host, (void)questions, (void)size, 0; }
size_t gt_probe_asked_texts(uint64_t host, uint64_t every) {
    return run((Job){blood_win_hwnd_for_host(host), PARTS, (unsigned)every});
}

typedef struct { const WCHAR *title; HWND window; } Search;
static BOOL CALLBACK is_it(HWND window, LPARAM with) {
    Search *search = (Search *)with;
    WCHAR title[512] = L"";
    GetWindowTextW(window, title, ARRAYSIZE(title));
    if (!IsWindowVisible(window) || wcsncmp(title, search->title, wcslen(search->title))) return TRUE;
    search->window = window;
    return FALSE;
}
// The same for the first window of any program whose title begins like that.
size_t gt_probe_other(const uint8_t *title, size_t size, bool wants_texts, uint64_t seed) {
    WCHAR wide[512] = L"";
    MultiByteToWideChar(CP_UTF8, 0, (const char *)title, (int)size, wide, ARRAYSIZE(wide) - 1);
    Search search = {wide, NULL};
    for (int tries = 0; tries < 100 && !search.window; tries++) {
        EnumWindows(is_it, (LPARAM)&search);
        if (!search.window) Sleep(50);
    }
    return run((Job){search.window, wants_texts ? PARTS : TREE, (unsigned)seed});
}
