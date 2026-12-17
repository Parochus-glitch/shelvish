// (hitch pass) The shelf's anti-hitch routes stay in place: far covers decode-first one per frame on every
// platform, arriving art swaps queue instead of bursting, far cardboard edge sampling defers, a scroll step
// mounts/unmounts no invisible cases itself, and a rescan refresh yields before rebuilding.
// Plain Node, reading the renderer sources (the behaviour itself is exercised in the Electron harness).
// Run: node linux/ci/hitch-test.js
'use strict';
const fs = require('fs'), path = require('path');
const app = fs.readFileSync(path.join(__dirname, '..', '..', 'renderer', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', '..', 'renderer', 'style.css'), 'utf8');
let fails = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (ok || detail == null ? '' : '  -> ' + String(detail).slice(0, 300))); if (!ok) fails++; };

check('far real covers join the decode-first queue', /if\(dist>2\)artSwapQueue\(s\);else setFront\(s,g,g\.art\.front\)/.test(app));
check('near cases still load at once when scrolled to', /ad<=2&&s\.g\.art&&s\.g\.art\.front&&s\.img&&!s\.img\.getAttribute\("src"\)/.test(app));
check('arriving art swaps queue on desktop too (no Android-only gate)', /artSwapQueue\(s\);n\+\+\}/.test(app) && !/if\(ANDROID\)artSwapQueue\(s\);else setFront/.test(app));
check('art queue attaches one per frame, never mid-slide', /BS_BUSY\(\)\)\{artBusy=true;setTimeout/.test(app) && /pre\.decode/.test(app));
check('far cardboard edge sampling defers to idle/nearness', /edgePending=true/.test(app) && /s\.edgePending&&ad<=3/.test(app));
check('scroll step defers far mount/unmount on every platform', /const defer=!instant&&!fresh;/.test(app));
check('fx window trimmed but keeps invisible buffer', /const WIN=\(\)=>\(fxOn\?11:9\)\+2;/.test(app));
check('far cases drop glare/dim layers', /\.slot\.far \.glare,\.slot\.far \.dim\{will-change:auto\}/.test(css));
check('rescan refresh yields before rebuilding', /if\(keepPlace\)await new Promise\(r=>setTimeout\(r,0\)\);/.test(app));
check('far spine picture defers until near', /spinePending=true/.test(app) && /s\.spinePending&&ad<=3/.test(app));
check('oversampling unchanged at rest (no quality cut)', /OS=fxOn\?1\.4:1\.15/.test(app));

console.log(fails ? `\n${fails} check(s) failed` : '\nAll checks passed');
process.exit(fails ? 1 : 0);
