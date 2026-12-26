// Inlines src/ into one self-contained file: dist/maze.html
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

fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'maze.html'), html);
console.log(`dist/maze.html ${html.length} bytes`);
