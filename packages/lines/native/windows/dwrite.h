// DirectWrite in C. Microsoft's own headers only know C++, so here are the functions that we call, each at its place in the
// table of its interface: dwrite.h, dwrite_1.h, dwrite_2.h and dwrite_3.h of the SDK have them in this order.
#pragma once
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdint.h>
#include <unknwn.h>

// Functions of a table that we don't call.
#define SKIP(from, to) void *skipped_##from[(to) - (from) + 1]
#define CALL(type) __stdcall *type

// All interfaces begin with these three.
#define SHARED(Self) \
  HRESULT (CALL(QueryInterface))(Self *, const GUID *, void **); \
  ULONG (CALL(AddRef))(Self *); \
  ULONG (CALL(Release))(Self *)
#define RELEASE(object) do { if (object) (object)->table->Release(object); (object) = NULL; } while (0)

typedef struct { uint16_t units_per_em, ascent, descent; int16_t gap; uint16_t capital, x; int16_t underline; uint16_t thickness; int16_t strike; uint16_t strike_thickness; } Metrics;
typedef struct { float along, up; } Offset;
typedef struct { uint32_t name; float value; } Axis;
typedef struct { uint32_t name, value; } Feature;
typedef struct { const Feature *features; uint32_t count; } Features;
typedef struct { uint16_t script; int shapes; } Script;
// `code` has the name of ISO 15924, whose first letter is in the lowest byte.
typedef struct { uint32_t code, number, looks_ahead, filler, bits; } ScriptFacts;
typedef struct { float x, y; } Place;
typedef struct { Place a, b, to; } Curve;
// From where a place goes for every step to the right and down, and then for all.
typedef struct { float right_x, right_y, down_x, down_y, x, y; } Matrix;
// Up to 1 each.
typedef struct { float red, green, blue, solid; } Color;

typedef struct File File;
typedef struct Loader Loader;
typedef struct Letters Letters;
typedef struct Kinds Kinds;
typedef struct Found Found;
typedef struct Family Family;
typedef struct Families Families;
typedef struct Names Names;
typedef struct Fallback Fallback;
typedef struct Analyzer Analyzer;
typedef struct Factory Factory;
typedef struct Source Source;
typedef struct Sink Sink;
typedef struct Pen Pen;
typedef struct Pixels Pixels;
typedef struct Sharpness Sharpness;
typedef struct Layers Layers;
// Letters in a size, and how far each is from the next one.
typedef struct {
  Letters *letters; float size; uint32_t count; const uint16_t *glyphs; const float *steps; const Offset *places; BOOL is_sideways;
  uint32_t level;
} Run;
// Letters of one color that are a part of others. `palette` is 0xFFFF where that is the color of the text.
typedef struct { Run run; const void *text; float x, y; Color color; uint16_t palette; } Layer;

// IDWriteFontFile, and the loader of files of this computer.
struct File { const struct {
  SHARED(File);
  HRESULT (CALL(GetReferenceKey))(File *, const void **, UINT32 *);
  HRESULT (CALL(GetLoader))(File *, IUnknown **);
  HRESULT (CALL(Analyze))(File *, BOOL *, int *, int *, UINT32 *);
} *table; };
struct Loader { const struct {
  SHARED(Loader);
  SKIP(3, 4);
  HRESULT (CALL(GetFilePathFromKey))(Loader *, const void *, UINT32, WCHAR *, UINT32);
} *table; };

// IDWriteFontFace5, which is a font in one weight and no size.
struct Letters { const struct {
  SHARED(Letters);
  SKIP(3, 3);
  HRESULT (CALL(GetFiles))(Letters *, UINT32 *, File **);
  UINT32 (CALL(GetIndex))(Letters *);
  UINT32 (CALL(GetSimulations))(Letters *);
  SKIP(7, 7);
  void (CALL(GetMetrics))(Letters *, Metrics *);
  SKIP(9, 10);
  HRESULT (CALL(GetGlyphIndices))(Letters *, const UINT32 *, UINT32, UINT16 *);
  HRESULT (CALL(TryGetFontTable))(Letters *, UINT32, const void **, UINT32 *, void **, BOOL *);
  void (CALL(ReleaseFontTable))(Letters *, void *);
  HRESULT (CALL(GetGlyphRunOutline))(Letters *, FLOAT, const UINT16 *, const FLOAT *, const Offset *, UINT32, BOOL, BOOL, Pen *);
  SKIP(15, 15);
  HRESULT (CALL(GetGdiCompatibleMetrics))(Letters *, FLOAT, FLOAT, const void *, Metrics *);
  SKIP(17, 22);
  HRESULT (CALL(GetDesignGlyphAdvances))(Letters *, UINT32, const UINT16 *, INT32 *, BOOL);
  HRESULT (CALL(GetGdiCompatibleGlyphAdvances))(Letters *, FLOAT, FLOAT, const void *, BOOL, BOOL, UINT32, const UINT16 *, INT32 *);
  SKIP(25, 36);
  UINT32 (CALL(GetWeight))(Letters *);
  SKIP(38, 38);
  UINT32 (CALL(GetStyle))(Letters *);
  HRESULT (CALL(GetFamilyNames))(Letters *, Names **);
  SKIP(41, 52);
  UINT32 (CALL(GetFontAxisValueCount))(Letters *);
  HRESULT (CALL(GetFontAxisValues))(Letters *, Axis *, UINT32);
  BOOL (CALL(HasVariations))(Letters *);
  HRESULT (CALL(GetFontResource))(Letters *, Kinds **);
} *table; };
// IDWriteFontResource, which makes other weights of a font.
struct Kinds { const struct {
  SHARED(Kinds);
  SKIP(3, 12);
  HRESULT (CALL(CreateFontFace))(Kinds *, UINT32, const Axis *, UINT32, Letters **);
} *table; };

// IDWriteFont, IDWriteFontFamily and IDWriteFontCollection: the fonts of the system.
struct Found { const struct {
  SHARED(Found);
  HRESULT (CALL(GetFontFamily))(Found *, Family **);
  UINT32 (CALL(GetWeight))(Found *);
  SKIP(5, 5);
  UINT32 (CALL(GetStyle))(Found *);
  SKIP(7, 9);
  UINT32 (CALL(GetSimulations))(Found *);
  SKIP(11, 11);
  HRESULT (CALL(HasCharacter))(Found *, UINT32, BOOL *);
  HRESULT (CALL(CreateFontFace))(Found *, IUnknown **);
} *table; };
struct Family { const struct {
  SHARED(Family);
  SKIP(3, 5);
  HRESULT (CALL(GetFamilyNames))(Family *, Names **);
  HRESULT (CALL(GetFirstMatchingFont))(Family *, UINT32, UINT32, UINT32, Found **);
} *table; };
struct Families { const struct {
  SHARED(Families);
  SKIP(3, 3);
  HRESULT (CALL(GetFontFamily))(Families *, UINT32, Family **);
  HRESULT (CALL(FindFamilyName))(Families *, const WCHAR *, UINT32 *, BOOL *);
} *table; };
struct Names { const struct {
  SHARED(Names);
  SKIP(3, 7);
  HRESULT (CALL(GetString))(Names *, UINT32, WCHAR *, UINT32);
} *table; };
// IDWriteFontFallback, which knows a font for every script.
struct Fallback { const struct {
  SHARED(Fallback);
  HRESULT (CALL(MapCharacters))(
    Fallback *, Source *, UINT32, UINT32, Families *, const WCHAR *, UINT32, UINT32, UINT32, UINT32 *, Found **, FLOAT *
  );
} *table; };

// IDWriteTextAnalyzer1, which finds the glyphs of a text.
struct Analyzer { const struct {
  SHARED(Analyzer);
  HRESULT (CALL(AnalyzeScript))(Analyzer *, Source *, UINT32, UINT32, Sink *);
  HRESULT (CALL(AnalyzeBidi))(Analyzer *, Source *, UINT32, UINT32, Sink *);
  SKIP(5, 6);
  HRESULT (CALL(GetGlyphs))(
    Analyzer *, const WCHAR *, UINT32, Letters *, BOOL, BOOL, const Script *, const WCHAR *, void *, const Features **, const UINT32 *,
    UINT32, UINT32, UINT16 *, UINT16 *, UINT16 *, UINT16 *, UINT32 *
  );
  HRESULT (CALL(GetGlyphPlacements))(
    Analyzer *, const WCHAR *, const UINT16 *, UINT16 *, UINT32, const UINT16 *, const UINT16 *, UINT32, Letters *, FLOAT, BOOL, BOOL,
    const Script *, const WCHAR *, const Features **, const UINT32 *, UINT32, FLOAT *, Offset *
  );
  SKIP(9, 13);
  HRESULT (CALL(GetScriptProperties))(Analyzer *, Script, ScriptFacts *);
} *table; };

// IDWriteGlyphRunAnalysis, which draws letters, and IDWriteRenderingParams, which says how sharp somebody wants them.
struct Pixels { const struct {
  SHARED(Pixels);
  HRESULT (CALL(GetAlphaTextureBounds))(Pixels *, int, RECT *);
  HRESULT (CALL(CreateAlphaTexture))(Pixels *, int, const RECT *, BYTE *, UINT32);
} *table; };
struct Sharpness { const struct {
  SHARED(Sharpness);
  FLOAT (CALL(GetGamma))(Sharpness *);
  FLOAT (CALL(GetEnhancedContrast))(Sharpness *);
} *table; };
// IDWriteColorGlyphRunEnumerator: what letters with colors of their own are made of, from the lowest to the highest.
struct Layers { const struct {
  SHARED(Layers);
  HRESULT (CALL(MoveNext))(Layers *, BOOL *);
  HRESULT (CALL(GetCurrentRun))(Layers *, const Layer **);
} *table; };

// IDWriteFactory2. The second way to draw letters is newer, and can also give them without stripes of color.
struct Factory { const struct {
  SHARED(Factory);
  HRESULT (CALL(GetSystemFontCollection))(Factory *, Families **, BOOL);
  SKIP(4, 6);
  HRESULT (CALL(CreateFontFileReference))(Factory *, const WCHAR *, const FILETIME *, File **);
  SKIP(8, 8);
  HRESULT (CALL(CreateFontFace))(Factory *, int, UINT32, File *const *, UINT32, UINT32, IUnknown **);
  HRESULT (CALL(CreateRenderingParams))(Factory *, Sharpness **);
  SKIP(11, 20);
  HRESULT (CALL(CreateTextAnalyzer))(Factory *, IUnknown **);
  SKIP(22, 22);
  HRESULT (CALL(CreateGlyphRunAnalysis))(Factory *, const Run *, FLOAT, const Matrix *, int, int, FLOAT, FLOAT, Pixels **);
  SKIP(24, 25);
  HRESULT (CALL(GetSystemFontFallback))(Factory *, Fallback **);
  SKIP(27, 27);
  HRESULT (CALL(TranslateColorGlyphRun))(Factory *, FLOAT, FLOAT, const Run *, const void *, int, const Matrix *, UINT32, Layers **);
  SKIP(29, 29);
  HRESULT (CALL(CreateGlyphRunAnalysis2))(Factory *, const Run *, const Matrix *, int, int, int, int, FLOAT, FLOAT, Pixels **);
} *table; };

// The next three are for us to fill. IDWriteTextAnalysisSource has a text, IDWriteTextAnalysisSink is told its scripts, and
// IDWriteGeometrySink gets outlines.
struct Source { const struct SourceTable {
  SHARED(Source);
  HRESULT (CALL(GetTextAtPosition))(Source *, UINT32, const WCHAR **, UINT32 *);
  HRESULT (CALL(GetTextBeforePosition))(Source *, UINT32, const WCHAR **, UINT32 *);
  UINT32 (CALL(GetParagraphReadingDirection))(Source *);
  HRESULT (CALL(GetLocaleName))(Source *, UINT32, UINT32 *, const WCHAR **);
  HRESULT (CALL(GetNumberSubstitution))(Source *, UINT32, UINT32 *, void **);
} *table; };
struct Sink { const struct SinkTable {
  SHARED(Sink);
  HRESULT (CALL(SetScriptAnalysis))(Sink *, UINT32, UINT32, const Script *);
  SKIP(4, 4);
  HRESULT (CALL(SetBidiLevel))(Sink *, UINT32, UINT32, UINT8, UINT8);
  SKIP(6, 6);
} *table; };
struct Pen { const struct PenTable {
  SHARED(Pen);
  void (CALL(SetFillMode))(Pen *, int);
  void (CALL(SetSegmentFlags))(Pen *, int);
  void (CALL(BeginFigure))(Pen *, Place, int);
  void (CALL(AddLines))(Pen *, const Place *, UINT32);
  void (CALL(AddBeziers))(Pen *, const Curve *, UINT32);
  void (CALL(EndFigure))(Pen *, int);
  HRESULT (CALL(Close))(Pen *);
} *table; };

HRESULT __stdcall DWriteCreateFactory(int kind, const GUID *interface_id, IUnknown **out);
static const GUID FACTORY_2 = { 0x0439fc60, 0xca44, 0x4994, { 0x8d, 0xee, 0x3a, 0x9a, 0xf7, 0xb7, 0x32, 0xec } };
static const GUID FONT_FACE_5 = { 0x98eff3a5, 0xb667, 0x479a, { 0xb1, 0x45, 0xe2, 0xfa, 0x5b, 0x9f, 0xdc, 0x29 } };
static const GUID TEXT_ANALYZER_1 = { 0x80dad800, 0xe21f, 0x4e83, { 0x96, 0xce, 0xbf, 0xcc, 0xe5, 0x00, 0xdb, 0x7c } };
static const GUID LOCAL_LOADER = { 0xb2d9f3ec, 0xc9fe, 0x4a11, { 0xa2, 0xec, 0xd8, 0x62, 0x08, 0xf7, 0xc0, 0xa2 } };

// What a font or its name has made bold or slanted.
enum { MADE_BOLD = 1, MADE_SLANTED = 2 };
enum { UPRIGHT = 0, SLANTED = 1, ITALIC = 2, NORMAL_WIDTH = 5 };
// The name of a table, a feature or an axis, as DirectWrite wants it.
#define NAME(a, b, c, d) ((uint32_t)(a) | (uint32_t)(b) << 8 | (uint32_t)(c) << 16 | (uint32_t)(d) << 24)
