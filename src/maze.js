// Pure maze logic, no DOM. Classic script so index.html also works from file:// and in a webview.
const DIRS = {
  up: { dx: 0, dy: -1 },
  right: { dx: 1, dy: 0 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
};

// Block maze: cells sit at odd tile coordinates, everything else starts as wall.
// Always a perfect maze (exactly one route between any two tiles).
function createMaze(cols, rows, random) {
  const w = cols * 2 + 1;
  const h = rows * 2 + 1;
  const open = new Uint8Array(w * h);
  const pick = (n) => Math.floor(random() * n);

  const stack = [{ x: 1 + 2 * pick(cols), y: 1 + 2 * pick(rows) }];
  open[stack[0].y * w + stack[0].x] = 1;
  while (stack.length) {
    const { x, y } = stack[stack.length - 1];
    const options = Object.values(DIRS).filter(({ dx, dy }) => {
      const nx = x + 2 * dx;
      const ny = y + 2 * dy;
      return nx > 0 && ny > 0 && nx < w && ny < h && !open[ny * w + nx];
    });
    if (!options.length) {
      stack.pop();
      continue;
    }
    const { dx, dy } = options[pick(options.length)];
    open[(y + dy) * w + x + dx] = 1;
    open[(y + 2 * dy) * w + x + 2 * dx] = 1;
    stack.push({ x: x + 2 * dx, y: y + 2 * dy });
  }

  // Random start corner, so that all four directions get practised.
  const start = { x: pick(2) ? w - 2 : 1, y: pick(2) ? h - 2 : 1 };
  const goal = { x: w - 1 - start.x, y: h - 1 - start.y };
  return { w, h, open, start, goal };
}

function isOpen(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.w && y < maze.h && maze.open[y * maze.w + x] === 1;
}

// Shortest path as [{x, y, dir}], excluding `from`; dir is the direction that enters the tile.
function findPath(maze, from, to) {
  const key = (p) => p.y * maze.w + p.x;
  const cameFrom = new Map([[key(from), null]]);
  const queue = [from];
  for (const p of queue) {
    if (p.x === to.x && p.y === to.y) {
      const path = [];
      for (let q = p; cameFrom.get(key(q)); q = cameFrom.get(key(q))) path.unshift(q);
      return path;
    }
    for (const [dir, { dx, dy }] of Object.entries(DIRS)) {
      const next = { x: p.x + dx, y: p.y + dy, dir };
      if (!isOpen(maze, next.x, next.y) || cameFrom.has(key(next))) continue;
      cameFrom.set(key(next), p);
      queue.push(next);
    }
  }
  return [];
}

// Indexes of a tile and its 8 neighbours. The tile must not be on the outer edge.
function tilesAround(maze, { x, y }) {
  return [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => (y + dy) * maze.w + x + dx));
}

// Tile indexes seen from a position: straight ahead and to both sides until a wall, and one tile
// backwards. `clear` has the corridors and the walls along them. `glimpsed` has the side openings
// and the walls behind those, which can't be seen properly from the corridor.
// Without a facing, all four directions are seen.
function lookAround(maze, from, facing) {
  const clear = new Set([from.y * maze.w + from.x]);
  const glimpsed = new Set();
  for (const { dx, dy } of Object.values(DIRS)) {
    const isBack = facing && dx === -DIRS[facing].dx && dy === -DIRS[facing].dy;
    const range = isBack ? 1 : Infinity;
    let { x, y } = from;
    let steps = 0;
    while (steps < range && isOpen(maze, x + dx, y + dy)) {
      x += dx;
      y += dy;
      steps++;
      clear.add(y * maze.w + x);
      for (const side of [-1, 1]) {
        const [sx, sy] = [x + side * dy, y + side * dx];
        (isOpen(maze, sx, sy) ? glimpsed : clear).add(sy * maze.w + sx);
      }
    }
    if (steps === range) continue;
    // The wall at the end and its corners.
    clear.add((y + dy) * maze.w + x + dx);
    for (const side of [-1, 1]) {
      const [sx, sy] = [x + side * dy, y + side * dx];
      (isOpen(maze, sx, sy) ? glimpsed : clear).add((sy + dy) * maze.w + sx + dx);
    }
  }
  for (const index of clear) glimpsed.delete(index);
  return { clear, glimpsed };
}

// --- Levels ------------------------------------------------------------
// A level number always gives the same maze. Changing anything below, or the order of
// random() calls in createMaze, changes every level.

const SIZES = [[3, 2], [4, 3], [5, 4], [6, 5], [8, 6], [10, 7], [12, 9], [14, 10]]; // cells, landscape
const LEVELS_PER_SIZE = 3;
const CANDIDATES = 9;

function seededRandom(seed) { // mulberry32
  let a = Math.imul(seed, 0x9e3779b1);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Longer routes with more turns are harder.
function difficulty(maze) {
  const path = findPath(maze, maze.start, maze.goal);
  const turns = path.filter((step, i) => i > 0 && step.dir !== path[i - 1].dir).length;
  return path.length + 2 * turns;
}

// Two ramps: the size grows every LEVELS_PER_SIZE levels, and within a size the picked maze
// goes from an easy to a hard one. After the last size, levels stay big and hard.
function createLevel(level) {
  const random = seededRandom(level);
  const tier = Math.floor((level - 1) / LEVELS_PER_SIZE);
  const [cols, rows] = SIZES[Math.min(tier, SIZES.length - 1)];
  const ramp = tier < SIZES.length ? (level - 1) % LEVELS_PER_SIZE : LEVELS_PER_SIZE - 1;
  const candidates = Array.from({ length: CANDIDATES }, () => createMaze(cols, rows, random))
    .map((maze) => ({ maze, score: difficulty(maze) }))
    .sort((a, b) => a.score - b.score);
  return candidates[Math.round((ramp / (LEVELS_PER_SIZE - 1)) * (CANDIDATES - 1))].maze;
}

// Same maze mirrored along the diagonal, for portrait screens.
function transpose(maze) {
  const flip = ({ x, y }) => ({ x: y, y: x });
  const open = new Uint8Array(maze.open.length);
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) open[x * maze.h + y] = maze.open[y * maze.w + x];
  }
  return { w: maze.h, h: maze.w, open, start: flip(maze.start), goal: flip(maze.goal) };
}

if (typeof module !== 'undefined') {
  module.exports = { DIRS, seededRandom, createMaze, createLevel, difficulty, transpose, isOpen, findPath, tilesAround, lookAround };
}
