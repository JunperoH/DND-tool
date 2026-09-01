// tsx currently asks Node for POSIX user information during startup. Node 26
// exposes that path incorrectly on Windows, so keep the test harness compatible
// while the project itself remains pinned to the supported Node 22 LTS line.
if (process.platform === 'win32') {
  process.geteuid = () => 0;
}
