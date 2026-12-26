// A console's titles are matched to the game database by the native tool, in one go and in a process of its own
// (crates/img-tools/src/lbmatch.rs), before the shelf asks for them one by one, and
// before a box art run looks for their pictures. It has to give exactly the answers the
// JavaScript (main/covers.js) gives, leave nothing for the main process to read, and be done without when it's not there.
// Run (after node scripts/build-rust.js): node linux/ci/lbmatch-test.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
{ const Mod = require('module'), load0 = Mod._load; Mod._load = function (r, ...x) { return r === 'electron' ? { net: { fetch: (...a) => fetched(...a) } } : load0.call(this, r, ...x); }; } // (covers.js asks Electron for its network module)
const lb = require('../../main/lbindex.js'), { norm, shardName } = lb;
// box art: any LaunchBox picture is there, nothing else on the network is
const png = Buffer.concat([fs.readFileSync(path.join(__dirname, '../../renderer/app-icon.png')), Buffer.alloc(1024)]); let urls = [];
const fetched = async url => { const ok = /launchbox-app\.com/.test(url); if (ok) urls.push(url); return new Response(ok ? png : 'no', { status: ok ? 200 : 404 }); };
let broken = false; const real = lb.matchTitles; lb.matchTitles = (...a) => broken ? Promise.reject(new Error('no native tool')) : real(...a);
const covers = require('../../main/covers.js');
let fails = 0; const check = (name, ok, detail) => { console.log((ok ? '✅ ' : '❌ ') + name + (ok || detail == null ? '' : '  -> ' + String(detail).slice(0, 500))); if (!ok) fails++; };
const NAMES = [['Paper Mario', 0], ['Paper Mario', 3], ['Paper Mario: The Thousand-Year Door', 2], ['Pikmin 2', 1], ['Finding Nemo', 1], ['Disney\'s Finding Nemo', 0], ['Mega Man X', 1], ['Metroid Prime 4: Beyond - Deluxe', 1],
  ['The Legend of Zelda: Ocarina of Time / Master Quest', 1], ['Mario & Sonic at the Rio 2016 Olympic Games', 1], ['Final Fantasy VII', 2], ['Pokémon Colosseum', 1], ['ゼルダの伝説', 1], ['Super Mario Bros. Wonder', 1], ['Super Mario Bros.', 4], ['Skyrim', 1], ['Tales of Symphonia', 0]];
const TITLES = ['Paper Mario', 'paper mario', 'PaperMario', 'Thousand-Year Door, The Paper Mario', 'Pikmin', 'Pikmin 2', 'Disney-Pixar Finding Nemo', 'EA Sports Finding Nemo', 'MegaMan X', 'Metroid Prime 4 Beyond', 'Legend of Zelda Ocarina of Time and Master Quest',
  'Mario and Sonic Rio 2016', 'Final Fantasy 7', 'Final Fantasy VIII', 'Pokemon Colosseum', 'POKÉMON COLOSSEUM (USA)', '風のタクト', '', '  -- ', 'disc', 'ISO', 'Xbox 360 Game 4D5307E6', 'Super Mario Bros. Wonder – Nintendo Switch 2 Edition', 'Skyrim - Complete Edition + DLC', 'Skyrim: Game of the Year Edition [v1.2]', 'Tales Symphonia', 'Nothing Like It'];
const top = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-lbmatch-')), dir = path.join(top, 'boxart-cache'), idx = path.join(dir, 'launchbox-index.json'), plat = covers.LAUNCHBOX.gc, shard = shardName(dir, plat);
(async () => {
  fs.mkdirSync(dir);
  const games = NAMES.map(([name], i) => ({ id: String(i + 1), name, n: norm(name), overview: 'About ' + name, year: '2004', rating: '4.26' }));
  const images = Object.fromEntries(NAMES.map(([, k], i) => [String(i + 1), [...Array(k).fill({ type: 'Box - Front', region: '', file: i + '.jpg' }), { type: 'Screenshot - Gameplay', region: '', file: i + '-s.jpg' }]]));
  fs.writeFileSync(idx, '{}'); fs.writeFileSync(shard, JSON.stringify({ v: 8, plat, games, images }));
  fs.writeFileSync(path.join(dir, 'launchbox-shards.json'), JSON.stringify({ v: 8, at: Date.now(), stamp: Math.floor(fs.statSync(idx).mtimeMs), plats: [plat] }));
  const said = []; covers.init(top, (...a) => said.push(a.join(' ')));
  const ask = () => TITLES.map(t => JSON.stringify(covers.gameInfo('gc', t)));
  const js = ask(); check('the JavaScript finds the games it should', js.filter(x => x !== 'null').length >= 15 && js[4] === 'null' && js[13] === 'null', js.map((x, i) => TITLES[i] + ' → ' + (JSON.parse(x) || {}).name).join(' | '));
  check('a title with no Latin letters never gets another such game\'s details', js[TITLES.indexOf('風のタクト')] === 'null', js[TITLES.indexOf('風のタクト')]);
  covers.invalidateInfo(); await covers.prepareInfo('gc', TITLES);
  let reads = 0; const read0 = fs.readFileSync; fs.readFileSync = function (f, ...a) { if (String(f) === shard) reads++; return read0.call(fs, f, ...a); };
  const native = ask(), diff = TITLES.filter((t, i) => js[i] !== native[i]);
  check('the native tool answers, and the main process reads none of the index', reads === 0 && !said.length, reads + ' reads ' + said.join(' | '));
  check('…with the same answer for every title', !diff.length, diff.join(' | '));
  broken = true; covers.invalidateInfo(); await covers.prepareInfo('gc', TITLES); const back = ask(); fs.readFileSync = read0;
  check('without the tool the titles are looked up as before', reads > 0 && back.every((x, i) => x === js[i]) && said.some(s => /looked up here/.test(s)), reads + ' ' + said.join(' | '));
  // a box art run over the same titles (and a compilation that's only listed by its first game)
  const def = require('../../main/systems.js').CONSOLES.find(c => c.id === 'gc'), roms = path.join(top, 'roms'); fs.mkdirSync(roms);
  for (const t of [...TITLES, 'Pikmin 2 + Some Other Game']) if (/^[\p{L}\p{N}]/u.test(t) && !/[\/:]/.test(t)) fs.writeFileSync(path.join(roms, t + '.iso'), '');
  const artRun = async () => { urls = []; reads = 0; fs.readFileSync = function (f, ...a) { if (String(f) === shard) reads++; return read0.call(fs, f, ...a); };
    const r = (await covers.downloadCovers([{ def, cfg: { romDirs: [roms] } }], () => {}, ['redo-front', 'redo-back'], { indexReadyOnly: true, sgdb: false })).systems[0]; fs.readFileSync = read0;
    return { reads, front: r.front, missed: r.missed.length, total: r.total, urls: urls.sort().join('\n') }; };
  broken = false; covers.invalidateInfo(); const a1 = await artRun(); broken = true; covers.invalidateInfo(); const a2 = await artRun();
  check('box art: the native tool matches the games, and the main process reads none of the index', a1.reads === 0 && a1.front >= 10 && a1.missed > 0, JSON.stringify({ ...a1, urls: 0 }));
  check('…the same pictures as without it', a2.reads > 0 && a1.urls === a2.urls && a1.front === a2.front && a1.missed === a2.missed, JSON.stringify([{ ...a1, urls: 0 }, { ...a2, urls: 0 }]));
  fs.rmSync(top, { recursive: true, force: true }); console.log(fails ? fails + ' failed' : 'All checks passed'); process.exit(fails ? 1 : 0);
})();
