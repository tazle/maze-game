// Plays the built dist/maze.html. Screenshots go to .tmp/shots/ for a human look.
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { launch, ROOT } = require('./driver.js');

const KEYS = { up: 'ArrowUp', right: 'ArrowRight', down: 'ArrowDown', left: 'ArrowLeft' };
const PAD_BUTTON = { up: 12, down: 13, left: 14, right: 15 };
const HAT = { up: -1, right: -3 / 7, down: 1 / 7, left: 5 / 7 };

let page;
before(async () => { page = await launch(path.join(ROOT, 'dist', 'maze.html')); });
after(() => page?.close());
beforeEach(async () => {
  await page.resize(1100, 750);
  await page.eval('localStorage.clear()');
  await page.reload();
});
afterEach(() => assert.deepEqual(page.errors.splice(0), []));

const pathToGoal = () => page.eval('findPath(maze, player, maze.goal).map((t) => t.dir)');
const position = () => page.eval('[player.x, player.y]');
const steps = () => page.eval('visited.size - 1'); // only valid when never backtracking
const level = () => page.eval('Number(document.getElementById("level").textContent)');
const won = () => page.eval('!document.getElementById("next").hidden');
async function solve() {
  for (const dir of await pathToGoal()) await page.key(KEYS[dir]);
}
const setPad = (mapping, axes, button = -1) => page.eval(`navigator.getGamepads = () => [{
  index: 0, connected: true, mapping: '${mapping}', axes: ${JSON.stringify(axes)},
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === ${button} })),
}]`);

test('arrow keys solve a level, and a new press opens the next one', async () => {
  await page.screenshot('level-1');
  await solve();
  assert.equal(await won(), true);
  await page.key('ArrowUp'); // too soon after the win, must be ignored
  assert.equal(await level(), 1);
  await page.sleep(1000);
  await page.screenshot('won');
  await page.key('ArrowUp');
  assert.equal(await level(), 2);
  assert.equal(await won(), false);
  assert.equal(await steps(), 0);
});

test('one press is one step, walls block', async () => {
  const [dir] = await pathToGoal();
  await page.key(KEYS[dir]);
  assert.equal(await steps(), 1);
  await page.reload();
  const blocked = await page.eval('Object.keys(DIRS).find((d) => !isOpen(maze, player.x + DIRS[d].dx, player.y + DIRS[d].dy))');
  const before = await position();
  await page.key(KEYS[blocked]);
  assert.deepEqual(await position(), before);
});

test('holding a key repeats slowly and lights up the matching arrow', async () => {
  const [dir] = await pathToGoal(); // level 1 starts with a 4-step straight
  await page.keyDown(KEYS[dir]);
  await page.sleep(150);
  assert.equal(await steps(), 1);
  assert.equal(await page.eval('document.querySelector(".held").dataset.dir'), dir);
  await page.sleep(400);
  const moved = await steps();
  assert.ok(moved >= 2 && moved <= 3, `moved ${moved}`);
  await page.keyUp(KEYS[dir]);
  assert.equal(await page.eval('document.querySelectorAll(".held").length'), 0);
});

test('hint shows the next 10 steps and shrinks when followed', async () => {
  await page.eval('goToLevel(14)');
  await page.key('KeyT');
  for (const dir of (await pathToGoal()).slice(0, 6)) await page.key(KEYS[dir]);
  await page.key('KeyH');
  const route = await pathToGoal();
  assert.deepEqual(await page.eval('hint.map((t) => t.dir)'), route.slice(0, 10));
  assert.equal(await page.eval('document.querySelector(".wanted").dataset.dir'), route[0]);
  await page.sleep(200);
  await page.screenshot('hint-and-trail');
  await page.key(KEYS[route[0]]);
  assert.equal(await page.eval('hint.length'), 9);
});

test('hint can be toggled off, and is off again once followed to the end', async () => {
  const pressed = () => page.eval('document.getElementById("hint").getAttribute("aria-pressed")');
  await page.eval('goToLevel(14)');
  assert.equal(await pressed(), 'false');
  await page.click('#hint');
  assert.equal(await pressed(), 'true');
  await page.click('#hint');
  assert.deepEqual(await page.eval('[hint.length, document.querySelectorAll(".wanted").length]'), [0, 0]);
  assert.equal(await pressed(), 'false');
  await page.key('KeyH');
  for (const dir of (await pathToGoal()).slice(0, 10)) await page.key(KEYS[dir]);
  assert.equal(await pressed(), 'false');
});

test('trail turned on late still shows the earlier path', async () => {
  const route = await pathToGoal();
  await page.key(KEYS[route[0]]);
  await page.key(KEYS[route[1]]);
  await page.click('#trail');
  assert.equal(await page.eval('settings.trail && visited.size'), 3);
});

test('trail dot appears only after the character has arrived', async () => {
  const [dir] = await pathToGoal();
  // Draw at fixed times and count the trail dots.
  const dots = await page.eval(`(() => {
    settings.trail = true;
    const drawn = [];
    const { arc } = ctx;
    ctx.arc = function (x, y, r, ...rest) { drawn.push(ctx.fillStyle); arc.call(this, x, y, r, ...rest); };
    const count = (now) => { drawn.length = 0; draw(now); return drawn.filter((color) => color === '#f783ac').length; };
    const before = count(performance.now());
    move('${dir}', false);
    const { start } = motion;
    const result = [before, count(start + 1), count(start + STEP_ANIM_MS - 1), count(start + STEP_ANIM_MS)];
    ctx.arc = arc;
    return result;
  })()`);
  assert.deepEqual(dots, [1, 1, 1, 2]);
});

test('level and settings survive a reload', async () => {
  await page.click('#skip');
  await page.click('#trail');
  await page.click('#sound');
  await page.reload();
  assert.deepEqual(await page.eval('[settings.level, settings.trail, settings.sound]'), [2, true, false]);
  await page.click('#previous');
  assert.equal(await level(), 1);
});

for (const [name, press, release] of [
  ['standard d-pad buttons', (d) => setPad('standard', [0, 0, 0, 0], PAD_BUTTON[d]), () => setPad('standard', [0, 0, 0, 0])],
  ['hat on axis 9', (d) => setPad('', [0, 0, 0, 0, 0, 0, 0, 0, 0, HAT[d]]), () => setPad('', [0, 0, 0, 0, 0, 0, 0, 0, 0, 9 / 7])],
  ['axes 0/1', (d) => setPad('', { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[d]), () => setPad('', [0, 0])],
]) {
  test(`gamepad solves level 3: ${name}`, async () => {
    await page.eval('goToLevel(3)');
    await release();
    for (const dir of await pathToGoal()) {
      await press(dir);
      await page.sleep(60);
      await release();
      await page.sleep(60);
    }
    assert.equal(await won(), true);
  });
}

test('on-screen d-pad moves, portrait layout', async () => {
  await page.resize(390, 844);
  await page.eval('goToLevel(17)');
  const [dir] = await pathToGoal();
  await page.click(`[data-dir="${dir}"]`);
  assert.equal(await steps(), 1);
  await page.sleep(200);
  await page.screenshot('portrait');
});

test('quick double taps act twice and never zoom', async () => {
  await page.setMobile(390, 844);
  await page.eval('goToLevel(17)');
  await page.eval(`window.unprevented = 0;
    for (const type of ['touchstart', 'touchend']) addEventListener(type, (e) => { if (!e.defaultPrevented) unprevented++; });`);
  const [dir] = await pathToGoal(); // starts with a straight
  await page.tap(`[data-dir="${dir}"]`);
  await page.tap(`[data-dir="${dir}"]`);
  assert.equal(await steps(), 2);
  await page.tap('#trail');
  assert.equal(await page.eval('settings.trail'), true);
  await page.tap('#skip');
  await page.tap('#skip');
  assert.equal(await level(), 19);
  await page.sleep(400);
  assert.equal(await level(), 19); // no late duplicate clicks
  assert.deepEqual(await page.eval('[unprevented, visualViewport.scale]'), [0, 1]);
});

test('biggest maze fits a small landscape phone', async () => {
  await page.resize(780, 360);
  await page.eval('goToLevel(24)');
  await page.sleep(100);
  await page.screenshot('phone-landscape');
  assert.equal(await page.eval('document.documentElement.scrollHeight <= innerHeight'), true);
  assert.equal(await page.eval(`[...document.querySelectorAll('button:not([hidden]), [data-dir]')].every((el) => {
    const r = el.getBoundingClientRect();
    return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  })`), true);
});
