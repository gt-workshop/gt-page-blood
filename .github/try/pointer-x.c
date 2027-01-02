// What the pointer looks like now on a display with X11: pointer-x FILE.pam
#include <stdint.h>
#include <stdio.h>
#include <X11/Xlib.h>
#include <X11/extensions/Xfixes.h>
int main(int count, char **words) {
    Display *display = XOpenDisplay(NULL);
    int event, error;
    if (!display || !XFixesQueryExtension(display, &event, &error)) return printf("can't be asked\n"), 1;
    XFixesCursorImage *c = XFixesGetCursorImage(display);
    if (!c) return printf("can't be asked\n"), 1;
    uint64_t hash = 1469598103934665603u;
    int seen = 0;
    FILE *file = count > 1 ? fopen(words[1], "wb") : NULL;
    if (file) fprintf(file, "P7\nWIDTH %d\nHEIGHT %d\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n", c->width, c->height);
    for (int i = 0; i < c->width * c->height; i++) {
        uint32_t p = (uint32_t)c->pixels[i];
        seen += p >> 24 != 0;
        for (int n = 0; n < 4; n++) hash = (hash ^ (p >> (8 * n) & 255)) * 1099511628211u;
        if (file) { fputc(p >> 16 & 255, file); fputc(p >> 8 & 255, file); fputc(p & 255, file); fputc(p >> 24, file); }
    }
    if (file) fclose(file);
    if (!seen) printf("none (%dx%d, \"%s\")\n", c->width, c->height, c->name ? c->name : "");
    else printf("\"%s\" %dx%d points at %d,%d %010llx\n", c->name ? c->name : "", c->width, c->height, c->xhot, c->yhot, (unsigned long long)hash & 0xffffffffffull);
    return 0;
}
