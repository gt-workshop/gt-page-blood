// Starts a program and says after how many milliseconds it has a window on the screen. Then it takes two pictures of the screen and
// ends the program.   watch PICTURES|- PROGRAM ARGUMENTS..
#import <Cocoa/Cocoa.h>
#include <signal.h>
#include <spawn.h>
#include <stdio.h>
#include <sys/wait.h>
#include <time.h>
extern char **environ;
static double at(void) { return (double)clock_gettime_nsec_np(CLOCK_MONOTONIC) / 1e6; }
// The names of all windows of the program that the screen shows now, or nothing.
static NSDictionary *window_of(pid_t pid) {
    NSArray *all = CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, kCGNullWindowID));
    for (NSDictionary *one in all) {
        NSDictionary *bounds = one[(id)kCGWindowBounds];
        if ([one[(id)kCGWindowOwnerPID] intValue] == pid && [one[(id)kCGWindowLayer] intValue] == 0 && [one[(id)kCGWindowAlpha] doubleValue] > 0
            && [bounds[@"Width"] doubleValue] > 300) return one;
    }
    return nil;
}
static void look(const char *folder, const char *name) {
    char command[1024];
    snprintf(command, sizeof command, "screencapture -x -t jpg '%s-%s.jpg' 2>/dev/null", folder, name);
    system(command);
}
int main(int argc, char **argv) {
    if (argc < 3) return 2;
    @autoreleasepool {
        window_of(getpid());
        double began = at();
        pid_t pid;
        if (posix_spawn(&pid, argv[2], NULL, NULL, argv + 2, environ)) return 3;
        NSDictionary *found = nil;
        while (!found && at() < began + 20000) {
            @autoreleasepool { found = window_of(pid); }
            if (!found) usleep(300);
        }
        double took = at() - began;
        if (strcmp(argv[1], "-")) {
            look(argv[1], "first");
            if (strstr(argv[1], "-0")) { usleep(1000000); look(argv[1], "later"); } else usleep(400000);
        } else usleep(700000);
        printf("%.1f\n", found ? took : -1.0);
        kill(pid, SIGTERM);
        int status;
        for (int i = 0; i < 50 && !waitpid(pid, &status, WNOHANG); i++) usleep(100000);
        kill(pid, SIGKILL);
    }
    return 0;
}
