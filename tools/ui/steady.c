// Tries gt_page_ways.h of `steady-linux.patch` without a window. What is drawn in the plain way has to be what the shaders make
// of it, and every pixel has to be drawn once. So this works out for each pixel of many things what `quad_fs`, `image_fs` and
// `clip_coverage` in shaders.wgsl.inc do there.
#include <stdio.h>
#include "gt_page_ways.h"

enum { WIDTH = 320, HEIGHT = 240 };
typedef struct { float x, y; } Point;

static uint32_t seed = 1;
static float any(float from, float to) { // In steps of a quarter, as most things are placed.
    seed = seed * 1664525u + 1013904223u;
    return roundf((from + (to - from) * (float)(seed >> 8) / (float)(1 << 24)) * 4) / 4;
}
static void put_half(void *numbers, int i, float value) {
    int exponent;
    float part = frexpf(value, &exponent);
    uint16_t bits = value > 0 ? (uint16_t)((exponent + 14) << 10 | ((int)(part * 2048) - 1024)) : 0;
    memcpy((uint8_t *)numbers + i * 2, &bits, sizeof(bits));
}

// How far a place is outside of a rectangle, whose corners are round from the top left one on.
static float outside(const float r[4], const float radii[4], Point at) {
    float x = at.x - r[0] - r[2] / 2, y = at.y - r[1] - r[3] / 2;
    float radius = fminf(y > 0 ? x > 0 ? radii[2] : radii[3] : x > 0 ? radii[1] : radii[0], fminf(r[2], r[3]) / 2);
    float over_x = fabsf(x) - r[2] / 2 + radius, over_y = fabsf(y) - r[3] / 2 + radius;
    return hypotf(fmaxf(over_x, 0), fmaxf(over_y, 0)) + fminf(fmaxf(over_x, over_y), 0) - radius;
}
static bool is_in(const float r[4], Point at) { return at.x >= r[0] && at.y >= r[1] && at.x < r[0] + r[2] && at.y < r[1] + r[3]; }
// Whether all of the pixel there is covered. Without a round corner, its middle says so.
static bool is_covered(const float r[4], const float radii[4], float line, Point at, float scale) {
    bool is_straight = !radii[0] && !radii[1] && !radii[2] && !radii[3] && !line;
    return is_straight ? is_in(r, at) : 0.5f - (outside(r, radii, at) + line) * scale > 0.999f;
}

typedef struct { float rect[4], radii[4], line, clip[4], clip_radii[4]; bool is_image, has_clip; } Thing;
typedef struct { int wrong, twice, never, missed, plain, in_parts, whole; } Found;

// Whether the shaders give this pixel nothing but the color of the thing.
static bool is_bare_at(const Thing *t, Point at, float scale) {
    return (!t->has_clip || is_covered(t->clip, t->clip_radii, 0, at, scale)) && is_covered(t->rect, t->radii, t->line, at, scale);
}
static bool has(GtPart p, uint32_t x, uint32_t y) { return x >= p.x0 && x < p.x1 && y >= p.y0 && y < p.y1; }

static void try_it(const Thing *t, GtPart part, float scale, Found *found) {
    ClipRect clip = { 0 };
    QuadInst q = { 0 };
    ImageInst m = { 0 };
    for (int i = 0; i < 4; i++) {
        clip.rect[i] = t->clip[i], clip.radii[i] = t->clip_radii[i], q.rect[i] = m.rect[i] = t->rect[i];
        put_half(&q.radii, i, t->radii[i]);
    }
    put_half(&q.border, 0, t->line);
    q.flags = m.flags = t->has_clip ? UI_FLAG_CLIP_INDEX : 0;
    GtNow now = { .clips = &clip, .clip_count = 1, .part = part, .x = scale, .y = scale, .in_parts = true };
    GtPart between = { 0 }, around[4] = { part };
    bool is_near = t->is_image ? gt_is_near_image(&now, &m) : gt_is_near_quad(&now, &q);
    GtWay way = t->is_image ? gt_way_of_image(&now, &m, &between) : gt_way_of_quad(&now, &q, &between);
    if (way == GT_IN_PARTS) gt_around(part, between, around), found->in_parts++;
    for (uint32_t y = part.y0; y < part.y1; y++) for (uint32_t x = part.x0; x < part.x1; x++) {
        Point at = { ((float)x + 0.5f) / scale, ((float)y + 0.5f) / scale };
        bool is_plain = way == GT_PLAIN || (way == GT_IN_PARTS && has(between, x, y));
        int times = is_plain;
        if (way != GT_PLAIN) for (int i = 0; i < 4; i++) times += has(around[i], x, y);
        found->never += !times, found->twice += times > 1;
        bool is_seen = is_in(t->rect, at) && (!t->has_clip || is_in(t->clip, at));
        if (!is_seen) continue;
        found->missed += !is_near;
        found->wrong += is_plain && !is_bare_at(t, at, scale);
        if (is_plain) found->plain++; else found->whole++;
    }
}

static Thing something(void) {
    Thing t = {
        .rect = { any(-40, 200), any(-40, 160), any(1, 300), any(1, 240) }, .is_image = any(0, 1) > 0.5f,
        .clip = { any(-20, 120), any(-20, 90), any(1, 300), any(1, 240) }, .has_clip = any(0, 1) > 0.25f,
    };
    bool is_round = any(0, 1) > 0.25f, is_cut_round = any(0, 1) > 0.25f;
    for (int i = 0; i < 4; i++) {
        t.radii[i] = is_round && !t.is_image ? any(0, 24) : 0;
        t.clip_radii[i] = is_cut_round ? any(0, 24) : 0;
    }
    t.line = t.is_image ? 0 : fmaxf(any(-3, 3), 0);
    return t;
}

static void say(const char *what, Thing t, float scale) {
    Found f = { 0 };
    try_it(&t, (GtPart){ 0, 0, WIDTH, HEIGHT }, scale, &f);
    printf("%s: %d%% drawn the plain way\n", what, (int)lroundf(100.0f * (float)f.plain / (float)(f.plain + f.whole)));
}

// The small shader for edges may only get what it knows.
static void say_shader(const char *what, float radius, float soft, uint32_t kind, uint32_t flags) {
    static const char *const names[] = { [GT_EDGES] = "round corners and lines", [GT_SHADOW] = "shadows too", [GT_ANYTHING] = "everything" };
    QuadInst q = { .kind = kind, .flags = flags };
    for (int i = 0; i < 4; i++) put_half(&q.radii, i, radius);
    put_half(&q.shadow, 0, soft), put_half(&q.shadow, 3, 0.25f);
    printf("%s needs a shader that knows %s\n", what, names[gt_shader_of(&q)]);
}

// The same for a letter in an atlas of 2048 texels. The first clip has round corners, and the second none.
static void say_letter(const char *what, float x, float width, uint32_t clip_ix) {
    enum { ATLAS = 2048 };
    ClipRect clips[2] = { { .rect = { 0, 0, 100, 100 }, .radii = { 8, 8, 8, 8 } }, { .rect = { 0, 0, 100, 100 } } };
    GtNow now = { .clips = clips, .clip_count = 2 };
    GlyphInst l = { .pos = { x, 20 }, .clip_ix = clip_ix };
    put_half(&l.size, 0, width), put_half(&l.size, 1, 16);
    put_half(&l.uv_size, 0, 11.0f / ATLAS), put_half(&l.uv_size, 1, 16.0f / ATLAS);
    printf("%s is %s\n", what, gt_is_still(&now, &l, ATLAS) ? "still" : "not still");
}

int main(void) {
    Found f = { 0 };
    const float scales[] = { 1, 1.25f, 1.5f, 2 };
    for (int i = 0; i < 4000; i++) {
        uint32_t x = (uint32_t)any(0, WIDTH - 1), y = (uint32_t)any(0, HEIGHT - 1);
        GtPart part = i % 2 ? (GtPart){ 0, 0, WIDTH, HEIGHT } : (GtPart){ x, y, (uint32_t)any((float)x + 1, WIDTH), (uint32_t)any((float)y + 1, HEIGHT) };
        Thing t = something();
        try_it(&t, part, scales[i % 4], &f);
    }
    printf("%d pixels wrong, %d drawn twice, %d never, %d left out\n", f.wrong, f.twice, f.never, f.missed);
    printf("in parts: %s\n", f.in_parts > 500 && f.plain > f.whole ? "most of what is large" : "too seldom");
    say("a film in a box with round corners", (Thing){ .rect = { 20, 20, 280, 158 }, .is_image = true, .has_clip = true, .clip = { 20, 20, 280, 158 }, .clip_radii = { 8, 8, 8, 8 } }, 1);
    say("a card with a line", (Thing){ .rect = { 20, 20, 280, 158 }, .radii = { 12, 12, 12, 12 }, .line = 1 }, 1);
    say("a button", (Thing){ .rect = { 20, 20, 80, 30 }, .radii = { 6, 6, 6, 6 } }, 1);
    say("a stripe", (Thing){ .rect = { 0, 20, 300, 2 } }, 1);
    say_shader("a button", 6, 0, 0, 0);
    say_shader("a menu", 8, 24, 0, 0);
    say_shader("a shadow with straight corners", 0, 24, 0, 0);
    say_shader("a glow", 6, 0, 4, 0);
    say_shader("a corner as Apple draws it", 6, 0, 0, 1);
    say_letter("a letter", 10, 11, 0xFFFF);
    say_letter("one that a straight edge cuts", 10, 11, 1);
    say_letter("one that a round corner cuts", 10, 11, 0);
    say_letter("one that fades out", 10, 11, 0xFFFF | 64u << 16);
    say_letter("an emoji", 10, 11, 0xFFFF | 3u << 30);
    say_letter("one between two pixels", 10.5f, 11, 0xFFFF);
    say_letter("one that is shown larger", 10, 12, 0xFFFF);
}
