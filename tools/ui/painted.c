// Tries gt_page_painted.h of pictures-painted-linux.patch without a window, with the font for emoji that it gets. Says of some
// letters whether they have colors.
#include <hb-ft.h>
#include <stdio.h>
#include "gt_page_painted.h"

int main(int count, char **words) {
    FT_Library library;
    FT_Face letters;
    if (count != 2 || !FcInit() || FT_Init_FreeType(&library) || FT_New_Face(library, words[1], 0, &letters) || FT_Set_Char_Size(letters, 0, 16 * 64, 72, 72)) return 1;
    hb_face_t *tables = hb_ft_face_create_referenced(letters);
    static const FT_ULong all[] = { 0x1F600, 0x2764, 0x1F308, ' ' };
    for (size_t i = 0; i < sizeof all / sizeof all[0]; i++) {
        FT_UInt glyph = FT_Get_Char_Index(letters, all[i]);
        printf("%lX:", all[i]);
        if (!gt_is_drawing(letters, tables, glyph)) { puts(" left alone"); continue; }
        Picture p = gt_is_painted(letters, tables, glyph) ? gt_paint(words[1], 0, 16, false, glyph) : gt_draw_picture(letters, 1, false, glyph, 0);
        bool has_colors = false;
        for (int at = 0; p.pixels && at < p.width * p.height; at++) has_colors |= (p.pixels[at] >> 16 & 255u) > (p.pixels[at] & 255u) + 99u;
        free(p.pixels);
        puts(has_colors ? " in color" : " black");
    }
    hb_face_destroy(tables);
    FT_Done_Face(letters);
    FT_Done_FreeType(library);
    return 0;
}
