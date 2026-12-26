// What looked broken on the shelf, on the demo page as Linux: the quick menu's panel seen sliding away by itself after
// start-up, the other cases' reflections left standing over Details, Details' turn of the case drawn by two transforms at once
// (the case flickered), the theme tiles' grid, and the museum's camera stopping dead after leaning to a side display.
// Run (after node copy-web.js): node ci/glitch-test.js www ../out/glitch
'use strict';
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const WWW = path.resolve(process.argv[2] || 'www'), OUT = path.resolve(process.argv[3] || '../out/glitch');
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const check = (name, ok, detail) => { console.log((ok ? '✅ ' : '❌ ') + name + (ok || detail == null ? '' : '  -> ' + String(detail).slice(0, 600))); if (!ok) fails++; };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary' };
const server = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); const p = path.join(WWW, u === '/' ? 'index.html' : u);
  if (!p.startsWith(WWW)) { r.writeHead(403); return r.end(); }
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }); r.end(d); }); });
// every frame the closed quick menu can be seen (the start-up warm-up itself draws it at .4 % opacity)
const WATCH = () => { window.__qm = { warmed: false, seen: 0 }; const f = () => { const a = document.getElementById('app'), p = document.querySelector('#quickMenu .qm') || document.querySelector('.qm');
  if (a && p && !a.classList.contains('qm-open')) { if (a.classList.contains('qm-warm')) __qm.warmed = true; const c = getComputedStyle(p); if (c.visibility === 'visible' && +c.opacity > .05) __qm.seen++; } requestAnimationFrame(f); }; requestAnimationFrame(f);
  Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value: () => [null, null, null, null] }); };
server.listen(0, async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const url = `http://localhost:${server.address().port}/index.html?platform=linux&shelf=1`;
  const open = async () => { const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = []; page.on('pageerror', e => errors.push(e.message)); await page.addInitScript(WATCH);
    await page.goto(url); await page.waitForFunction(() => window.Shelf && Shelf._qs && Shelf._qs().g && window.Setup, null, { timeout: 60000, polling: 200 }); return { page, errors }; };
  const shelf = async () => { const { page, errors } = await open();
    await page.waitForFunction(() => __qm.warmed, null, { timeout: 45000, polling: 100 }).catch(() => {}); await page.waitForTimeout(1200);
    const q = await page.evaluate(() => __qm);
    check('Quick menu: warmed up after start without ever being seen', q.warmed && q.seen === 0, JSON.stringify(q));
    const grid = await page.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); Shelf.quickMenu(); await w(900);
      const row = [...document.querySelectorAll('.qm-row')].find(e => /Look & sound/.test(e.textContent)); if (row) row.click(); await w(900);
      const t = [...document.querySelectorAll('.qm-opt[data-k="theme"]')], y0 = t[0] && t[0].offsetTop, bg = v => { const e = t.find(b => b.dataset.v === v); return e && e.querySelector('i').style.background; };
      const out = { n: t.length, first: t.filter(b => b.offsetTop === y0).length, own: new Set(['spectrum', 'classic', 'keys', 'arcade', 'aurora', 'midnight'].map(bg)).size }; Shelf.quickMenu(); await w(900); return out; });
    check('Look & sound: the themes four to a row, each original with a tile of its own', grid.n > 20 && grid.first === 4 && grid.own === 6, JSON.stringify(grid));
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(900); await page.keyboard.press('i'); await page.waitForTimeout(1500);
    const d = await page.evaluate(() => { const b = document.querySelector('.slot.sel>.box'), c = getComputedStyle(b), o = [...document.querySelectorAll('.slot:not(.sel)>.box')];
      return { open: document.getElementById('app').classList.contains('details-open'), others: o.length, ghosts: o.filter(x => +getComputedStyle(x, '::after').opacity > .01).length, rotate: c.rotate, tf: b.style.transform, back: getComputedStyle(b.querySelector('.f-back')).visibility }; });
    await page.screenshot({ path: path.join(OUT, 'details.png') });
    check("Details: the other cases' reflections go with them", d.open && d.others > 0 && d.ghosts === 0, JSON.stringify(d));
    check("Details: the case's turn is one transform, and its back isn't drawn while it faces you", d.rotate === 'none' && /rotateY\(18deg\)/.test(d.tf) && d.back === 'hidden', JSON.stringify(d));
    await page.keyboard.press('Escape'); await page.waitForTimeout(900);
    const f = await page.evaluate(async () => { const b = document.querySelector('.slot.sel>.box'), v = () => getComputedStyle(b.querySelector('.f-back')).visibility, w = ms => new Promise(r => setTimeout(r, ms)), key = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
      const o = [b.style.transform]; key(); await w(100); o.push(v()); await w(900); key(); await w(200); o.push(v()); await w(1300); o.push(v()); return o; });
    check('Back on the shelf the case stands straight, and its back shows for as long as a flip takes', f[0] === 'rotateY(0deg)' && f[1] === 'visible' && f[2] === 'visible' && f[3] === 'hidden', JSON.stringify(f));
    check('No script errors on the shelf', !errors.length, errors[0]); await page.close(); };
  const museum = async () => { const { page, errors } = await open(); await page.waitForTimeout(2500); await page.keyboard.press('m'); await page.waitForTimeout(5000);
    const r = await page.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), key = k => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
      for (let i = 0; i < 8 && Museum._dv && Museum._dv(); i++) { Museum.skipDelivery(); await w(400); } if (Museum.skipFill) Museum.skipFill(); Museum.setRoom({ plinths: true }); await w(1200);
      const at = () => { const c = Museum.current(); return !!(c && c.wide && c.wide.gal); }; for (let i = 0; i < 12 && !at(); i++) { key('ArrowRight'); await w(250); }
      const gal = at(); key('Enter'); await w(1800); key('Escape'); await w(1500); return { gal, still: at() }; });
    await page.screenshot({ path: path.join(OUT, 'museum.png') });
    check('Museum: leaning back from a side display, the camera eases away with no errors', r.gal && !errors.length, JSON.stringify(r) + ' ' + errors.length + ' errors: ' + errors[0]); await page.close(); };
  const only = process.argv[4]; // shelf or museum: just that half
  for (const r of await Promise.allSettled([only !== 'museum' && shelf(), only !== 'shelf' && museum()])) if (r.status === 'rejected') check('the page answers', false, r.reason && r.reason.message);
  await browser.close(); server.close(); console.log(fails ? fails + ' failed' : 'All checks passed'); process.exit(fails ? 1 : 0);
});
