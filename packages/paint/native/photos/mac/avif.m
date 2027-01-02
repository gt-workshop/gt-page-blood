// Reads AVIF pictures with ImageIO, which every Mac has. `system.blood` says what the function gives.
#import <Accelerate/Accelerate.h>
#import <ImageIO/ImageIO.h>

enum { BROKEN = 0, THERE = 1 };

/// Draws a picture whose pixels are packed in a way that `vImage` doesn't know, such as those with 10 bits. They are multiplied
/// by what is seen of them then.
static bool draw(CGImageRef image, CGColorSpaceRef space, const vImage_Buffer *to) {
    CGBitmapInfo info = kCGBitmapByteOrderDefault | (CGBitmapInfo)kCGImageAlphaPremultipliedLast;
    CGContextRef context = CGBitmapContextCreate(to->data, to->width, to->height, 8, to->rowBytes, space, info);
    if (!context) return false;
    CGContextSetBlendMode(context, kCGBlendModeCopy);
    CGContextDrawImage(context, CGRectMake(0, 0, to->width, to->height), image);
    CGContextRelease(context);
    return vImageUnpremultiplyData_RGBA8888(to, to, kvImageNoFlags) == kvImageNoError;
}

/// The pixels as red, green, blue and alpha. With a profile the numbers stay as the file has them, and we follow it ourselves, as
/// for all pictures. Without one, the system knows which colors they are.
static bool write_pixels(CGImageRef image, bool keeps_colors, uint32_t width, uint32_t height, uint8_t *out) {
    CGColorSpaceRef own = CGImageGetColorSpace(image);
    bool stays = keeps_colors && own && CGColorSpaceGetModel(own) == kCGColorSpaceModelRGB;
    CGColorSpaceRef space = stays ? CGColorSpaceRetain(own) : CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    vImage_CGImageFormat format = {
        .bitsPerComponent = 8,
        .bitsPerPixel = 32,
        .colorSpace = space,
        .bitmapInfo = kCGBitmapByteOrderDefault | (CGBitmapInfo)kCGImageAlphaLast,
        .renderingIntent = kCGRenderingIntentDefault,
    };
    const vImage_Buffer to = { .data = out, .height = height, .width = width, .rowBytes = (size_t)width * 4 };
    // It forgets where the pixels go when it can't write them.
    vImage_Buffer own_to = to;
    bool is_there = vImageBuffer_InitWithCGImage(&own_to, &format, NULL, image, kvImageNoAllocate) == kvImageNoError;
    if (!is_there) is_there = draw(image, space, &to);
    CGColorSpaceRelease(space);
    return is_there;
}

uint32_t gt_photos_pixels(
    const uint8_t *file, size_t length, uint32_t width, uint32_t height, uint32_t keeps_colors, uint8_t *out, size_t size
) {
    if ((uint64_t)width * height * 4 != size) return BROKEN;
    uint32_t answer = BROKEN;
    @autoreleasepool {
        NSData *data = [NSData dataWithBytesNoCopy:(void *)file length:length freeWhenDone:NO];
        NSDictionary *how = @{ (id)kCGImageSourceShouldCache: @NO };
        CGImageSourceRef source = CGImageSourceCreateWithData((__bridge CFDataRef)data, (__bridge CFDictionaryRef)how);
        if (!source) return BROKEN;
        size_t first = CGImageSourceGetPrimaryImageIndex(source);
        CGImageRef image = CGImageSourceCreateImageAtIndex(source, first, (__bridge CFDictionaryRef)how);
        bool fits = image && CGImageGetWidth(image) == width && CGImageGetHeight(image) == height;
        if (fits && write_pixels(image, keeps_colors, width, height, out)) answer = THERE;
        CGImageRelease(image);
        CFRelease(source);
    }
    return answer;
}
