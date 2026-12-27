# Maze game: design goals

A calm maze game that teaches young kids to use cursor keys and a d-pad.

**Keep this file under one page. Details belong in `tickets/`.**

## Gameplay

- Find the way through the maze. That is the whole game.
- No enemies, no combat, no timer, no way to lose.
- Four directions, rectangular blocks, one press = one step. Holding repeats slowly.
- The whole maze is visible from the start, unless explore mode is on.
- Explore mode, optional: the character sees ahead and to the sides until a wall, and one block
  back. The rest is dark. What has been seen stays visible, and so does the star.
- Levels are numbered and seeded: level N is the same maze for everyone, always.
- The character's smile grows on the way to the star, and it jumps for joy on arrival.
- Difficulty rises gradually: bigger mazes, then longer and twistier routes.

## Help, always optional

- Hint: arrows for the next 10 steps. Each arrow is the key to press.
- Trail: shows the current route strongly and explored dead ends faintly. Can be switched on
  or off at any time, because the path is always recorded.
  Always shown after a win.

## Look and sound

- Very simple, flat, stylized graphics.
- Playable without reading: icons, colours and shapes instead of text.
- Each direction has its own colour and note, the same everywhere.
- Short, soft sound effects that can be muted.

## Technology

- Targets: browser, iOS, Mac. One web codebase, with thin webview shells for the apps.
- Input: keyboard, USB / Bluetooth d-pad, touch.
- Ships as a single HTML file. No runtime dependencies, works offline. The hosted version can be
  installed as a web app.
