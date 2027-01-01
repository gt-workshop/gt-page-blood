#include <fcntl.h>
#include <pthread.h>
#include <signal.h>
#include <spawn.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>

extern char **environ;

// It may run as long as the browser does, and then somebody has to notice that it has ended.
static void *wait_for(void *pid) {
  waitpid((pid_t)(intptr_t)pid, NULL, 0);
  return NULL;
}

// Opens an address in the program that the person has chosen for its kind. Every desktop has `xdg-open` for that, which
// gets the address as it is, without a shell in between. Returns 0, or the system's error.
int32_t gt_open_page(const uint8_t *address, size_t size) {
  char *url = strndup((const char *)address, size);
  char *command[] = { "xdg-open", url, NULL };
  posix_spawn_file_actions_t files;
  posix_spawn_file_actions_init(&files);
  for (int fd = 0; fd < 3; fd++) posix_spawn_file_actions_addopen(&files, fd, "/dev/null", O_RDWR, 0);
  // It has nothing to do with our signals, nor with a terminal that the app was started from.
  posix_spawnattr_t ways;
  posix_spawnattr_init(&ways);
  sigset_t none, usual;
  sigemptyset(&none);
  sigfillset(&usual);
  posix_spawnattr_setsigmask(&ways, &none);
  posix_spawnattr_setsigdefault(&ways, &usual);
  posix_spawnattr_setflags(&ways, POSIX_SPAWN_SETPGROUP | POSIX_SPAWN_SETSIGMASK | POSIX_SPAWN_SETSIGDEF);
  pid_t pid = 0;
  int code = posix_spawnp(&pid, command[0], &files, &ways, command, environ);
  pthread_t thread;
  if (!code && !pthread_create(&thread, NULL, wait_for, (void *)(intptr_t)pid)) pthread_detach(thread);
  posix_spawnattr_destroy(&ways);
  posix_spawn_file_actions_destroy(&files);
  free(url);
  return code;
}
