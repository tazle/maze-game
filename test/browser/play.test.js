const { test } = require('node:test');
const assert = require('node:assert');
const { page, KEYS, pathToGoal, position, steps, level, won, solve } = require('./game.js');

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
