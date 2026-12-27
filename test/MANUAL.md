# Manual test cases

Only what `npm run test:browser` can't check. Build first: `npm run build`, open `dist/maze.html`.
Log each run at the bottom.

## Keyboard (K)

- K1: Tap arrows quickly round several corners. Every press counts, movement feels immediate.
- K2: Hold an arrow down a corridor. A child can stop at the right junction.

## Sound (S)

- S1: Each direction has its own note. A wall gives a low bump, once per press.
- S2: Finishing plays a jingle. The sound button mutes everything.

## Gamepad (G), per pad and browser

- G1: Connect the pad, press any button, then all four directions. Each moves the right way.
- G2: Bottom face button opens the next level, right one hints, left one toggles the trail,
  top one toggles explore mode.
- G3: Disconnect while holding a direction. The character stops.

## Touch (T), on a real phone or tablet

- T1: Slide the thumb between arrows without lifting. Direction follows.
- T2: No scrolling, zooming, text selection or callouts while playing.
- T4: iOS Safari: tap arrows and buttons fast, also two at once. The page never zooms.
- T6: iOS Safari: if the page is zoomed in, a reload or a pinch brings it back.
- T5: iOS Safari: sound works using only the on-screen d-pad (silent switch off).
- T7: Full screen on Mac and iPad: enter, play with keys and touch, leave. On iPhone the button may
  be missing; adding the page to the Home Screen gives the same.
- T8: iPhone / iPad: Share → Add to Home Screen. The icon is the smiling face, it opens without
  Safari's bars, and works in flight mode after the first launch.
- T3: Rotate the device mid-level. Progress stays and the maze still fits.

## With a child (C)

- C1: Starts moving without being told how.
- C2: Connects hint arrows to the keys.
- C3: Around which level does it get too hard?

## Runs

| Date | Case | Device / browser / pad | Result |
|---|---|---|---|
