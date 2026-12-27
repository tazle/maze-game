const test = require('node:test');
const assert = require('node:assert');
const {
  DIRS, seededRandom, createMaze, createLevel, difficulty, transpose, isOpen, findPath, lookAround,
} = require('../src/maze.js');

test('mazes are perfect and solvable', () => {
  for (const [cols, rows] of [[3, 2], [2, 3], [6, 5], [14, 10], [10, 14]]) {
    for (let i = 0; i < 50; i++) {
      const maze = createMaze(cols, rows, seededRandom(i));
      // Tree with one tile per cell and one per connection.
      assert.equal(maze.open.reduce((a, b) => a + b), 2 * cols * rows - 1);
      for (let y = 1; y < maze.h; y += 2) {
        for (let x = 1; x < maze.w; x += 2) {
          if (x === maze.start.x && y === maze.start.y) continue;
          assert.ok(findPath(maze, maze.start, { x, y }).length > 0);
        }
      }
    }
  }
});

test('path directions lead from start to goal through open tiles', () => {
  const maze = createLevel(14);
  let { x, y } = maze.start;
  for (const step of findPath(maze, maze.start, maze.goal)) {
    x += DIRS[step.dir].dx;
    y += DIRS[step.dir].dy;
    assert.deepEqual([x, y], [step.x, step.y]);
    assert.ok(isOpen(maze, x, y));
  }
  assert.deepEqual({ x, y }, maze.goal);
});

const render = (maze) => Array.from({ length: maze.h }, (_, y) =>
  Array.from({ length: maze.w }, (_, x) => (isOpen(maze, x, y) ? '.' : '#')).join(''));

test('levels are deterministic and distinct', () => {
  const seen = new Set();
  for (let level = 1; level <= 60; level++) {
    const maze = createLevel(level);
    assert.deepEqual(maze, createLevel(level));
    if (level > 6) seen.add(render(maze).join());
  }
  assert.equal(seen.size, 54);
});

test('published levels do not change', () => {
  assert.deepEqual(render(createLevel(1)), [
    '#######',
    '#.#...#',
    '#.###.#',
    '#.....#',
    '#######',
  ]);
  assert.equal(require('node:crypto').createHash('sha256')
    .update(JSON.stringify(Array.from({ length: 30 }, (_, i) => createLevel(i + 1)))).digest('hex'), '26b4422fd16fac7c070e6e1716dec87c43182b3b6ec1e57fa0ffe3810e7562b4');
});

test('difficulty rises within a size and between sizes', () => {
  const score = (level) => difficulty(createLevel(level));
  for (let first = 1; first <= 22; first += 3) {
    assert.ok(score(first) <= score(first + 1) && score(first + 1) <= score(first + 2));
  }
  const tierAverage = (first) => (score(first) + score(first + 1) + score(first + 2)) / 3;
  for (let first = 1; first <= 19; first += 3) assert.ok(tierAverage(first) < tierAverage(first + 3));
});

test('transposing keeps the level solvable with the same length', () => {
  const maze = createLevel(10);
  const flipped = transpose(maze);
  assert.equal(
    findPath(flipped, flipped.start, flipped.goal).length,
    findPath(maze, maze.start, maze.goal).length,
  );
});

test('sight reaches walls ahead and to the sides, one tile back', () => {
  const rows = [
    '#########',
    '#.......#',
    '#.#.###.#',
    '#.#.#...#',
    '#########',
  ];
  const maze = { w: 9, h: 5, open: Uint8Array.from(rows.join(''), (c) => (c === '.' ? 1 : 0)) };
  const seen = (facing) => {
    const { clear, glimpsed } = lookAround(maze, { x: 3, y: 1 }, facing);
    return rows.map((row, y) => [...row].map((c, x) => {
      const index = y * 9 + x;
      if (clear.has(index)) return c;
      if (!glimpsed.has(index)) return ' ';
      return c === '.' ? '~' : '+';
    }).join(''));
  };
  // ~ and + are floor and wall that are only glimpsed: side openings and the walls behind them.
  assert.deepEqual(seen('right'), ['  #######', '  ......#', '  #.###~+', '  #.#    ', '  ###    ']);
  assert.deepEqual(seen('left'), ['#####    ', '#....    ', '+~#.#    ', '  #.#    ', '  ###    ']);
  assert.deepEqual(seen('up'), ['#########', '#.......#', '+~#.###~+', '         ', '         ']);
  assert.deepEqual(seen(null), ['#########', '#.......#', '+~#.###~+', '  #.#    ', '  ###    ']);
});
