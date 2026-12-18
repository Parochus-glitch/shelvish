// (hitch pass, filled-shelf follow-up) The shelf's anti-hitch routes stay in place AND the shelf always
// looks filled: far covers decode-first (visible before buffer, scroll side first, attaches one per frame,
// no 1.5 s busy pause), a case waiting on its cover shows a filled titled placeholder front, covers ahead
// of the scroll are prefetched decoded, arriving art swaps queue instead of bursting, far cardboard edge
// sampling defers, a scroll step mounts/unmounts no invisible cases itself, and a rescan refresh yields
// before rebuilding.
// Plain Node, reading the renderer sources (the behaviour itself is exercised in the Electron harness).
// Run: node linux/ci/hitch-test.js
'use strict';
const fs = require('fs'), path = require('path');
const app = fs.readFileSync(path.join(__dirname, '..', '..', 'renderer', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', '..', 'renderer', 'style.css'), 'utf8');
let fails = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (ok || detail == null ? '' : '  -> ' + String(detail).slice(0, 300))); if (!ok) fails++; };

check('visible real covers load at once; only invisible buffer queues decode-first', /if\(dist>8&&!coverReady\.has\(coverThumb\(g\)\)\)artSwapQueue\(s\);else setFront\(s,g,g\.art\.front\)/.test(app));
check('near cases still load at once when scrolled to', /ad<=3&&s\.g\.art&&s\.g\.art\.front&&s\.img&&!s\.img\.getAttribute\("src"\)/.test(app));
check('arriving art swaps queue on desktop too (no Android-only gate)', /artSwapQueue\(s\);n\+\+\}/.test(app) && !/if\(ANDROID\)artSwapQueue\(s\);else setFront/.test(app));
check('art queue: 8 buffer decodes, up to four attaches a frame, 700ms decode cap', /artBusy>=8/.test(app) && /n<4/.test(app) && /setTimeout\(r,700\)/.test(app));
check('shelf cover decode capped at 768px', /Math\.min\(bh\*OS,768\)/.test(app));
check('prefetch never competes with on-screen covers', /prefetchBusy<3&&prefetchQ\.length&&!artQ\.length&&artBusy<3/.test(app));
check('art queue has no 1.5s busy pause leaving cases blank', !/BS_BUSY\(\)\)\{setTimeout\(attach/.test(app) && !/artSwapNext\.waiting/.test(app));
check('visible cases decode before the invisible buffer, scroll side first', /ad>8\?100:0/.test(app) && /Math\.sign\(d\)===scrollDir/.test(app));
check('scroll-ahead covers are prefetched decoded', /function prefetchCovers\(dir\)/.test(app) && /prefetchCovers\(dir\)/.test(app) && /prefetchCovers\(0\)/.test(app));
check('a waiting case shows a filled titled placeholder front', /cover-ph-title/.test(app) && /\.cover-ph\{/.test(css) && /\.slot\.filled \.cover-ph\{display:none\}/.test(css));
check('far cardboard edge sampling defers to idle/nearness', /edgePending=true/.test(app) && /s\.edgePending&&ad<=3/.test(app));
check('scroll step defers far mount/unmount on every platform', /const defer=!instant&&!fresh;/.test(app));
check('fx window trimmed but keeps invisible buffer', /const WIN=\(\)=>\(fxOn\?11:9\)\+2;/.test(app));
check('far cases drop glare/dim layers', /\.slot\.far \.glare,\.slot\.far \.dim\{will-change:auto\}/.test(css));
check('rescan refresh yields before rebuilding', /if\(keepPlace\)await new Promise\(r=>setTimeout\(r,0\)\);/.test(app));
check('far spine picture defers until near', /spinePending=true/.test(app) && /s\.spinePending&&ad<=3/.test(app));
check('oversampling unchanged at rest (no quality cut)', /OS=fxOn\?1\.4:1\.15/.test(app));

check('shelf slide eases (not the old front-loaded snap curve)', /transition:transform var\(--slide,\.58s\) cubic-bezier\(\.34,\.1,\.2,1\)/.test(css) && !/cubic-bezier\(\.25,\.75,\.2,1\)/.test(css));
check('rapid steps shorten the slide so held scroll keeps up', /slideMs=gap<300\?Math\.max\(240,Math\.min\(430,gap\*2\.4\)\):580/.test(app));
check('app reduce-motion overrides slide; OS setting alone does not snap it', /body\.reduce-motion \.slot,body\.reduce-motion \.box\{transition-duration:\.12s!important\}/.test(css) && !/@media \(prefers-reduced-motion:reduce\)\{\s*\.slot/.test(css));

console.log(fails ? `\n${fails} check(s) failed` : '\nAll checks passed');
process.exit(fails ? 1 : 0);
