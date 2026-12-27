// Builds the game in two forms:
// - dist/maze.html: one self-contained file
// - dist/site/: the same page, installable and offline-capable, for hosting
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const read = (name) => fs.readFileSync(path.join(__dirname, 'src', name), 'utf8');
// Commit shown on the page; "+" means there were uncommitted changes.
function commit() {
  const git = (...args) => execFileSync('git', args, { cwd: __dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    return git('rev-parse', '--short=7', 'HEAD') + (git('status', '--porcelain') ? '+' : '');
  } catch {
    return 'dev';
  }
}

const html = read('index.html')
  .replace('data-commit="dev"', `data-commit="${commit()}"`)
  .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, name) => `<style>\n${read(name)}</style>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (_, name) => `<script>\n${read(name)}</script>`);

const dist = path.join(__dirname, 'dist');
const site = path.join(dist, 'site');
fs.rmSync(site, { recursive: true, force: true });
fs.cpSync(path.join(__dirname, 'src', 'site'), site, { recursive: true });
fs.writeFileSync(path.join(dist, 'maze.html'), html);
fs.writeFileSync(path.join(site, 'index.html'), html.replace('</head>', `<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icon-180.png">
<script>if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});</script>
</head>`));
console.log(`dist/maze.html ${html.length} bytes`);
