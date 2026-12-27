// Merges keyboard, gamepad and on-screen d-pad into one stream of direction presses.
// The most recently pressed direction wins; a held direction repeats slowly.
const REPEAT_DELAY_MS = 300;
const REPEAT_MS = 170;

const KEY_DIRS = {
  ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left',
  KeyW: 'up', KeyD: 'right', KeyS: 'down', KeyA: 'left',
};

function createInput({ onDir, onAction, onHeldChange }) {
  let held = []; // [{source, dir}], latest last
  let nextRepeat = 0;
  const padState = new Map(); // source -> value on the previous poll

  function press(source, dir) {
    if (held.some((h) => h.source === source)) return;
    held.push({ source, dir });
    nextRepeat = performance.now() + REPEAT_DELAY_MS;
    onHeldChange(held.map((h) => h.dir));
    onDir(dir, false);
  }

  function release(source) {
    const before = held.length;
    held = held.filter((h) => h.source !== source);
    if (held.length === before) return;
    nextRepeat = performance.now() + REPEAT_DELAY_MS;
    onHeldChange(held.map((h) => h.dir));
  }

  // Held inputs go dead until physically pressed again.
  function reset() {
    held = [];
    onHeldChange([]);
  }

  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const dir = KEY_DIRS[e.code];
    if (dir) {
      e.preventDefault();
      if (!e.repeat) press(e.code, dir);
      return;
    }
    if (e.repeat) return;
    if (e.code === 'KeyH') onAction('hint');
    else if (e.code === 'KeyT') onAction('trail');
    else if (e.code === 'KeyE') onAction('explore');
    else if (e.code === 'KeyP') onAction('arrows');
    else if (e.code === 'KeyF') onAction('fullscreen');
    else if (e.code === 'Space' || e.code === 'Enter') {
      if (e.target instanceof HTMLButtonElement) return; // let the focused button click
      e.preventDefault();
      onAction('confirm');
    }
  });
  addEventListener('keyup', (e) => release(e.code));
  addEventListener('blur', reset);

  function edge(source, down, onDown, onUp) {
    const was = padState.get(source) || false;
    if (down === was) return;
    padState.set(source, down);
    if (down) onDown();
    else if (onUp) onUp();
  }

  function pollPads() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      const id = `pad${pad.index}`;
      const down = (i) => Boolean(pad.buttons[i] && pad.buttons[i].pressed);
      const active = { up: down(12), down: down(13), left: down(14), right: down(15) };

      // Left stick, or the d-pad of simple pads that report it as axes 0/1.
      // Dominant axis only, with hysteresis.
      const [x = 0, y = 0] = pad.axes;
      const stick = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up');
      const wasStick = padState.get(`${id}:${stick}`);
      if (Math.max(Math.abs(x), Math.abs(y)) > (wasStick ? 0.35 : 0.6)) active[stick] = true;

      // Unmapped pads often report the d-pad as a hat on axis 9: 8 steps clockwise from up,
      // -1..1; anything off those steps means released.
      if (pad.mapping !== 'standard' && pad.axes.length > 9) {
        const step = (pad.axes[9] + 1) * 3.5;
        const n = Math.round(step);
        if (Math.abs(step - n) < 0.1 && n >= 0 && n <= 7) {
          if (n === 7 || n <= 1) active.up = true;
          if (n >= 1 && n <= 3) active.right = true;
          if (n >= 3 && n <= 5) active.down = true;
          if (n >= 5) active.left = true;
        }
      }

      for (const dir of Object.keys(active)) {
        const source = `${id}:${dir}`;
        edge(source, active[dir], () => press(source, dir), () => release(source));
      }
      edge(`${id}:b0`, down(0), () => onAction('confirm'));
      edge(`${id}:b1`, down(1), () => onAction('hint'));
      edge(`${id}:b2`, down(2), () => onAction('trail'));
      edge(`${id}:b3`, down(3), () => onAction('explore'));
    }
  }
  addEventListener('gamepaddisconnected', (e) => {
    for (const source of [...padState.keys()]) {
      if (!source.startsWith(`pad${e.gamepad.index}:`)) continue;
      padState.delete(source);
      release(source);
    }
  });

  // On-screen d-pad: the thumb may slide from one arrow to another without lifting.
  function bindPad(element) {
    const current = new Map(); // pointerId -> dir
    const track = (e) => {
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const button = hit && hit.closest('[data-dir]');
      const dir = button ? button.dataset.dir : null;
      if (current.get(e.pointerId) === dir) return;
      release(`touch${e.pointerId}`);
      current.set(e.pointerId, dir);
      if (dir) press(`touch${e.pointerId}`, dir);
    };
    const end = (e) => {
      current.delete(e.pointerId);
      release(`touch${e.pointerId}`);
    };
    element.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return; // capturing would swallow its click
      e.preventDefault();
      element.setPointerCapture(e.pointerId);
      track(e);
    });
    element.addEventListener('pointermove', (e) => { if (current.has(e.pointerId)) track(e); });
    element.addEventListener('pointerup', end);
    element.addEventListener('pointercancel', end);
  }

  // iOS Safari zooms on a double tap in spite of touch-action, so cancel its touch handling
  // altogether. That also cancels clicks, so buttons are clicked by hand.
  // Pointer events, which the d-pad uses, are not affected.
  const buttonAt = (touch) => {
    const hit = document.elementFromPoint(touch.clientX, touch.clientY);
    return hit && hit.closest('button');
  };
  const touchedButtons = new Map(); // touch identifier -> button

  // Safari can restore an old zoom level, even on reload. Rewriting the viewport tag makes it
  // apply the limits again. Should that fail, pinching is left enabled so the user can get out.
  const isZoomed = () => Boolean(window.visualViewport) && visualViewport.scale > 1.01;
  const viewport = document.querySelector('meta[name="viewport"]');
  const viewportContent = viewport.content;
  function checkZoom() {
    document.documentElement.classList.toggle('zoomed', isZoomed());
    if (!isZoomed()) return;
    viewport.content = 'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1.01';
    setTimeout(() => { viewport.content = viewportContent; }, 50);
  }
  for (const type of ['load', 'pageshow', 'orientationchange']) addEventListener(type, () => setTimeout(checkZoom, 100));
  if (window.visualViewport) visualViewport.addEventListener('resize', () => {
    if (isZoomed() !== document.documentElement.classList.contains('zoomed')) checkZoom();
  });

  document.addEventListener('touchstart', (e) => {
    if (isZoomed() && e.touches.length > 1) return; // pinch
    e.preventDefault();
    for (const touch of e.changedTouches) touchedButtons.set(touch.identifier, buttonAt(touch));
  }, { passive: false });
  document.addEventListener('touchend', (e) => {
    e.preventDefault();
    for (const touch of e.changedTouches) {
      const button = touchedButtons.get(touch.identifier);
      touchedButtons.delete(touch.identifier);
      if (button && button === buttonAt(touch)) button.click();
    }
  }, { passive: false });
  document.addEventListener('touchcancel', (e) => {
    for (const touch of e.changedTouches) touchedButtons.delete(touch.identifier);
  });
  for (const type of ['gesturestart', 'dblclick']) { // gesturestart: Safari's pinch
    document.addEventListener(type, (e) => { if (!isZoomed()) e.preventDefault(); }, { passive: false });
  }

  function update(now) {
    pollPads();
    if (held.length && now >= nextRepeat) {
      nextRepeat = now + REPEAT_MS;
      onDir(held[held.length - 1].dir, true);
    }
  }

  return { update, reset, bindPad };
}
