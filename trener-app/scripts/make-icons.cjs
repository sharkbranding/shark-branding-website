// Vygeneruje PNG ikony aplikácie z public/icon.svg (spúšťa sa ručne pri zmene ikony).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const svg = fs.readFileSync(path.join(__dirname, '../public/icon.svg'), 'utf8');
  const b = await chromium.launch();
  const p = await b.newPage();
  for (const [name, size, pad] of [['icon-192.png', 192, 0], ['icon-512.png', 512, 0], ['icon-maskable-512.png', 512, 0], ['apple-touch-icon.png', 180, 0]]) {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<style>html,body{margin:0;background:#111}</style><div style="width:${size}px;height:${size}px;padding:${pad}px">${svg.replace('<svg', `<svg width="${size}" height="${size}"`)}</div>`);
    await p.screenshot({ path: path.join(__dirname, '../public', name) });
  }
  await b.close();
})();
