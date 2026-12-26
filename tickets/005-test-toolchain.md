# 005 Browser testing toolchain

Status: in progress

Claude's sandbox can't launch Chrome or Firefox, and the npm registry answers 403.

Constraint: everything runs inside the sandbox. No connecting to a browser started outside it.

- [ ] Get a browser engine to start inside the sandbox. What stops each one now (more may follow):
  - Firefox: `mach-register` denied (`bootstrap_check_in`, error 1100), so no tab process.
  - Chrome: gets past the socket error with srt `allowUnixSockets: ["./.tmp"]` and
    `MAC_CHROMIUM_TMPDIR=$PWD/.tmp`. Then crashes at `base/mac/mac_util.mm:379`, "Operation not
    permitted", also with `--single-process`. srt has no setting for sysctls or `mach-register`.
  - WebKit (small Swift program with WKWebView): compiles, but its web content process dies.
    Issuing sandbox extensions is denied.
- [ ] Move the browser test script into the repo: solve a level, hint, trail, key repeat,
      simulated gamepads, screenshots in landscape and portrait.
- [ ] Record manual test cases, one short list per area (keyboard, gamepad, sound, touch).
- [ ] Later, for 003: Xcode builds.
