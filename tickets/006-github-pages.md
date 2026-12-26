# 006 Publish on GitHub Pages

Status: in progress

Every push to master runs `npm test` and publishes `dist/maze.html` as `index.html`
(`.github/workflows/pages.yml`). Browser tests are not run there.

- [x] Workflow
- [ ] Create the repo, set Settings → Pages → Source to "GitHub Actions", push
- [ ] Check the published game on Mac, iPhone and iPad (cases in `test/MANUAL.md`)
