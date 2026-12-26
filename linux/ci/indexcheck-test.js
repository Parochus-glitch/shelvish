// The LaunchBox index (130 MB once every console is in it) is split by console, with a small file of details beside it.
// When that says the index has to be rebuilt (a console is missing, too old, an older format), the whole index isn't read
// first on the main process: that froze the shelf for over a second. Without a split it still is. Run: node linux/ci/indexcheck-test.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
let fails = 0; const check = (name, ok, detail) => { console.log((ok ? '✅ ' : '❌ ') + name + (ok || detail == null ? '' : '  -> ' + detail)); if (!ok) fails++; };
globalThis.fetch = async () => { throw new Error('no network in this test'); };
for (const m of ['http', 'https']) { const h = require(m); h.get = h.request = () => { throw new Error('no network in this test'); }; }
{ const Mod = require('module'), load0 = Mod._load; Mod._load = function (r, ...x) { return r === 'electron' ? { net: { fetch: globalThis.fetch, request() { throw new Error('no network in this test'); } } } : load0.call(this, r, ...x); }; } // (covers.js asks Electron for its network module)
const top = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-indexcheck-')), dir = path.join(top, 'boxart-cache'), idx = path.join(dir, 'launchbox-index.json');
const covers = require('../../main/covers.js');
let reads = 0; const real = fs.readFileSync;
fs.readFileSync = function (f, ...a) { if (String(f) === idx) reads++; return real.call(fs, f, ...a); };
(async () => {
  fs.mkdirSync(dir);
  const stamp = () => Math.floor(fs.statSync(idx).mtimeMs), said = [];
  fs.writeFileSync(idx, JSON.stringify({ v: 8, at: Date.now(), games: { 'Nintendo GameCube': [] }, images: {} }));
  fs.writeFileSync(path.join(dir, 'launchbox-shards.json'), JSON.stringify({ v: 8, at: Date.now(), stamp: stamp(), plats: ['Nintendo GameCube'] }));
  covers.init(top, (...a) => said.push(a.join(' ')));
  await Promise.race([covers.buildIndex(() => {}).catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
  check('a split that lacks a console: rebuilt without reading the whole index', reads === 0, reads + ' reads');
  check('…and the rebuild really starts, with its reason in the log', said.some(s => /missing a platform/.test(s)) && said.some(s => /downloading/.test(s)), said.join(' | '));
  fs.rmSync(top, { recursive: true, force: true });
  console.log(fails ? fails + ' failed' : 'All checks passed'); process.exit(fails ? 1 : 0);
})();
