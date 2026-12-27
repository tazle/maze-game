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

test('explore mode shows only what has been seen, and everything after the win', async () => {
  await page.eval('goToLevel(9)');
  await page.key('KeyE');
  // Tiles drawn as covered, read back from the canvas; corners avoid the character and the star.
  const covered = () => page.eval(`(() => {
    draw(performance.now() + 1000);
    const s = Math.floor(Math.min(canvas.width / maze.w, canvas.height / maze.h));
    const ox = Math.floor((canvas.width - s * maze.w) / 2);
    const oy = Math.floor((canvas.height - s * maze.h) / 2);
    const tiles = [];
    for (let i = 0; i < maze.w * maze.h; i++) {
      const [r, g, b] = ctx.getImageData(ox + (i % maze.w) * s + 2, oy + Math.floor(i / maze.w) * s + 2, 1, 1).data;
      if (r === 0x16 && g === 0x1c && b === 0x33) tiles.push(i);
    }
    return tiles;
  })()`);
  const goal = await page.eval('maze.goal.y * maze.w + maze.goal.x');
  const total = await page.eval('maze.w * maze.h');
  let hidden = await covered();
  const visible = await page.eval(`(() => {
    const { clear, glimpsed } = lookAround(maze, player, null);
    return [...clear, ...glimpsed, ...tilesAround(maze, maze.goal)];
  })()`);
  assert.equal(hidden.length, total - new Set(visible).size);
  assert.ok(hidden.length > total / 3 && !hidden.includes(goal));

  const initial = hidden.length;
  const route = await pathToGoal();
  for (const dir of route.slice(0, 9)) {
    await page.key(KEYS[dir]);
    const now = await covered();
    assert.ok(now.every((i) => hidden.includes(i))); // seen stays seen
    hidden = now;
  }
  assert.ok(hidden.length < initial);
  await page.key('KeyH');
  await page.sleep(200);
  await page.screenshot('explore');
  await page.key('KeyE');
  assert.equal((await covered()).length, 0);
  await page.key('KeyE');
  assert.deepEqual(await covered(), hidden); // remembered while off
  await solve();
  assert.equal((await covered()).length, 0);
});

test('explore mode uncovers only after the character has arrived', async () => {
  await page.eval('goToLevel(9)');
  // [covered before the step, at the end of the slide, after arrival] for every step
  const counts = await page.eval(`(() => {
    settings.explore = true;
    let count = 0;
    const { fillRect } = ctx;
    ctx.fillRect = function (...args) { if (ctx.fillStyle === HIDDEN_COLOR) count++; fillRect.apply(this, args); };
    const at = (now) => { count = 0; draw(now); return count; };
    const result = findPath(maze, player, maze.goal).slice(0, -1).map(({ dir }) => {
      const before = at(performance.now() + 1000);
      move(dir, false);
      const { start } = motion;
      return [before, at(start + STEP_ANIM_MS - 1), at(start + STEP_ANIM_MS)];
    });
    ctx.fillRect = fillRect;
    return result;
  })()`);
  assert.ok(counts.every(([before, sliding]) => sliding === before));
  assert.ok(counts.some(([before, , arrived]) => arrived < before));
});

test('smile grows towards the star, fades when going back, and the win makes it jump', async () => {
  const mood = () => page.eval('mood');
  const route = await pathToGoal();
  const opposite = { up: 'down', down: 'up', left: 'right', right: 'left' };
  assert.equal(await mood(), 0);
  await page.sleep(100);
  await page.screenshot('face-serious');
  let last = 0;
  for (const dir of route.slice(0, -1)) {
    await page.key(KEYS[dir]);
    const now = await mood();
    assert.ok(now > last);
    last = now;
  }
  await page.key(KEYS[opposite[route.at(-2)]]);
  assert.ok(await mood() < last);
  await page.key(KEYS[route.at(-2)]);
  await page.sleep(200);
  await page.screenshot('face-near');
  assert.equal(await page.eval('jumpHeight(performance.now())'), 0);
  await page.key(KEYS[route.at(-1)]);
  assert.equal(await mood(), 1);
  const [landing, top, later] = await page.eval(`(() => {
    const start = wonAt + STEP_ANIM_MS;
    return [jumpHeight(start), jumpHeight(start + JUMP_MS / 2), jumpHeight(start + JUMPS * JUMP_MS)];
  })()`);
  assert.deepEqual([landing, later], [0, 0]);
  assert.ok(top > 0.5);
  await page.sleep(280);
  await page.screenshot('face-jump');
});

test('faces in all directions and moods, for a human look', async () => {
  await page.eval(`(() => {
    draw = () => {};
    ctx.fillStyle = '#fffaf0';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    [null, 'up', 'right', 'down', 'left'].forEach((dir, col) => [0, 0.5, 1].forEach((smile, row) => {
      facing = dir;
      drawPlayer(80 + col * 150, 100 + row * 170, 170, smile);
    }));
  })()`);
  await page.screenshot('faces');
});

test('the win shows the trail even when it is off', async () => {
  await page.eval('goToLevel(9)');
  await page.key('KeyE');
  const dots = () => page.eval(`(() => {
    let count = 0;
    const { arc } = ctx;
    ctx.arc = function (...args) { if (ctx.fillStyle === '#f783ac') count++; arc.apply(this, args); };
    draw(performance.now() + 1000);
    ctx.arc = arc;
    return count;
  })()`);
  const route = await pathToGoal();
  for (const dir of route.slice(0, -1)) await page.key(KEYS[dir]);
  assert.equal(await dots(), 0);
  await page.key(KEYS[route.at(-1)]);
  assert.equal(await dots(), route.length + 1);
  assert.equal(await page.eval('settings.trail'), false);
  await page.sleep(300);
  await page.screenshot('win-reveal');
  await page.sleep(800);
  await page.key('ArrowUp');
  assert.equal(await dots(), 0); // next level starts without it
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
