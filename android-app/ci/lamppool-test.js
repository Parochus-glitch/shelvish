// Shelvish: the museum has four reading-corner ledges however big the library, so the old lamp pool
// (issue 17/30, for >10 game shelves) never engages, and the wide gold frame moves between the rack
// units and the TV. On the demo page. Run (after node copy-web.js): node ci/lamppool-test.js www ../out/lamppool
'use strict';
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const WWW = path.resolve(process.argv[2] || 'www'), OUT = path.resolve(process.argv[3] || '../out/lamppool');
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const check = (name, ok, detail) => { console.log((ok ? '✅ ' : '❌ ') + name + (ok || detail == null ? '' : '  -> ' + String(detail).slice(0, 600))); if (!ok) fails++; };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary' };
const server = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); const p = path.join(WWW, u === '/' ? 'index.html' : u);
  if (!p.startsWith(WWW)) { r.writeHead(403); return r.end(); }
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }); r.end(d); }); });
server.listen(0, async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`http://localhost:${server.address().port}/index.html?platform=windows&shelf=1&big=300`); await page.waitForTimeout(6000);
    await page.keyboard.press('m'); await page.waitForTimeout(6000);
    await page.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); for (let i = 0; i < 8 && Museum._dv && Museum._dv(); i++) { Museum.skipDelivery(); await w(600); } if (Museum.skipFill) Museum.skipFill(); await w(1500); });
    const W = () => page.evaluate(() => Museum._wall());
    let w = await W();
    check('a big library: four media ledges, no game cases, no lamp pool', w.rows.length === 4 && w.rows.every(r => r.id === 'media' && r.n === 0) && w.pooled === false, JSON.stringify(w.rows));
    const frame = await page.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const out = [];
      for (let i = 0; i < 6; i++) { const c = Museum.current(); out.push(c && c.wide ? (c.wide.tv ? 'tv' : c.wide.rack ? 'rack' : 'other') : 'notwide'); Museum.move(1, 0); await w(200); }
      return out; });
    check('the wide frame only ever lands on the rack or the TV', frame.every(s => s === 'tv' || s === 'rack'), JSON.stringify(frame));
    await page.screenshot({ path: path.join(OUT, 'lamppool.png') });
    check('no page errors', !errors.length, errors.join(' | '));
  } catch (e) { check('the test ran to the end', false, e && e.stack); }
  await browser.close(); server.close();
  console.log(fails ? fails + ' check(s) failed' : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
});
