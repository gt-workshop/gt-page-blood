// Tries `together.patch` without a window: everything is made once, and all of it is there when the call comes back.
#include <sched.h>
#include <stdio.h>
#include "gt_page_together.h"

enum { MOST = 1000 };

static void make(void *of, size_t i) { atomic_fetch_add((atomic_int *)of + i, 1); }

// Goes on once another one is here too, so one thread alone never comes back.
static void meet(void *here, size_t i) {
    (void)i;
    atomic_fetch_add((atomic_int *)here, 1);
    while (atomic_load((atomic_int *)here) < 2) sched_yield();
}

int main(void) {
    const size_t counts[] = {0, 1, 2, 12, MOST};
    for (size_t at = 0; at < sizeof counts / sizeof *counts; at++) {
        static atomic_int made[MOST];
        int wrong = 0;
        for (size_t i = 0; i < MOST; i++) atomic_store(&made[i], 0);
        gt_make_together(make, made, 0, counts[at]);
        for (size_t i = 0; i < MOST; i++) wrong += atomic_load(&made[i]) != (i < counts[at]);
        printf("%zu things: %d wrong\n", counts[at], wrong);
    }
    static atomic_int some[6];
    gt_make_together(make, some, 2, 5);
    printf("from 2 to 5:");
    for (int i = 0; i < 6; i++) printf(" %d", atomic_load(&some[i]));
    atomic_int here = 0;
    gt_make_together(meet, &here, 0, 2);
    printf("\ntwo of them met\n");
    return 0;
}
