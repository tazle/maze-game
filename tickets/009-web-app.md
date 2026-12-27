# 009 Installable web app

Status: in progress

`npm run build` also makes `dist/site/`: the game plus manifest, icons and a service worker.
`dist/maze.html` stays a standalone single file.

- Icons are drawn with the game's own victory face: `node tools/icons.js`.
- The service worker asks the network first, so updates show on the next load. The cached copy is
  used offline or after 3 seconds.
- [ ] Check on iPhone and iPad (T8 in `test/MANUAL.md`)
