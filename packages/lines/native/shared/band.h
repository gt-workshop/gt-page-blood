// The part of an outline that lies in a line which runs below letters, as the tail of a `g` does. Chrome leaves gaps there.
// This gives what Skia finds: see `calculate_path_gap` in SkGlyph.cpp.
typedef struct { double x, y; } BandPoint;

// A line from `over` to `under` below the baseline, and how far an outline goes to the left and to the right in it.
typedef struct { double over, under, left, right; BandPoint start, last; } Band;

// Skia looks at all outlines in this size.
static const double BAND_SIZE = 64;

Band band_of(double over, double under);
// The outline goes on in this way: with a new part, in a line or a curve, whose last point is where it ends, or back to
// where the part began. `n` is 1 for a line, and 2 or 3 for a curve with one or two points that pull it.
void band_move(Band *b, BandPoint to);
void band_line(Band *b, const BandPoint *points, int n);
void band_close(Band *b);
