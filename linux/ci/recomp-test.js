// (Shelvish, Ports) RecompLauncher's installed games: library.json's installed map (the library and the
// installed list in one), joined to its cached catalog for the original game/console. A record whose
// program isn't on disk (not downloaded, or moved) stays off the shelf.
// Run: node linux/ci/recomp-test.js
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
let fails = 0; const check = (name, ok, detail) => { console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (ok || detail == null ? '' : '  -> ' + String(detail).slice(0, 400))); if (!ok) fails++; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-recomp-'));
const put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); return f; };
const exe = f => put(f, Buffer.alloc(64 * 1024));
try {
  process.env.APPDATA = path.join(tmp, 'Roaming'); process.env.LOCALAPPDATA = path.join(tmp, 'Local');
  const pc = require(path.join(__dirname, '..', '..', 'main', 'pcgames.js'));
  if (pc.init) pc.init(path.join(tmp, 'data'), () => {});
  const root = path.join(process.env.APPDATA, 'com.recomplauncher.app'), lib = path.join(tmp, 'Recomp Library');
  put(path.join(root, 'library.json'), JSON.stringify({ format: 2, installed: {
    zelda64recomp: { id: 'zelda64recomp', name: 'Zelda 64: Recompiled', repo: 'Zelda64Recomp/Zelda64Recomp', version: '1.2.0', path: path.join(lib, 'zelda64recomp'), exe: 'Zelda64Recompiled.exe' },
    skywardrecomp: { id: 'skywardrecomp', name: 'Skyward Recomp', repo: 'x/y', version: '0.8.9', path: path.join(lib, 'skywardrecomp'), exe: 'SkywardRecomp.exe' },
    goneport: { id: 'goneport', name: 'Gone Port', repo: 'x/z', version: '1.0', path: path.join(lib, 'goneport'), exe: 'Gone.exe' },
  }, settings: { library_dir: lib, library_dirs: [] } }));
  put(path.join(root, 'cache', 'pc-catalog.json'), JSON.stringify({
    apps: [
      { id: 'zelda64recomp', name: 'Zelda 64: Recompiled', game: "The Legend of Zelda: Majora's Mask", origin: 'n64', title: 'mm', cover: 'https://example.com/mm.jpg', tags: ['recomp'] },
      { id: 'skywardrecomp', name: 'Skyward Recomp', origin: 'wii', title: 'ss', tags: [] },
    ],
    titles: [{ id: 'ss', name: 'The Legend of Zelda: Skyward Sword', pc: ['skywardrecomp'] }],
    origins: [{ id: 'n64', name: 'Nintendo 64' }, { id: 'wii', name: 'Wii' }],
  }));
  exe(path.join(lib, 'zelda64recomp', 'Zelda64Recompiled.exe'));
  exe(path.join(lib, 'skywardrecomp', 'SkywardRecomp.exe'));
  const g = pc.recompGames('');
  check('RecompLauncher: installed games are found from %APPDATA% with their programs', g.length === 2 && g.every(x => x.source === 'recomp' && x.shelf === 'ports'), JSON.stringify(g));
  const z = g.find(x => x.id === 'recomp-zelda64recomp'), sk = g.find(x => x.id === 'recomp-skywardrecomp');
  check('Ports: the catalog names the original game and console for the cover (apps[].game, else titles[].name)',
    z && z.artTitle === "The Legend of Zelda: Majora's Mask" && z.plat === 'n64' && z.coverUrl === 'https://example.com/mm.jpg' &&
    sk && sk.artTitle === 'The Legend of Zelda: Skyward Sword' && sk.plat === 'wii', JSON.stringify(g));
  check('Ports: a record whose program is not on disk stays off the shelf', !g.some(x => x.title === 'Gone Port'), JSON.stringify(g.map(x => x.title)));
  check('RecompLauncher: a chosen folder is honoured too', pc.recompGames(root).length === 2);
  check('Ports: machine-formatted Recomp names clean the same way', pc._cleanPortTitle('BreathOfTheWild-BotWRecompiledWindows') === 'Breath of the Wild' && pc._cleanPortTitle('Zelda 64: Recompiled') === 'Zelda 64: Recompiled');
} catch (e) { check('ran without an error', false, e.stack); }
finally { fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(fails ? `\n${fails} check(s) failed` : '\nAll checks passed');
process.exit(fails ? 1 : 0);
