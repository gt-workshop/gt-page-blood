// Tries `spare-linux.patch` without a window. Forty threads, one after the other, take memory and give it back, as the driver
// does when it makes its programs for forty windows. Says how many MB more the program has after that. With any word after its
// name it leaves `malloc` as it is.
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include "gt_page_spare.h"

enum { MB = 1 << 20, BLOCKS = 16, WINDOWS = 40 };

static void *filled(size_t size) { return memset(malloc(size), 1, size); }
static void *make_programs(void *nothing) {
    void *blocks[BLOCKS];
    for (int i = 0; i < BLOCKS; i++) blocks[i] = filled(i % 2 ? MB : MB / 2);
    for (int i = 0; i < BLOCKS; i++) free(blocks[i]);
    return nothing;
}
static void *stay(void *all) {
    free(filled(100));
    pthread_barrier_wait(all);
    pause();
    return NULL;
}
static long used(void) {
    long size, here = 0;
    FILE *f = fopen("/proc/self/statm", "r");
    if (!f || fscanf(f, "%ld %ld", &size, &here) != 2) abort();
    fclose(f);
    return here * sysconf(_SC_PAGESIZE) / MB;
}
int main(int count, char **words) {
    (void)words;
    // `malloc` has at most eight stores for each processor. In the app other threads are in all of them.
    unsigned others = 8 * (unsigned)sysconf(_SC_NPROCESSORS_ONLN);
    pthread_t thread;
    pthread_barrier_t all;
    pthread_barrier_init(&all, NULL, others + 1);
    for (unsigned i = 0; i < others; i++) if (pthread_create(&thread, NULL, stay, &all)) abort();
    pthread_barrier_wait(&all);
    // A large window has got another size.
    free(filled(16 * MB));
    if (count == 1) gt_return_blocks(GT_GOOGLE);
    long before = used();
    for (int i = 0; i < WINDOWS; i++) if (pthread_create(&thread, NULL, make_programs, NULL) || pthread_join(thread, NULL)) abort();
    printf("%ld\n", used() - before);
    return 0;
}
