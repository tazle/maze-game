// Lets Chromium's headless shell start inside srt (sandbox-runtime issue 835).
// Chromium aborts if it can't read kern.hv_vmm_present, which srt denies. When that read
// fails with EPERM, answer 0 ("not a virtual machine"). Every other sysctl is untouched.
#include <errno.h>
#include <string.h>
#include <sys/sysctl.h>

static int shim_sysctlbyname(const char *name, void *old, size_t *oldlen, void *new, size_t newlen) {
  int result = sysctlbyname(name, old, oldlen, new, newlen);
  if (result == 0 || errno != EPERM || new || strcmp(name, "kern.hv_vmm_present") != 0) return result;
  if (oldlen) {
    if (old && *oldlen < sizeof(int)) return result;
    if (old) memset(old, 0, sizeof(int));
    *oldlen = sizeof(int);
  }
  errno = 0;
  return 0;
}

__attribute__((used, section("__DATA,__interpose"))) static struct {
  const void *replacement;
  const void *original;
} interpose = {(const void *)shim_sysctlbyname, (const void *)sysctlbyname};
