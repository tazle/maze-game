const { test } = require('node:test');
const assert = require('node:assert');
const { page, pathToGoal, level, won } = require('./game.js');

const PAD_BUTTON = { up: 12, down: 13, left: 14, right: 15 };
const HAT = { up: -1, right: -3 / 7, down: 1 / 7, left: 5 / 7 };
const setPad = (mapping, axes, button = -1) => page.eval(`navigator.getGamepads = () => [{
  index: 0, connected: true, mapping: '${mapping}', axes: ${JSON.stringify(axes)},
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === ${button} })),
}]`);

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
