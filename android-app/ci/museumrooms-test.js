// Shelvish: the museum is the reading corner + Retro TV only — no game shelves, no grouping rooms, no
// mail, whatever the saved organization/TV settings say. Navigation only ever lands on a rack unit or
// the TV, and B always gets you out. (Was issue 19's rooms test; the TV playback checks are kept.)
// Run (after node copy-web.js): node ci/museumrooms-test.js www ../out/museumrooms
'use strict';
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const WWW = path.resolve(process.argv[2] || 'www'), OUT = path.resolve(process.argv[3] || '../out/museumrooms');
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const check = (name, ok, detail) => { console.log((ok ? '✅ ' : '❌ ') + name + (ok || detail == null ? '' : '  -> ' + String(detail).slice(0, 700))); if (!ok) fails++; };
// The TV test's playable clip: made here at start (in-browser MediaRecorder: a flashing canvas + a 440 Hz tone), so no
// fixture file is checked in and every run is self-contained.
async function makeClip(browser) {
  const ctx = await browser.newContext(), page = await ctx.newPage();
  await page.setContent('<canvas id="c"></canvas>');
  const b64 = await page.evaluate(async () => {
    const c = document.getElementById('c'); c.width = 64; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#202020'; x.fillRect(0, 0, 64, 64);
    const AC = new AudioContext(), dest = AC.createMediaStreamDestination(), osc = AC.createOscillator(), g = AC.createGain();
    osc.frequency.value = 440; g.gain.value = .2; osc.connect(g); g.connect(dest); osc.start();
    const s = c.captureStream(10); dest.stream.getAudioTracks().forEach(t => s.addTrack(t));
    const rec = new MediaRecorder(s, { mimeType: 'video/webm' }); const chunks = []; rec.ondataavailable = e => chunks.push(e.data); rec.start(200);
    for (let k = 0; k < 100; k++) { x.fillStyle = k % 2 ? '#101010' : '#242424'; x.fillRect(0, 0, 64, 64); await new Promise(r => setTimeout(r, 100)); }
    osc.stop(); await new Promise(r => { rec.onstop = r; rec.stop(); });
    const ab = await new Blob(chunks).arrayBuffer(); let s0 = ''; const u8 = new Uint8Array(ab); for (let i = 0; i < u8.length; i++) s0 += String.fromCharCode(u8[i]); return btoa(s0);
  });
  await ctx.close();
  return Buffer.from(b64, 'base64');
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary' };
let CLIP = null;
const server = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); const p = path.join(WWW, u === '/' ? 'index.html' : u);
  if (u === '/tvclip.webm' && CLIP) { r.writeHead(200, { 'Content-Type': 'video/webm' }); return r.end(CLIP); } // (made at start, below)
  if (!p.startsWith(WWW)) { r.writeHead(403); return r.end(); }
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }); r.end(d); }); });
const w = ms => new Promise(r => setTimeout(r, ms));
server.listen(0, async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  CLIP = await makeClip(browser).catch(e => { check("the test clip was made", false, e && e.message); return null; });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`http://localhost:${server.address().port}/index.html?platform=windows&shelf=1&big=45&mags=1`); await page.waitForTimeout(6000);
    // a saved rooms organization and a saved TV-off must not bring shelves back or hide the TV
    await page.evaluate(() => { Shelf._mus && Shelf._mus.set('grouping', 'manufacturer'); Shelf._mus && Shelf._mus.set('tv', false); });
    await page.keyboard.press('m'); await page.waitForTimeout(7000);
    await page.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); if (Museum.skipFill) Museum.skipFill(); await w(800); });
    const st = await page.evaluate(() => { const rows = Museum._rows(); return { rooms: Museum.rooms && Museum.rooms(), kinds: rows.map(r => r.kind), boxes: rows.reduce((n, r) => n + r.boxes.length, 0), rack: (Museum._rack() || []).length, tv: Museum.tvAvail(), wide: Museum.isWide(), cur: Museum.current() }; });
    check('no grouping rooms are planned', st.rooms === null, JSON.stringify(st.rooms));
    check('only media anchor rows are built, with no game cases', st.kinds.length > 0 && st.kinds.every(k => k === 'media') && st.boxes === 0, JSON.stringify(st));
    check('the magazine rack is built', st.rack > 0, JSON.stringify(st));
    check('the TV is present even though it was saved off', st.tv === true, JSON.stringify(st));
    check('the overview selection is a rack unit or the TV, never a shelf', st.wide && st.cur && st.cur.wide && (st.cur.wide.rack || st.cur.wide.tv) && !st.cur.game && !st.cur.console, JSON.stringify(st.cur));
    await page.screenshot({ path: path.join(OUT, 'museum-overview.png') });
    // walk the whole overview: every stop is a rack unit or the TV
    const stops = await page.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const out = [];
      for (let i = 0; i < 8; i++) { const c = Museum.current(); out.push(c && c.wide ? (c.wide.tv ? 'tv' : c.wide.rack ? 'rack:' + c.wide.label : 'other') : 'notwide'); Museum.move(1, 0); await w(250); }
      for (let i = 0; i < 8; i++) { Museum.move(-1, 0); await w(150); }
      return out; });
    check('overview stops are only rack units and the TV', stops.every(s => s === 'tv' || s.startsWith('rack:')), JSON.stringify(stops));
    // zoom into the rack: a magazine (or its box) is selected, left never lands on a console, B returns to the overview
    const zoom = await page.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms));
      for (let i = 0; i < 6 && !(Museum.current() && Museum.current().wide && Museum.current().wide.rack && !Museum.current().wide.empty); i++) { Museum.move(1, 0); await w(200); }
      Museum.activate(); await w(700); const at = Museum.current();
      for (let i = 0; i < 6; i++) { Museum.move(-1, 0); await w(150); }
      const left = Museum.current(); const backOk = Museum.back(); await w(400);
      return { at: at && { lib: !!(at.lib || at.stack), game: !!at.game, console: !!at.console }, left: left && { lib: !!(left.lib || left.stack), game: !!left.game, console: !!left.console }, backOk, wide: Museum.isWide() }; });
    check('zooming in selects a magazine, never a game or console', zoom.at && zoom.at.lib && !zoom.at.game && !zoom.at.console, JSON.stringify(zoom));
    check('moving left stays on magazines (no console slot)', zoom.left && zoom.left.lib && !zoom.left.console, JSON.stringify(zoom));
    check('B returns to the overview', zoom.backOk && zoom.wide, JSON.stringify(zoom));
    await page.screenshot({ path: path.join(OUT, 'museum-rack.png') });
    // the TV: reachable from the overview, powers on, B steps back, B again leaves the museum
    const tv = await page.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms));
      for (let i = 0; i < 8 && !(Museum.current() && Museum.current().wide && Museum.current().wide.tv); i++) { Museum.move(1, 0); await w(200); }
      const atTv = !!(Museum.current() && Museum.current().wide && Museum.current().wide.tv);
      Museum.activate(); await w(900);
      return { atTv, powered: Museum.tvPowered(), cur: Museum.current() }; });
    check('the TV is reachable from the overview and powers on', tv.atTv && tv.powered, JSON.stringify(tv));
    await page.keyboard.press('Escape'); await page.waitForTimeout(700);
    const afterTvBack = await page.evaluate(() => ({ wide: Museum.isWide(), active: Museum.isActive() }));
    check('B from the TV returns to the overview', afterTvBack.wide && afterTvBack.active, JSON.stringify(afterTvBack));
    await page.keyboard.press('Escape'); await page.waitForTimeout(1200);
    const left = await page.evaluate(() => ({ open: document.getElementById('app').classList.contains('museum-open') }));
    check('B at the overview leaves the museum', !left.open, JSON.stringify(left));
    check('no script errors', !errors.length, errors.slice(0, 3).join(' | '));
    await ctx.close();
  } catch (e) { check('the test ran to the end', false, e && e.stack); }
  // TV playback: the served clip plays through tvShow; its element and playhead survive a body rebuild;
  // mute drives the routed gain to zero; power-off cleans up. (Kept from the old rooms test.)
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`http://localhost:${server.address().port}/index.html?platform=windows&shelf=1&mags=1`); await page.waitForTimeout(6500);
    await page.keyboard.press('m'); await page.waitForTimeout(7000);
    await page.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); if (Museum.skipFill) Museum.skipFill(); await w(600); });
    const clip = await page.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms));
      if (!Museum.tvAvail()) return { fail: 'no tv' };
      Museum.tvPower(true); Museum.tvVolume(.5);
      const ok = Museum.tvShow('/tvclip.webm', { title: 'Clip', game: 'Test' }, .5); await w(1600);
      return { ok, t: Museum._tv() && Museum._tv().t, playing: Museum._tv() && Museum._tv().playing, prog: Museum._tv() && Museum._tv().prog, spatial: Museum._tv() && Museum._tv().spatial, base: Museum._tv() && Museum._tv().base };
    });
    check('tvShow plays real media (video mode, playhead advancing)', clip.ok && clip.prog === 'video' && clip.playing && clip.t > 0, JSON.stringify(clip));
    check('the element is routed through the Web Audio graph (spatial)', clip.spatial === true, JSON.stringify(clip));
    const muted = await page.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); Museum.tvVolume(0); await w(500); const g = Museum._tv(); Museum.tvVolume(.5); return { base0: g.base, gain: g.gain }; });
    check('mute drives the volume to zero (one gain, not the element and the graph)', muted.base0 === 0, JSON.stringify(muted));
    const body = await page.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const cur = Museum.room().tvModel, to = cur === 'wood' ? 'flat' : 'wood';
      const t0 = Museum._tv().t; await w(700);
      Museum.setRoom({ tvModel: to }); await w(900); const t1 = Museum._tv().t; await w(700);
      return { to, model: Museum.room().tvModel, t0, t1, t2: Museum._tv().t, prog: Museum._tv().prog, playing: Museum._tv().playing }; });
    check('the body rebuild keeps the same element playing (playhead monotonic, never reset)', body.model === body.to && body.prog === 'video' && body.t2 > body.t1 && body.t1 >= body.t0, JSON.stringify(body));
    const cleanup = await page.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); Museum.tvOff(); await w(400); return { off: Museum._tv() === null || !Museum._tv().power && !Museum._tv().playing }; });
    check('power-off stops playback and cleans up', cleanup.off, JSON.stringify(cleanup));
    check('no script errors (TV)', !errors.length, errors.slice(0, 3).join(' | '));
    await ctx.close();
  } catch (e) { check('the TV test ran to the end', false, e && e.stack); }
  await browser.close(); server.close();
  console.log(fails ? fails + ' check(s) failed' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
});
