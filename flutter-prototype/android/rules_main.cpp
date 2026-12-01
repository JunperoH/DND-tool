#include <cstdio>
#include <cstdlib>
#include <fcntl.h>
#include <string>
#include <sys/file.h>
#include <unistd.h>

// The shared engine retains the desktop line-delimited JSON protocol.
namespace node {
int Start(int argc, char** argv);
}

int main(int argc, char** argv) {
    const char* database = std::getenv("CHARACTERS_DB_PATH");
    if (database == nullptr) return node::Start(argc, argv);

    // Preserve the lock inode so every worker locks the same file. The kernel
    // releases the lock even when Android stops the app without running cleanup.
    const std::string lock_path = std::string(database) + ".lock";
    const int lock_fd = open(lock_path.c_str(), O_RDWR | O_CREAT | O_CLOEXEC, 0600);
    if (lock_fd < 0) {
        std::perror("Open character database lock");
        return 1;
    }
    if (flock(lock_fd, LOCK_EX | LOCK_NB) != 0) {
        std::perror("Lock character database");
        close(lock_fd);
        return 1;
    }
    if (setenv("DND_ANDROID_CHARACTER_LOCK", "flock", 1) != 0) {
        std::perror("Set character database lock marker");
        close(lock_fd);
        return 1;
    }

    const int result = node::Start(argc, argv);
    close(lock_fd);
    return result;
}
