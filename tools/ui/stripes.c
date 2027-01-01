// Tries gt_page_stripes.h of stripes-linux.patch without a window: who decides about the stripes of the pixels, and what a letter
// looks like with them.
#include "gt_page_stripes.h"
#include <stdio.h>

static const char *const NAMES[] = { "none", "rgb", "bgr", "vrgb", "vbgr" };

// Asks a fontconfig that only knows this.
static void ask(const char *who, const char *edits, GtStripes desktop) {
    char rules[1024];
    snprintf(rules, sizeof(rules), "<?xml version=\"1.0\"?><fontconfig>%s</fontconfig>", edits);
    FcConfig *config = FcConfigCreate();
    FcConfigParseAndLoadFromMemory(config, (const FcChar8 *)rules, FcTrue);
    printf("%s: %s\n", who, NAMES[gt_ask_for_stripes(config, desktop)]);
    FcConfigDestroy(config);
}

// A letter that fills one pixel. Around it are those that it is spread to.
static void draw(FT_Library library, GtStripes stripes, const uint8_t color[4]) {
    FT_Vector corners[4] = { { 64, 64 }, { 64, 128 }, { 128, 128 }, { 128, 64 } };
    unsigned char tags[4] = { 1, 1, 1, 1 };
    unsigned short ends[1] = { 3 };
    FT_GlyphSlotRec slot = { .library = library, .outline = { .n_contours = 1, .n_points = 4, .points = corners, .tags = tags, .contours = ends } };
    FT_Bitmap room = { 0 };
    GtStrengths strengths;
    gt_make_strengths(&strengths);
    if (gt_draw_stripes(&slot, stripes, gt_shade(color), &strengths, &room)) { puts("no letter"); return; }
    printf("%s from %d, %d:", NAMES[stripes], slot.bitmap_left, slot.bitmap_top);
    for (uint32_t y = 0; y < slot.bitmap.rows; y++) {
        for (uint32_t x = 0; x < slot.bitmap.width; x++) printf("%s%d", x % 3 ? " " : x ? ", " : y ? " / " : " ", slot.bitmap.buffer[y * (uint32_t)slot.bitmap.pitch + x]);
    }
    puts("");
    free(room.buffer);
}

int main(void) {
#define RULE(name, mode, value) "<match target=\"pattern\"><edit name=\"" name "\" mode=\"" mode "\">" value "</edit></match>"
    ask("Ubuntu", RULE("rgba", "append", "<const>rgb</const>"), GT_NO_STRIPES);
    ask("blue comes first", RULE("rgba", "assign", "<const>bgr</const>"), GT_RGB);
    ask("on its side", RULE("rgba", "assign", "<const>vrgb</const>"), GT_NO_STRIPES);
    ask("on its other side", RULE("rgba", "assign", "<const>vbgr</const>"), GT_NO_STRIPES);
    ask("somebody wants none", RULE("rgba", "assign", "<const>none</const>"), GT_RGB);
    ask("hard edges", RULE("rgba", "assign", "<const>rgb</const>") RULE("antialias", "assign", "<bool>false</bool>"), GT_RGB);
    ask("Debian and Fedora", "", GT_NO_STRIPES);
    ask("only the desktop asks", "", GT_BGR);
    static const char *const words[] = { "rgb", "bgr\n", "vrgb", "vbgr", "none", "rgba", "" };
    fputs("what desktops call them:", stdout);
    for (int i = 0; i < 7; i++) printf(" %s", NAMES[gt_stripes_named(words[i])]);
    puts("");
    FT_Library library;
    if (FT_Init_FreeType(&library)) return 1;
    for (GtStripes stripes = GT_RGB; stripes <= GT_VBGR; stripes++) draw(library, stripes, (uint8_t[4]){ 255, 255, 255, 255 });
    draw(library, GT_RGB, (uint8_t[4]){ 0, 0, 0, 255 });
    draw(library, GT_RGB, (uint8_t[4]){ 0, 0, 255, 255 });
    FT_Done_FreeType(library);
    return 0;
}
