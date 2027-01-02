// Reads AVIF pictures with WIC, if Windows has the extensions for HEIF and AV1 from its Store. Windows 11 mostly does.
// `system.blood` says what the function gives.
#define COBJMACROS
#include <windows.h>
#include <wincodec.h>
#include <stdint.h>

enum { BROKEN = 0, THERE = 1, UNKNOWN = 2 };

static uint32_t write_pixels(IWICImagingFactory *factory, IWICBitmapDecoder *decoder, uint32_t width, uint32_t height, uint8_t *out) {
    IWICBitmapFrameDecode *frame = NULL;
    IWICFormatConverter *converter = NULL;
    UINT own_width = 0, own_height = 0;
    HRESULT done = IWICBitmapDecoder_GetFrame(decoder, 0, &frame);
    if (SUCCEEDED(done)) done = IWICBitmapFrameDecode_GetSize(frame, &own_width, &own_height);
    if (SUCCEEDED(done) && (own_width != width || own_height != height)) done = WINCODEC_ERR_BADIMAGE;
    if (SUCCEEDED(done)) done = IWICImagingFactory_CreateFormatConverter(factory, &converter);
    if (SUCCEEDED(done))
        done = IWICFormatConverter_Initialize(
            converter, (IWICBitmapSource *)frame, &GUID_WICPixelFormat32bppRGBA, WICBitmapDitherTypeNone, NULL, 0, WICBitmapPaletteTypeCustom
        );
    if (SUCCEEDED(done)) done = IWICFormatConverter_CopyPixels(converter, NULL, width * 4, width * height * 4, out);
    if (converter) IWICFormatConverter_Release(converter);
    if (frame) IWICBitmapFrameDecode_Release(frame);
    return SUCCEEDED(done) ? THERE : BROKEN;
}

/// Windows knows the boxes of such a file with one extension, and what is in them with another one. Without both it makes no
/// decoder. It makes none for some broken files either, and `system.blood` finds out which of the two it is.
static uint32_t read_with(IWICImagingFactory *factory, const uint8_t *file, DWORD length, uint32_t width, uint32_t height, uint8_t *out) {
    IWICStream *stream = NULL;
    IWICBitmapDecoder *decoder = NULL;
    uint32_t answer = BROKEN;
    if (SUCCEEDED(IWICImagingFactory_CreateStream(factory, &stream)) &&
        SUCCEEDED(IWICStream_InitializeFromMemory(stream, (BYTE *)file, length))) {
        IStream *from = (IStream *)stream;
        HRESULT made = IWICImagingFactory_CreateDecoderFromStream(factory, from, NULL, WICDecodeMetadataCacheOnDemand, &decoder);
        answer = SUCCEEDED(made) ? write_pixels(factory, decoder, width, height, out) : UNKNOWN;
    }
    if (decoder) IWICBitmapDecoder_Release(decoder);
    if (stream) IWICStream_Release(stream);
    return answer;
}

uint32_t gt_photos_pixels(
    const uint8_t *file, size_t length, uint32_t width, uint32_t height, uint32_t keeps_colors, uint8_t *out, size_t size
) {
    // It never changes the colors.
    (void)keeps_colors;
    if ((uint64_t)width * height * 4 != size || size > UINT32_MAX || length > UINT32_MAX) return BROKEN;
    HRESULT began = CoInitializeEx(NULL, COINIT_MULTITHREADED);
    IWICImagingFactory *factory = NULL;
    CoCreateInstance(&CLSID_WICImagingFactory, NULL, CLSCTX_INPROC_SERVER, &IID_IWICImagingFactory, (void **)&factory);
    uint32_t answer = factory ? read_with(factory, file, (DWORD)length, width, height, out) : UNKNOWN;
    if (factory) IWICImagingFactory_Release(factory);
    if (SUCCEEDED(began)) CoUninitialize();
    return answer;
}
