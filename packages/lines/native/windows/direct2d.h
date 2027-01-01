// Direct2D in C, which paints letters that have colors of their own. As in dwrite.h, every function that we call is at its place
// in the table of its interface: d2d1.h and d2d1_3.h of the SDK have them in this order.
#pragma once
#include "dwrite.h"

// What a canvas is like: how it is drawn, the kind of its pixels, how many of them an inch has, and what it is for.
typedef struct { int drawn, pixels, solidity; float across, down; int use, level; } Canvases;

typedef struct Ink Ink;
typedef struct Outline Outline;
typedef struct Canvas Canvas;
typedef struct NewerCanvas NewerCanvas;
typedef struct Painter Painter;

// ID2D1SolidColorBrush.
struct Ink { const struct { SHARED(Ink); } *table; };
// ID2D1PathGeometry.
struct Outline { const struct {
  SHARED(Outline);
  SKIP(3, 16);
  HRESULT (CALL(Open))(Outline *, Pen **);
} *table; };

// ID2D1DCRenderTarget, which draws on a picture that Windows itself can read.
struct Canvas { const struct {
  SHARED(Canvas);
  SKIP(3, 7);
  HRESULT (CALL(CreateSolidColorBrush))(Canvas *, const Color *, const void *, Ink **);
  SKIP(9, 22);
  void (CALL(FillGeometry))(Canvas *, Outline *, Ink *, Ink *);
  SKIP(24, 29);
  void (CALL(SetTransform))(Canvas *, const Matrix *);
  SKIP(31, 46);
  void (CALL(Clear))(Canvas *, const Color *);
  void (CALL(BeginDraw))(Canvas *);
  HRESULT (CALL(EndDraw))(Canvas *, UINT64 *, UINT64 *);
  SKIP(50, 56);
  HRESULT (CALL(BindDC))(Canvas *, HDC, const RECT *);
} *table; };
// ID2D1DeviceContext7, which the same object also is since Windows 11 24H2.
struct NewerCanvas { const struct {
  SHARED(NewerCanvas);
  SKIP(3, 121);
  void (CALL(DrawGlyphRunWithColorSupport))(NewerCanvas *, Place, const Run *, const void *, Ink *, void *, UINT32, int, int);
} *table; };

// ID2D1Factory.
struct Painter { const struct {
  SHARED(Painter);
  SKIP(3, 9);
  HRESULT (CALL(CreatePathGeometry))(Painter *, Outline **);
  SKIP(11, 15);
  HRESULT (CALL(CreateDCRenderTarget))(Painter *, const Canvases *, Canvas **);
} *table; };

typedef HRESULT (CALL(CreatePainter))(int kind, const GUID *interface_id, const void *options, void **out);
static const GUID PAINTER = { 0x06152247, 0x6f50, 0x465a, { 0x92, 0x45, 0x11, 0x8b, 0xfd, 0x3b, 0x60, 0x07 } };
static const GUID NEWER_CANVAS = { 0xec891cf7, 0x9b69, 0x4851, { 0x9d, 0xef, 0x4e, 0x09, 0x15, 0x77, 0x1e, 0x62 } };
