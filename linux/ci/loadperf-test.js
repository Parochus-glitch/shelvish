// Load performance + Windows pin identity. Run: node linux/ci/loadperf-test.js
'use strict';
const fs = require('fs'), path = require('path');
const R = p => fs.readFileSync(path.join(__dirname, '..', '..', p), 'utf8');
const main = R('main.js'), app = R('renderer/app.js'), shelf = R('renderer/shelfmodel.js'), img = R('main/imgtools.js');
let fails = 0; const check = (n, ok, d) => { console.log((ok ? 'PASS  ' : 'FAIL  ') + n + (ok || d == null ? '' : '  -> ' + String(d).slice(0, 300))); if (!ok) fails++; };
check('image shrink runs in a worker pool, not one serial worker', /const POOL = 4/.test(img) && /least|busy/.test(img));
check('thumbnails use the Rust shrinker on Windows too (no sync nativeImage first)', /Rust shrinker first, on every platform/.test(main));
check('webp covers get thumbnails instead of full-size serves', /jpe\?g\|png\|webp/.test(main) && /webpSize/.test(R('main/spreads.js')));
check('made thumbnails are kept in a bounded memory cache', /thumbMemBytes > 96 \* 1024 \* 1024/.test(main));
check('spine/back shelf art is capped like fronts', (app.match(/Math\.min\(bh\*OS,512\)/g) || []).length >= 3 && /g\.art\.back,Math\.min\(bh\*OS,768\)/.test(app));
check('console textures capped at 1024 before first draw', /capTextures/.test(shelf) && /1024 \/ Math\.max\(im\.width, im\.height\)/.test(shelf));
check('neighbouring shelf models preload while idle, bounded cache', /neighbouring shelves' console models/.test(app) && /cache\.size > 4/.test(shelf));
check('Windows identity: stable AppUserModelID', /setAppUserModelId\(APP_USER_MODEL_ID\)/.test(main));
check('pin relaunch points at the real portable file, not TEMP', /relaunchCommand: `"\$\{realExe\(\)\}"`/.test(main) && /PORTABLE_EXECUTABLE_FILE/.test(main));
check('Start Menu shortcut carries the same ID and target', /writeShortcutLink\(lnk, 'replace'/.test(main) && /appUserModelId: APP_USER_MODEL_ID/.test(main));
console.log(fails ? `\n${fails} failed` : '\nAll checks passed'); process.exit(fails ? 1 : 0);
