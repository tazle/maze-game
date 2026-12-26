# 005 Browser testing toolchain

Status: done

`npm run test:browser` plays the built game in headless Chromium inside the srt sandbox.
Screenshots go to `.tmp/shots/`. Manual cases are in `test/MANUAL.md`.

Constraint: everything runs inside the sandbox. No connecting to a browser started outside it.

What it takes under srt 0.0.67:

- Playwright's `chromium-headless-shell` in `.browsers/` (command in `test/browser/driver.js`).
  Installed Chrome doesn't work: its signing blocks the shim below.
- srt setting `allowUnixSockets: ["./.tmp"]`, and `MAC_CHROMIUM_TMPDIR` pointing there.
- `tools/vmm-shim.c`: answers the `kern.hv_vmm_present` query that srt denies
  (sandbox-runtime issue 835).
- `--single-process`: srt denies the Mach registration that child processes need.

Not covered: Firefox (needs Mach registration) and WebKit (web content process dies). Safari
behaviour needs manual testing. Xcode builds belong to 003.
