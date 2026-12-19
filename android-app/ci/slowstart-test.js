// Shelvish: a slow first scan must not leave the shelf invisible (Larry's Thor, 2026-12-19: artwork downloading,
// counter and title up, no cases at all, controller dead, bottom case without art, menu flyover popping in).
// The 5 s splash safety reveal fired before the scan returned and marked the shelf shown; holdForCovers() then
// hid the scene (covers-wait) and its show() returned early, so nothing ever un-hid it.
// node ci/slowstart-test.js
'use strict';
const fs = require('fs'), path = require('path');
const app = fs.readFileSync(path.join(__dirname, '..', '..', 'renderer', 'app.js'), 'utf8');
let fails = 0; const ok = (c, m) => { console.log((c ? '✅ ' : '❌ ') + m); if (!c) fails++; };

ok(/if\(!revealDone&&slots\.length\)\{revealDone=true;shelfShown=true/.test(app),
  'the splash safety reveal only claims the shelf once a shelf exists');
ok(/if\(revealDone\|\|shelfShown\)\{app\.classList\.remove\("covers-wait"\);return\}/.test(app),
  'holdForCovers never hides an already-revealed scene');
ok(/const show=\(\)=>\{app\.classList\.remove\("covers-wait"\);if\(shelfShown\)return;/.test(app),
  'show() always clears covers-wait, even if the shelf was already marked shown');
ok(/async function start\(\)\{bootMark\("fonts"\);requestAnimationFrame\(poll\);/.test(app),
  'the controller poll starts before the first scan, not after it');
ok(!/requestAnimationFrame\(poll\); \/\/ the controller works as soon as the shelf is up/.test(app),
  'the old after-scan poll start is gone (one poll loop)');
ok(/const busy=qm\.open\|\|mode!=="browse"\|\|!slots\.length\|\|app\.classList\.contains\("covers-wait"\)/.test(app),
  'quick-menu prewarm waits for a built, visible shelf (no flyover pop on a slow start)');
ok(/const cg=curGame\(\);if\(cg&&want\.has\(String\(cg\.id\)\)\)bsSelectSoon\(\);/.test(app),
  'art arriving for the game in focus re-sends it to the bottom screen');

ok(/t-dimSwallowAt>1500/.test(app) && /function holdInput\(\)\{dimSwallowPad=true;dimSwallowAt=performance\.now\(\);/.test(app),
  'the after-Settings pad swallow expires (a resting axis must not eat the shelf controller for good)');

process.exit(fails ? 1 : 0);
