// Whether this Mac has a connection.
#import <Network/Network.h>
#include <stdatomic.h>
#include <stdbool.h>

void gt_app_wake(void);

static atomic_bool is_online = true;

// The first time, it begins to listen to the system. Until that has said something, there is one.
bool gt_app_is_online(void) {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        nw_path_monitor_t monitor = nw_path_monitor_create();
        nw_path_monitor_set_queue(monitor, dispatch_get_global_queue(QOS_CLASS_UTILITY, 0));
        nw_path_monitor_set_update_handler(monitor, ^(nw_path_t path) {
            bool is_there = nw_path_get_status(path) == nw_path_status_satisfied;
            if (atomic_exchange(&is_online, is_there) != is_there) gt_app_wake();
        });
        nw_path_monitor_start(monitor);
    });
    return atomic_load(&is_online);
}
