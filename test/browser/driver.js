// Minimal headless Chromium driver over the DevTools protocol, no dependencies.
// Setup, once: PLAYWRIGHT_BROWSERS_PATH="$PWD/.browsers" npx playwright install chromium-headless-shell
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const TMP = path.join(ROOT, '.tmp'); // srt must allow Unix sockets here
const SHOTS = path.join(TMP, 'shots');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findBrowser() {
  const dir = path.join(ROOT, '.browsers');
  const file = fs.existsSync(dir)
    && fs.readdirSync(dir, { recursive: true }).find((f) => path.basename(f) === 'chrome-headless-shell');
  if (!file) throw new Error('No headless shell in .browsers/, see the setup command in driver.js');
  return path.join(dir, file);
}

// See tools/vmm-shim.c. Harmless outside the sandbox.
function buildShim() {
  const shim = path.join(TMP, 'vmm-shim.dylib');
  if (fs.existsSync(shim)) return shim;
  const partial = `${shim}.${process.pid}`; // test files run in parallel
  const dev = '/Applications/Xcode.app/Contents/Developer';
  execFileSync(`${dev}/Toolchains/XcodeDefault.xctoolchain/usr/bin/clang`, [
    '-isysroot', `${dev}/Platforms/MacOSX.platform/Developer/SDKs/MacOSX.sdk`,
    '-dynamiclib', '-o', partial, path.join(ROOT, 'tools', 'vmm-shim.c'),
  ], { env: { ...process.env, TMPDIR: TMP } });
  fs.renameSync(partial, shim);
  return shim;
}

async function launch(fileOrUrl) {
  fs.mkdirSync(path.join(TMP, 'home'), { recursive: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  const profile = fs.mkdtempSync(path.join(TMP, 'p-'));
  const env = { ...process.env, HOME: path.join(TMP, 'home'), MAC_CHROMIUM_TMPDIR: TMP };
  if (process.platform === 'darwin') env.DYLD_INSERT_LIBRARIES = buildShim();
  // Single process: srt denies the Mach registration that child processes need.
  const browser = spawn(findBrowser(), [
    '--single-process', '--no-sandbox', '--disable-gpu', '--mute-audio',
    `--user-data-dir=${profile}`, '--remote-debugging-port=0', fileOrUrl.includes('://') ? fileOrUrl : `file://${fileOrUrl}`,
  ], { env, stdio: ['ignore', 'ignore', 'pipe'] });

  const port = await new Promise((resolve, reject) => {
    let log = '';
    const timer = setTimeout(() => { browser.kill('SIGKILL'); reject(new Error(`Browser start timed out\n${log}`)); }, 15000);
    browser.stderr.on('data', (data) => {
      log += data;
      const match = log.match(/DevTools listening on ws:\/\/[^:]+:(\d+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    browser.on('exit', (code) => { clearTimeout(timer); reject(new Error(`Browser exited: ${code}\n${log}`)); });
  });

  let target;
  while (!target) {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    target = targets.find((t) => t.type === 'page');
    if (!target) await sleep(50);
  }
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });

  let lastId = 0;
  const pending = new Map();
  const errors = []; // uncaught page exceptions
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    } else if (message.method === 'Runtime.exceptionThrown') {
      errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    }
  };
  async function send(method, params = {}) {
    const id = ++lastId;
    const reply = await new Promise((resolve) => {
      pending.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
    if (reply.error) throw new Error(`${method}: ${reply.error.message}`);
    return reply.result;
  }
  await send('Runtime.enable');
  await send('Page.enable');

  const page = {
    send,
    errors,
    sleep,
    async eval(expression) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (exceptionDetails) throw new Error(`${expression}: ${exceptionDetails.exception?.description}`);
      return result.value;
    },
    async resize(width, height) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await sleep(100);
    },
    async reload() {
      await send('Page.reload');
      await sleep(400);
    },
    keyDown: (code) => send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key: code }),
    keyUp: (code) => send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: code }),
    async key(code, holdMs = 0) {
      await page.keyDown(code);
      if (holdMs) await sleep(holdMs);
      await page.keyUp(code);
    },
    async click(selector) {
      const [x, y] = await page.eval(`(() => {
        const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2];
      })()`);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    },
    async tap(selector) {
      const [x, y] = await page.eval(`(() => {
        const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2];
      })()`);
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
    setMobile: (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true }),
    async screenshot(name) {
      const { data } = await send('Page.captureScreenshot');
      fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(data, 'base64'));
    },
    async close() {
      socket.close();
      browser.removeAllListeners('exit');
      const exited = new Promise((resolve) => { browser.on('exit', resolve); });
      browser.kill('SIGKILL');
      await exited;
      fs.rmSync(profile, { recursive: true, force: true });
    },
  };
  return page;
}

module.exports = { launch, ROOT };
