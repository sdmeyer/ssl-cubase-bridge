/* The SSL Bridge app's program: runs Contents/Resources/start.sh and stays until it ends (setup.sh builds it).
   macOS lists an app, and asks for permissions, by its program: a script would be "bash", this is "SSL Bridge". */
#include <errno.h>
#include <limits.h>
#include <signal.h>
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#ifdef __APPLE__
#include <mach-o/dyld.h>
#endif

extern char **environ;
static pid_t child = 0;

static void pass_on(int sig) { if (child > 0) kill(child, sig); }

int main(int argc, char **argv) {
    char asked[PATH_MAX], self[PATH_MAX], script[PATH_MAX + 32];
    snprintf(asked, sizeof asked, "%s", argc > 0 ? argv[0] : "");
#ifdef __APPLE__
    uint32_t size = sizeof asked;
    if (_NSGetExecutablePath(asked, &size) != 0) return 1;
#endif
    if (!realpath(asked, self)) return 1;
    for (int up = 0; up < 2; up++) {                 /* .../Contents/MacOS/SSL Bridge -> .../Contents */
        char *slash = strrchr(self, '/');
        if (!slash) return 1;
        *slash = 0;
    }
    snprintf(script, sizeof script, "%s/Resources/start.sh", self);
    char *run[] = { "/bin/bash", script, NULL };
    signal(SIGTERM, pass_on);
    signal(SIGINT, pass_on);
    signal(SIGHUP, pass_on);
    if (posix_spawn(&child, run[0], NULL, NULL, run, environ) != 0) return 1;
    int how = 0;
    while (waitpid(child, &how, 0) < 0) if (errno != EINTR) return 1;
    return WIFEXITED(how) ? WEXITSTATUS(how) : 1;
}
