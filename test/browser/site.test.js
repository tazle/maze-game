// The hosted form, dist/site/: installable, and works offline after the first visit.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { launch, ROOT } = require('./driver.js');

const SITE = path.join(ROOT, 'dist', 'site');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const missing = [];
let marker = 'first';
let server;
let page;

before(async () => {
  server = http.createServer((request, response) => {
    const name = new URL(request.url, 'http://x').pathname.replace('/maze-game/', '') || 'index.html';
    const file = path.join(SITE, path.basename(name));
    if (!fs.existsSync(file)) {
      missing.push(request.url);
      response.writeHead(404).end();
      return;
    }
    // Same caching as GitHub Pages.
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': 'max-age=600' });
    const body = fs.readFileSync(file);
    response.end(name === 'index.html' ? `${body}`.replace('</body>', `<!--${marker}--></body>`) : body);
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  page = await launch(`http://127.0.0.1:${server.address().port}/maze-game/`);
  await page.eval('navigator.serviceWorker.ready.then(() => true)');
  await page.sleep(300);
});
after(async () => {
  await page?.close();
  server.close();
  server.closeAllConnections();
});

test('manifest is valid and its icons have the stated sizes', async () => {
  const { errors, data } = await page.send('Page.getAppManifest');
  assert.deepEqual(errors, []);
  const { icons } = JSON.parse(data);
  for (const { src, sizes } of icons) {
    const png = fs.readFileSync(path.join(SITE, src));
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes);
  }
  assert.ok(fs.existsSync(path.join(SITE, await page.eval('document.querySelector("link[rel=apple-touch-icon]").getAttribute("href")'))));
});

test('a new version shows on the next load, and the game works offline', async () => {
  const shows = (text) => page.eval(`document.documentElement.outerHTML.includes('<!--${text}-->')`);
  assert.equal(await shows('first'), true);
  marker = 'second';
  await page.reload();
  assert.equal(await shows('second'), true);

  server.close();
  server.closeAllConnections();
  await page.reload();
  await page.sleep(300);
  assert.equal(await shows('second'), true);
  const [dir] = await page.eval('findPath(maze, player, maze.goal).map((t) => t.dir)');
  await page.key({ up: 'ArrowUp', right: 'ArrowRight', down: 'ArrowDown', left: 'ArrowLeft' }[dir]);
  assert.equal(await page.eval('visited.size'), 2);
  assert.deepEqual([page.errors, missing], [[], []]);
});
