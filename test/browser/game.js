// Shared by the browser tests: plays the built dist/maze.html in one browser per test file.
// Screenshots go to .tmp/shots/ for a human look.
const { before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { launch, ROOT } = require('./driver.js');

const KEYS = { up: 'ArrowUp', right: 'ArrowRight', down: 'ArrowDown', left: 'ArrowLeft' };

const page = {}; // filled in once the browser is up
before(async () => { Object.assign(page, await launch(path.join(ROOT, 'dist', 'maze.html'))); });
after(() => page.close?.());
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

module.exports = { page, KEYS, pathToGoal, position, steps, level, won, solve };
