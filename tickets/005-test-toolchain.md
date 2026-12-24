# 005 Browser testing toolchain

Status: in progress

Claude's sandbox can't launch Chrome or Firefox, and the npm registry answers 403.

Constraint: everything runs inside the sandbox. No connecting to a browser started outside it.

- [ ] Get a headless browser to start inside the sandbox. Known blocker: Chrome can't create its
      socket directory, probably in the per-user temp dir (`getconf DARWIN_USER_TEMP_DIR`), where
      Xcode tools are also denied writes. More blockers may follow.
- [ ] Move the browser test script into the repo: solve a level, hint, trail, key repeat,
      simulated gamepads, screenshots in landscape and portrait.
- [ ] Record manual test cases, one short list per area (keyboard, gamepad, sound, touch).
- [ ] Later, for 003: Xcode builds.
