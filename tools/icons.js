// Draws the app icons with the game's own character: node tools/icons.js
const fs = require('node:fs');
const path = require('node:path');
const { launch, ROOT } = require('../test/browser/driver.js');

(async () => {
  const page = await launch(path.join(ROOT, 'dist', 'maze.html'));
  for (const size of [180, 512]) {
    // The face stays within the middle 80 %, which round icon masks never cut.
    const url = await page.eval(`(() => {
      draw = () => {};
      canvas.width = canvas.height = ${size};
      ctx.fillStyle = '#ffc928';
      ctx.fillRect(0, 0, ${size}, ${size});
      wonAt = 0; // open mouth
      facing = null;
      drawPlayer(${size / 2}, ${size / 2}, ${size * 0.9}, 1);
      return canvas.toDataURL('image/png');
    })()`);
    fs.writeFileSync(path.join(ROOT, 'src', 'site', `icon-${size}.png`), Buffer.from(url.split(',')[1], 'base64'));
  }
  await page.close();
})();
