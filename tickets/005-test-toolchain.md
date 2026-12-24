# 005 Browser testing toolchain

Status: in progress

Claude's sandbox can't launch Chrome or Firefox, and the npm registry answers 403.

Constraint: everything runs inside the sandbox. No connecting to a browser started outside it.

- [ ] Get a browser engine to start inside the sandbox. What stops each one now (more may follow):
  - Firefox: `mach-register` denied (`bootstrap_check_in`, error 1100), so no tab process.
  - Chrome: Unix socket `bind()` denied. Needs a short `MAC_CHROMIUM_TMPDIR`. Probably
    `mach-register` next.
  - WebKit (small Swift program with WKWebView): compiles, but its web content process dies.
    Issuing sandbox extensions is denied.
- [ ] Move the browser test script into the repo: solve a level, hint, trail, key repeat,
      simulated gamepads, screenshots in landscape and portrait.
- [ ] Record manual test cases, one short list per area (keyboard, gamepad, sound, touch).
- [ ] Later, for 003: Xcode builds.
