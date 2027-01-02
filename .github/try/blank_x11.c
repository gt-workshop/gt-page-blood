// blank_x11 PICTURE|- PROGRAM ARGUMENTS..: starts a program under X11 and says after how many milliseconds its window is there, after how many
// there is something in it, which color it has until then, and whether it gets empty again in the second after that.
#include <X11/Xlib.h>
#include <X11/Xutil.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
static double at(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e3 + t.tv_nsec / 1e6; }
static int quiet(Display *d, XErrorEvent *e) { (void)d; (void)e; return 0; }
// The innermost window with a name that is on the screen and large.
static Window find(Display *d, Window in, int *w, int *h) {
    Window root, parent, *all = NULL, found = 0; unsigned n = 0;
    if (!XQueryTree(d, in, &root, &parent, &all, &n)) return 0;
    for (unsigned i = 0; i < n && !found; i++) {
        XWindowAttributes a; char *name = NULL;
        if (!XGetWindowAttributes(d, all[i], &a) || a.map_state != IsViewable || a.width < 600) continue;
        found = find(d, all[i], w, h);
        if (!found && XFetchName(d, all[i], &name) && name) { if (strstr(name, "Page") || strstr(name, "Untitled")) { found = all[i]; *w = a.width; *h = a.height; } XFree(name); }
    }
    if (all) XFree(all);
    return found;
}
static int colors(Display *d, Window win, int w, int h, unsigned long *first) {
    unsigned long seen[8]; int n = 0;
    XImage *m = XGetImage(d, win, 0, 0, w < 400 ? w : 400, h < 400 ? h : 400, AllPlanes, ZPixmap);
    if (!m) return -1;
    for (int y = 0; y < m->height; y += 3) for (int x = 0; x < m->width; x += 3) {
        unsigned long c = XGetPixel(m, x, y) & 0xffffff; int k = 0;
        while (k < n && seen[k] != c) k++;
        if (k == n && n < 8) seen[n++] = c;
    }
    *first = seen[0]; XDestroyImage(m); return n;
}
int main(int argc, char **argv) {
    Display *d = XOpenDisplay(NULL); if (!d || argc < 3) return 2;
    XSetErrorHandler(quiet);
    double began = at(); pid_t pid = fork();
    if (!pid) { execv(argv[2], argv + 2); _exit(9); }
    Window win = 0; int w = 0, h = 0; double there = 0, full = 0; unsigned long blank = 0; int looks = 0, again = 0;
    while (at() < began + 20000 && !full) {
        if (!win) { win = find(d, DefaultRootWindow(d), &w, &h); if (!win) { usleep(300); continue; } there = at() - began; }
        unsigned long c = 0; int n = colors(d, win, w, h, &c); looks++;
        if (n >= 4) full = at() - began; else if (n > 0) blank = c;
        if (n < 0) win = 0;
    }
    for (double end = at() + 1000; full && at() < end; usleep(2000)) { unsigned long c; int n = colors(d, win, w, h, &c); if (n >= 0 && n < 4) again++; }
    printf("window %.0f content %.0f empty for %.0f ms (#%06lx, looked %d times), empty again %d times\n", there, full, full - there, blank, looks, again);
    fflush(stdout);
    if (strcmp(argv[1], "-")) { char c[900]; snprintf(c, sizeof c, "scrot -o '%s'", argv[1]); if (system(c)) puts("no picture"); }
    kill(pid, SIGTERM); int s; for (int i = 0; i < 40 && !waitpid(pid, &s, WNOHANG); i++) usleep(100000);
    kill(pid, SIGKILL); return 0;
}
