const { test } = require('node:test');
const assert = require('node:assert');
const { page, KEYS, pathToGoal, steps, level } = require('./game.js');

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

test('next button replaces the d-pad arrows and works by mouse and touch', async () => {
  const winLevel = async () => {
    for (const dir of await pathToGoal()) await page.key(KEYS[dir]);
    await page.sleep(1000);
  };
  await winLevel();
  await page.screenshot('next-landscape');
  const arrows = () => page.eval('Object.values(padButtons).map((el) => getComputedStyle(el).visibility)');
  assert.deepEqual(await arrows(), Array(4).fill('hidden'));
  await page.click('#next');
  assert.equal(await level(), 2);
  assert.deepEqual(await arrows(), Array(4).fill('visible'));
  await page.setMobile(390, 844);
  await page.eval('startLevel()');
  await winLevel();
  await page.screenshot('next-portrait');
  await page.tap('#next');
  assert.equal(await level(), 3);
  assert.equal(await page.eval('document.getElementById("next").hidden'), true);
});

const allButtonsFit = () => page.eval(`[...document.querySelectorAll('button, [data-dir]')]
  .filter((el) => el.getClientRects().length).every((el) => {
    const r = el.getBoundingClientRect();
    return r.width >= 40 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  })`);

test('arrows can be hidden: the maze grows and a win can still be tapped onwards', async () => {
  await page.setMobile(390, 844);
  await page.sleep(100);
  const height = () => page.eval('canvas.clientHeight');
  const before = await height();
  await page.tap('#arrows');
  assert.ok(await height() > before + 100);
  await page.reload();
  assert.equal(await page.eval('document.getElementById("dpad").getClientRects().length'), 0);
  const full = await height();
  for (const dir of await pathToGoal()) await page.key(KEYS[dir]);
  await page.sleep(1000);
  await page.screenshot('no-arrows');
  assert.equal(await height(), full); // no layout jump
  assert.equal(await allButtonsFit(), true);
  await page.tap('#next');
  assert.equal(await level(), 2);
  await page.key('KeyP');
  assert.equal(await height(), before);
});

test('full screen can be switched on and off', async () => {
  const state = () => page.eval('[Boolean(document.fullscreenElement), document.getElementById("fullscreen").getAttribute("aria-pressed")]');
  await page.click('#fullscreen');
  await page.sleep(300);
  assert.deepEqual(await state(), [true, 'true']);
  await page.click('#fullscreen');
  await page.sleep(300);
  assert.deepEqual(await state(), [false, 'false']);
});

test('all buttons fit on narrow and low phones', async () => {
  for (const [width, height] of [[360, 640], [390, 844], [667, 375], [780, 360]]) {
    await page.setMobile(width, height);
    await page.sleep(100);
    assert.equal(await allButtonsFit(), true, `${width}x${height}`);
  }
});

test('version shows the build commit and current zoom', async () => {
  await page.setMobile(390, 844);
  await page.sleep(100);
  const text = await page.eval('document.getElementById("version").textContent');
  assert.match(text, /^([0-9a-f]{7}\+?|dev)\n1\.00x 390\/\d+$/);
  await page.screenshot('version');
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

test('a zoomed page asks for a reset and lets pinching through', async () => {
  const pinchBlocked = () => page.eval(`(() => {
    const e = new Event('gesturestart', { bubbles: true, cancelable: true });
    document.body.dispatchEvent(e);
    return e.defaultPrevented;
  })()`);
  const zoomTo = (scale) => page.eval(`
    Object.defineProperty(visualViewport, 'scale', { configurable: true, value: ${scale} });
    visualViewport.dispatchEvent(new Event('resize'));
    document.querySelector('meta[name="viewport"]').content`);
  const original = await page.eval('document.querySelector(\'meta[name="viewport"]\').content');
  assert.equal(await pinchBlocked(), true);
  assert.notEqual(await zoomTo(2), original);
  assert.equal(await pinchBlocked(), false);
  await page.sleep(150);
  assert.equal(await zoomTo(1), original);
  assert.equal(await pinchBlocked(), true);
});
