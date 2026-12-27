const HINT_STEPS = 10;
const STEP_ANIM_MS = 140;
const BUMP_ANIM_MS = 180;
const JUMP_MS = 380;
const JUMPS = 3;
const JUMP_HEIGHT = 0.6; // tiles
const WIN_PAUSE_MS = 900; // ignore presses right after the win
const UNSEEN = 0;
const GLIMPSED = 1;
const SEEN = 2;
const HIDDEN_COLOR = '#161c33';
const GLIMPSED_COLOR = 'rgba(22, 28, 51, 0.55)'; // over the normal tile, grays it out
const DIR_COLORS = { up: '#2f7fd6', right: '#d9480f', down: '#2b8a3e', left: '#9c36b5' };
const DIR_ANGLE = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };

const $ = (id) => document.getElementById(id);
const canvas = $('maze');
const ctx = canvas.getContext('2d');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const SAVE_KEY = 'maze-game';
const settings = { level: 1, trail: false, explore: false, arrows: true, sound: true };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem(SAVE_KEY)));
} catch { /* storage unavailable or corrupt: use defaults */ }
if (!Number.isInteger(settings.level) || settings.level < 1) settings.level = 1;
function save() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(settings)); } catch { /* not persisted */ }
}

let maze;
let player; // {x, y}
let facing;
let motion; // {type: 'step' | 'bump', dir, start}
let visited; // Map tile index -> {x, y}
let trail; // [{x, y, onRoute}] for the current position
let previousTrail; // shown until the character has slid to its new tile
let view; // Map tile index -> GLIMPSED or SEEN, tracked also when explore mode is off
let previousView; // shown until the character has slid to its new tile
let mood; // 0 serious at the start or farther, 1 smiling at the star, by walking distance
let previousMood; // blended into mood during a slide
let hint; // remaining hinted tiles
let wonAt; // timestamp or null
let confetti;

// --- Sound -------------------------------------------------------------

let audio;
function wakeAudio() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!settings.sound || !AudioCtx) return false;
  audio = audio || new AudioCtx();
  if (audio.state !== 'running') audio.resume().catch(() => {});
  return true;
}
// iOS allows sound to start only when a finger lifts, not when it lands.
addEventListener('touchend', wakeAudio);

function beep(freq, duration = 0.08, delay = 0, volume = 0.06) {
  if (!wakeAudio()) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  const t = audio.currentTime + delay;
  osc.type = 'triangle';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + duration);
}
const STEP_NOTES = { up: 523, right: 440, left: 392, down: 330 };

// --- Game --------------------------------------------------------------

function startLevel() {
  maze = createLevel(settings.level);
  if (canvas.clientWidth < canvas.clientHeight) maze = transpose(maze);
  player = { ...maze.start };
  facing = null;
  motion = null;
  visited = new Map();
  trail = [];
  mood = 0;
  view = new Map(tilesAround(maze, maze.goal).map((index) => [index, SEEN]));
  hint = [];
  wonAt = null;
  confetti = [];
  arrive();
  renderControls();
}

function look() {
  const { clear, glimpsed } = lookAround(maze, player, facing);
  for (const index of glimpsed) if (!view.has(index)) view.set(index, GLIMPSED);
  for (const index of clear) view.set(index, SEEN);
}

function arrive() {
  visited.set(player.y * maze.w + player.x, { ...player });
  const route = new Set([maze.start, ...findPath(maze, maze.start, player)].map((p) => p.y * maze.w + p.x));
  previousView = new Map(view);
  look();
  previousMood = mood;
  const distance = (from) => findPath(maze, from, maze.goal).length;
  mood = Math.max(0, 1 - distance(player) / distance(maze.start));
  previousTrail = trail;
  trail = [...visited].map(([index, p]) => ({ ...p, onRoute: route.has(index) }));
  const reached = hint.findIndex((t) => t.x === player.x && t.y === player.y);
  if (reached >= 0) hint.splice(0, reached + 1);
  renderHintedKey();
}

function move(dir, isRepeat) {
  if (wonAt !== null) {
    if (!isRepeat) confirmNext();
    return;
  }
  const { dx, dy } = DIRS[dir];
  facing = dir;
  if (!isOpen(maze, player.x + dx, player.y + dy)) {
    // Bump once per press, don't nag while the key is held against a wall.
    if (!isRepeat) {
      motion = { type: 'bump', dir, start: performance.now() };
      look(); // it turned towards the wall
      beep(130, 0.1);
    }
    return;
  }
  player = { x: player.x + dx, y: player.y + dy };
  motion = { type: 'step', dir, start: performance.now() };
  beep(STEP_NOTES[dir]);
  arrive();
  if (player.x === maze.goal.x && player.y === maze.goal.y) win();
}

function win() {
  wonAt = performance.now();
  hint = [];
  renderHintedKey();
  input.reset();
  [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.25, 0.12 + i * 0.12, 0.09));
  if (!reducedMotion.matches) {
    confetti = Array.from({ length: 80 }, () => ({
      x: Math.random(), y: -Math.random() * 0.5, speed: 0.25 + Math.random() * 0.35,
      spin: Math.random() * 6, color: Object.values(DIR_COLORS)[Math.floor(Math.random() * 4)],
    }));
  }
  renderControls();
}

function confirmNext() {
  if (wonAt !== null && performance.now() - wonAt > WIN_PAUSE_MS) goToLevel(settings.level + 1);
}

function toggleHint() {
  if (wonAt !== null) return;
  if (hint.length) {
    hint = [];
  } else {
    hint = findPath(maze, player, maze.goal).slice(0, HINT_STEPS);
    beep(660, 0.12);
  }
  renderHintedKey();
}

function toggle(name) {
  settings[name] = !settings[name];
  save();
  renderControls();
}

function goToLevel(level) {
  settings.level = Math.max(1, level);
  save();
  startLevel();
}

// Older Safari has only the prefixed names. Where neither exists, the button stays hidden.
const root = document.documentElement;
const fullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement;
const enterFullscreen = root.requestFullscreen || root.webkitRequestFullscreen;
const exitFullscreen = document.exitFullscreen || document.webkitExitFullscreen;
function toggleFullscreen() {
  if (!enterFullscreen) return;
  const done = fullscreenElement() ? exitFullscreen.call(document) : enterFullscreen.call(root);
  if (done) done.catch(() => {}); // refused by the browser: stay as is
}
$('fullscreen').hidden = !(enterFullscreen && (document.fullscreenEnabled || document.webkitFullscreenEnabled));
for (const type of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(type, () => renderControls());

const actions = {
  hint: toggleHint,
  trail: () => toggle('trail'),
  explore: () => toggle('explore'),
  arrows: () => toggle('arrows'),
  fullscreen: toggleFullscreen,
  sound: () => toggle('sound'),
  previous: () => goToLevel(settings.level - 1),
  skip: () => goToLevel(settings.level + 1),
  restart: startLevel,
  confirm: confirmNext,
};

// --- DOM controls ------------------------------------------------------

function renderControls() {
  $('trail').setAttribute('aria-pressed', settings.trail);
  $('explore').setAttribute('aria-pressed', settings.explore);
  $('arrows').setAttribute('aria-pressed', settings.arrows);
  document.body.classList.toggle('no-arrows', !settings.arrows);
  $('fullscreen').setAttribute('aria-pressed', Boolean(fullscreenElement()));
  $('sound').setAttribute('aria-pressed', settings.sound);
  $('level').textContent = settings.level;
  $('previous').disabled = settings.level === 1;
  $('hint').disabled = wonAt !== null;
  $('next').hidden = wonAt === null;
  $('dpad').classList.toggle('won', wonAt !== null);
}

const padButtons = Object.fromEntries(
  [...document.querySelectorAll('[data-dir]')].map((el) => [el.dataset.dir, el]),
);

// Pulse the arrow that follows the hint, if the next hinted tile is adjacent.
function renderHintedKey() {
  $('hint').setAttribute('aria-pressed', hint.length > 0);
  const next = hint[0];
  const wanted = next && Math.abs(next.x - player.x) + Math.abs(next.y - player.y) === 1 ? next.dir : null;
  for (const [dir, el] of Object.entries(padButtons)) el.classList.toggle('wanted', dir === wanted);
}

const input = createInput({
  onDir: move,
  onAction: (name) => actions[name](),
  onHeldChange: (dirs) => {
    for (const [dir, el] of Object.entries(padButtons)) el.classList.toggle('held', dirs.includes(dir));
  },
});
input.bindPad($('dpad'));
for (const id of ['hint', 'trail', 'explore', 'arrows', 'fullscreen', 'sound', 'previous', 'skip', 'restart']) {
  $(id).addEventListener('click', () => {
    actions[id]();
    $(id).blur(); // so that a later space/enter doesn't re-trigger it
  });
}
$('next').addEventListener('click', confirmNext);

// --- Drawing -----------------------------------------------------------

function drawArrow(cx, cy, size, dir) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(DIR_ANGLE[dir]);
  ctx.fillStyle = DIR_COLORS[dir];
  ctx.beginPath();
  ctx.moveTo(size * 0.38, 0);
  ctx.lineTo(0, -size * 0.36);
  ctx.lineTo(0, -size * 0.14);
  ctx.lineTo(-size * 0.36, -size * 0.14);
  ctx.lineTo(-size * 0.36, size * 0.14);
  ctx.lineTo(0, size * 0.14);
  ctx.lineTo(0, size * 0.36);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawStar(cx, cy, radius) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? radius * 0.5 : radius;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  ctx.closePath();
  ctx.fillStyle = '#f2a900';
  ctx.fill();
}

// Small jumps of joy on the star, starting when the last slide has ended.
function jumpHeight(now) {
  if (wonAt === null || reducedMotion.matches) return 0;
  const t = (now - wonAt - STEP_ANIM_MS) / JUMP_MS;
  return t > 0 && t < JUMPS ? Math.sin((t % 1) * Math.PI) * JUMP_HEIGHT : 0;
}

function drawPlayer(cx, cy, size, smile) {
  const r = size * 0.4;
  const look = facing ? DIRS[facing] : { dx: 0, dy: 0 };
  ctx.fillStyle = '#e64980';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b2140';
  ctx.strokeStyle = '#2b2140';
  ctx.lineWidth = r * 0.1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const side of [-1, 1]) {
    const ex = cx + (side * 0.35 + look.dx * 0.25) * r;
    const ey = cy + (look.dy * 0.22 - 0.14) * r;
    ctx.beginPath();
    ctx.arc(ex, ey, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
    // Eyebrows: flat when serious, raised and arched when happy.
    const by = ey - (0.28 + smile * 0.06) * r;
    ctx.beginPath();
    ctx.moveTo(ex - r * 0.15, by);
    ctx.quadraticCurveTo(ex, by - smile * 0.2 * r, ex + r * 0.15, by);
    ctx.stroke();
  }
  const mx = cx + look.dx * 0.25 * r;
  const my = cy + (0.36 + look.dy * 0.16) * r;
  const corner = my - smile * 0.1 * r;
  ctx.beginPath();
  ctx.moveTo(mx - r * 0.32, corner);
  ctx.quadraticCurveTo(mx, my + smile * 0.5 * r, mx + r * 0.32, corner);
  if (wonAt !== null) { // open mouth
    ctx.closePath();
    ctx.fill();
  }
  ctx.stroke();
}

function playerOffset(now) {
  if (!motion) return { x: 0, y: 0 };
  const { dx, dy } = DIRS[motion.dir];
  const duration = motion.type === 'step' ? STEP_ANIM_MS : BUMP_ANIM_MS;
  const t = Math.max(0, (now - motion.start) / duration);
  if (t >= 1) {
    motion = null;
    return { x: 0, y: 0 };
  }
  const amount = motion.type === 'step' ? t - 1 : Math.sin(t * Math.PI) * 0.18;
  return { x: dx * amount, y: dy * amount };
}

function draw(now) {
  const dpr = devicePixelRatio || 1;
  const width = Math.round(canvas.clientWidth * dpr);
  const height = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ctx.clearRect(0, 0, width, height);

  const s = Math.max(1, Math.floor(Math.min(width / maze.w, height / maze.h)));
  const ox = Math.floor((width - s * maze.w) / 2);
  const oy = Math.floor((height - s * maze.h) / 2);
  const center = (p) => [ox + (p.x + 0.5) * s, oy + (p.y + 0.5) * s];

  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(ox, oy, s * maze.w, s * maze.h);
  ctx.fillStyle = '#3b4a7a';
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) {
      if (isOpen(maze, x, y)) continue;
      ctx.fillRect(ox + x * s, oy + y * s, s, s);
    }
  }

  const offset = playerOffset(now); // also ends a finished motion
  // Explore mode covers what hasn't been seen. Winning uncovers the whole maze.
  const currentView = motion && motion.type === 'step' ? previousView : view;
  const visibility = (x, y) => (
    settings.explore && wonAt === null ? currentView.get(y * maze.w + x) || UNSEEN : SEEN
  );
  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) {
      const level = visibility(x, y);
      if (level === SEEN) continue;
      ctx.fillStyle = level === GLIMPSED ? GLIMPSED_COLOR : HIDDEN_COLOR;
      ctx.fillRect(ox + x * s, oy + y * s, s, s);
    }
  }
  if (settings.trail || wonAt !== null) { // always shown after a win
    // Current route is strong, explored dead ends are faint.
    for (const p of motion && motion.type === 'step' ? previousTrail : trail) {
      ctx.fillStyle = p.onRoute ? '#f783ac' : '#e6d9d3';
      ctx.beginPath();
      ctx.arc(...center(p), s * (p.onRoute ? 0.2 : 0.13), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const pulse = reducedMotion.matches ? 0 : Math.sin(now / 350);
  drawStar(...center(maze.goal), s * (0.36 + 0.04 * pulse));
  for (const tile of hint) {
    if (tile.x === maze.goal.x && tile.y === maze.goal.y) continue;
    const isClear = visibility(tile.x, tile.y) === SEEN;
    if (!isClear) { // light backing, the arrows are too dark for the cover
      ctx.fillStyle = '#fffaf0';
      ctx.beginPath();
      ctx.arc(...center(tile), s * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    drawArrow(...center(tile), s * (isClear ? 0.9 : 0.75), tile.dir);
  }

  const slid = motion && motion.type === 'step' ? (now - motion.start) / STEP_ANIM_MS : 1;
  const smile = previousMood + (mood - previousMood) * Math.max(0, slid);
  drawPlayer(...center({ x: player.x + offset.x, y: player.y + offset.y - jumpHeight(now) }), s, smile);

  if (wonAt !== null) {
    const t = (now - wonAt) / 1000;
    const size = Math.min(width, height) * 0.025;
    for (const c of confetti) {
      ctx.save();
      ctx.translate(c.x * width, (c.y + c.speed * t) * height);
      ctx.rotate(c.spin + t * 3);
      ctx.fillStyle = c.color;
      ctx.fillRect(-size / 2, -size / 4, size, size / 2);
      ctx.restore();
    }
  }
}

// Which build this is, and what the browser says about zoom: pinch zoom changes the scale,
// page zoom changes the first width.
function renderVersion() {
  const scale = window.visualViewport ? visualViewport.scale.toFixed(2) : '?';
  $('version').textContent = `${$('version').dataset.commit}\n${scale}x ${innerWidth}/${screen.width}`;
}
addEventListener('resize', renderVersion);
addEventListener('pageshow', renderVersion);
if (window.visualViewport) visualViewport.addEventListener('resize', renderVersion);
renderVersion();

function frame(now) {
  input.update(now);
  draw(now);
  requestAnimationFrame(frame);
}

startLevel();
requestAnimationFrame(frame);
