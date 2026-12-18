// (T)rustyShelf issue 27: a case's spine is as tall as its box on every console's shelf (since 1.6.1 it stuck out below
// it: the spine's frame caps were padding on top of its full height). Also, inside a case in Inspect: the modelled cases'
// booklet clips are clear plastic (they covered the booklet's art as solid blocks), and a disc game in the card case
// doesn't show that case's booklet under its disc.
// On the demo page. Run (after node copy-web.js): node ci/spinefit-test.js www ../out/spinefit
'use strict';
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const WWW = path.resolve(process.argv[2] || 'www'), OUT = path.resolve(process.argv[3] || '../out/spinefit');
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const check = (name, ok, detail) => { console.log((ok ? '✅ ' : '❌ ') + name + (ok || detail == null ? '' : '  -> ' + String(detail).slice(0, 700))); if (!ok) fails++; };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary' };
const server = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); const p = path.join(WWW, u === '/' ? 'index.html' : u);
  if (!p.startsWith(WWW)) { r.writeHead(403); return r.end(); }
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }); r.end(d); }); });
server.listen(0, async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } }), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`http://localhost:${server.address().port}/index.html?platform=windows&shelf=1&wave2=1&every=1`);
    await page.waitForFunction(() => window.Shelf && Shelf.getMode && Shelf.getMode() === 'browse' && document.querySelector('.slot .f-left'), null, { timeout: 60000, polling: 250 });
    await page.waitForTimeout(1500);
    const bad = [], seen = [];
    for (let k = 0; k < 14; k++) {
      const r = await page.evaluate(() => { const sys = (document.getElementById('sysWord') || {}).textContent || '', out = [];
        document.querySelectorAll('.slot').forEach(sl => { const f = sl.querySelector('.f-front'), l = sl.querySelector('.f-left'); if (f && l && f.offsetHeight) out.push([f.offsetHeight, l.offsetHeight]); });
        return { sys, out }; });
      if (seen.includes(r.sys)) break; seen.push(r.sys);
      const off = r.out.filter(([f, l]) => Math.abs(f - l) > 1); if (off.length) bad.push(r.sys + ': ' + JSON.stringify(off.slice(0, 2)));
      await page.keyboard.press('ArrowDown'); await page.waitForTimeout(1400);
    }
    check('every console\'s spines are as tall as their boxes', seen.length >= 4 && !bad.length, JSON.stringify({ seen: seen.length, bad }));
    // Shelvish: the spine is only on the box's left side (as on a retail box); the right/opening side is solid
    const sides = await page.evaluate(() => ({ rightSpine: document.querySelectorAll('.slot .f-right .spine-img, .slot .f-right .spine-band, .slot .f-right .spine-title').length,
      leftSpine: document.querySelectorAll('.slot .f-left .spine-title').length, slots: document.querySelectorAll('.slot').length }));
    check('no spine on the right side of any box (left side only)', sides.slots > 0 && sides.rightSpine === 0 && sides.leftSpine === sides.slots, JSON.stringify(sides));
    // Shelvish: cardboard boxes (N64…) take their right-side colour from the front cover's right edge;
    // plastic cases (Switch/DS/Vita/clamshells) and jewel cases keep their case colour
    const edge = await page.evaluate(() => { const E = Shelf._edge; if (!E) return null;
      const strip = spec => { const d = []; for (const [rgb, n] of spec) for (let i = 0; i < n; i++) d.push(...rgb, 255); return new Uint8ClampedArray(d); };
      return { mario: E.dominantColor(strip([[[220, 30, 35], 70], [[245, 245, 245], 15], [[40, 80, 200], 10]])),
        card: ['n64', 'snes', 'nes', 'gb', 'gba'].map(id => E.isCardId(id)),
        plastic: ['sw', 'nds', 'psvita', 'megadrive', 'psx'].map(id => E.isCardId(id)) }; });
    check('cardboard right side samples the front edge colour (Mario 64 red)', edge && edge.mario === 'rgb(220,30,35)', JSON.stringify(edge));
    check('only printed cardboard boxes sample; plastic/jewel cases keep case colour', edge && edge.card.every(Boolean) && edge.plastic.every(x => !x), JSON.stringify(edge));
    // the sampled colour must be the visible right face, with no seam layer over it: a cardboard box
    // has no moulded closing seam (that's a disc case's edge), so .cardbox drops .f-right::before
    // entirely (it used to paint an opaque base over the face, hiding the sampled colour)
    const painted = await page.evaluate(async () => { const E = Shelf._edge, sl = document.querySelector('.slot'); if (!E || !E.paint || !sl) return null;
      const c = document.createElement('canvas'); c.width = 200; c.height = 140; const x = c.getContext('2d');
      x.fillStyle = '#2450c8'; x.fillRect(0, 0, 200, 140); x.fillStyle = 'rgb(220,30,35)'; x.fillRect(170, 0, 30, 140); // red right edge, Mario-style
      E.paint(sl, c.toDataURL('image/png'));
      await new Promise(r => setTimeout(r, 900));
      const r = sl.querySelector('.f-right');
      const disc = document.createElement('div'); disc.className = 'slot'; disc.innerHTML = '<div class="face f-right"></div>'; document.body.appendChild(disc);
      const discBefore = getComputedStyle(disc.querySelector('.f-right'), '::before'); disc.remove();
      return { prop: sl.style.getPropertyValue('--edge-color'), face: getComputedStyle(r).backgroundColor,
        cardbox: sl.classList.contains('cardbox'), beforeContent: getComputedStyle(r, '::before').content,
        afterContent: getComputedStyle(r, '::after').content,
        bev: getComputedStyle(sl.querySelector('.bev-fr')).display,
        discContent: discBefore.content }; });
    check('sampled edge colour is the plain solid right face, no seam/shading line on cardboard (disc keeps its seam)',
      painted && painted.prop === 'rgb(220,30,35)' && painted.face === 'rgb(220, 30, 35)' && painted.cardbox &&
      painted.beforeContent === 'none' && painted.afterContent === 'none' && painted.bev === 'none' &&
      painted.discContent !== 'none', JSON.stringify(painted));
    // the colour is the dominant colour of the right side of the front as a human reads it (the right
    // ~40%, weighted to the edge), not the last sliver: an orange cover with a red block in its
    // bottom-right corner is orange; and a reused slot never keeps the previous game's colour
    const varied = await page.evaluate(async () => { const E = Shelf._edge, sl = document.querySelector('.slot'); if (!E || !E.paint || !sl) return null;
      const cover = draw => { const c = document.createElement('canvas'); c.width = 200; c.height = 140; draw(c.getContext('2d')); return c.toDataURL('image/png'); };
      const covers = {
        moon: cover(x => { const g = x.createLinearGradient(0, 0, 200, 140); g.addColorStop(0, '#c96a2e'); g.addColorStop(1, '#8a4a1c');
          x.fillStyle = g; x.fillRect(0, 0, 200, 140); x.fillStyle = '#111'; x.fillRect(0, 0, 200, 17); // black top band
          x.fillStyle = '#3a6ac8'; x.fillRect(144, 42, 42, 26); x.fillRect(144, 77, 42, 26); x.fillRect(144, 108, 42, 26); // blue blocks, right column
          x.fillStyle = 'rgb(220,30,35)'; x.fillRect(160, 98, 40, 42); }), // red block, bottom-right corner
        blue: cover(x => { x.fillStyle = '#1d4fa3'; x.fillRect(0, 0, 200, 140); x.fillStyle = '#2b6fd4'; x.fillRect(120, 0, 80, 140); }),
        whiteEdge: cover(x => { x.fillStyle = '#2450c8'; x.fillRect(0, 0, 200, 140); x.fillStyle = '#f5f5f5'; x.fillRect(170, 0, 30, 140); }),
      };
      const out = {};
      for (const [name, url] of Object.entries(covers)) {
        E.paint(sl, url);
        out[name + 'Cleared'] = sl.style.getPropertyValue('--edge-color'); // previous colour gone at once, before sampling
        await new Promise(r => setTimeout(r, 900));
        out[name] = sl.style.getPropertyValue('--edge-color');
      }
      return out; });
    const rgb = v => { const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(v || ''); return m ? [+m[1], +m[2], +m[3]] : null; };
    const moon = varied && rgb(varied.moon), blue = varied && rgb(varied.blue), white = varied && rgb(varied.whiteEdge);
    check('right-face colour reads as the cover\'s dominant right-side colour (orange Moon-like, blue, white edge); reused slot clears the old colour',
      varied && varied.moonCleared === '' && varied.blueCleared === '' && varied.whiteEdgeCleared === '' &&
      moon && moon[0] > moon[1] && moon[1] > moon[2] && moon[1] / moon[0] > 0.35 && // orange-ish, not red
      blue && blue[2] > blue[0] && blue[2] > blue[1] &&
      white && white.every(v => v > 220), JSON.stringify(varied));
    // no transparency in case styles: Switch (the old clear case) is solid; the glare/fresnel/sheen
    // highlights stay, as light over a solid base
    const solid = await page.evaluate(() => { const sl = document.querySelector('.slot'); if (!sl) return null;
      const alpha = c => { const m = /rgba\([^)]*,\s*([0-9.]+)\)/.exec(c || ''); return m ? parseFloat(m[1]) : 1; };
      return { sw: Shelf._boxStyle ? Shelf._boxStyle('sw') : null,
        faces: ['.f-front', '.f-back', '.f-left', '.f-right'].map(q => alpha(getComputedStyle(sl.querySelector(q)).backgroundColor)),
        glare: getComputedStyle(sl.querySelector('.glare')).display, sheen: getComputedStyle(sl.querySelector('.sheen')).display,
        fresnel: getComputedStyle(sl.querySelector('.f-front'), '::after').content }; });
    check('cases are fully solid (Switch included), glare/fresnel/sheen highlights present',
      solid && solid.sw && !/rgba|transparent/.test(solid.sw.case + solid.sw.side) && solid.faces.every(a => a === 1) &&
      solid.glare !== 'none' && solid.sheen !== 'none' && solid.fresnel !== 'none',
      JSON.stringify(solid));
    const ease = await page.evaluate(() => { const sl = document.querySelector('.slot'); if (!sl) return null;
      const cs = getComputedStyle(sl); return { prop: cs.transitionProperty, dur: cs.transitionDuration, fn: cs.transitionTimingFunction }; });
    check('switching cases eases (transform transition with a gentle curve)',
      ease && /transform/.test(ease.prop) && parseFloat(ease.dur) >= 0.3 && /cubic-bezier\(0\.25, 0\.75, 0\.2, 1\)/.test(ease.fn), JSON.stringify(ease));
    // Shelvish: a Japan SNES/N64 cartridge's box stands portrait (Super Famicom / Japanese N64), a US one landscape
    const shapes = await page.evaluate(() => ({ jp: Shelf._regionBox('snes', 'Chrono Trigger (Japan).sfc'),
      jpList: Shelf._regionBox('snes', 'Game (Japan, USA).sfc'), us: Shelf._regionBox('snes', 'Chrono Trigger (USA).sfc'),
      jpN64: Shelf._regionBox('n64', 'Game (Japan).z64'), jpN64List: Shelf._regionBox('n64', 'Game (Japan, USA).z64'),
      usN64: Shelf._regionBox('n64', 'Game (USA).z64'), usJpN64: Shelf._regionBox('n64', 'Game (USA, Japan).z64'),
      jpEu: Shelf._regionBox('snes', 'Game (Japan, Europe).sfc'),
      jpSat: Shelf._regionBox('saturn', 'Game (Japan).chd'), jpSatList: Shelf._regionBox('saturn', 'Game (Japan, USA).chd'),
      usSat: Shelf._regionBox('saturn', 'Game (USA).chd'),
      jpCd: Shelf._regionBox('segacd', 'Game (Japan).chd'), jpCdList: Shelf._regionBox('segacd', 'Game (Japan, USA).chd'),
      usCd: Shelf._regionBox('segacd', 'Game (USA).chd'),
      jpGb: Shelf._regionBox('gb', 'Game (Japan).gb'), jpGbList: Shelf._regionBox('gb', 'Game (Japan, USA).gb'),
      usGb: Shelf._regionBox('gb', 'Game (USA).gb'), euGb: Shelf._regionBox('gb', 'Game (Europe).gb'),
      jpGbc: Shelf._regionBox('gbc', 'Game (Japan).gbc'), jpGbcList: Shelf._regionBox('gbc', 'Game (Japan, USA).gbc'),
      usGbc: Shelf._regionBox('gbc', 'Game (USA).gbc') }));
    check('sole-(Japan) SNES and N64 boxes are portrait and taller; US and (Japan, USA) boxes landscape',
      shapes.jp.ratio < 0.6 && shapes.jp.hRel > 1.4 && shapes.jpList.ratio === shapes.us.ratio && shapes.jpList.hRel === 1 &&
      shapes.us.ratio > 1.3 && shapes.us.hRel === 1 &&
      shapes.jpN64.ratio > 0.65 && shapes.jpN64.ratio < 0.8 && shapes.jpN64.hRel > 1.3 &&
      shapes.jpN64List.ratio === shapes.usN64.ratio && shapes.jpN64List.hRel === 1 && shapes.usN64.ratio > 1.3 && shapes.usN64.hRel === 1 &&
      shapes.usJpN64.ratio === shapes.usN64.ratio && shapes.jpEu.ratio === shapes.us.ratio,
      JSON.stringify(shapes));
    // Shelvish: Japan Saturn / Mega CD came in standard jewel cases, not the tall US longbox/clamshell:
    // sole-(Japan) gets the square jewel front (ratio 1, jewel height/corners, no front band), while
    // (Japan, USA) and US releases keep the longbox/clamshell shape
    check('sole-(Japan) Saturn and Sega CD are square jewel cases; (Japan, USA) keeps the longbox/clamshell',
      shapes.jpSat.ratio === 1 && shapes.jpSat.hRel < 0.8 && shapes.jpSat.rc <= 0.012 && shapes.jpSat.band === null &&
      shapes.jpSatList.ratio === shapes.usSat.ratio && shapes.usSat.ratio < 0.8 && shapes.usSat.hRel === 1 &&
      shapes.jpCd.ratio === 1 && shapes.jpCd.hRel < 0.8 && shapes.jpCd.rc <= 0.012 && shapes.jpCd.band === null &&
      shapes.jpCdList.ratio === shapes.usCd.ratio && shapes.usCd.ratio < 0.8 && shapes.usCd.hRel === 1,
      JSON.stringify(shapes));
    // Shelvish: US/EU Game Boy and Game Boy Color boxes are square (127mm, like GBA), not the old
    // 0.83 portrait; a sole-(Japan) GB/GBC box is the smaller upright Japanese one (ratio .77,
    // near the square boxes' height, spine as thick as theirs), (Japan, USA) keeps the square
    check('GB and GBC boxes are square; sole-(Japan) GB/GBC upright, (Japan, USA) keeps the square',
      shapes.usGb.ratio === 1 && shapes.euGb.ratio === 1 && shapes.usGbc.ratio === 1 &&
      shapes.jpGb.ratio > 0.7 && shapes.jpGb.ratio < 0.85 && shapes.jpGb.hRel > 0.85 && shapes.jpGb.hRel < 1.05 &&
      Math.abs(shapes.jpGb.ratio * shapes.jpGb.depth - shapes.usGb.ratio * shapes.usGb.depth) < 0.02 &&
      shapes.jpGbc.ratio === shapes.jpGb.ratio && shapes.jpGbc.hRel === shapes.jpGb.hRel &&
      shapes.jpGbList.ratio === 1 && shapes.jpGbList.hRel === 1 && shapes.jpGbcList.ratio === 1 && shapes.jpGbcList.hRel === 1,
      JSON.stringify(shapes));
    // Shelvish: PS1/Dreamcast jewel fronts are square (the 120x120mm insert), so square cover art
    // isn't cropped top and bottom the way the whole-case 1.136 ratio cropped it
    const jewel = await page.evaluate(() => ({ psx: Shelf._caseOf('psx'), dc: Shelf._caseOf('dreamcast'), sat: Shelf._caseOf('saturn') }));
    check('PS1 and Dreamcast jewel fronts are square, matching their cover inserts (no crop); Saturn longbox unchanged',
      jewel.psx.ratio === 1 && jewel.dc.ratio === 1 && jewel.sat.ratio < 0.8, JSON.stringify(jewel));
    const src = fs.readFileSync(path.join(WWW, 'inspect3d.js'), 'utf8');
    check('Inspect: the modelled cases\' booklet clips are clear plastic, not solid blocks over the booklet', /\/Clip\/\.test\(n\.name \|\| ''\)\) \{ n\.material = clear;/.test(src) && /opacity: \.28/.test(src));
    check('Inspect: a disc game in the card case doesn\'t show that case\'s booklet under its disc', /if \(disc && names\.includes\('Booklet'\)\) \{ n\.visible = false;/.test(src));
    check('Inspect: the coded case\'s booklet clips are clear plastic too', /\[\[-\.36, \.34\], \[-\.36, -\.34\]\]\.forEach\(\(\[x, y\]\) => \{ const clip = new THREE\.Mesh\(new THREE\.BoxGeometry\(w \* \.08, h \* \.09, \.006\), clear\)/.test(src));
    // the four modelled cases were caught by an ignore rule and never reached a build (releases fell back to the coded case)
    let tracked = ''; try { tracked = require('child_process').execFileSync('git', ['-C', path.join(__dirname, '..', '..'), 'ls-files', 'renderer/models'], { encoding: 'utf8' }); } catch {}
    check('the modelled cases (GameCube, PS2, Wii, Wii U) are in git, so builds carry them', ['gc', 'ps2', 'wii', 'wiiu'].every(k => tracked.includes('renderer/models/case-' + k + '.glb')) && ['gc', 'ps2', 'wii', 'wiiu'].every(k => fs.existsSync(path.join(WWW, 'models', 'case-' + k + '.glb'))), tracked);
    check('no page errors', !errors.length, errors.slice(0, 3).join(' | '));
  } catch (e) { check('ran without throwing', false, e.stack); }
  finally { await browser.close(); server.close(); console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0); }
});
